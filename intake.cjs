'use strict';
// Build one self-contained offline form for the person who has the board.
const fs=require('node:fs'),path=require('node:path'),I=require('./intake.js');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
function render(){
 const example=I.prepare(JSON.parse(read('examples/domain-host/SenseQ.enet'))).clean;
 const scripts=read('reading-bounds.js')+'\n;\n'+read('engine.js')+'\n;\n'+read('intake.js')+'\n;\n'+read('intake-ui.js');
 const safe=JSON.stringify(example).replace(/[<>&\u2028\u2029]/g,v=>'\\u'+v.charCodeAt(0).toString(16).padStart(4,'0'));
 const notices=['LICENSE','licenses/easyeda-eprj3-skill.txt'].map(read).join('\n').replaceAll('--','- -');
 return read('intake.template.html').replace('<!-- LICENSE -->',()=>'<!--\n'+notices+'\n-->')
   .replace('/* EXAMPLE */',()=>safe).replace('/* SCRIPTS */',()=>scripts.replace(/<\/script/gi,'<\\/script'));
}
function main(args){
 if(args.length!==1||!args[0].toLowerCase().endsWith('.html')){
   if(args.length===0||args[0]==='--help')return console.log('node intake.cjs out/intake.html');
   throw Error('请指定要生成的交样页 .html 文件名');
 }
 const dest=path.resolve(args[0]);fs.mkdirSync(path.dirname(dest),{recursive:true});
 if(fs.existsSync(dest))throw Error('不会覆盖现有文件，请换一个交样页文件名');
 fs.writeFileSync(dest,render(),{flag:'wx'});
 console.log('已生成本地交样页。提供方双击后选择 .enet，核对两份文件后下载 ZIP。');
}
if(require.main===module)try{main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
module.exports={render};
