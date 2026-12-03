const test = require('node:test');
const assert = require('node:assert/strict');
const { buildVisualLesson, readScenario } = require('./src/controllers/visualLessons');

function solve(scenario) {
  const lesson = buildVisualLesson(scenario, 'Practice question');
  return lesson.options[lesson.correct_answer];
}

test('tabletop scenes validate extracted data and preserve the correct generated option', () => {
  assert.equal(readScenario('Ada sold 18 tickets and Ben sold 12 tickets. What is the difference?'),null);
  assert.equal(buildVisualLesson({kind:'chart',names:['Ada','Ben'],values:[18,12]},'Compare ticket sales'),null);
  const cases=[
    [{kind:'coins',heads:2},'1/4'],
    [{kind:'pairs',names:['Ada','Ben','Cora','Dev'],ordered:false},'6'],
    [{kind:'pairs',names:['Ada','Ben','Cora','Dev'],ordered:true,roles:['Pilot','Medic']},'12'],
    [{kind:'seating',names:['Ada','Ben','Cora'],from:'Ada',layout:'circle',move:-1},'Cora'],
    [{kind:'venn',names:['tea','coffee'],first:24,second:16,both:7},'33'],
  ];
  for (const [s,answer] of cases) {
    const generated={options:{A:'Other',B:answer},answer:'B'};
    assert.equal(buildVisualLesson(s,'Rephrased question',generated).animation_script[0].render_data,s);
    assert.equal(buildVisualLesson(s,'Rephrased question',{...generated,answer:'A'}),null);
  }
  assert.equal(buildVisualLesson({...cases[3][0],layout:'row'},'Out of bounds'),null);
  assert.equal(buildVisualLesson({...cases[4][0],both:18},'Invalid overlap'),null);
  assert.equal(solve(readScenario('From Ada, Ben, and Cora, how many ways can we choose a pair?')),'3');
  assert.equal(solve(readScenario('Suppose Ada, Ben, Cora and Dev sit clockwise in that order at a round table. Who is directly opposite Dev?')),'Ben');
});

test('reasoning lessons handle wrapped letters, reflected directions and alternating half turns', () => {
  for (const [scene, answer] of [
    [{kind:'code',word:'AZ',offset:-1}, 'ZY'],
    [{kind:'mirror',direction:'down',axis:'horizontal'}, 'up'],
    [{kind:'mirror',direction:'up',axis:'vertical'}, 'up'],
    [{kind:'figure',sequence:['left','right','left']}, 'right'],
    [{kind:'series',terms:[8,6,3,-1]}, '-6'],
    [{kind:'rank',total:12,left:12}, '1']
  ]) assert.equal(solve(scene), answer);
  for (const scene of [
    {kind:'figure',sequence:['up','right','left']},
    {kind:'grid',people:['A','B','A'],items:['red','green','blue']},
    {kind:'series',terms:[1,2,4,8]},
    {kind:'cube',face:7}
  ]) assert.equal(buildVisualLesson(scene,'Practice question'),null);
});

test('successive changes use the updated base, including a complete loss', () => {
  const spec = { kind:'percentage',initial:800,currency:'₹',rates:[20,-20],target:'final' };
  assert.equal(solve(spec), '₹768');
  assert.equal(solve({...spec,target:'change'}), '4% decrease');
  assert.equal(solve({...spec,rates:[-100,20]}), '₹0');
  assert.equal(buildVisualLesson({...spec,rates:[-101]},'Invalid'),null);
});

test('combined flow handles filling, balance, and draining from empty', () => {
  const tank = {kind:'tank', fillHours:4, drainHours:6};
  assert.equal(solve(tank),'12 hours');
  assert.equal(solve({...tank,drainHours:4}),'Never fills');
  assert.equal(solve({...tank,drainHours:2}),'Never fills');
  assert.equal(buildVisualLesson({...tank,fillHours:0},'Invalid'),null);
});

test('family clues preserve unspecified gender and reject repeated people', () => {
  const family = {kind:'family',people:['Mira','Dev','Tara'],roles:['parent','father']};
  assert.equal(solve(family),'Grandparent');
  assert.equal(buildVisualLesson({...family,people:['A','B','A']},'Invalid'),null);
});

