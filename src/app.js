(()=>{
'use strict';
const $=id=>document.getElementById(id);
const {catalog,byId,analyze,Stabilizer,clamp}=CopycatGestures;
const cat=$('cat'), ctx=cat.getContext('2d',{alpha:false});
const feed=$('feed'), tracking=$('tracking'), pen=tracking.getContext('2d');
const input=document.createElement('canvas'), pixels=input.getContext('2d',{alpha:false});
const stable=new Stabilizer();
const prefs=['mirror','points','motion','animate'];
const buttons=new Map(), spriteSheets={};
const live={stream:null,engine:null,phase:'off',mode:'camera',url:'',passes:0,token:0,frame:null,lastFrame:-1,
  pose:{id:'neutral',flip:false,hasFace:false,hands:0,x:0,y:0,roll:0}, pending:false};
let pose=byId.neutral,preview=null,previewEnd=0,tipTimer,toastTimer;
let originTime=0,flip=false,pop=null,group='all',autoIndex=0;
let configDevice='',activeDevice='',drawingHandle=0,drawingOwner=window;
let session=null, photoTimer=0, photoSeconds=0, recordingPending=false;
let artLoaded=false, dirty=true, lastDraw=-500;
let shownSheet='';
const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
const defaultHint='Make a face or show a hand sign.';
const startLabel=$('startBtn').querySelector('span');
const normalTip='Pick a cat to preview its reaction.';
const hasRecorder=typeof MediaRecorder!=='undefined' && typeof cat.captureStream==='function';
const motion={x:0,y:0,angle:0};
const pref=k=>$(k).checked;
const mirrored=()=>live.mode==='camera' && pref('mirror');
function media(){
  if(live.mode==='photo')return {src:$('still'),w:$('still').naturalWidth,h:$('still').naturalHeight};
  return {src:feed,w:feed.videoWidth,h:feed.videoHeight};
}
function toast(message,ms=3200){
  clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,ms);
}
function status(label,mode='off'){
  if($('status').textContent!==label)$('status').textContent=label;
  if($('status').dataset.mode!==mode)$('status').dataset.mode=mode;
}
function setTip(text=normalTip){$('tip').lastElementChild.textContent=text;}
function icon(btn,key){$(btn).querySelector('use').setAttribute('href','#'+key);}
function pressed(el,value){el.setAttribute('aria-pressed',String(!!value));}
function restoreSettings(){
  $('animate').checked=!still;
  $('motion').checked=!still;
  try{
    const values=JSON.parse(localStorage.getItem('copycat-v1')||'{}');
    for(const key of prefs)if(typeof values[key]==='boolean')$(key).checked=values[key];
  }catch{}
}
function syncSettings(){
  feed.classList.toggle('mirrored',mirrored());
  document.body.classList.toggle('still',!pref('animate'));
  pressed($('mirrorBtn'),pref('mirror'));pressed($('pointsBtn'),pref('points'));
  tracking.hidden=live.phase!=='live'||!pref('points');
  if(!tracking.hidden&&live.frame)drawHands(live.frame);
  if(!pref('motion')){motion.x=0;motion.y=0;motion.angle=0;}
  dirty=true;
}
function persistSettings(){
  try{localStorage.setItem('copycat-v1',JSON.stringify(Object.fromEntries(prefs.map(p=>[p,pref(p)]))));}catch{}
}
function changePref(key){
  if(key==='mirror'&&live.mode==='camera'){
    live.frame=null;pen.clearRect(0,0,tracking.width,tracking.height);
    stable.reset();live.pose=restingPose();autoSelect();
  }
  syncSettings();persistSettings();
}
for(const key of prefs)$(key).addEventListener('change',()=>changePref(key));
for(const key of ['mirror','points'])$(key+'Btn').onclick=()=>{$(key).checked=!pref(key);changePref(key);};
function openDialog(id){
  const dialog=$(id);dialog.showModal();dialog.scrollTop=0;
}
for(const dialog of document.querySelectorAll('dialog')){
  for(const button of dialog.querySelectorAll('.close'))button.onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
}
$('helpBtn').onclick=()=>openDialog('help');
$('settingsBtn').onclick=()=>{updateDevices();openDialog('settings');};
$('settings').addEventListener('close',()=>{
  const id=$('device').value;
  if(configDevice===id)return;
  configDevice=id;
  if(live.mode==='camera' && live.phase==='live' && id!==activeDevice) startCamera();
});
async function updateDevices(){
  if(!navigator.mediaDevices?.enumerateDevices)return;
  try{
    const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId);
    if(!devices.length)return;
    const list=$('device');
    list.replaceChildren(new Option('Default camera',''));
    devices.forEach((d,i)=>list.add(new Option(d.label||'Camera '+(i+1),d.deviceId)));
    list.value=devices.some(d=>d.deviceId===configDevice)?configDevice:'';
    $('cameraNote').textContent=devices.length>1?'Changing cameras restarts tracking.':'One camera available.';
  }catch{}
}

