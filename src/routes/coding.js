const express = require('express');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { availableLanguages, runCompiled } = require('./compiledCase');
const router = express.Router();
router.get('/languages', async (req, res) => {
  if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return res.sendStatus(403);
  res.set('Cache-Control','no-store').json({languages: await availableLanguages()});
});
const { seconds, bank } = require('./codingBank');
const directory = path.join(os.tmpdir(),'aptianimate-coding-v1');
const active = new Set();
function runCase(source,input) {
  return new Promise((resolve,reject)=>{
    const child = spawn(process.execPath,['--max-old-space-size=96','--wasm-max-mem-pages=2048',path.join(__dirname,'pythonCase.mjs')],{stdio:['pipe','pipe','ignore'],env:{},windowsHide:true});
    let buffer='',timeout=false;
    const timer=setTimeout(()=>{timeout=true;child.kill();},3000);
    child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify({source,input}));
    child.stdout.on('data',chunk=>{buffer+=chunk;if(buffer.length>65536)child.kill();});
    child.once('error',reject);
    child.once('close',()=>{clearTimeout(timer);if(timeout)return resolve({status:'Time limit',output:''});
      try{resolve(JSON.parse(buffer));}catch{reject(Error('Runner unavailable'));}});
  });
}
router.post('/:action',async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return res.sendStatus(403);
  const {token,id,source,language='python'}=req.body||{};
  if(!/^[a-f0-9-]{36}$/.test(token||''))return res.status(400).json({error:'Invalid attempt.'});
  const action=req.params.action;
  if(!['open','read','run','submit','finish'].includes(action))return res.sendStatus(404);
  fs.mkdirSync(directory,{recursive:true});
  const file=path.join(directory,token+'.json');
  const save=s=>{fs.writeFileSync(file+'.tmp',JSON.stringify(s),{mode:0o600});fs.renameSync(file+'.tmp',file);};
  const view=s=>({...s,seconds,problems:bank.map(({tests,...p})=>({...p,privateCount:tests.length}))});
  if(active.has(token))return res.status(409).json({error:'A submission is still grading. Retry shortly.'});
  let state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
  if(action==='open'&&!state){state={deadline:Date.now()+seconds*1000,best:{},finished:false};save(state);}
  if(!state)return res.status(404).json({error:'Coding attempt unavailable.'});
  if(['open','read'].includes(action))return res.json(view(state));
  if(action==='finish'){if(!state.finished){state.finished=true;state.ended=Math.min(state.deadline,Date.now());save(state);}return res.json(view(state));}
  if(state.finished||Date.now()>=state.deadline)return res.status(410).json({error:'This round has ended.'});
  const problem=bank.find(p=>p.id===id);
  if(!['python','java','cpp'].includes(language))return res.status(400).json({error:'Unsupported language.'});
  if(!problem||typeof source!=='string'||!source.trim()||source.length>12000)return res.status(400).json({error:'Enter a solution under 12,001 characters.'});
  if(active.size>=2)return res.status(429).json({error:'Grader busy. Please retry.'});
  active.add(token);
  try{
    const rows=[];let passed=0;
    for(const [input,expected] of action==='run'?problem.samples:problem.tests){
      const result=language==='python'?await runCase(source,input):await runCompiled(language,source,input);
      const ok=result.status==='Completed'&&result.output.trimEnd()===expected;
      if(ok)passed++;
      if(action==='run')rows.push({input,expected,actual:result.output,error:result.diagnostic,status:ok?'Passed':result.status==='Completed'?'Wrong answer':result.status});
    }
    if(action==='submit'){state.best[id]=Math.max(state.best[id]||0,passed);save(state);}
    res.json({...view(state),passed,rows});
  }catch{res.status(503).json({error:'Grader unavailable. Your previous marks are saved.'});}
  finally{active.delete(token);}
});
module.exports=router;
