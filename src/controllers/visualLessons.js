const tabletop = require('./tabletopLessons');
const reasoning = require('./reasoningLessons');
const motion = require('./motionLessons');
const arithmetic = require('./arithmeticLessons');
const number = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 4 });
const fmt = value => number.format(value);
const positive = value => Number.isFinite(value) && value > 0 && value <= 1e9;

function priceLesson(s) {
  const { initial, currency, rates, target } = s;
  if (!positive(initial) || !['₹', '$', '£', ''].includes(currency) ||
      !['final', 'change'].includes(target) || !Array.isArray(rates) || !rates.length || rates.length > 3 ||
      !rates.every(rate => Number.isFinite(rate) && rate >= -100 && rate <= 1000)) return null;
  const money = value => currency + fmt(value);
  let amount = initial;
  const steps = [['Mark the original amount', `The dashed line marks ${money(initial)}. Keep that reference fixed while the price changes.`, 0, `Starting amount = ${money(initial)}`]];
  for (const [i, rate] of rates.entries()) {
    const change = amount * rate / 100;
    const before = amount;
    amount += change;
    if (rates.length === 2 || (rates.length === 3 && i > 0)) {
      steps.push([i ? 'Identify the new base' : 'Find the first change',
        `Use ${money(before)} as 100%. Each one percent is ${money(before / 100)}, so ${fmt(Math.abs(rate))}% is ${money(Math.abs(change))}.`,
        i, `${money(before)} × ${fmt(Math.abs(rate))}/100 = ${money(Math.abs(change))}`, true]);
    }
    steps.push([`Apply the ${fmt(Math.abs(rate))}% ${rate < 0 ? 'decrease' : 'increase'}`,
      `${fmt(Math.abs(rate))}% of ${money(before)} is ${money(Math.abs(change))}. The new amount is ${money(amount)}.`, i+1,
      `${money(before)} ${rate < 0 ? '−' : '+'} ${money(Math.abs(change))} = ${money(amount)}`]);
  }
  const net = (amount / initial - 1) * 100;
  const changeText = Math.abs(net) < 1e-10 ? 'No change' : `${fmt(Math.abs(net))}% ${net < 0 ? 'decrease' : 'increase'}`;
  if (rates.length === 2) steps.push(['Measure the gap', `Compare the final bar to the original reference line. The difference is ${money(Math.abs(amount-initial))}.`, rates.length,
    `${money(amount)} − ${money(initial)} = ${money(amount-initial)}`]);
  steps.push(['Compare with the starting point', `${money(initial)} became ${money(amount)}. Divide the difference by the original amount to get the overall percentage change.`, rates.length+1,
    `(${fmt(amount)} − ${fmt(initial)}) ÷ ${fmt(initial)} × 100 = ${fmt(net)}%`]);
  return { topic:'Percentages', concept:'Successive percentage changes', steps, answer:target === 'final' ? money(amount) : changeText,
    alternatives:target === 'final' ? [initial, initial * 1.1, initial * 0.9, initial * 2].map(money) : ['No change','10% increase','10% decrease','20% increase'] };
}

function shareLesson({whole, percent, part, target}) {
  if (!positive(whole) || !['part','percent'].includes(target)) return null;
  if (target === 'part' && (!Number.isFinite(percent) || percent < 0 || percent > 100)) return null;
  if (target === 'percent' && (!Number.isFinite(part) || part < 0 || part > whole)) return null;
  const rate = target === 'part' ? percent : part / whole * 100;
  const amount = target === 'part' ? whole * rate / 100 : part;
  const answer = target === 'part' ? fmt(amount) : fmt(rate)+'%';
  return {topic:'Percentages', concept:'Part of a whole', answer,
    alternatives: (target === 'part' ? [0, whole, whole/2,whole/4] : [0,25,50,100]).map(v=>fmt(v)+(target==='percent'?'%':'')),
    steps:[
      ['Set up the whole', `All 100 squares together represent ${fmt(whole)}. One square represents one percent of the whole.`,0,`1 square = ${fmt(whole)} ÷ 100 = ${fmt(whole/100)}`],
      ['Shade the share',target === 'part' ? `Shade ${fmt(rate)} out of 100 squares. A partial square represents a fraction of one percent.` : `The given part is ${fmt(amount)}. Divide it by the whole to find the fraction of the grid to shade.`,1,
        target === 'part' ? `${fmt(rate)}% = ${fmt(rate)} / 100` : `${fmt(amount)} ÷ ${fmt(whole)} = ${fmt(amount/whole)}`],
      ['Read the result',target === 'part' ? `Multiply the shaded share by the whole to find the amount.` : `Express the shaded share out of 100 to get the percentage.`,2,
        target === 'part' ? `${fmt(whole)} × ${fmt(rate)}/100 = ${answer}` : `${fmt(amount)} ÷ ${fmt(whole)} × 100 = ${answer}`]
    ]};
}

