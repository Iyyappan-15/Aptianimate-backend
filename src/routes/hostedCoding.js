const express = require('express');
const { createHash, randomUUID } = require('node:crypto');
const { bank, seconds } = require('./codingBank');
const technicalKeys = require('./codingTechnicalKeys.json');

const compiler = {python:'python-3.14', java:'openjdk-25', cpp:'g++-15'};
const publicProblems = bank.map(({tests,...p}) => ({...p,privateCount:tests.length}));
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const problemById = id => bank.find(p => p.id === id);
const failure = (status,message) => Object.assign(new Error(message),{status});
const ungraded = 'Grading was unavailable. Your previous marks are saved. Please retry.';
const router = express.Router();
const limit = require('express-rate-limit');
const perUser = limit({windowMs:60000,max:80,keyGenerator:req=>req.pilotUser,standardHeaders:true,legacyHeaders:false,message:{error:'Too many requests. Retry in a minute.'}});

async function db(path, body) {
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers={apikey:key,'Content-Type':'application/json'};
  if (!key.startsWith('sb_secret_')) headers.Authorization='Bearer '+key;
  const response=await fetch(process.env.SUPABASE_URL+'/rest/v1/'+path,{
    method:body?'POST':'GET',headers,body:body && JSON.stringify(body),signal:AbortSignal.timeout(12000)
  });
  if (!response.ok) throw failure(503,'Pilot database unavailable. Check the migration and backend settings.');
  return response.json();
}

async function authorize(req,res,next) {
  res.set('Cache-Control','no-store');
  try {
    const allowed=(process.env.CODING_PILOT_EMAILS||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
    if (!allowed.length || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.ONLINECOMPILER_API_KEY)
      throw failure(503,'Coding pilot setup is incomplete.');
    if (!req.headers.authorization?.startsWith('Bearer ')) throw failure(401,'Sign in with your invited account to start coding.');
    const response=await fetch(process.env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,Authorization:req.headers.authorization},signal:AbortSignal.timeout(10000)});
    if (!response.ok) throw failure(response.status>=500?503:401,response.status>=500?'Sign-in service unavailable.':'Sign in again to continue.');
    const user=await response.json();
    if (!user.email_confirmed_at || !allowed.includes(user.email?.toLowerCase())) throw failure(403,'This account has not been invited to the coding pilot.');
    req.pilotUser=user.id; next();
  } catch(e) {res.status(e.status||503).json({error:e.status?e.message:'Sign-in service unavailable.'});}
}
router.use(authorize,perUser);
router.get('/languages',(req,res)=>res.json({languages:Object.keys(compiler),hosted:true}));
router.get('/active',async(req,res)=>{
  try{
    const state=await db('rpc/coding_pilot_action',{actor:req.pilotUser,attempt:'00000000-0000-0000-0000-000000000000',operation:'resume',payload:{}});
    if(!state || state.empty) return res.json({active:false});
    const {token,best,ended,deadline,latest,pending}=state;
    const codingPoints=Object.values(best||{}).reduce((total,passed)=>total+2*passed,0);
    return res.json({active:true,token,best,ended,deadline,finished:ended!==null,seconds,problems:publicProblems,
      pending:pending?'Queued':null,latest:latest&&{action:latest.action,problem:latest.problem,passed:latest.passed,rows:latest.rows,error:latest.error},
      combined:{score:(state.mcq_score||0)+codingPoints,total:(state.mcq_total||0)+30}});
  }catch(e){res.status(e.status||503).json({error:e.status?e.message:'Unable to check active coding round.'});}
});

async function mcqMarks(sections) {
  if (!sections?.length) return {mcqScore:0,mcqTotal:0};
  if (!Array.isArray(sections)||sections.length!==2) throw failure(400,'Invalid mock sections.');
  let mcqScore=0,mcqTotal=0;
  for (const [i,id] of ['aptitude','technical'].entries()) {
    const section=sections[i], entries=section?.entries;
    if(section?.id!==id || !Array.isArray(entries)||!entries.length||entries.length>(i?10:60)||
      entries.some(e=>!e||!/^[-\w]{1,80}$/.test(String(e.id))||!['A','B','C','D',null].includes(e.answer))||
      new Set(entries.map(e=>String(e.id))).size!==entries.length) throw failure(400,'Invalid mock questions.');
    let keys=technicalKeys;
    if (id==='aptitude') {
      const query=new URLSearchParams({select:'id,correctanswer',company:'ilike.*Hexaware*',id:'in.('+entries.map(e=>e.id).join(',')+')'});
      keys=Object.fromEntries((await db('aptitude_questions?'+query)).map(q=>[q.id,q.correctanswer]));
    }
    for(const e of entries) {
      if(!Object.hasOwn(keys,e.id)) {
        console.warn(`[CODING PILOT] Skipping unknown ${id} mock question ID: ${e.id}`);
        continue;
      }
      if(keys[e.id]===e.answer) mcqScore++;
      mcqTotal++;
    }
  }
  return {mcqScore,mcqTotal};
}

