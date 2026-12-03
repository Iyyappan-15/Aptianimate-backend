const directions = ['up', 'right', 'down', 'left'];
const mod = (value, base) => ((value % base) + base) % base;
const shift = (word, n) => [...word].map(c => String.fromCharCode(65 + mod(c.charCodeAt(0) - 65 + n, 26))).join('');
const integer = Number.isSafeInteger;
function lesson(topic, concept, answer, alternatives, steps) {
  return {topic, concept, answer:String(answer), alternatives:alternatives.map(String), steps};
}

function series({terms}) {
  if (!Array.isArray(terms) || terms.length < 4 || terms.length > 8 || !terms.every(n => integer(n) && Math.abs(n) <= 10000)) return null;
  const gaps = terms.slice(1).map((n,i) => n - terms[i]);
  const delta = gaps[1] - gaps[0];
  if (!gaps.slice(1).every((n,i) => n - gaps[i] === delta)) return null;
  const last = terms.at(-1), gap = gaps.at(-1) + delta, answer = last + gap;
  return lesson('Number Series','Compare consecutive differences',answer,[answer+1,answer-1,answer+2],[
    ['Read the terms','Read the sequence from left to right. Look at the distance between neighboring terms.'],
    ['Measure the first gap',terms[1]+' − '+terms[0]+' = '+gaps[0]+'. This is the first signed change.'],
    ['Compare the gaps','The consecutive changes are '+gaps.join(', ')+'. '+(delta ? 'Each gap changes by '+delta+'.' : 'Every gap is the same.')],
    ['Extend the pattern','Following that rule, the next gap is '+gap+'.'],
    ['Complete the sequence',last+' + ('+gap+') = '+answer+'. This continues the observed difference pattern.']
  ]);
}
function code({word,offset}) {
  if (typeof word !== 'string' || !/^[A-Z]{1,10}$/.test(word) || !integer(offset) || Math.abs(offset)>25) return null;
  const answer = shift(word,offset);
  const steps = [['Read the word','Keep the letters of '+word+' in their original order.'],
    ['Choose the shift','Move '+Math.abs(offset)+' alphabet places '+(offset<0?'backward':'forward')+' for each letter. Wrap around at the end of the alphabet.'],
    ['Map the first letter',word[0]+' maps to '+answer[0]+'.']];
  if (word.length>1) steps.push(['Apply the same rule','The remaining letters '+word.slice(1).split('').join(', ')+' become '+answer.slice(1).split('').join(', ')+'.'],['Read the code','Join the mapped letters in order to obtain '+answer+'.']);
  return lesson('Coding & Decoding','Alphabet shifts',answer,[1,-1,2].map(n=>shift(word,offset+n)),steps);
}
function rank({total,left}) {
  if (!integer(total)||total<2||total>100||!integer(left)||left<1||left>total) return null;
  const right=total-left+1;
  return lesson('Ranking & Ordering','Count from the opposite end',right,[right+1,right+2,right+3],[
    ['Mark the row','There are '+total+' positions, numbered from left to right.'],
    ['Locate the person','Mark position '+left+' counting from the left end.'],
    ['Count people after them',total+' − '+left+' = '+(right-1)+' people stand to their right.'],
    ['Include the person','Rank counts the marked person too, so add one.'],
    ['Check both ranks','The right rank is '+right+'. Both ranks add to '+(total+1)+' because they count the same person twice.']
  ]);
}
function grid({people,items}) {
  if (![people,items].every(a=>Array.isArray(a)&&a.length===3&&a.every(x=>typeof x==='string'&&/^[A-Za-z]{1,16}$/.test(x))&&new Set(a.map(x=>x.toLowerCase())).size===3)) return null;
  const [a,b,c]=people,[x,y,z]=items;
  return lesson('Logical Puzzle Grid','One-to-one elimination',y,[x,z,'Cannot be determined'],[
    ['Lay out the choices','Each person has exactly one different item. Rows represent people and columns represent items.'],
    ['Place the given match',a+' has '+x+'. Mark their intersection.'],
    ['Cross out used choices','Remove the other choices for '+a+' and remove '+x+' from the other rows.'],
    ['Use the negative clue',b+' does not have '+y+'. Cross out that cell.'],
    ['Fill the forced match','Only '+z+' remains for '+b+'.'],
    ['Eliminate the last conflict',z+' is taken, so '+c+' cannot have it.'],
    ['Read the remaining cell',c+' must have '+y+'. Every row and column now has one match.']
  ]);
}
function mirror({direction,axis}) {
  if (!directions.includes(direction)||!['vertical','horizontal'].includes(axis)) return null;
  const i=directions.indexOf(direction),answer=directions[mod((axis==='vertical'?0:2)-i,4)];
  return lesson('Mirror & Water Images','Reflect across an axis',answer,directions.filter(d=>d!==answer),[
    ['Locate the arrow','The original arrow points '+direction+'.'],
    ['Reflect across the line',axis==='vertical'?'A vertical mirror reverses left and right while preserving up and down.':'A horizontal water line reverses up and down while preserving left and right.'],
    ['Read the reflected direction','The reflected arrow points '+answer+'.']
  ]);
}
function figure({sequence}) {
  if (!Array.isArray(sequence)||sequence.length<3||sequence.length>6||!sequence.every(x=>directions.includes(x))) return null;
  const i=sequence.map(x=>directions.indexOf(x)),turn=mod(i[1]-i[0],4);
  if (!turn||!i.slice(1).every((x,j)=>mod(x-i[j],4)===turn)) return null;
  const answer=directions[mod(i.at(-1)+turn,4)],rule=['','90° clockwise','180°','90° counterclockwise'][turn];
  return lesson('Figure Patterns','Repeated rotations',answer,directions.filter(d=>d!==answer),[
    ['Read the orientations',sequence.join(' → ')+'. Follow the arrowheads in order.'],
    ['Compare the first pair','Going from '+sequence[0]+' to '+sequence[1]+' takes a '+rule+' rotation.'],
    ['Test the rotation','Each following pair repeats the same turn.'],
    ['Rotate the last figure','Start at '+sequence.at(-1)+' and turn '+rule+' once more.'],
    ['Identify the next figure','The next arrow points '+answer+'.']
  ]);
}
function cube({face}) {
  if (!integer(face)||face<1||face>6) return null;
  const answer=7-face;
  return lesson('Cube & Dice','Opposite faces on a standard die',answer,[1,2,3,4,5,6].filter(n=>n!==answer&&n!==face),[
    ['Count the front face','Count the '+face+' '+(face===1?'pip':'pips')+' on the face nearest you. Its opposite is directly behind it.'],
    ['Turn to an adjacent face','Turn the die a quarter turn. The new front face shares an edge with the starting face. Turn once more in the same direction to reach the opposite side.'],
    ['Check the opposite face','After a half turn, count '+answer+' '+(answer===1?'pip':'pips')+' on the front. Opposite faces on a standard die sum to seven: '+face+' + '+answer+' = 7.']
  ]);
}