function tankLesson(s) {
  const { fillHours, drainHours } = s;
  if (s.target === 'level') {
    if (!positive(fillHours) || !Number.isFinite(s.hours) || s.hours < 0 || drainHours != null) return null;
    const level = Math.min(100,100*s.hours/fillHours);
    return {topic:'Pipes and Cisterns', concept:'Constant filling rate',answer:fmt(level)+'%', alternatives:['0%','25%','50%','100%'],
      steps:[['Start empty','Treat a full tank as one whole unit.',-1,'Initial level = 0%'],
        ['Find the hourly rate',`The inlet needs ${fmt(fillHours)} hours to fill the tank. Divide one tank by that time.`,0,`1 hour → ${fmt(100/fillHours)}% of capacity`],
        ['Advance the clock',`After ${fmt(s.hours)} hours the tank is ${fmt(level)}% full. The water level stops at capacity.`,3,`Elapsed time = ${fmt(s.hours)} h`]]};
  }
  if (!positive(fillHours) || !positive(drainHours)) return null;
  const net = 1 / fillHours - 1 / drainHours;
  const answer = net > 0 ? fmt(1 / net) + ' hours' : 'Never fills';
  return { topic:'Pipes and Cisterns', concept:'Net flow rate', answer,
    alternatives:[fmt(fillHours)+' hours', fmt(drainHours)+' hours', 'Never fills', fmt(fillHours + drainHours)+' hours'],
    steps:[
      ['Start with one empty tank', 'Treat the full capacity as one unit. The starting water level is zero.',-1,'Initial level = 0%'],
      ['Open the inlet', `The inlet adds 1/${fmt(fillHours)} of a tank per hour.`,0,`Inflow = +${fmt(100/fillHours)}% per hour`],
      ['Open the outlet', `The outlet removes 1/${fmt(drainHours)} of a tank per hour. Both pipes stay open.`,1,`Outflow = −${fmt(100/drainHours)}% per hour`],
      ['Combine the rates', `Subtract the outlet rate from the inlet rate. The water level cannot fall below empty.`,2,`1/${fmt(fillHours)} − 1/${fmt(drainHours)} ≈ ${fmt(net)} tanks/h`],
      ['Follow the water level', net > 0 ? `One full tank divided by the net rate gives ${answer}.` : 'Starting empty, the tank cannot fill with both pipes open.',3,answer]
    ] };
}