test('unsupported targets and mismatching provider answers retain the ordinary explanation', () => {
  assert.equal(readScenario('A price of ₹100 rises by 20% then falls by 20%. What is the tax?'),null);
  const tank = {kind:'tank',fillHours:4,drainHours:6};
  assert.equal(buildVisualLesson(tank,'A paraphrase',{options:{A:'6 hours',B:'12 hours'},answer:'A'}),null);
  assert.equal(buildVisualLesson(tank,'A paraphrase',{options:{A:'6 hours',B:'12 hours'},answer:'B'}).correct_answer,'B');
});


test('phase one chooses the representation and the number of reasoning steps', () => {
  const cases = [
    ['What is 12.5% of 240?', 'share', 3, '30'],
    ['20 is what percent of 80?', 'share', 3, '25%'],
    ['A price of ₹100 rises by 20%. What is the final price?', 'percentage', 3, '₹120'],
    ['A price of ₹100 rises by 20% then falls by 20%. What is the overall percentage change?', 'percentage', 7, '4% decrease'],
    ['An inlet fills a tank in 4 hours. Starting empty, what percentage is full after 1 hour?', 'tank', 3, '25%'],
    ['An inlet fills a tank in 4 hours and an outlet empties it in 6 hours. Starting empty with both open, how long will it take to fill?', 'tank', 5, '12 hours'],
    ['Mira is the mother of Dev. How is Mira related to Dev?', 'family', 3, 'Mother'],
    ['Mira is the mother of Dev. Dev is the parent of Tara. How is Mira related to Tara?', 'family', 5, 'Grandmother']
  ];
  for (const [q,kind,count,answer] of cases) {
    const spec = readScenario(q);
    assert.equal(spec.kind,kind);
    const lesson = buildVisualLesson(spec,q);
    assert.equal(lesson.animation_script.length,count);
    assert.equal(lesson.options[lesson.answer],answer);
  }
});

test('arithmetic lessons solve each supported structure and preserve their inputs', () => {
  const examples = [
    ['Divide 80 in the ratio 3:5. What is the first share?', '30'],
    ['Start at -3 and move 5 units right. Where do you land?', '2'],
    ['Invest 1000 at 10% annual compound interest for 3 years. What is the final amount?', '1,331'],
    ['Invest 1000 at 10% annual simple interest for 3 years. What is the final amount?', '1,300'],
    ['Solve 2x + 3 = 11.', '4'],
    ['Solve 3x - 4 = -10.', '-2'],
    ['A finishes a job in 6 days and B in 3 days. How long together?', '2 days'],
    ['Mix 4 L at 25% with 6 L at 50%. What is the concentration?', '40%'],
    ['A tank contains 10 L at 40%. Replace 2 L of the mixture with water. What is the concentration?', '32%'],
    ['In what ratio should 20% and 50% solutions be mixed to obtain 30%?', '2:1'],
    ['What is the average of 10, 20, 30?', '20'],
    ['10 students average 40 and 30 students average 80. What is the combined average?', '70']
  ];
  for (const [q,answer] of examples) {
    const spec=readScenario(q);
    const result=buildVisualLesson(spec,q);
    assert.equal(result.options[result.correct_answer],answer,q);
    assert.ok(result.animation_script.every(s=>s.render_data===spec));
  }
  assert.equal(buildVisualLesson({kind:'ratio',total:80,a:0,b:2},'Invalid'),null);
  assert.equal(buildVisualLesson({kind:'mixture',mode:'replace',volume:3,rate:30,otherVolume:4,otherRate:0},'Invalid'),null);
  assert.equal(buildVisualLesson({kind:'work',daysA:0,daysB:5},'Invalid'),null);
});

test('clock and calendar lessons verify the arithmetic before revealing the calendar', () => {
  for (const [date,days] of [['2024-02-28',2],['1900-02-28',1],['2000-03-01',-1],['2026-12-03',0],['2001-01-01',0]]) {
    const spec={kind:'calendar',date,days};
    const result=buildVisualLesson(spec,date);
    const expected=new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toLocaleDateString('en-US',{timeZone:'UTC',weekday:'long'});
    assert.equal(result.options[result.answer],expected);
    assert.equal(result.animation_script.at(-1).phase,6);
    assert.match(result.animation_script[0].explanation,/odd days/);
  }
  assert.equal(solve(readScenario('What is the smaller angle at 11:59?')),'5.5°');
  assert.equal(solve(readScenario('What weekday was 2024-02-29?')),'Thursday');
  for (const kind of ['train','boat','race','direction','geometry']) assert.equal(buildVisualLesson({kind},'Unused'),null);
});
