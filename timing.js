'use strict';
// Small, deliberately incomplete C integer expression reader. No source is run.
// https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/system/sleep_modes.html
const Timing=(()=>{
 const source='https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/system/sleep_modes.html';
 const ident=/^[A-Za-z_]\w*$/;
 function integer(expr,names=new Map()){
   if(!expr||expr.length>240)return null;
   const tokens=expr.match(/[A-Za-z_]\w*|\d+[uUlL]*|[^\s]/g)||[];
   if(tokens.length>80)return null;
   let i=0;
   function atom(){
    const token=tokens[i++];
    if(token==='('){const v=sum();return tokens[i++]===')'?v:NaN}
    if(!token)return NaN;
    if(ident.test(token))return names.get(token)??NaN;
    if(!/^(0|[1-9]\d*)(?:ull|llu|ul|lu|u|ll|l)?$/i.test(token))return NaN;
    return Number.parseInt(token,10);
   }
   function term(){let n=atom();while(tokens[i]==='*'){i++;n*=atom();if(!Number.isSafeInteger(n))return NaN}return n}
   function sum(){let n=term();while(tokens[i]==='+'){i++;n+=term()}return n}
   const answer=sum();
   return i===tokens.length&&Number.isSafeInteger(answer)&&answer>=0?answer:null;
 }
 function read(cleaned){
   const values=new Map(),blocked=new Set(),lines=cleaned.split('\n'),out=[];
   // Multiple definitions, #undef and shadowed names defeat a numeric claim.
   const def=/^\s*(?:#\s*define\s+([a-zA-Z_]\w*)\s+(.+?)\s*$|(?:(?:static|constexpr|const|unsigned|long|uint(?:32|64)_t|int|auto)\s+)+([a-zA-Z_]\w*)\s*=\s*([^;]+);)/;
   const defs=new Set();
   for(const line of lines){
    const m=def.exec(line);
    if(m){const name=m[1]||m[3];if(defs.has(name))blocked.add(name);defs.add(name)}
    const n=line.match(/^\s*#\s*undef\s+(\w+)/);if(n)blocked.add(n[1]);
   }
   const call=/\b(esp_sleep_enable_timer_wakeup|esp_deep_sleep_enable_timer_wakeup|esp_deep_sleep)\s*\(/g;
   for(const [idx,line] of lines.entries()){
     const m=def.exec(line);
     if(m&&(!m[3]||/\b(?:const|constexpr)\b/.test(line.slice(0,line.indexOf('='))))){
       const name=m[1]||m[3];
       if(!blocked.has(name))values.set(name,integer(m[2]||m[4],values));
     }
     if(line.length>10000)continue;
     for(const q of line.matchAll(call)){
      const start=q.index+q[0].length;
      let j=start,depth=1;
      for(;j<line.length&&depth>0&&j-start<=240;j++)depth+=line[j]==='('?1:line[j]===')'?-1:0;
      if(depth)continue;
      const u=integer(line.slice(start,j-1),values);
      if(u&&u<=86400*365*1e6)out.push({line:idx+1,api:q[1],seconds:u/1e6});
      if(out.length>=200)return out;
     }
   }
   return out;
 }
 function match(report,fw){
    if(!report?.regular||report.kind==='review'||!(report.period>0)||!Array.isArray(fw?.timers))return [];
    const tol=Math.max(report.period*.1,report.typical*2);
    return fw.timers.filter(t=>Number.isInteger(t?.line)&&t.line>0&&Number.isFinite(t.seconds)&&t.seconds>0&&Math.abs(t.seconds-report.period)<=tol)
     .map(t=>({line:t.line,seconds:t.seconds,offset:report.period-t.seconds,window:tol,source})).sort((a,b)=>Math.abs(a.offset)-Math.abs(b.offset));
 }
 function sample(){return '// SenseQ synthetic timing example\n#define SLEEP_SECONDS 5ULL\nvoid prepare_sleep() {\n  esp_sleep_enable_timer_wakeup(SLEEP_SECONDS * 1000000ULL);\n  esp_deep_sleep_start();\n}\n'}
 return {read,match,integer,sample,source};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Timing;
