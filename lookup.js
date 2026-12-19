// Runs in the official EDA CLI. Only public LCSC C-numbers, no circuit connectivity, are sent to the system library.
const codes=__CLI__.args.codes;
if(!Array.isArray(codes)||!codes.length||codes.length>32||!codes.every(s=>/^C[1-9]\d{1,10}$/.test(s)))throw Error('需要 1 至 32 个合法立创编号');
const results=[];
for(const code of [...new Set(codes)]){
 try{
   const data=await eda.lib_Device.getByLcscIds(code,undefined,true);
   const list=(Array.isArray(data)?data:[data]).filter(Boolean).map(v=>{
    const a=v.otherProperty||{};
    const u=String(a.Datasheet||'');
    const datasheet=/^https:\/\/(?:[a-z\d-]+\.)*(?:ti\.com|szlcsc\.com|lcsc\.com|bosch-sensortec\.com|st\.com)\/[^\s<>"]+$/i.test(u)?u:'';
    return {code:String(a['Supplier Part']||'').trim().toUpperCase(),mpn:String(a['Manufacturer Part']||'').trim(),vendor:String(a.Manufacturer||''),pkg:String(a['Supplier Footprint']||''),datasheet};
   }).filter(it=>it.code===code&&it.mpn);
   const unique=[...new Map(list.map(x=>[[x.mpn,x.vendor,x.pkg].join('\t'),x])).values()];
   results.push(unique.length===1?{...unique[0],state:'exact'}:{code,state:unique.length?'multiple':'missing',matches:unique.length});
 }catch(e){results.push({code,state:'error',reason:String(e.code||'unknown').slice(0,54)});}
}
return results;
