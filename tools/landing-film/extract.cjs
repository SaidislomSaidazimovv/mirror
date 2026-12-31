const {chromium}=require('playwright');const fs=require('fs');(async()=>{const b=await chromium.launch();const p=await b.newPage();p.on('console',m=>console.log(m.text()));await p.goto('http://localhost:4310/privacy');
const r=await p.evaluate(async()=>{
const {GLTFLoader}=await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');const {MeshoptDecoder}=await import('/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');const T=await import('/node_modules/three/build/three.module.js');
const l=new GLTFLoader();l.setMeshoptDecoder(MeshoptDecoder);l.setKTX2Loader({load:(u,ok)=>ok(new T.Texture())});
const g=await l.loadAsync('/avatars/facecap.glb');g.scene.updateMatrixWorld(true);
const {buildVisemeTrack,sampleVisemeTrack}=await import('/src/lib/pinyinToVisemes.ts');const {ARKIT_VISEME_WEIGHTS}=await import('/src/lib/arkitVisemeMap.ts');
const arr=a=>{const o=[];for(let i=0;i<a.count;i++)for(let k=0;k<a.itemSize;k++)o.push([a.getX(i),a.getY(i),a.getZ(i),a.itemSize>3?a.getW(i):0][k]);return o};
const meshes=[];g.scene.traverse(m=>{if(m.isMesh){const e=m.geometry;meshes.push({name:m.name,mat:m.material.name,matrix:m.matrixWorld.toArray(),pos:arr(e.attributes.position),uv:e.attributes.uv?arr(e.attributes.uv):null,idx:Array.from(e.index.array),dict:m.morphTargetDictionary,morph:(e.morphAttributes.position||[]).map(arr)})}});
return {meshes,weights:ARKIT_VISEME_WEIGHTS,track:buildVisemeTrack('下雨时节大家')}});
fs.writeFileSync(process.argv[2]+'/head.json',JSON.stringify(r));console.log(r.meshes.map(m=>[m.name,m.mat,m.pos.length/3,m.idx.length/3,m.morph.length].join(' ')).join('\n'),JSON.stringify(r.track));await b.close()})()
