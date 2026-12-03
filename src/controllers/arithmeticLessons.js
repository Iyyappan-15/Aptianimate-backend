const fmt = n => new Intl.NumberFormat('en-IN',{maximumFractionDigits:4}).format(n);
const within = (n,min,max) => Number.isFinite(n) && n >= min && n <= max;
const count = (n,max) => Number.isInteger(n) && within(n,1,max);
const amount = n => within(n,0,1e7);
const gcd = (a,b) => b ? gcd(b,a%b) : a;

function lesson(topic,answer,steps,alternatives) {
  return {topic, concept:topic, answer:String(answer), steps, alternatives:alternatives.map(String)};
}

function ratio({total,a,b}) {
  if (!amount(total) || !count(a,20) || !count(b,20)) return null;
  const unit = total/(a+b), first = unit*a;
  return lesson('Ratio blocks',fmt(first),[
    ['Lay out the shares', `Each block is the same size. The first group gets ${a} blocks and the second gets ${b}.`],
    ['Count the units', `Together the groups contain ${a} + ${b} = ${a+b} equal units.`],
    ['Price one unit', `Divide the total by the number of blocks: ${fmt(total)} ÷ ${a+b} = ${fmt(unit)} per block.`],
    ['Build the first share', `${a} equal blocks give ${a} × ${fmt(unit)} = ${fmt(first)}.`],
    ['Check both shares', `The second share is ${fmt(unit*b)}. Together they add back to ${fmt(total)}.`]
  ],[fmt(unit),fmt(total),fmt(first+unit),fmt(unit*b)]);
}

function line({start,delta}) {
  if (![start,delta].every(n=>within(n,-10000,10000))) return null;
  return lesson('Number line',fmt(start+delta),[
    ['Place the starting marker',`Start at ${fmt(start)}. Zero anchors the scale.`],
    ['Follow the displacement',`Move ${fmt(Math.abs(delta))} units ${delta<0?'left':delta>0?'right':'from the starting point'}.`],
    ['Read the endpoint',`${fmt(start)} + (${fmt(delta)}) = ${fmt(start+delta)}.`]
  ],[fmt(start-delta),fmt(start+delta+1),fmt(start+delta-1),fmt(start)]);
}

function growth({principal,rate,years,mode}) {
  if (!amount(principal) || principal<=0 || !within(rate,-100,100) || !count(years,12) || !['simple','compound'].includes(mode) || (mode==='simple' && 1+rate*years/100<0)) return null;
  const compound=mode==='compound';
  const value=principal*(compound?(1+rate/100)**years:1+rate*years/100);
  const steps=[
    ['Mark year zero',`The starting amount is ${fmt(principal)}.`],
    ['Apply the annual rate',`Year one changes by ${fmt(principal)} × ${fmt(rate)}% = ${fmt(principal*rate/100)}.`]
  ];
  if(years>1) steps.push(['Choose the next base',compound?'Each new year earns interest on the previous closing balance.':'Every year uses the original principal as its interest base.'],
    ['Follow the timeline',`Repeat the ${compound?'growth factor':'fixed yearly change'} through year ${years}.`]);
  steps.push(['Read the closing amount',`${fmt(principal)} ${compound?'× (1 + '+fmt(rate)+'/100)^'+years:'× (1 + '+fmt(rate)+' × '+years+'/100)'} = ${fmt(value)}.`]);
  return lesson('Growth timeline',fmt(value),steps,[fmt(value-principal),fmt(principal),fmt(value+1),fmt(value+10)]);
}

function balance({factor,offset,right}) {
  if (!count(factor,20) || ![offset,right].every(n=>within(n,-10000,10000))) return null;
  const remaining=right-offset, x=remaining/factor;
  const steps = [['Read the equation', `Each x block has the same unknown value. The two expressions start in balance.`, 0]];
  if (offset && factor !== 1) {
    steps.push(
      ['Change the left pan first', `Try adding ${fmt(-offset)} on the left alone. The tilt shows why this intermediate operation changes the equality.`, 10],
      ['Match the change on the right', `Now apply ${fmt(-offset)} on the right too. The pans settle level at ${factor}x = ${fmt(remaining)}.`, 1],
      ['Take one group on the left', `Split the left value into ${factor} equal groups and keep one. Compare that single group with the still-undivided right side.`, 11],
      ['Divide the right side too', `One group on the right equals ${fmt(remaining)} ÷ ${factor} = ${fmt(x)}. Both pans balance again.`, 2],
      ['Put the value back', `Replace x in the original left side with ${fmt(x)} and perform the multiplication first.`, 12]);
  } else {
    steps.push(['Isolate one x', offset ? `Add ${fmt(-offset)} to both sides.` : `Divide both sides by ${factor}. Each x equals ${fmt(x)}.`, 2]);
  }
  steps.push(['Check both sides', `Evaluating the original left side gives ${fmt(right)}. That matches the right side, so x = ${fmt(x)}.`, 13]);
  return lesson('Balance scale',fmt(x),steps,[fmt(remaining),fmt(x+1),fmt(x-1),fmt(right)]);
}

