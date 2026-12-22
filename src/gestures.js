/* Input points and the camera preview share the same orientation.
   Distances are measured in pixels or metric hand space, never in stretched UV. */
const CopycatGestures=(()=>{
  const catalog=[
    ['neutral','Curious','cats',0,'face','Look at the camera and relax your face.'],
    ['shush','Shhh','cats',1,'hands','Hold one index finger vertically against your lips.'],
    ['tongue','Tongue out','cats',2,'face','Open your mouth wide, with or without your tongue out.'],
    ['call','Call me','cats',3,'hands','Extend your thumb and pinky. Curl the three middle fingers.'],
    ['peace','Peace','paws',0,'hands','Make a V with your index and middle fingers.'],
    ['smile','Big smile','faces',0,'face','Give the camera a big grin.'],
    ['wink','Wink','faces',1,'face','Close one eye and keep the other open.'],
    ['up','Thumbs up','paws',1,'hands','Make a fist with your thumb pointing up.'],
    ['palm','High five','paws',2,'hands','Show one open palm to the camera.'],
    ['sleep','Sleepy','faces',2,'face','Close both eyes for half a second.'],
    ['pucker','Kiss','faces',3,'face','Purse your lips and hold for a moment.'],
    ['rock','Rock on','signs',0,'hands','Raise your index finger and pinky together.'],
    ['tilt','Head tilt','moods',2,'face','Tilt your head toward either shoulder.'],
    ['ok','Okay','signs',1,'hands','Touch thumb to index finger. Keep the other three up.'],
    ['shock','Surprise','moods',0,'face','Raise your eyebrows high and widen your eyes.'],
    ['both','Paws up','moods',3,'hands','Hold both open palms up at once.'],
    ['down','Thumbs down','signs',3,'hands','Make a fist with your thumb pointing down.'],
    ['frown','Frown','moods',1,'face','Pull both corners of your mouth down.'],
    ['point','Point up','signs',2,'hands','Point one index finger up beside your face.'],
    ['fist','Fist bump','paws',3,'hands','Close your hand fully, with your thumb tucked in.']
  ].map(([id,name,sheet,tile,group,hint],index)=>({id,name,sheet,tile,group,hint,index}));
  const byId=Object.fromEntries(catalog.map(entry=>[entry.id,entry]));
  const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
  const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:(a.z||0)-(b.z||0)});
  const dot=(a,b)=>a.x*b.x+a.y*b.y+(a.z||0)*(b.z||0);
  const len=a=>Math.sqrt(dot(a,a));
  const dist=(a,b)=>len(sub(a,b));
  const scaled=(p,w,h)=>({x:p.x*w,y:p.y*h});
  const avg=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  function fromSegment(p,a,b) {
    const v=sub(b,a);
    const t=clamp(dot(sub(p,a),v)/(dot(v,v)||1));
    return Math.hypot(p.x-a.x-v.x*t,p.y-a.y-v.y*t);
  }
  function facePose(points,score,w,h) {
    if(!points || points.length<455) return null;
    const p=i=>scaled(points[i],w,h);
    const l=p(33),r=p(263),lips=avg(p(13),p(14));
    const width=Math.max(1,dist(p(234),p(454)));
    const mouth=Math.max(1,dist(p(61),p(291)));
    const roll=Math.atan2(r.y-l.y,r.x-l.x);
    const gap=dist(p(13),p(14));
    const s=k=>score?.[k]||0;
    const mean=k=>(s(k+'Left')+s(k+'Right'))/2;
    const brow=(s('browInnerUp')+mean('browOuterUp'))*.5;
    const open=s('jawOpen'),smile=mean('mouthSmile');
    const a=s('eyeBlinkLeft'), b=s('eyeBlinkRight');
    const shut=Math.min(a,b)>.52 && (a+b)>1.27;
    const wink=Math.max(a,b)>.57 && Math.abs(a-b)>.35 && Math.min(a,b)<.43;
    const squint=mean('eyeSquint');
    const puckered=s('mouthPucker')>.61 || (s('mouthPucker')>.48 && s('mouthFunnel')>.32);
    const wide=gap/width>.115 || (gap/mouth>.31 && gap/width>.083) || open>.36;
    let id='neutral';
    if(wink) id='wink';
    else if(shut && smile<.61) id='sleep';
    else if(puckered && gap/width<.085 && smile<.4) id='pucker';
    else if(wide && smile<.62) id='tongue';
    else if(smile>.48 || (smile>.31 && squint>.53 && mouth/width>.39)) id='smile';
    else if(Math.abs(roll)>.32) id='tilt';
    else if((brow>.54 && s('browInnerUp')>.42) || (mean('eyeWide')>.37 && brow>.28)) id='shock';
    else if(mean('mouthFrown')>.25 || (mean('mouthFrown')>.14 && s('mouthShrugLower')>.3)) id='frown';
    // The wink photo has its closed eye on the viewer's right. MediaPipe's
    // subject-left blendshape lies on that side of the processed frame.
    const flip=id==='tilt' ? roll<0 : id==='wink' && b>a;
    return {id,roll,lips,mouth,width,flip,center:p(1),open,smile,blink:Math.min(a,b),wink:Math.max(a,b)};
  }
  function fingerStraight(p,start) {
    const a=sub(p[start+1],p[start]), b=sub(p[start+3],p[start+1]);
    const length=len(a)+dist(p[start+2],p[start+1])+dist(p[start+3],p[start+2]);
    const ratio=dist(p[start],p[start+3])/(length||1);
    const cosine=dot(a,b)/((len(a)*len(b))||1);
    return ratio>.84 && cosine>.28;
  }
  function handPose(points,world,face,w,h) {
    if(!points||points.length!==21)return null;
    const q=points.map(pt=>scaled(pt,w,h));
    const p=world?.length===21 ? world : points.map(pt=>({...scaled(pt,w,h),z:(pt.z||0)*w}));
    const unit=Math.max(dist(p[0],p[9]),dist(p[5],p[17]),1e-5);
    const span=Math.max(dist(q[0],q[9]),dist(q[5],q[17]),1);
    const far=(i,j)=>dist(p[i],p[j])/unit;
    const flat=(i,j)=>dist(q[i],q[j])/span;
    if(span < Math.min(w,h)*.032)return null;
    function extended(i) {
      const out=far(0,i+3)-far(0,i+1);
      const visible=flat(0,i+3)-flat(0,i+1);
      return (fingerStraight(p,i) && (out>.03 || visible>.10)) ||
             (fingerStraight(q,i) && visible>.18 && far(i,i+3)>.38);
    }
    const [index,middle,ring,pinky]=[5,9,13,17].map(extended);
    const straightThumb=fingerStraight(p,1)||fingerStraight(q,1);
    const thumb=straightThumb && (far(4,5)>.50 || flat(4,5)>.56)
       && (far(4,17)>1.04 || flat(4,17)>1.14);
    const thumbY=(q[2].y-q[4].y)/span;
    const raised=(q[5].y-q[8].y)/span;
    // Use the whole index finger, since the fingertip can be near the nose.
    if(face && raised>.29 && (index||fingerStraight(q,5)) && !middle && !ring) {
      const near=fromSegment(face.lips,q[8],q[5]) < Math.max(.14*face.width,.40*face.mouth);
      const aligned=q[8].y<face.lips.y+.085*face.width && q[8].y>face.lips.y-.5*face.width
        && q[5].y>face.lips.y-.03*face.width && Math.abs(q[8].x-q[5].x)<.85*(q[5].y-q[8].y);
      if(near&&aligned)return 'shush';
    }
    // A side-on shaka foreshortens the curled fingers. A fully stretched
    // pinky distinctly longer than all three is a useful second cue.
    const curledByReach = Math.max(far(5,8),far(9,12),far(13,16)) < .86*far(17,20) &&
        Math.max(flat(5,8),flat(9,12),flat(13,16)) < .89*flat(17,20);
    const spread = (flat(4,20)>1.16 || far(4,20)>1.18) && (far(4,9)>.65 || flat(4,9)>.73);
    if(pinky && ((!index && !middle && !ring && (thumb||spread)) ||
        (curledByReach && straightThumb && spread))) return 'call';
    if(middle && ring && pinky && (far(4,8)<.36 || flat(4,8)<.26) &&
       (!index || flat(4,8)<.19)) return 'ok';
    if(index && middle && ring && pinky) return 'palm';
    if(index && middle && !ring && !pinky) return 'peace';
    if(index && !middle && !ring && pinky) return 'rock';
    if(index && !middle && !ring && !pinky && raised>.28) return 'point';
    if(!index && !middle && !ring && !pinky) {
      const room=thumb && (Math.abs(thumbY)>.29 || Math.abs(q[4].y-q[9].y)>.68*span);
      if(room && q[4].y<q[9].y-.25*span) return 'up';
      if(room && q[4].y>q[9].y+.25*span) return 'down';
      if(!thumb || far(4,5)<.54) return 'fist';
    }
    return null;
  }
  function analyze({face,scores,hands=[],world=[],width:w,height:h}) {
    const pose=facePose(face,scores,w,h);
    const found=hands.map((q,i)=>handPose(q,world[i],pose,w,h)).filter(Boolean);
    const sign=found.filter(s=>s==='palm').length>1?'both':
      ['shush','call','ok','rock','peace','up','down','point','palm','fist'].find(id=>found.includes(id));
    return {id:sign||pose?.id||'neutral', flip:!sign && !!pose?.flip,
      roll:pose?.roll || 0, x:pose ? pose.center.x/w-.5 : 0, y:pose ? pose.center.y/h-.5 : 0,
      hasFace:!!pose,hands:hands.length,blink:pose?.blink||0,wink:pose?.wink||0,open:pose?.open||0};
  }

  // Require consecutive evidence. Keep a gesture during a short tracking gap
  // so a single missed frame cannot replace a sustained pose with the idle cat.
  class Stabilizer {
    constructor(){this.reset();}
    reset(){
      this.current={id:'neutral',flip:false};this.candidate='';this.since=0;
      this.count=0;this.seen=0;this.last=-Infinity;
    }
    update(raw,now) {
      if(now-this.last>1250) this.reset();
      this.last=now;
      const key=raw.id+(raw.flip?'R':'L');
      if(this.candidate!==key) {this.candidate=key;this.since=now;this.count=0;}
      this.count++;
      const same=this.current.id===raw.id && this.current.flip===!!raw.flip;
      if(same) this.seen=now;
      const hold=raw.id==='sleep'?410:raw.id==='wink'?145:raw.id==='neutral'?190:
          ['point','fist','frown','pucker'].includes(raw.id)?160:
          ['call','shush'].includes(raw.id)?36:72;
      const keepHand=byId[this.current.id].group==='hands' && byId[raw.id].group==='face' && now-this.seen<330;
      if(!same && !keepHand && this.count>=2 && now-this.since>=hold) {
        this.current={id:raw.id,flip:!!raw.flip};this.seen=now;
      }
      return {...raw,...this.current};
    }
  }
  return {catalog,byId,analyze,Stabilizer,clamp};
})();
if(typeof module!=='undefined' && module.exports)module.exports=CopycatGestures;