function read(q) {
  let m=q.match(/^(?:find the next (?:term|number)(?: in (?:the|this) (?:sequence|series))?[:\s]+|what comes next[:\s]+)((?:-?\d+\s*,\s*){3,7}-?\d+)[,.?\s]*$/i);
  if(m) return {kind:'series',terms:m[1].split(',').map(Number)};
  m=q.match(/^(?:encode|shift) ([a-z]+) (?:by |using (?:a )?shift of )?(\d+) (?:letters?|places?) (forward|backward)[.?!]?$/i);
  if(m) return {kind:'code',word:m[1].toUpperCase(),offset:Number(m[2])*(m[3].toLowerCase()==='forward'?1:-1)};
  m=q.match(/^In a row of (\d+)(?: people)?, \w+ is (\d+)(?:st|nd|rd|th) from the left\. What is (?:their|his|her) rank from the right\?$/i);
  if(m) return {kind:'rank',total:+m[1],left:+m[2]};
  m=q.match(/^(\w+), (\w+) and (\w+) each have a different (?:item|pet|color): (\w+), (\w+) and (\w+)\. \1 has (?:a )?\4\. \2 does not have (?:a )?\5\. What does \3 have\?$/i);
  if(m) return {kind:'grid',people:m.slice(1,4),items:m.slice(4,7)};
  m=q.match(/^An arrow points (up|right|down|left)\. Which way does (?:it|its image) point in a (vertical mirror|horizontal water reflection)\?$/i);
  if(m) return {kind:'mirror',direction:m[1].toLowerCase(),axis:m[2].toLowerCase().split(' ')[0]};
  m=q.match(/^Arrow pattern:\s*((?:(?:up|right|down|left),\s*){2,5}(?:up|right|down|left))\. What comes next\?$/i);
  if(m) return {kind:'figure',sequence:m[1].toLowerCase().split(/,\s*/)};
  m=q.match(/^On a standard die, (?:which|what) face is opposite (\d)\?$/i);
  if(m) return {kind:'cube',face:+m[1]};
  return null;
}
module.exports={read,builders:{series,code,rank,grid,mirror,figure,cube}};
