
import React, {useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import AvatarStudio from './AvatarStudio.tsx';
const fields=[{id:'shirt',label:'Clothing',options:[{id:'blue',label:'Blue shirt'},{id:'peach',label:'Peach shirt'}]}];
const catalog={version:'fixture-v1',rendererVersion:'fixture-v1',fields,validate:r=>['blue','peach'].includes(r.shirt)?null:'Unknown clothing'};
let pendingRecord=null;
let requests=[];
window.fixture={requests,setMode:mode=>window.fixtureMode=mode};
window.fixtureMode='saved';
function App(){
 const [open,setOpen]=useState(false),[subject,setSubject]=useState('member-A');
 const [value,setValue]=useState(null),[notice,setNotice]=useState('');
 window.fixture.setValue=setValue;
 window.fixture.switchMember=()=>{setSubject('member-B');setValue(null);setOpen(false)};
 const services=useMemo(()=>({
  preview:async(recipe,signal)=>{ await new Promise(r=>setTimeout(r,recipe.shirt==='blue'?100:10));
   const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
   const ctx=canvas.getContext('2d');ctx.fillStyle=recipe.shirt==='blue'?'#4c8ce6':'#f8b99c';ctx.fillRect(0,0,256,256);
   return new Promise(resolve=>canvas.toBlob(resolve,'image/png'));},
  save:async request=>{requests.push({...request,subject});await new Promise(r=>setTimeout(r,30));
   if(window.fixtureMode==='throw')throw Error('transport unknown');
   if(window.fixtureMode==='conflict')return {kind:'conflict',latest:{recipe:{shirt:'blue'},revision:'r2',portraitAssetId:'fixture'}};
   if(window.fixtureMode==='rejected')return {kind:'rejected',message:'Fixture save rejected'};
   return {kind:'saved',avatar:{recipe:request.recipe,revision:'r3',portraitAssetId:'fixture'}};},
  status:async()=>({kind:'saved',avatar:{recipe:{shirt:'peach'},revision:'r3',portraitAssetId:'fixture'}})
 }),[subject]);
 return <><h1>Verification fixture — no production avatar assets or backend</h1>
  <button id="launcher" onClick={()=>setOpen(true)}>Edit my avatar</button>
  <button onClick={()=>{setSubject('member-B');setValue(null);setOpen(false)}}>Switch member</button>
  <p id="notice">{notice}</p>
  {open&&<AvatarStudio subjectKey={subject} catalog={catalog} value={value} initialRecipe={{shirt:'blue'}}
   services={services} pending={pendingRecord?.subjectKey===subject?pendingRecord:null}
   rememberPending={p=>{pendingRecord=p}} onSaved={a=>{setValue(a);setNotice('Saved for '+subject)}}
   onClose={()=>setOpen(false)}/>}</>;
}
createRoot(document.getElementById('root')).render(<App/>);