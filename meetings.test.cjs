const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');

test('meeting timeout, retries, private access and zero scores share one saved transcript', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meeting-test-'));
  process.env.INTERVIEW_SESSION_DIR = dir;
  process.env.GEMINI_API_KEY = 'test';
  let calls = 0, outage = false;
  const sdk = require.resolve('@google/genai');
  const original = require(sdk);
  require.cache[sdk].exports = {GoogleGenAI:class {
    models = { generateContent: async ({config,contents}) => {
      calls++;
      if (['Role fundamentals','Role scenario','Trade-offs'].some(topic=>config.systemInstruction.includes('Topic: '+topic))){
        assert.deepEqual(JSON.parse(contents),{role:'Developer',jd:''});
      }
      if (outage) throw Error('test outage');
      const result = config.responseSchema ? {reviews:[{category:'Technical reasoning',score:0,turn:1,feedback:'Explain the baseline.'}]} : {outline:['Describe the project.'],question:'What did you measure?'};
      return {text:JSON.stringify(result)};
    }};
  }};
  const app = express();
  app.use(express.json());
  app.use(require('./src/routes/meetings'));
  const server = await new Promise(resolve => {const listener=app.listen(0,'127.0.0.1',()=>resolve(listener));});
  t.after(()=>{require.cache[sdk].exports=original; server.close(); fs.rmSync(dir,{recursive:true,force:true});});
  const secret = crypto.randomBytes(32).toString('hex');
  async function request(action, fields={}) {
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret,...fields})});
    return {status:r.status,data:await r.json()};
  }
  const profile={role:'Developer',resume:'A synthetic project with a ticket tracker and SQL database.'};
  const {data:s}=await request('create',{profile});
  assert.equal((await request('create',{profile})).data.id,s.id);
  assert.equal((await request('read',{secret:'a'.repeat(64)})).status,404);
  await request('begin');
  for(let index=0;index<7;index++){
    await request('answer',{index,answer:'Answer '+index});
    assert.equal((await request('answer',{index,answer:'Duplicate'})).data.turns.length,index+1);
  }
  const file=path.join(dir,s.id+'.json');
  const stored=JSON.parse(fs.readFileSync(file));
  stored.started=Date.now()-481000;
  stored.deadline=stored.started+480000;
  fs.writeFileSync(file,JSON.stringify(stored));
  const {data:end}=await request('answer',{index:7,answer:'Final draft'});
  assert.deepEqual(end.turns.map(t=>t.topic),['Introduction','Project ownership','Role fundamentals','Experience','Role scenario','Trade-offs','Team collaboration','Workplace judgment']);
  assert.match(end.turns[6].question,/team disagrees/);
  assert.match(end.turns[7].question,/release risk/);
  assert.equal(end.ended-end.started,480000);
  assert.equal(end.turns.at(-1).answer,'Final draft');
  outage=true;
  assert.equal((await request('report')).status,503);
  outage=false;
  const {data:scored}=await request('report');
  assert.equal(scored.report.overall,0);
  assert.equal(scored.report.ratings[0].quote,'Answer 0');
  assert.equal(scored.report.ratings[1].score,null);
  assert.equal(scored.providerAttempts,7);
  await request('report');assert.equal(calls,7);
  await request('delete');assert.equal((await request('read')).status,404);
});
