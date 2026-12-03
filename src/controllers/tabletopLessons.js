const validNames = (names,min,max) => Array.isArray(names) && names.length>=min && names.length<=max &&
  names.every(n=>typeof n==='string' && /^[\p{L}][\p{L} -]{0,17}$/u.test(n)) && new Set(names.map(n=>n.toLowerCase())).size===names.length;
const count = n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000;
function lesson(topic,concept,answer,steps,alternatives) {
  return {topic,concept,answer:String(answer),steps,alternatives:(alternatives??[+answer+1,+answer+2,Math.max(0,+answer-1),+answer+3]).map(String)};
}
function coins({heads}) {
  if (![0,1,2].includes(heads)) return null;
  const favorable=['TT','HT and TH','HH'][heads], answer=['1/4','1/2','1/4'][heads];
  return lesson('Probability','Independent fair coin tosses',answer,[
    ['Set up two tosses','Each independent toss of a fair coin gives heads or tails with equal probability.'],
    ['Split the first toss','The first toss branches into H and T. Keep both possibilities.'],
    ['Branch again','From each first result, the second toss can again be H or T. The four paths are equally likely.'],
    ['Select matching paths','Exactly '+heads+' heads occurs on '+favorable+'. Count only the highlighted paths.'],
    ['Divide by all paths',(heads===1?'Two of four paths match: 2/4 = 1/2.':'One of four paths matches: 1/4.')]],['0','1/4','1/2','3/4','1'].filter(x=>x!==answer));
}
function pairs({names,ordered,roles}) {
  if (!validNames(names,3,5)||typeof ordered!=='boolean'||(roles!==undefined&&(!ordered||!validNames(roles,2,2)))) return null;
  const n=names.length,arr=n*(n-1),answer=ordered?arr:arr/2;
  return lesson('Permutations & Combinations',ordered?'Assign two different roles':'Select a pair',answer,[
    ['Lay out the name cards','Use one card per person. Each person can be chosen once.'],
    ['Make the first choice','Any of the '+n+' people can be chosen first. Take '+names[0]+' as one example.'],
    ['Choose the second card','After picking '+names[0]+', there are '+(n-1)+' cards left. For example, choose '+names[1]+'.'],
    ['Swap the two cards',ordered?'Swapping the cards changes who holds each role. Count both assignments.':'Swapping the cards leaves the same pair. Each pair has been counted twice.'],
    ['Count every possibility',n+' × '+(n-1)+(ordered?'':' ÷ 2')+' = '+answer+(ordered?' different assignments.':' different pairs.') ]]);
}
function seating({names,from,move,layout}) {
  if (!validNames(names,3,8)||!names.includes(from)||!Number.isInteger(move)||!move||Math.abs(move)>=names.length||!['row','circle'].includes(layout)) return null;
  const i=names.indexOf(from),end=i+move,n=names.length;
  if(layout==='row'&&(end<0||end>=n)) return null;
  const target=names[(end+n)%n],dir=layout==='circle'?(move>0?'clockwise':'counterclockwise'):(move>0?'right':'left');
  const steps=[['Place the seats',layout==='circle'?'Read the names clockwise around the table.':'Read the seats from left to right.'],['Find the starting seat','Locate '+from+'. Count this seat as zero.']];
  if(Math.abs(move)>1) steps.push(['Choose the direction','Follow the seats '+dir+'.'],['Count the moves','One move takes you to the next seat. Count '+Math.abs(move)+' moves '+dir+'.']);
  steps.push(['Identify the seat',target+' sits '+Math.abs(move)+' '+(Math.abs(move)===1?'seat':'seats')+' '+dir+' from '+from+'.']);
  return lesson(layout==='circle'?'Circular Seating':'Linear Seating','Trace seat positions',target,steps,names.filter(n=>n!==target));
}
function venn({names,first,second,both}) {
  if (!validNames(names,2,2)||![first,second,both].every(count)||both>Math.min(first,second)) return null;
  const total=first+second-both;
  return lesson('Venn Diagrams','Count the union of two groups',total,[
    ['Identify both groups',names[0]+' has '+first+' members and '+names[1]+' has '+second+'. Each total includes shared members.'],
    ['Place the overlap',both+' members belong to both groups. Put them in the shared region.'],
    ['Fill the first group',first+' − '+both+' = '+(first-both)+' belong only to '+names[0]+'.'],
    ['Fill the second group',second+' − '+both+' = '+(second-both)+' belong only to '+names[1]+'.'],
    ['Count each person once',(first-both)+' + '+both+' + '+(second-both)+' = '+total+' distinct members.']]);
}
function read(q) {
  const opposite=q.match(/^(?:Suppose\s+)?([A-Za-z ,]+?) sit (?:clockwise (?:in that order )?(?:at|around) a (?:round )?table|(?:at|around) a round table in clockwise order)\. Who (?:is|sits) (?:directly )?opposite (\w+)\?$/i);
  if(opposite) {
    const names=readNames(opposite[1]);
    if(names.length%2===0) return {kind:'seating',names,from:opposite[2],layout:'circle',move:names.length/2};
  }
  let m=q.match(/^A fair coin is tossed twice\. What is the probability of exactly ([012]) heads?\?$/i);
  if(m) return {kind:'coins',heads:+m[1]};
  m=q.match(/^From ([A-Za-z ,]+), how many ways (?:can we|are there to) (choose a pair|assign a captain and a deputy)\?$/i);
  if(m) {
    const ordered=m[2].toLowerCase().startsWith('assign');
    return {kind:'pairs',names:readNames(m[1]),ordered,...(ordered?{roles:['Captain','Deputy']}:{})};
  }
  m=q.match(/^([A-Za-z ,]+) sit (clockwise around a table|in a row from left to right)\. Who (?:sits|is) (\d+) seats? (clockwise|counterclockwise|left|right) (?:of|from) (\w+)\?$/i);
  if(m) {
    const circle=m[2].toLowerCase().startsWith('clockwise'),dir=m[4].toLowerCase();
    if(circle!==dir.includes('clockwise')) return null;
    return {kind:'seating',layout:circle?'circle':'row',names:readNames(m[1]),from:m[5],move:+m[3]*(['left','counterclockwise'].includes(dir)?-1:1)};
  }
  m=q.match(/^(\d+) like (\w+), (\d+) like (\w+), and (\d+) like both\. How many like at least one\?$/i);
  if(m) return {kind:'venn',names:[m[2],m[4]],first:+m[1],second:+m[3],both:+m[5]};
  return null;
}
function readNames(list) {
  return list.split(/,\s*(?:and\s+)?|\s+and\s+/i).map(n=>n.trim());
}
const guidance = [
  'coins: {kind:"coins",heads:1} for exactly 0, 1 or 2 heads in two independent fair coin tosses; use a reduced fraction as the answer.',
  'pairs: {kind:"pairs",names:["Ada","Ben","Cora"],ordered:false} for choosing two distinct named people from 3–5, without constraints. Set ordered:true for two distinct roles and supply the two role names in roles.',
  'seating: {kind:"seating",names:["Ada","Ben","Cora","Dev"],layout:"circle",from:"Ada",move:2}. Supply the GIVEN complete clockwise order (circle) or left-to-right order (row). Positive moves go clockwise/right. For opposite seats on an even circle use half the seat count. Do not invent a layout for clue-solving questions.',
  'venn: {kind:"venn",names:["tea","coffee"],first:18,second:15,both:6} for two inclusive counts and their intersection, asking for the union.',
].join('\n');
module.exports={builders:{coins,pairs,seating,venn},read,guidance};