async function provider(path,options={}) {
  return fetch('https://api.onlinecompiler.io/api/'+path,{...options,headers:{
    Authorization:process.env.ONLINECOMPILER_API_KEY,'Content-Type':'application/json',...options.headers
  },signal:AbortSignal.timeout(15000)});
}
function outcome(result,cases,hidden) {
  if (!result || !Array.isArray(result.tests) || result.total!==cases.length || result.tests.length!==cases.length ||
      ['internal_error','incomplete'].includes(result.verdict) || result.tests.some(t=>!t?.verdict||t.verdict==='internal_error')) return {error:ungraded};
  const passed=result.tests.filter(t=>t.verdict==='accepted').length;
  if(result.passed!==passed) return {error:ungraded};
  return {passed,rows:hidden?[]:result.tests.map((t,i)=>({expected:cases[i][1],actual:String(t.output||'').slice(0,4096),
    error:String(t.error||result.compile_error||'').slice(0,4096),status:t.verdict==='accepted'?'Passed':t.verdict.replaceAll('_',' ')}))};
}
async function advance(state,save) {
  const job=state.pending;
  if(!job) return state;
  const hidden=job.action==='submit';
  const problem=problemById(job.problem),cases=hidden?problem.tests:problem.samples;
  if(!job.provider) {
    const response=await provider('run-tests/',{method:'POST',headers:{'Idempotency-Key':job.job},body:JSON.stringify({
      compiler:compiler[job.language],code:job.source,async:true,time_limit:2,
      tests:cases.map(([input,expected_output])=>({input:input+'\n',expected_output,hidden}))
    })});
    if(!response.ok){
      if(response.status>=500)throw failure(503,'Grader temporarily unavailable. Retry to recover this submission.');
      return save('complete',{job:job.job,error:response.status===429?'Provider limit reached. Retry later.':ungraded,refund:true});
    }
    const data=await response.json();
    if(typeof data.submission!=='string'||!/^sub_[a-zA-Z0-9_-]+$/.test(data.submission))throw failure(503,ungraded);
    return save('dispatched',{job:job.job,provider:data.submission});
  }
  const response=await provider('submissions/'+encodeURIComponent(job.provider)+'/');
  if(response.status===404)return save('complete',{job:job.job,error:ungraded,refund:true});
  if(!response.ok)throw failure(503,'Unable to check grading yet. Your submission is saved.');
  const data=await response.json();
  if(data.status==='finished'){
    const res=outcome(data.result,cases,hidden);
    return save('complete',{job:job.job,...res,...(res.error?{refund:true}:{})});
  }
  if(data.status==='failed')return save('complete',{job:job.job,error:ungraded,refund:true});
  state.stage=data.status==='running'?'Grading':'Queued';
  return state;
}

router.post('/:action',async(req,res)=>{
  try {
    const {token,id,language,source,sections}=req.body||{}, action=req.params.action;
    if(!uuid.test(token)||!['open','read','finish','run','submit'].includes(action))throw failure(400,'Invalid coding request.');
    const save=async(operation,payload={})=>{
      const state=await db('rpc/coding_pilot_action',{actor:req.pilotUser,attempt:token,operation,payload});
      if(state.error)throw failure(409,state.error);
      return state;
    };
    let state;
    if(action==='run'||action==='submit'){
      if(!problemById(id)||!Object.hasOwn(compiler,language)||typeof source!=='string'||!source.trim()||source.length>12000)
        throw failure(400,'Choose a problem and enter a solution of up to 12,000 characters.');
      const key=createHash('sha256').update(JSON.stringify([action,id,language,source])).digest('hex');
      state=await save('reserve',{key,job:randomUUID(),problem:id,language,action,source});
    } else if(action==='open') state=await save('open',await mcqMarks(sections));
    else state=await save('read');
    state=await advance(state,save);
    if(action==='finish'&&!state.pending) state=await save('finish');
    const {best,ended,deadline,latest}=state;
    const codingPoints=Object.values(best).reduce((total,passed)=>total+2*passed,0);
    res.json({best,ended,deadline,finished:ended!==null,seconds,problems:publicProblems,
      pending:state.pending?(state.stage||'Queued'):null,latest:latest && {action:latest.action,problem:latest.problem,passed:latest.passed,rows:latest.rows,error:latest.error},
      combined:{score:state.mcq_score+codingPoints,total:state.mcq_total+30}});
  } catch(e) {res.status(e.status||503).json({error:e.status?e.message:'The grading service is temporarily unavailable. Retry to recover your submission.'});}
});
module.exports={router,outcome,advance};