// Square source tiles use a small inset so neighboring art cannot bleed in.
function paint(target,entry,width,height,tx=0,ty=0,angle=0,zoom=1,flipped=false,sheet=entry.sheet) {
  const image=spriteSheets[sheet];
  if(!image)return;
  const halfX=image.naturalWidth/2,halfY=image.naturalHeight/2,edge=Math.min(halfX,halfY)-8;
  const left=halfX*(entry.tile%2)+4,top=halfY*Math.floor(entry.tile/2)+4;
  const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
  const size=Math.max((width+2*Math.abs(tx))*c+(height+2*Math.abs(ty))*s,
      (width+2*Math.abs(tx))*s+(height+2*Math.abs(ty))*c)*zoom+1;
  // Keep the lower hand sign visible on wider screens.
  const focus=entry.group==='hands' && entry.id!=='both' ? .20 : .025;
  const dy=-Math.max(0,Math.max(width,height)-height)*focus;
  target.save();target.translate(width/2+tx,height/2+ty);target.rotate(angle);
  if(flipped)target.scale(-1,1);
  target.imageSmoothingEnabled=true;target.imageSmoothingQuality='high';
  target.drawImage(image,left,top,edge,edge,-size/2,-size/2+dy,size,size);
  target.restore();
}
function mini(entry,size=224){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  canvas.setAttribute('aria-hidden','true');paint(canvas.getContext('2d'),entry,size,size);
  return canvas;
}
function prepareRail(){
  for(const entry of catalog){
    const button=document.createElement('button');
    button.className='thumb';button.type='button';button.title=entry.hint;
    button.dataset.id=entry.id;button.setAttribute('aria-label',entry.name+'. '+entry.hint);
    pressed(button,entry.id===pose.id);
    const art=document.createElement('span');art.className='tile';art.append(mini(entry));
    const label=document.createElement('span');label.textContent=entry.name;
    button.append(art,label);$('rail').append(button);buttons.set(entry.id,button);
    button.onclick=()=>selectPreview(entry);
    button.onmouseenter=()=>{clearTimeout(tipTimer);setTip(entry.hint);};
    button.onmouseleave=()=>{clearTimeout(tipTimer);tipTimer=setTimeout(resetTip,70);};
    button.onfocus=()=>setTip(entry.hint);button.onblur=resetTip;
  }
  for(const entry of catalog.slice(1,4)){
    const sample=document.createElement('div');sample.className='sample';
    sample.append(mini(entry),entry.name);$('samples').append(sample);
  }
  requestAnimationFrame(updatePager);
}
const row=$('rail');
function visibleEntries(){return catalog.filter(e=>group==='all'||group===e.group);}
function resetTip(){
  const help=live.mode==='photo'?'Choose Stop to try another photo or use the camera.':
    live.mode==='video'?'The video loops automatically. Use Pause to hold a pose.':'Hold a pose for a moment. Hand signs go first.';
  const shown=live.phase==='off'?'Pick another cat or use the arrow keys.':preview?.hint;
  setTip(preview?shown:live.phase==='live'?help:normalTip);
}
function updatePager(){
  $('back').disabled=row.scrollLeft<3;
  $('next').disabled=row.scrollWidth-row.clientWidth-row.scrollLeft<3;
}
function pageRail(dir){
  const first=row.querySelector('button:not([hidden])');
  if(!first)return;
  const step=first.getBoundingClientRect().width+parseFloat(getComputedStyle(row).columnGap);
  const n=Math.max(1,Math.round(row.clientWidth/step));
  row.scrollBy({left:dir*n*step,behavior:pref('animate')?'smooth':'instant'});
}
$('back').onclick=()=>pageRail(-1);$('next').onclick=()=>pageRail(1);
row.addEventListener('scroll',updatePager,{passive:true});
document.querySelectorAll('#filters button').forEach(button=>button.onclick=()=>{
  for(const b of $('filters').children)pressed(b,b===button);
  group=button.dataset.group;
  for(const [id,el] of buttons)el.hidden=group!=='all'&&byId[id].group!==group;
  $('total').textContent=visibleEntries().length;
  row.scrollLeft=0;requestAnimationFrame(updatePager);
});
function bringIntoView(entry){
  const el=buttons.get(entry.id);if(!el||el.hidden)return;
  const rect=el.getBoundingClientRect(),r=row.getBoundingClientRect();
  if(rect.left<r.left || rect.right>r.right)
    row.scrollBy({left:rect.left+rect.width/2-r.left-r.width/2,behavior:pref('animate')?'smooth':'instant'});
}
function display(entry,mirrored=false){
  if(pose!==entry||flip!==mirrored){
    pressed(buttons.get(pose.id),false);pressed(buttons.get(entry.id),true);
    pose=entry;flip=mirrored;
    $('poseName').textContent=entry.name;
    $('catview').classList.toggle('badge-right',['call','up','palm','rock','point'].includes(entry.id));
    cat.setAttribute('aria-label','Cat reaction, '+entry.name);
    originTime=performance.now();dirty=true;
    if(pop && !pop.closed)pop.document.title='Copycat · '+entry.name;
  }
  $('previewFlag').hidden=!preview||live.phase!=='live';
}
function selectPreview(entry) {
  if(!artLoaded)return;
  preview=entry;autoIndex=entry.index;
  previewEnd=live.phase==='live'?performance.now()+2100:Infinity;
  display(entry);originTime=performance.now();dirty=true;
  if(live.phase==='off') {
    $('invite').textContent=entry.name;
    $('hint').textContent=entry.hint;
  }
  resetTip();
}
function endPreview(){
  preview=null;previewEnd=0;autoSelect();resetTip();
  if(live.phase==='off'){$('invite').textContent='Your cat is ready!';$('hint').textContent=defaultHint;}
}
function autoSelect(){
  if(!preview && artLoaded)display(byId[live.pose.id]||byId.neutral,!!live.pose.flip);
}
function restingPose(){return {id:'neutral',flip:false,hasFace:false,hands:0,x:0,y:0,roll:0};}
function fitCanvas(){
  const r=$('catview').getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);
  if(!r.width||!r.height)return;
  const scale=Math.min(dpr,1152/Math.max(r.width,r.height));
  const w=Math.round(r.width*scale),h=Math.round(r.height*scale);
  if(cat.width!==w || cat.height!==h){cat.width=w;cat.height=h;dirty=true;}
}
// The four original cats have three individually drawn poses per action.
// At rest and in previews they loop. Live blinks follow the person on camera.
function animationFrame(seconds){
  if(!pref('animate'))return pose.sheet;
  const follows=live.phase==='live' && !preview && live.pose.hasFace;
  if(pose.sheet!=='cats'){
    let alternate;
    if(['smile','wink','sleep','up'].includes(pose.id)){
      // A toothy smile and pursed smile have separate mouth positions. The
      // wink, sleeping and sunglasses cats can stick their tongues out too.
      if(follows)alternate=pose.id==='smile'?live.pose.open<.13:live.pose.open>.155;
      else alternate=seconds%2.15>.76 && seconds%2.15<1.28;
    }else if(follows) alternate=live.pose.blink>.55;
    else {
      const beat=seconds%3.65;
      alternate=beat>1.02 && beat<1.20;
    }
    return pose.sheet+(alternate?'2':'');
  }
  if(pose.id==='tongue'){
    const t=seconds%(follows?1.04:.96);
    if(t<.46 || t>.89)return 'cats';
    if(t<.58 || t>.76)return 'mid';
    return 'alternate';
  }
  if(follows){
    const value=pose.id==='call'?live.pose.wink:live.pose.blink;
    return value>.61?'alternate':value>.42?'mid':'cats';
  }
  const period=pose.id==='neutral'?5.4:pose.id==='shush'?2.8:2.1;
  const phase=seconds%period;
  const at=pose.id==='neutral'?3.8:.88;
  const dt=phase-at;
  const shut=pose.id==='neutral'?.10:.29;
  if(dt<0||dt>shut+.14)return 'cats';
  return dt<.07 || dt>shut+.07?'mid':'alternate';
}
function scene(now){
  if(!artLoaded)return;
  const seconds=(now-originTime)/1000;
  const follow=pref('motion') && live.phase==='live' && !preview && live.pose.hasFace;
  const t=follow?live.pose:restingPose();
  const angle=pose.id==='tilt'?0:clamp(t.roll*.32,-.108,.108);
  const targetX=clamp(t.x*.16,-.047,.047),targetY=clamp(t.y*.12,-.03,.03);
  const smoothing=pref('animate')?.32:1;
  motion.x+=(targetX-motion.x)*smoothing;
  motion.y+=(targetY-motion.y)*smoothing;
  motion.angle+=(angle-motion.angle)*smoothing;
  if(!follow && Math.abs(motion.angle)+Math.abs(motion.x)+Math.abs(motion.y)<.00025)motion.x=motion.y=motion.angle=0;
  const bounce=pref('animate')&&seconds<.45?Math.sin(clamp(seconds/.45)*Math.PI)*.04:0;
  const sheet=animationFrame(seconds);
  if(!dirty && sheet===shownSheet && !follow && !motion.x && !motion.y && !motion.angle && seconds>.53)return;
  shownSheet=sheet;
  const drawTo=(out,w,h)=>paint(out,pose,w,h,motion.x*w,motion.y*h,motion.angle,1+bounce,flip,sheet);
  drawTo(ctx,cat.width,cat.height);
  if(pop&&!pop.closed) {
    const pc=pop.document.querySelector('canvas');
    if(pc)drawTo(pc.getContext('2d'),pc.width,pc.height);
  }
  dirty=false;
}
function schedule(){
  drawingOwner=(document.hidden && pop && !pop.closed)?pop:window;
  drawingHandle=drawingOwner.requestAnimationFrame(tick);
}
function resumeDraw(){
  if(!drawingOwner.closed)drawingOwner.cancelAnimationFrame(drawingHandle);
  dirty=true;schedule();
}
function tick(){
  const now=performance.now();
  if(preview && now>=previewEnd)endPreview();
  const fresh=live.mode==='photo'?live.passes<13:
    feed.readyState>=2&&(feed.currentTime!==live.lastFrame||live.passes<10);
  if(live.phase==='live'&&!live.pending&&fresh&&now-live.lastStart>=48)
    detectFrame(live.token);
  if(now-lastDraw>=32 || dirty){
    scene(now);lastDraw=now;
    if(session&&!session.stopping)drawCapture(session.canvas);
  }
  schedule();
}
function setFocus(value){
  document.body.classList.toggle('focused',value);
  icon('focusBtn',value?'shrink':'full');
  const label=value?'Restore split view':'Enlarge the cat';
  $('focusBtn').setAttribute('aria-label',label);$('focusBtn').title=label;
  requestAnimationFrame(()=>{fitCanvas();updatePager();});
}
$('focusBtn').onclick=()=>setFocus(!document.body.classList.contains('focused'));
$('popBtn').onclick=()=>{
  if(pop&&!pop.closed){pop.focus();return;}
  const popup=window.open('','_blank','popup,width=420,height=420,resizable=yes');
  if(!popup){setFocus(true);toast('Pop-up unavailable. Showing a larger cat here.');return;}
  pop=popup;
  const doc=popup.document;doc.title='Copycat · '+pose.name;
  doc.documentElement.lang='en';
  doc.body.style.cssText='margin:0;background:#25232c;display:grid;place-items:center;height:100vh;overflow:hidden';
  const pc=doc.createElement('canvas');pc.width=pc.height=780;pc.style.cssText='display:block;width:100vmin;height:100vmin';
  pc.setAttribute('aria-label','Live cat reaction');doc.body.append(pc);
  popup.addEventListener('pagehide',()=>{if(pop===popup){pop=null;resumeDraw();}});
  dirty=true;scene(performance.now());
};
document.addEventListener('visibilitychange',resumeDraw);
new ResizeObserver(()=>{fitCanvas();updatePager();}).observe($('stage'));

