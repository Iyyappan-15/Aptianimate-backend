const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {PGlite}=require('@electric-sql/pglite');
const {advance,outcome}=require('./src/routes/hostedCoding');

test('pilot migration, private results, async recovery and daily allowance',async()=>{
 const db=new PGlite();
 const originalFetch=global.fetch;
 try{
 await db.exec('create role anon; create role authenticated; create role service_role;');
 await db.exec(fs.readFileSync(__dirname+'/coding-pilot.sql','utf8').replace(/^\uFEFF/,''));
 const token=randomUUID(),owner=randomUUID();
 const save=async(op,payload={},actor=owner)=>(await db.query(
   'select public.coding_pilot_action($1,$2,$3,$4) as state',[actor,token,op,JSON.stringify(payload)])).rows[0].state;
 const start=await save('open',{mcqScore:17,mcqTotal:70});
 assert.equal(start.mcq_score,17);
 assert.ok((await save('read',{},randomUUID())).error);
 const payload={action:'submit',problem:'unique',language:'java',source:'class Main {}',job:randomUUID(),key:'request'};
 let state=await save('reserve',payload);
 assert.equal((await save('reserve',{...payload,job:randomUUID()})).pending.job,payload.job);
 assert.ok((await save('finish')).error);
 global.fetch=async(url,opt)=>{
   if(opt.method==='POST'){
     const body=JSON.parse(opt.body);
     assert.equal(body.compiler,'openjdk-25');assert.equal(body.tests.length,5);
     assert.ok(body.tests.every(t=>t.hidden));assert.equal(opt.headers['Idempotency-Key'],payload.job);
     return Response.json({submission:'sub_example',status:'queued'},{status:202});
   }
   return Response.json({status:'finished',result:{passed:3,total:5,verdict:'wrong_answer',
     tests:Array.from({length:5},(_,i)=>({verdict:i<3?'accepted':'wrong_answer',output:'hidden content'}))}});
 };
 state=await advance(state,save);
 assert.equal(state.pending.provider,'sub_example');assert.equal(state.pending.source,undefined);
 await db.exec("update coding_pilot.attempts set deadline=1");
 state=await advance(await save('read'),save);
 assert.deepEqual(state.best,{unique:3});assert.deepEqual(state.latest.rows,[]);
 assert.equal((await save('reserve',payload)).pending,null);
 assert.ok((await save('reserve',{...payload,key:'late'})).error);
 assert.equal((await save('finish')).ended,1);
 assert.equal((await db.query('select used from coding_pilot.budget')).rows[0].used,5);
 await db.exec('update coding_pilot.attempts set ended=null, deadline=9999999999999; update coding_pilot.budget set used=998');
 assert.ok((await save('reserve',{...payload,key:'overquota'})).error);
 assert.equal((await db.query('select used from coding_pilot.budget')).rows[0].used,998);
 assert.ok(outcome({verdict:'internal_error'},[],true).error);
 assert.equal(outcome({total:1,passed:0,verdict:'wrong_answer',tests:[{verdict:'wrong_answer',output:'x'}]},[['abc','a']],false).rows[0].actual,'x');
 }finally{global.fetch=originalFetch;await db.close();}
});
test('pilot HTTP authentication, ten simultaneous users and combined scores',async()=>{
 const express=require('express'),{router}=require('./src/routes/hostedCoding');
 const db=new PGlite(),nativeFetch=global.fetch, users=Array.from({length:10},()=>randomUUID());
 const env={SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only',ONLINECOMPILER_API_KEY:'test-only',CODING_PILOT_EMAILS:users.map(id=>id+'@example.com').join(',')};
 const previous=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
 Object.assign(process.env,env);
 const app=express();app.use(express.json());app.use('/coding',router);
 const server=app.listen(0,'127.0.0.1');
 try{
 await db.exec('create role anon; create role authenticated; create role service_role;');
 await db.exec(fs.readFileSync(__dirname+'/coding-pilot.sql','utf8').replace(/^\uFEFF/,''));
 const jobs=new Map(),compilers=new Set();
 global.fetch=async(url,opts)=>{
   if(url.includes('/auth/v1/user')){
     const id=opts.headers.Authorization.split(' ')[1];
     return Response.json({id,email:id+'@example.com',email_confirmed_at:'2026-01-01'});
   }
   if(url.includes('/rpc/')){
     const {actor,attempt,operation,payload}=JSON.parse(opts.body);
     return Response.json((await db.query('select public.coding_pilot_action($1,$2,$3,$4) as state',[actor,attempt,operation,JSON.stringify(payload)])).rows[0].state);
   }
   if(url.includes('aptitude_questions?')) return Response.json([{id:'q1',correctanswer:'A'}]);
   if(url.includes('/run-tests/')){
     const req=JSON.parse(opts.body),id='sub_'+opts.headers['Idempotency-Key'];
     jobs.set(id,req.tests.length);compilers.add(req.compiler);return Response.json({submission:id},{status:202});
   }
   if(url.includes('/submissions/')){
     const n=jobs.get(url.split('/').at(-2));
     return Response.json({status:'finished',result:{passed:n,total:n,verdict:'accepted',tests:Array.from({length:n},()=>({verdict:'accepted',output:'private sentinel'}))}});
   }
   throw Error('Unexpected fetch');
 };
 const api='http://127.0.0.1:'+server.address().port+'/coding/';
 const call=async(path,user,body)=>nativeFetch(api+path,{method:body?'POST':'GET',headers:{...(user?{Authorization:'Bearer '+user}:{}),'Content-Type':'application/json'},body:body&&JSON.stringify(body)});
 assert.equal((await call('languages')).status,401);
 assert.equal((await call('languages',randomUUID())).status,403);
 await Promise.all(users.map(async(user,i)=>{
   const token=randomUUID(),sections=[{id:'aptitude',entries:[{id:'q1',answer:'A'}]},{id:'technical',entries:[{id:'tcs_tech_001',answer:'B'}]}];
   assert.equal((await (await call('open',user,{token,sections})).json()).combined.score,2);
   const pending=await (await call('submit',user,{token,id:'unique',language:['python','java','cpp'][i%3],source:'test fixture'})).json();
   assert.equal(pending.pending,'Queued');
   const round=await (await call('read',user,{token})).json();
   assert.equal(round.best.unique,5);assert.ok(!JSON.stringify(round).includes('private sentinel'));
   const end=await (await call('finish',user,{token})).json();
   assert.deepEqual(end.combined,{score:12,total:32});assert.ok(end.finished);
 }));
 assert.equal(jobs.size,10);assert.equal(compilers.size,3);
 }finally{
   global.fetch=nativeFetch;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await db.close();
   for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});
