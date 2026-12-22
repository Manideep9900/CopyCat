// No runtime packages or network required. Build with Node.js 18 or newer.
const fs=require('node:fs'), path=require('node:path');
const {gzipSync}=require('node:zlib');
const read=(file,enc='utf8')=>fs.readFileSync(path.join(__dirname,file),enc);
const b64=file=>read(file,'base64');
const resources={
  vision:'vendor/vision_bundle.mjs',
  loader:'vendor/wasm/vision_wasm_internal.js',
  wasm:'vendor/wasm/vision_wasm_internal.wasm',
  face:'vendor/face_landmarker.task',
  hand:'vendor/hand_landmarker.task'
};
const data=()=>Object.entries(resources).map(([key,file])=>
  '<script type="application/octet-stream" id="data-'+key+'">'+gzipSync(read(file,null),{level:6}).toString('base64')+'</script>'
).join('\n');
function scripts(...files){return '<script>\n'+files.map(f=>read('src/'+f+'.js')).join('\n')+'\n</script>';}
function build() {
  const styles=read('src/app.css').replace('@@font@@',()=>b64('assets/files/nunito-latin-wght-normal.woff2'));
  const art=['cats','faces','paws','signs','moods','mid','alternate','faces2','paws2','signs2','moods2'].map(name=>
    '<img id="sheet-'+name+'" alt="" src="data:image/webp;base64,'+b64('assets/'+name+'.webp')+'">').join('\n');
  const licenses=read('vendor/NOTICE.txt')+'\n'+read('vendor/Apache-2.0.txt')+'\n'+read('assets/LICENSE');
  return read('src/index.html')
    .replace('@@style@@',()=>styles)
    .replace('@@art@@',()=>art)
    .replace('@@licences@@',()=>licenses.replaceAll('&','&amp;').replaceAll('<','&lt;'))
    .replace('@@packed@@',data)
    .replace('@@app@@',()=>scripts('runtime','gestures','app'));
}
if(require.main===module) {
  const file=path.resolve(process.argv[2]||'Copycat.html');
  fs.writeFileSync(file,build());
  console.log('Created '+file+' ('+(fs.statSync(file).size/1048576).toFixed(1)+' MiB)');
}
module.exports={build,data,scripts};

