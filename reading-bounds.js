'use strict';
// Compare the recorded decimal values, avoiding an incorrect verdict when
// addition or subtraction lands one binary rounding step beyond a limit.
// This affects threshold decisions, never the raw samples or integration.
function createReadingBounds(){
 function sign(...terms){
   if(!terms.every(Number.isFinite))throw Error('比较读数时需要有限数值');
   let total=0,scale=0;
   for(const x of terms){total+=x;scale+=Math.abs(x)}
   if(Math.abs(total)>terms.length*scale*Number.EPSILON)return Math.sign(total);
   const decimals=terms.map(x=>{
     const [m,e='0']=String(x).split('e'),dot=m.indexOf('.');
     return {value:BigInt(m.replace('.','')),exp:Number(e)-(dot<0?0:m.length-dot-1)};
   });
   const base=Math.min(...decimals.map(t=>t.exp));
   let exact=0n;
   for(const x of decimals)exact+=x.value*10n**BigInt(x.exp-base);
   return exact>0n?1:exact<0n?-1:0;
 }
 // An upper bound equal to the target is allowed. A lower bound equal to
 // the target cannot establish a definite overrun.
 function budget(observed,target,error,reference=0){
    if(![observed,target,error,reference].every(Number.isFinite)||error<0)return 'missing';
    if(sign(observed,-reference,error,-target)<=0)return 'within';
    if(sign(observed,-reference,-error,-target)>0)return 'over';
    return 'boundary';
 }
 function direction(before,after,errorBefore,errorAfter=errorBefore){
    if(sign(before,-after,-errorBefore,-errorAfter)>0)return 1;
    if(sign(after,-before,-errorBefore,-errorAfter)>0)return -1;
    return 0;
 }
 return {sign,budget,direction};
}
const ReadingBounds=createReadingBounds();
if(typeof module!=='undefined')module.exports=ReadingBounds;
