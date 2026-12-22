/* Offline MediaPipe boot. This same function runs in a dedicated worker and in
   the main-thread fallback. All four resources come from the open HTML file. */
async function loadLandmarks(parts) {
  const links = [];
  function fromData(name, type) {
    const url = URL.createObjectURL(new Blob([parts[name]], {type}));
    links.push(url);
    return url;
  }
  let face, hand;
  try {
    const vision = await import(fromData('vision','text/javascript'));
    const files = {
      wasmLoaderPath: fromData('loader','text/javascript'),
      wasmBinaryPath: fromData('wasm','application/wasm')
    };
    // Both landmarker factories briefly use the same ModuleFactory. Load in order.
    face = await vision.FaceLandmarker.createFromOptions(files,{
      baseOptions: {modelAssetBuffer:parts.face, delegate:'CPU'},
      runningMode:'VIDEO', numFaces:1, outputFaceBlendshapes:true,
      minFaceDetectionConfidence:0.45, minFacePresenceConfidence:0.45, minTrackingConfidence:0.45
    });
    hand = await vision.HandLandmarker.createFromOptions(files,{
      baseOptions: {modelAssetBuffer:parts.hand, delegate:'CPU'},
      runningMode:'VIDEO', numHands:2, minHandDetectionConfidence:0.30,
      minHandPresenceConfidence:0.42, minTrackingConfidence:0.45
    });
  } catch (error) {
    face?.close();
    throw error;
  } finally {
    for (const url of links) URL.revokeObjectURL(url);
  }
  return {
    detect(input, time) {
      const f = face.detectForVideo(input,time);
      const h = hand.detectForVideo(input,time);
      const scores = {};
      for (const {categoryName,score} of f.faceBlendshapes[0]?.categories || []) scores[categoryName]=score;
      return {face:f.faceLandmarks[0] || null, scores, hands:h.landmarks, world:h.worldLandmarks,
              width:input.videoWidth || input.width, height:input.videoHeight || input.height};
    },
    close() {face.close(); hand.close();}
  };
}

function runLandmarkWorker() {
  let model;
  self.onmessage = async ({data})=>{
    try {
      if(data.parts) {
        model=await loadLandmarks(data.parts);
        self.postMessage({ready:true});
      } else {
        const frame=model.detect(data.bitmap,data.time);
        self.postMessage({frame});
      }
    } catch (err) { self.postMessage({error:err?.message||String(err)}); }
    finally { data.bitmap?.close(); }
  };
}

async function readPackedFile(id) {
  const b64=document.getElementById('data-'+id).textContent.trim();
  let bytes;
  if (typeof Uint8Array.fromBase64==='function') bytes=Uint8Array.fromBase64(b64);
  else {
    const bin=atob(b64);bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  }
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

class VisionEngine {
  constructor(){
    this.active=true;
    this.lastT=0;
  }
  async start() {
    const names=['vision','loader','wasm','face','hand'];
    const parts=Object.fromEntries(await Promise.all(names.map(async k=>[k,await readPackedFile(k)])));
    if(!this.active)return;
    if(typeof Worker!=='undefined' && typeof OffscreenCanvas!=='undefined' && typeof createImageBitmap==='function') {
      const source=loadLandmarks.toString()+'\n('+runLandmarkWorker.toString()+')();';
      const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      try {
        this.worker=new Worker(url);
        this.worker.onmessage=({data})=> {
          if(data.error) this.fail?.(new Error(data.error));
          else this.done?.(data);
        };
        this.worker.onerror=(event)=>this.fail?.(new Error(event.message||'The tracking worker stopped.'));
        await this.send({parts},[],40000);
        return;
      } catch(error) {
        this.worker?.terminate();
        this.worker=null;
        if(!this.active) throw error;
        console.warn('Using the main thread for tracking.',error);
      } finally {URL.revokeObjectURL(url);}
    }
    const tracker=await loadLandmarks(parts);
    if(!this.active) tracker.close();
    else this.direct=tracker;
  }
  send(message,transfer,timeout) {
    return new Promise((resolve,reject)=>{
      const clear=()=>{clearTimeout(timer);this.done=this.fail=null;};
      const timer=setTimeout(()=>this.fail?.(new Error('Tracking timed out.')),timeout);
      this.done=value=>{clear();resolve(value);};
      this.fail=reason=>{clear();reject(reason);};
      try {this.worker.postMessage(message,transfer);}
      catch(e){message.bitmap?.close();this.fail(e);}
    });
  }
  async detect(source) {
    const time=this.lastT=Math.max(this.lastT+1,Math.round(performance.now()));
    if(this.direct) return this.direct.detect(source,time);
    const bitmap=await createImageBitmap(source);
    if(!this.active) {bitmap.close();return null;}
    return (await this.send({bitmap,time},[bitmap],10000)).frame;
  }
  close() {
    this.active=false;
    this.fail?.(new Error('Tracker stopped.'));
    this.worker?.terminate();
    this.direct?.close();
    this.direct=this.worker=null;
  }
}

