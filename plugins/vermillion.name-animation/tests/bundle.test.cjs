const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
test('built plugin renders, writes and sends without a FileModule global',async()=>{
 let definition,command,write=0,send=0;
 const file={writeFile:async()=>{write++;return '/cache/a.gif'},removeFile:async()=>{}};
 const sandbox={plugin:x=>(definition=x),valenced:{discord:{native:{FileModule:file}},components:{Page(){}}},AbortController,FormData:class{append(){}},fetch:async()=>{send++;return {ok:true,status:200}},console};
 vm.createContext(sandbox);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../build/js/index.js'),'utf8'),sandbox);
 const api={commands:{commands:{registerCommand:c=>{command=c;return ()=>{}}}},unscoped:{modules:{finders:{filters:{withProps:()=>{}},lookupModule:()=>[{getToken:()=> 'test-token'}]}},discord:{actions:{ToastActionCreators:{open(){}}}}}};
 definition.start(api);
 await command.execute([{name:'text',value:'NAME'}],{channel:{id:'123'}});
 assert.equal(write,1,'real compiled bundle must resolve native FileModule');
 assert.equal(send,1,'successful render should send exactly once');
});
