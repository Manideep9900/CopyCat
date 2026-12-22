'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {gunzipSync}=require('node:zlib');
const {build}=require('../build.cjs');
const {catalog}=require('../src/gestures.js');
const page=build(),root=path.join(__dirname,'..');
const file=rel=>fs.readFileSync(path.join(root,rel));
test('App markup and embedded scripts are complete',()=>{
  assert.equal(/@@[a-z]+@@/.test(page),false);
  const ids=[...page.matchAll(/\bid="([\w-]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  const listed=[...page.matchAll(/\$\('([\w-]+)'\)/g)].map(m=>m[1]);
  for(const id of listed)assert.ok(ids.includes(id),'No such element '+id);
  for(const [,fragment] of page.matchAll(/<use href="#([^"]+)"/g))assert.ok(ids.includes(fragment));
  for(const [,body] of page.matchAll(/<script>([^]*?)<\/script>/g))assert.doesNotThrow(()=>new Function(body));
});
test('All photo sheets are local WebP files with a matching animation',()=>{
  const sheets=new Set();
  for(const [,name,b64] of page.matchAll(/id="sheet-([\w]+)" alt="" src="data:image\/webp;base64,([^"]+)"/g)){
    const image=Buffer.from(b64,'base64');
    assert.equal(image.subarray(8,12).toString(),'WEBP');
    assert.equal(image.equals(file('assets/'+name+'.webp')),true);
    sheets.add(name);
  }
  for(const item of catalog){
    const alternatives=item.sheet==='cats'?['mid','alternate']:[item.sheet+'2'];
    for(const k of [item.sheet,...alternatives])assert.ok(sheets.has(k),'Missing sheet '+k);
  }
  assert.equal(sheets.size,11);
});
test('Every bundled tracker component unpacks byte-for-byte',()=>{
  const parts={vision:'vision_bundle.mjs',loader:'wasm/vision_wasm_internal.js',
    wasm:'wasm/vision_wasm_internal.wasm',face:'face_landmarker.task',hand:'hand_landmarker.task'};
  for(const [id,key] of Object.entries(parts)){
    const b64=page.split('id="data-'+id+'">')[1].split('</script>')[0];
    const data=gunzipSync(Buffer.from(b64,'base64'));
    assert.ok(data.equals(file('vendor/'+key)),key+' mismatch');
  }
});
test('No network dependency or microphone',()=>{
  assert.match(page,/connect-src blob:/);
  assert.doesNotMatch(page,/(?:src|href)="https?:/i);
  assert.doesNotMatch(page,/url\(["']?https?:/i);
  assert.doesNotMatch(page,/audio:\s*true/);
  assert.match(page,/getUserMedia\(\{video,audio:false\}\)/);
  assert.doesNotMatch(page,/codex-clipboard|[A-Z]:[\\/]+Users[\\/]/);
});