const bones=[[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[0,17]];
function drawHands({width,height,hands}) {
  if(tracking.width!==width||tracking.height!==height){tracking.width=width;tracking.height=height;}
  pen.clearRect(0,0,width,height);
  const line=Math.max(1.15,width/470);
  pen.lineJoin=pen.lineCap='round';pen.lineWidth=line;
  for(const hand of hands){
    pen.beginPath();
    for(const chain of bones)chain.forEach((index,j)=>{
      const p=hand[index];pen[j?'lineTo':'moveTo'](p.x*width,p.y*height);
    });
    pen.strokeStyle='#fff7dede';pen.stroke();
    for(const p of hand){
      pen.beginPath();pen.fillStyle='#fff4b8';pen.strokeStyle='#47304372';
      pen.arc(p.x*width,p.y*height,line*1.7,0,Math.PI*2);pen.fill();pen.stroke();
    }
  }
}
async function detectFrame(token){
  live.pending=true;live.lastStart=performance.now();live.lastFrame=feed.currentTime;
  try{
    const mirror=mirrored();
    const source=media();
    const scale=Math.min(1,720/Math.max(source.w,source.h));
    const w=Math.round(source.w*scale),h=Math.round(source.h*scale);
    if(w<=0||h<=0)return;
    if(input.width!==w||input.height!==h){input.width=w;input.height=h;}
    // A second orientation often helps the detector on a cropped hand.
    if(live.mode==='photo' && live.passes===4 && !live.frame?.hands?.length)live.retryFlipped=true;
    const reverse=mirror || live.retryFlipped;
    pixels.setTransform(reverse?-1:1,0,0,1,reverse?w:0,0);pixels.drawImage(source.src,0,0,w,h);
    const frame=await live.engine.detect(input);
    if(token!==live.token||!frame||mirror!==mirrored())return;
    live.passes++;
    live.frame=frame;
    const now=performance.now(),result=analyze(frame);
    if(live.retryFlipped){
      for(const points of frame.hands)for(const p of points)p.x=1-p.x;
      result.x=-result.x;result.roll=-result.roll;
      if(result.id==='wink'||result.id==='tilt')result.flip=!result.flip;
    }
    live.pose=stable.update(result,now);
    updateLiveStatus();
    if(pref('points'))drawHands(frame);
    autoSelect();dirty=true;
  } catch(error) {
    if(token===live.token)cameraError(error,'tracking');
  } finally {if(token===live.token)live.pending=false;}
}

function updateLiveStatus(){
  if(session||live.phase!=='live')return;
  const visible=live.pose.hasFace||live.pose.hands||byId[live.pose.id].group==='hands';
  const label=live.mode==='photo'?'Photo':live.mode==='video'?(feed.paused?'Paused':'Playing'):'Live';
  status(!visible&&live.passes>3?'No face':label,'live');
}
function showCamera(state){
  live.phase=state;
  const active=state==='live',loading=state==='loading';
  const photo=live.mode==='photo',video=live.mode==='video';
  $('sourceLabel').textContent=photo?'Your photo':video?'Your video':'Your camera';
  icon('camHeader',photo?'landscape':'video');
  $('openBtn').hidden=active||loading;
  $('playBtn').hidden=!active||!video;
  $('camview').classList.toggle('local',photo||video);
  $('still').hidden=!active||!photo;
  feed.hidden=!active||photo;$('liveControls').hidden=!active;$('waiting').hidden=active;
  $('mirrorBtn').hidden=!active||photo||video;tracking.hidden=!active||!pref('points');
  const stopText=live.mode==='camera'?'Stop camera':'Close file';
  $('stopBtn').title=stopText;$('stopBtn').setAttribute('aria-label',stopText);
  if(video)syncPlayback();
  $('waiting').classList.toggle('error',state==='error');
  $('recordBtn').hidden=!hasRecorder;
  $('invite').textContent=loading?'Starting camera…':'Your cat is ready!';
  $('hint').textContent=loading?'Getting the camera and tracker ready.':defaultHint;
  startLabel.textContent=loading?'Cancel':state==='error'?'Try again':'Start camera';
  icon('startBtn',loading?'cross':'video');
  if(active)updateLiveStatus();else if(loading)status('Starting','loading');else status('Off');
  resetTip();
}
function stopCamera(){
  live.token++;
  if(session)finishClip();
  cancelPhoto();
  live.stream?.getTracks().forEach(t=>t.stop());
  live.stream=null;feed.pause();feed.srcObject=null;
  if(live.url){
    feed.removeAttribute('src');feed.load();$('still').removeAttribute('src');
    URL.revokeObjectURL(live.url);live.url='';
  }
  feed.loop=false;live.mode='camera';live.passes=0;live.retryFlipped=false;
  live.engine?.close();live.engine=null;live.frame=null;
  pen.clearRect(0,0,tracking.width,tracking.height);
  pixels.clearRect(0,0,input.width,input.height);
  live.pose=restingPose();live.pending=false;stable.reset();activeDevice='';
  showCamera('off');endPreview();dirty=true;
}
function cameraError(error,stage){
  console.error('Copycat',stage,error?.name,error?.message);
  stopCamera();showCamera('error');
  let heading='Camera unavailable',hint='Open Copycat directly in Chrome or Edge and try again.';
  if(stage==='file'){
    heading='Couldn’t open that file';hint='Try a JPG, PNG, MP4 or WebM using Open file.';
    startLabel.textContent='Start camera';
  }else if(stage==='tracking'){heading='Tracker unavailable';hint='Try an updated Chrome or Edge browser with hardware acceleration enabled.';}
  else if(['NotAllowedError','PermissionDeniedError','SecurityError'].includes(error.name)){
    heading='Camera access is off';hint='Allow camera access in your browser’s site settings, then try again.';
  }else if(error.name==='NotFoundError'||error.name==='DevicesNotFoundError'){
    heading='No camera found';hint='Connect a webcam or pick another camera in Settings.';
  }else if(error.name==='NotReadableError'||error.name==='AbortError'){
    heading='Camera is busy';hint='Close other apps using the camera and try again.';
  }else if(stage==='ended'){heading='Camera disconnected';hint='Reconnect your camera, then try again.';}
  $('invite').textContent=heading;$('hint').textContent=hint;
}
async function startCamera(){
  stopCamera();showCamera('loading');
  const token=live.token;
  let stage='camera';
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera API unavailable');
    const video={width:{ideal:960},height:{ideal:640},frameRate:{ideal:30,max:30}};
    if(configDevice)video.deviceId={exact:configDevice};else video.facingMode={ideal:'user'};
    let stream;
    try{stream=await navigator.mediaDevices.getUserMedia({video,audio:false});}
    catch(error){
      if(token!==live.token)return;
      if(error.name!=='OverconstrainedError')throw error;
      configDevice='';stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
    }
    if(token!==live.token){stream.getTracks().forEach(t=>t.stop());return;}
    live.stream=stream;
    const track=stream.getVideoTracks()[0];activeDevice=track.getSettings?.().deviceId||'';
    track.addEventListener('ended',()=>{if(token===live.token)cameraError(new Error('Camera ended'),'ended');},{once:true});
    feed.srcObject=stream;await feed.play();
    if(token!==live.token)return;
    updateDevices();
    stage='tracking';await beginTracking(token);
  } catch(error){if(token===live.token)cameraError(error,stage);}
}
$('startBtn').onclick=()=>live.phase==='loading'?stopCamera():startCamera();
$('stopBtn').onclick=stopCamera;
async function beginTracking(token){
  $('invite').textContent='Waking up your cat…';$('hint').textContent='Loading face and hand tracking on this device.';
  const model=new VisionEngine();live.engine=model;
  await model.start();
  if(token!==live.token)return;
  live.lastStart=-1000;live.lastFrame=-1;live.passes=0;
  showCamera('live');endPreview();syncSettings();
}
function syncPlayback(){
  const label=feed.paused?'Play video':'Pause video';
  $('playBtn').title=label;$('playBtn').setAttribute('aria-label',label);
  icon('playBtn',feed.paused?'play':'pause');
  updateLiveStatus();
}
$('playBtn').onclick=async()=>{
  if(live.mode!=='video')return;
  try{
    if(feed.paused)await feed.play();
    else {feed.pause();live.passes=0;}
    syncPlayback();
  }catch{toast('This video cannot play. Try another file.');}
};
async function openFile(file){
  if(!file||!artLoaded)return;
  const isPhoto=/^image\/(jpeg|png|webp|avif)$/i.test(file.type);
  if(!isPhoto&&!/^video\/(mp4|webm|quicktime)$/i.test(file.type)){
    toast('Choose a JPG, PNG, WebP, AVIF, MP4, MOV or WebM file.');return;
  }
  stopCamera();live.mode=isPhoto?'photo':'video';
  const token=live.token;let stage='file';
  showCamera('loading');$('invite').textContent='Opening file…';$('hint').textContent='This file stays on your device.';
  try{
    live.url=URL.createObjectURL(file);
    if(isPhoto){
      const still=$('still');still.src=live.url;
      await still.decode();
      if(!still.naturalWidth)throw new Error('Empty photo');
    }else{
      feed.loop=true;feed.muted=true;feed.src=live.url;
      await feed.play();
      if(!feed.videoWidth)throw new Error('No video track');
    }
    if(token!==live.token)return;
    stage='tracking';await beginTracking(token);
  }catch(error){if(token===live.token)cameraError(error,stage);}
}
$('openBtn').onclick=()=>$('file').click();
$('file').onchange=event=>{
  const file=event.target.files[0];event.target.value='';openFile(file);
};
const dropzone=$('camview');
dropzone.addEventListener('dragover',event=>{
  if(!event.dataTransfer.types.includes('Files'))return;
  event.preventDefault();dropzone.classList.add('drop');
});
dropzone.addEventListener('dragleave',()=>dropzone.classList.remove('drop'));
dropzone.addEventListener('drop',event=>{
  event.preventDefault();dropzone.classList.remove('drop');
  openFile(event.dataTransfer.files[0]);
});

