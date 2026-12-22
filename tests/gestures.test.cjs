'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {analyze,Stabilizer,catalog,byId}=require('../src/gestures.js');
const width=960, height=640;
const xy=(x,y,z=0)=>({x:x/width,y:y/height,z:z/width});
function head(scores={},roll=0,gap=1){
  const face=Array.from({length:478},()=>xy(480,300));
  const at=(id,x,y)=>face[id]=xy(480+x*Math.cos(roll)-y*Math.sin(roll),300+x*Math.sin(roll)+y*Math.cos(roll));
  at(1,0,0);at(33,-60,-60);at(263,60,-60);
  at(61,-38,52);at(291,38,52);at(13,0,52-gap/2);at(14,0,52+gap/2);
  at(234,-100,-10);at(454,100,-10);
  return {width,height,face,scores,hands:[]};
}
function hand(sign,options={}){
  const x=options.x??240,y=options.y??435,scale=options.scale??1,mirror=options.mirror?-1:1;
  const theta=(options.angle||0)+(sign==='down'?Math.PI:0);
  const p=[[0,0],[-25,-22],[-49,-38],[-52,-65],[-20,-76]];
  const base=[[-28,-85],[-4,-90],[20,-84],[43,-68]];
  const fingers={
    palm:[0,1,2,3],peace:[0,1],rock:[0,3],call:[3],point:[0],ok:[1,2,3],up:[],down:[],fist:[]
  };
  base.forEach(([bx,by],i)=>{
    p.push([bx,by]);
    if(fingers[sign].includes(i)){
      const length=[79,87,78,67][i];
      const spread=sign==='call'?1:[-.07,0,.09,.24][i];
      for(const k of [.43,.74,1])p.push([bx+spread*length*k,by-length*k*(sign==='call'?.15:1)]);
    }else p.push([bx,by-28,-10],[bx+2,by-13,-24],[bx+3,by+12,-18]);
  });
  if(sign==='call'||sign==='palm')p.splice(1,4,[-30,-19],[-49,-39],[-72,-61],[-95,-86]);
  if(sign==='up'||sign==='down')p.splice(1,4,[-30,-15],[-54,-48],[-62,-93],[-65,-137]);
  if(sign==='ok'){
    p.splice(1,4,[-28,-15],[-56,-41],[-67,-70],[-75,-104]);
    p.splice(6,3,[-40,-114],[-61,-121],[-75,-104]);
  }
  return p.map(([u,v,z=0])=>xy(x+scale*mirror*(Math.cos(theta)*u-Math.sin(theta)*v),y+scale*(Math.sin(theta)*u+Math.cos(theta)*v),scale*z));
}
function fromHands(hands,face=head()){
  const world=hands.map(ps=>ps.map(p=>({x:p.x*width/1000,y:p.y*height/1000,z:p.z*width/1000})));
  return {...face,hands,world};
}
const get=frame=>analyze(frame).id;

test('Every reaction has a unique sheet location and a visible name',()=>{
  assert.equal(catalog.length,20);
  assert.equal(Object.keys(byId).length,20);
  assert.equal(new Set(catalog.map(e=>e.sheet+e.tile)).size,catalog.length);
  assert.ok(catalog.every(e=>e.name&&e.hint&&e.tile>=0&&e.tile<=3));
});
const faces={
  neutral:head(),tongue:head({},0,38),smile:head({mouthSmileLeft:.77,mouthSmileRight:.79}),
  wink:head({eyeBlinkLeft:.91,eyeBlinkRight:.08}),
  sleep:head({eyeBlinkLeft:.79,eyeBlinkRight:.90}),pucker:head({mouthPucker:.78}),
  shock:head({browInnerUp:.74,browOuterUpLeft:.7,browOuterUpRight:.67}),
  frown:head({mouthFrownLeft:.42,mouthFrownRight:.35}),tilt:head({},.46)
};
for(const [name,input] of Object.entries(faces))test('Face · '+name,()=>assert.equal(get(input),name));
test('Wink and tilt direction follow both sides',()=>{
  assert.notEqual(analyze(faces.wink).flip,analyze(head({eyeBlinkLeft:.02,eyeBlinkRight:.82})).flip);
  assert.notEqual(analyze(faces.tilt).flip,analyze(head({},-.4)).flip);
});
test('A normal talking gap stays neutral',()=>assert.equal(get(head({jawOpen:.18},.05,12)),'neutral'));
test('No landmarks restores the neutral portrait',()=>assert.equal(get({width,height}),'neutral'));
for(const name of ['call','peace','up','down','point','palm','rock','ok','fist']){
  test('Hand · '+name+' with both hands, three scales and three angles',()=>{
    for(const mirror of [false,true])for(const scale of [.49,.84,1.26])for(const angle of [-.32,0,.32]){
      const input=fromHands([hand(name,{mirror,scale,angle})],faces.smile);
      for(const f of [input,{...input,world:[]}]){
        assert.equal(get(f),name,JSON.stringify({name,mirror,scale,angle,got:get(f)}));
      }
    }
  });
}
test('Only a raised index finger near lips counts as a shush',()=>{
  for(const mirror of [false,true]){
    const x=480+(mirror?-32:32);
    const finger=hand('point',{x,y:485,mirror});
    assert.equal(get(fromHands([finger])),'shush');
    assert.equal(get(fromHands([finger],{width,height})),'point');
    assert.equal(get(fromHands([hand('point',{x:x+110,y:485,mirror})])),'point');
    assert.equal(get(fromHands([hand('palm',{x,y:485,mirror})])),'palm');
  }
});
test('Both palms together',()=>assert.equal(get(fromHands([hand('palm'),hand('palm',{mirror:true,x:710})])),'both'));
test('Two-frame hand gesture survives a short dropout',()=>{
 const gate=new Stabilizer();
 const frames=['call','call','neutral','call','call','neutral','neutral','neutral','neutral'];
 const expected=['neutral','call','call','call','call','call','call','neutral','neutral'];
 assert.deepEqual(frames.map((id,i)=>gate.update({id},1000+i*120).id),expected);
});
test('A blink does not become sleep, a sustained closure does',()=>{
  const gate=new Stabilizer();
  assert.equal(gate.update({id:'sleep'},120).id,'neutral');
  assert.equal(gate.update({id:'sleep'},220).id,'neutral');
  assert.equal(gate.update({id:'neutral'},310).id,'neutral');
  assert.equal(gate.update({id:'sleep'},400).id,'neutral');
  assert.equal(gate.update({id:'sleep'},820).id,'sleep');
  assert.equal(gate.update({id:'neutral'},3000).id,'neutral');
});
test('A single inconsistent prediction never takes over',()=>{
 const gate=new Stabilizer();
 assert.equal(gate.update({id:'shush'},0).id,'neutral');
 assert.equal(gate.update({id:'shush'},85).id,'shush');
 assert.equal(gate.update({id:'point'},135).id,'shush');
 assert.equal(gate.update({id:'shush'},215).id,'shush');
});