function familyLesson(s) {
  const { people, roles } = s;
  if (!Array.isArray(people) || !Array.isArray(roles) || ![2,3].includes(people.length) || roles.length !== people.length-1 ||
      !people.every(p => typeof p === 'string' && /^[\p{L}][\p{L} '-]{0,23}$/u.test(p)) ||
      new Set(people.map(p => p.toLowerCase())).size !== people.length ||
      !roles.every(r => ['mother','father','parent'].includes(r))) return null;
  const [a,b,c] = people;
  if (people.length === 2) {
    const answer = roles[0][0].toUpperCase()+roles[0].slice(1);
    return {topic:'Blood Relations',concept:'Parent and child',answer,alternatives:['Sibling','Child','Grandparent'],
      steps:[['Identify the pair',`Read the relationship from ${a} to ${b}.`,0],
        ['Connect the clue',`${a} is the ${roles[0]} of ${b}.`,1],
        ['Check the direction',`From ${a} to ${b} the relationship is ${roles[0]}. Reading backwards would describe the child.`,1,answer]]};
  }
  const answer = {mother:'Grandmother',father:'Grandfather',parent:'Grandparent'}[roles[0]];
  return {topic:'Blood Relations', concept:'Generations in a family tree', answer,
    alternatives:['Parent','Sibling','Child'], steps:[
      ['Place the three people', `Find how ${a} is related to ${c}. Start with only their names.`],
      ['Connect the first clue', `${a} is the ${roles[0]} of ${b}.`],
      ['Connect the second clue', `${b} is the ${roles[1]} of ${c}.`],
      ['Count the generations', `Trace from ${a} to ${b}, then from ${b} to ${c}. Each parent-to-child link advances one generation.`,2,'Two links = two generations'],
      ['Name the relationship', `${a} is the parent of a parent of ${c}. The first clue identifies ${a} as a ${roles[0]}, giving the relationship ${answer.toLowerCase()}.`,3,answer]
    ] };
}

// Recognize complete, unambiguous wordings. Other questions still go through Gemini.
function readScenario(question) {
  const q = question.trim().replace(/\s+/g,' ');
  const inlet = q.match(/^An inlet fills a tank in (\d+(?:\.\d+)?) hours?\. Starting empty, what percentage is full after (\d+(?:\.\d+)?) hours?\?$/i);
  if (inlet) return {kind:'tank',target:'level',fillHours:Number(inlet[1]),hours:Number(inlet[2])};
  const pair = q.match(/^(\w+) is the (mother|parent|father) of (\w+)\. How is (\w+) related to (\w+)\?$/i);
  if (pair && pair[1] === pair[4] && pair[3] === pair[5]) return {kind:'family',people:[pair[1],pair[3]],roles:[pair[2].toLowerCase()]};
  const share = q.match(/^what is (\d+(?:\.\d+)?)% of (\d+(?:\.\d+)?)\??$/i);
  if (share) return {kind:'share', target:'part', percent:Number(share[1]), whole:Number(share[2])};
  const fraction = q.match(/^(\d+(?:\.\d+)?) is what (?:percent|percentage) of (\d+(?:\.\d+)?)\??$/i);
  if (fraction) return {kind:'share', target:'percent', part:Number(fraction[1]), whole:Number(fraction[2])};
  const single = q.match(/^A price of ([₹$£]?)(\d+(?:\.\d+)?) (rises|falls) by (\d+(?:\.\d+)?)%\. What is the final price\?$/i);
  if (single) return {kind:'percentage', currency:single[1], initial:Number(single[2]), rates:[Number(single[4])*(single[3].toLowerCase()==='falls'?-1:1)], target:'final'};
  let m = q.match(/^A price of ([₹$£]?)(\d+(?:\.\d+)?) (rises|falls) by (\d+(?:\.\d+)?)% (?:and )?then (rises|falls) by (\d+(?:\.\d+)?)%\. What is the (final price|overall percentage change)\?$/i);
  if (m) {
    const signed = (verb, rate) => Number(rate) * (verb.toLowerCase() === 'falls' ? -1 : 1);
    return {kind:'percentage',currency:m[1],initial:Number(m[2]),rates:[signed(m[3],m[4]),signed(m[5],m[6])],target:m[7].toLowerCase() === 'final price' ? 'final' : 'change'};
  }
  m = q.match(/^An inlet fills a tank in (\d+(?:\.\d+)?) hours? and an outlet empties it in (\d+(?:\.\d+)?) hours?\. Starting empty with both open, how long will it take to fill\?$/i);
  if (m) return {kind:'tank',fillHours:Number(m[1]),drainHours:Number(m[2])};
  m = q.match(/^(\w+) is the (mother|father|parent) of (\w+)\. (\w+) is the (mother|father|parent) of (\w+)\. How is (\w+) related to (\w+)\?$/i);
  if (m && m[3] === m[4] && m[1] === m[7] && m[6] === m[8]) return {kind:'family',people:[m[1],m[3],m[6]],roles:[m[2].toLowerCase(),m[5].toLowerCase()]};
  const chain = q.match(/^(\w+) is the (mother|father|parent) of (\w+), who is the (mother|father|parent) of (\w+)\. How is (\w+) related to (\w+)\?$/i);
  if (chain && chain[1] === chain[6] && chain[5] === chain[7]) {
    return {kind:'family', people:[chain[1],chain[3],chain[5]], roles:[chain[2].toLowerCase(),chain[4].toLowerCase()]};
  }
  return tabletop.read(q) || reasoning.read(q) || motion.read(q) || arithmetic.readArithmetic(q);
}

function buildVisualLesson(s, question, generated) {
  const builders = { percentage:priceLesson, share:shareLesson, tank:tankLesson, family:familyLesson, ...arithmetic.builders, ...motion.builders, ...reasoning.builders, ...tabletop.builders };
  if (!s || !Object.hasOwn(builders,s.kind)) return null;
  const lesson = builders[s.kind](s);
  if (!lesson) return null;
  const choices = [...new Set([lesson.answer,...lesson.alternatives])].slice(0,4);
  // Keep a repeatable order for replay without always placing the solution first.
  const offset = [...question].reduce((sum, char) => sum + char.codePointAt(0), 0) % choices.length;
  choices.push(...choices.splice(0, offset));
  const options = generated?.options || Object.fromEntries(choices.map((v,i) => [String.fromCharCode(65+i),v]));
  const normalize = value => String(value).toLowerCase().replace(/[,\s]/g,'');
  const match = Object.entries(options).find(([,value]) => normalize(value) === normalize(lesson.answer));
  // Keep the ordinary explanation when extracted givens and the proposed answer disagree.
  if (!match || (generated && match[0] !== generated.answer)) return null;
  return { ...generated, question_text:question, topic:lesson.topic, concept:lesson.concept,
    difficulty:generated?.difficulty || 'Medium', options, answer:match[0], correct_answer:match[0],
    animation_script:lesson.steps.map(([title,explanation,phase,caption,showBase=false], index) => ({
      title, explanation, visual_engine:'worked_scene', render_data:s, phase:phase ?? index, caption, showBase, step:index+1, duration_seconds:Math.max(4, Math.ceil(explanation.split(/\s+/).length / 3))
    })) };
}
module.exports = { readScenario, buildVisualLesson };