// Explicit saves only. No video frame or audio is sent to a server.
function makeCapture(){
  const canvas=document.createElement('canvas'),{w,h}=media();
  // Keep fingers near the edge in the saved frame. Even dimensions support
  // video encoders that use 4:2:0 chroma subsampling.
  canvas.height=640;
  canvas.width=640+2*Math.round(320*clamp(w/(h||1),.55,2));
  return canvas;
}
function drawCapture(canvas){
  const out=canvas.getContext('2d',{alpha:false});
  const h=canvas.height,cw=canvas.width-h;
  out.fillStyle='#211e28';out.fillRect(0,0,canvas.width,h);
  out.save();out.beginPath();out.rect(0,0,h,h);out.clip();
  paint(out,pose,h,h,motion.x*h,motion.y*h,motion.angle,1,flip,animationFrame((performance.now()-originTime)/1000));out.restore();
  const source=media();
  if(!source.w||!source.h||(live.mode!=='photo'&&feed.readyState<2))return;
  const ratio=Math.min(cw/source.w,h/source.h);
  const w=source.w*ratio,hh=source.h*ratio;
  out.save();out.beginPath();out.rect(h,0,cw,h);out.clip();out.translate(h+cw/2,h/2);
  if(mirrored())out.scale(-1,1);
  out.drawImage(source.src,-w/2,-hh/2,w,hh);
  if(mirrored())out.scale(-1,1);
  if(pref('points')&&live.frame)out.drawImage(tracking,-w/2,-hh/2,w,hh);
  out.restore();
  out.fillStyle='#fff';out.fillRect(h-2,0,4,h);
}
function download(blob,extension){
  if(!blob||!blob.size){toast('Nothing was saved. Try again.');return;}
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  const stamp=new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  a.href=url;a.download='Copycat-'+stamp+'.'+extension;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  toast('Saved to your downloads.');
}
function cancelPhoto(){
  if(photoTimer)clearInterval(photoTimer);
  photoTimer=0;photoSeconds=0;$('photoBtn').disabled=false;
}
$('photoBtn').onclick=()=>{
  if(live.phase!=='live'||photoTimer)return;
  if(live.mode!=='camera'){
    const shot=makeCapture();drawCapture(shot);shot.toBlob(blob=>download(blob,'png'),'image/png');return;
  }
  $('photoBtn').disabled=true;photoSeconds=3;toast('Photo in 3…',1050);
  photoTimer=setInterval(()=>{
    if(--photoSeconds>0){toast('Photo in '+photoSeconds+'…',1050);return;}
    cancelPhoto();
    if(live.phase!=='live')return;
    const shot=makeCapture();drawCapture(shot);shot.toBlob(blob=>download(blob,'png'),'image/png');
  },1000);
};
function finishClip(discard=false){
  if(!session||session.stopping)return;
  const s=session;s.stopping=true;s.discard=discard;clearInterval(s.timer);recordingPending=true;
  if(s.writer.state!=='inactive')s.writer.stop();
  s.stream.getTracks().forEach(t=>t.stop());
  session=null;
  $('recordBtn').classList.remove('busy');$('clock').hidden=true;
  $('recordBtn').setAttribute('aria-label','Record silent clip');$('recordBtn').title='Record silent clip';
  updateLiveStatus();
}
function startClip(){
  if(live.phase!=='live'||!hasRecorder||recordingPending)return;
  const canvas=makeCapture();drawCapture(canvas);
  let stream;
  try {
    const type=['video/webm;codecs=vp8','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
    stream=canvas.captureStream(24);
    const writer=new MediaRecorder(stream,type?{mimeType:type,videoBitsPerSecond:4500000}:{});
    const chunks=[];
    const s={writer,stream,canvas,started:performance.now(),timer:0,stopping:false,discard:false};
    writer.ondataavailable=event=>{if(event.data.size>0)chunks.push(event.data);};
    writer.onerror=()=>{if(session===s)finishClip(true);toast('This browser could not record a clip.');recordingPending=false;};
    writer.onstop=()=>{
      if(session===s)finishClip();recordingPending=false;
      if(!s.discard)download(new Blob(chunks,{type:writer.mimeType}),writer.mimeType.includes('mp4')?'mp4':'webm');
    };
    writer.start(500);session=s;
    status('Recording','recording');
    $('recordBtn').classList.add('busy');$('clock').hidden=false;$('clock').textContent='0:00';
    $('recordBtn').setAttribute('aria-label','Stop and save clip');$('recordBtn').title='Stop and save clip';
    s.timer=setInterval(()=>{
      const elapsed=Math.floor((performance.now()-s.started)/1000);
      $('clock').textContent='0:'+String(elapsed).padStart(2,'0');
      if(elapsed>=30)finishClip();
    },200);
  } catch(e) {
    stream?.getTracks().forEach(t=>t.stop());
    toast('This browser could not record a clip.');
  }
}
$('recordBtn').onclick=()=>session?finishClip():startClip();
document.addEventListener('keydown',event=>{
  if(event.altKey||event.ctrlKey||event.metaKey||document.querySelector('dialog[open]'))return;
  if(event.key==='Escape'){
    if(preview)endPreview();
    else if(document.body.classList.contains('focused'))setFocus(false);
    else if(live.phase==='live'||live.phase==='loading')stopCamera();
    return;
  }
  if(!['ArrowLeft','ArrowRight'].includes(event.key)||!artLoaded)return;
  event.preventDefault();
  const entries=visibleEntries(),dir=event.key==='ArrowRight'?1:-1;
  const i=entries.findIndex(e=>e.index===(preview?autoIndex:pose.index));
  const item=entries[i===-1?(dir===1?0:entries.length-1):(i+dir+entries.length)%entries.length];
  selectPreview(item);bringIntoView(item);
});
window.addEventListener('pagehide',()=>{
  finishClip(true);stopCamera();
  if(pop&&!pop.closed)pop.close();
});
restoreSettings();syncSettings();
function ready(){
  prepareRail();fitCanvas();artLoaded=true;originTime=performance.now() - 540;
  autoSelect();scene(performance.now());schedule();$('startBtn').disabled=false;$('openBtn').disabled=false;
}
const pending=[];
for (const sheet of document.querySelectorAll('img[id^="sheet-"]')) {
  spriteSheets[sheet.id.slice(6)]=sheet;
  if(!sheet.complete || !sheet.naturalWidth)pending.push(sheet.decode());
}
if(!pending.length)ready();
else Promise.all(pending).then(ready).catch(error=>{
  console.error(error);toast('The cat images could not load. Reopen the original file.',15000);
});
})();
