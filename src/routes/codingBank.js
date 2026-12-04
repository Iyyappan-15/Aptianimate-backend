const seconds = 45 * 60;
const bank = [
  {id:'unique',title:'First unique character',prompt:'Read one nonempty string of up to 2,000 lowercase English letters. Print the first character that occurs exactly once, or -1 if none does.',
   samples:[['swiss','w'],['aabb','-1']], tests:[['z','z'],['zab','z'],['aabbccc','-1'],['abcab','c'],['a'.repeat(1999)+'b','b']]},
  {id:'peak',title:'Peak daily balance',prompt:'Read 1 to 2,000 space-separated daily changes (integers from -1,000 to 1,000). Start with balance zero. Print the highest balance reached, including the starting balance.',
   samples:[['3 -5 4','3'],['-4 -2','0']], tests:[['0','0'],['8 -9 3','8'],['-5 9 7','11'],['4 -1 -1 6','8'],[Array(2000).fill('1000').join(' '),'2000000']]},
  {id:'merge',title:'Merge booking windows',prompt:'Read N (1 to 1,000), followed by N lines containing start and end integers (0 <= start <= end <= 100,000). Merge overlapping or touching intervals. Print the number of separate windows.',
   samples:[['3\n1 4\n4 6\n8 9','2'],['2\n5 8\n1 7','1']],tests:[['1\n2 2','1'],['3\n1 9\n2 3\n8 10','1'],['3\n7 9\n0 1\n3 5','3'],['4\n5 6\n1 2\n2 5\n9 9','2'],['3\n4 4\n4 4\n5 5','2']]}
];
module.exports = { seconds, bank };