function work({daysA,daysB}) {
  if (![daysA,daysB].every(n=>within(n,0.01,10000))) return null;
  const days=1/(1/daysA+1/daysB);
  const steps = [
    ['Set the job size', 'The unfinished wall is one job. A and B work on different portions of that same wall.', 0],
    ['Measure A’s output', `Working alone, A completes 1/${daysA} of the wall per day.`, 1],
    ['Measure B’s output', `Working alone, B completes 1/${daysB} per day. Compare the two individual rates before combining them.`, 2]
  ];
  if (daysA !== daysB) {
    steps.push(['Work side by side', 'Start both people at the same time. The two colors show their separate contributions over the same interval.', 3],
      ['Add the daily rates', `Together they build (1/${daysA} + 1/${daysB}) × 100 = ${fmt(100/daysA+100/daysB)}% of the wall per day.`, 5]);
  }
  steps.push(['Find the finishing time', `One job divided by the combined daily rate takes ${fmt(days)} days.`, 4],
    ['Check who built what', `A contributes ${fmt(100*days/daysA)}% and B contributes ${fmt(100*days/daysB)}%. Their unrounded shares add to one complete wall.`, 6]);
  return lesson('Work efficiency',fmt(days)+' days',steps,[daysA,daysB,daysA+daysB,days+1].map(n=>fmt(n)+' days'));
}

function mixture({mode,volume,rate,otherVolume,otherRate,target}) {
  if (![rate,otherRate].every(n=>within(n,0,100))) return null;
  if(mode==='alligation') {
    if (![rate,otherRate,target].every(Number.isInteger) || !(rate<target && target<otherRate)) return null;
    const low=otherRate-target, high=target-rate, divisor=gcd(low,high);
    return lesson('Mixture & alligation',(low/divisor)+':'+(high/divisor),[
      ['Order the strengths',`Place ${rate}% below the target and ${otherRate}% above it.`],
      ['Measure the upper gap',`The stronger liquid exceeds the target by ${low} percentage points.`],
      ['Measure the lower gap',`The weaker liquid is ${high} points below the target.`],
      ['Cross the differences',`Use ${low} parts of the weaker liquid and ${high} parts of the stronger one.`],
      ['Verify the blend',`(${low} × ${rate} + ${high} × ${otherRate}) ÷ ${low+high} = ${target}%.`]
    ],['1:1', '1:3','3:1','2:3']);
  }
  if (!['mix','replace'].includes(mode) || !amount(volume) || !amount(otherVolume) || volume<=0 || (mode==='replace' && otherVolume>volume)) return null;
  const remain=mode==='replace'?volume-otherVolume:volume, solute=remain*rate/100+otherVolume*otherRate/100, total=remain+otherVolume;
  const concentration=solute/total*100;
  return lesson('Mixture & alligation',fmt(concentration)+'%',[
    ['Measure the first liquid',`${fmt(volume)} L at ${rate}% contains ${fmt(volume*rate/100)} L of solute.`],
    [mode==='replace'?'Withdraw the mixed liquid':'Keep the first portion',mode==='replace'?`Remove ${fmt(otherVolume)} L of well-mixed liquid. The remaining ${fmt(remain)} L still has strength ${rate}%.`:`Keep all ${fmt(remain)} L; its solute amount stays fixed.`],
    ['Add the second portion',`${fmt(otherVolume)} L at ${otherRate}% contributes ${fmt(otherVolume*otherRate/100)} L of solute.`],
    ['Combine volumes and solute',`The combined liquid contains ${fmt(solute)} L of solute in ${fmt(total)} L.`],
    ['Read the concentration',`${fmt(solute)} ÷ ${fmt(total)} × 100 = ${fmt(concentration)}%.`]
  ],[rate,otherRate,(concentration+10)%101,(concentration+20)%101].map(v=>fmt(v)+'%'));
}

function average({values,weights}) {
  if (!Array.isArray(values) || values.length<2 || values.length>10 || !values.every(amount)) return null;
  if (weights !== undefined) {
    if (!Array.isArray(weights) || weights.length!==values.length || !weights.every(n=>count(n,10000))) return null;
    const totals=values.map((v,i)=>v*weights[i]);
    const sum=totals.reduce((a,b)=>a+b,0), size=weights.reduce((a,b)=>a+b,0), mean=sum/size;
    return lesson('Average & distribution',fmt(mean),[
      ['Identify the groups',`The group sizes are ${weights.join(', ')}. Each group contributes according to its size.`],
      ['Recover the group totals',`Multiply each mean by the number of members. Group totals: ${totals.map(fmt).join(', ')}.`],
      ['Pool all the members',`There are ${size} members sharing a combined total of ${fmt(sum)}.`],
      ['Divide by the total weight',`${fmt(sum)} ÷ ${size} = ${fmt(mean)} per member.`],
      ['Check redistribution',`Equalizing the group means at ${fmt(mean)} preserves their combined total.`]
    ],[fmt(sum),fmt(mean+1),fmt(mean-1),fmt(values[0])]);
  }
  const sum=values.reduce((a,b)=>a+b,0), mean=sum/values.length;
  return lesson('Average & distribution',fmt(mean),[
    ['Compare the starting piles',`There are ${values.length} groups with amounts ${values.map(fmt).join(', ')}.`],
    ['Pool the quantities',`Adding every group gives ${fmt(sum)} units altogether.`],
    ['Find the equal share',`Divide ${fmt(sum)} by ${values.length} to get ${fmt(mean)} per group.`],
    ['Redistribute the difference','Move surplus from above-average groups to groups below the mean. Every unit removed is added elsewhere.'],
    ['Check the total',`${values.length} × ${fmt(mean)} gives the original total of ${fmt(sum)} (up to rounding).`]
  ],[fmt(sum),fmt(mean+1),fmt(mean+2),fmt(values[0])]);
}

const builders={ratio,line,growth,balance,work,mixture,average};
const formats=[
  [/^divide (\d+(?:\.\d+)?) in the ratio (\d+)\s*:\s*(\d+)\. what is the first share\?$/i, ([total,a,b])=>({kind:'ratio',total:+total,a:+a,b:+b})],
  [/^start at (-?\d+(?:\.\d+)?) and move (\d+(?:\.\d+)?) units (left|right)\. where do you land\?$/i,([start,n,d])=>({kind:'line',start:+start,delta:+n*(d.toLowerCase()==='left'?-1:1)})],
  [/^invest (\d+(?:\.\d+)?) at (\d+(?:\.\d+)?)% annual (simple|compound) interest for (\d+) years?\. what is the final amount\?$/i,([p,r,m,y])=>({kind:'growth',principal:+p,rate:+r,mode:m.toLowerCase(),years:+y})],
  [/^solve (\d*)x\s*([+-])\s*(\d+(?:\.\d+)?)\s*=\s*(-?\d+(?:\.\d+)?)\.?$/i,([a,sign,b,c])=>({kind:'balance',factor:+(a||1),offset:+b*(sign==='-'?-1:1),right:+c})],
  [/^a finishes a job in (\d+(?:\.\d+)?) days and b in (\d+(?:\.\d+)?) days\. how long together\?$/i,([a,b])=>({kind:'work',daysA:+a,daysB:+b})],
  [/^mix (\d+(?:\.\d+)?) l at (\d+(?:\.\d+)?)% with (\d+(?:\.\d+)?) l at (\d+(?:\.\d+)?)%\. what is the concentration\?$/i,([v,r,w,t])=>({kind:'mixture',mode:'mix',volume:+v,rate:+r,otherVolume:+w,otherRate:+t})],
  [/^a tank contains (\d+(?:\.\d+)?) l at (\d+(?:\.\d+)?)%\. replace (\d+(?:\.\d+)?) l of the mixture with water\. what is the concentration\?$/i,([v,r,w])=>({kind:'mixture',mode:'replace',volume:+v,rate:+r,otherVolume:+w,otherRate:0})],
  [/^in what ratio should (\d+)% and (\d+)% solutions be mixed to obtain (\d+)%\?$/i,([r,t,g])=>({kind:'mixture',mode:'alligation',rate:+r,otherRate:+t,target:+g})],
  [/^what is the average of (\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?)+)\?$/i,([v])=>({kind:'average',values:v.split(',').map(Number)})],
  [/^(\d+) students average (\d+(?:\.\d+)?) and (\d+) students average (\d+(?:\.\d+)?)\. what is the combined average\?$/i,([a,x,b,y])=>({kind:'average',values:[+x,+y],weights:[+a,+b]})]
];
function readArithmetic(q) {
  for(const [pattern,make] of formats) {
    const match=q.match(pattern);
    if(match) return make(match.slice(1));
  }
  return null;
}

module.exports={builders,readArithmetic};
