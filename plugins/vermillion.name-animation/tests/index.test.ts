import {test, expect, mock} from 'bun:test'
let definition:any, command:any, uploads=0, renderImpl:any=()=>({base64:'R0lGODlh'}), fetchImpl:any=async()=>({ok:true,status:200}), tokenImpl:any=()=> 'secret', writeImpl:any=async()=>'/cache/a.gif'
;(globalThis as any).plugin=(x:any)=>(definition=x)
mock.module('@valenced/discord/design',()=>({Design:{}}))
mock.module('@valenced/components/Page',()=>({default:'Page'}))
mock.module('@valenced/discord/native',()=>({FileModule:{writeFile:(...a:any[])=>writeImpl(...a),removeFile:async()=>{}}}))
mock.module('../js/renderer-mobile.js',()=>({renderMobileGif:(...a:any[])=>renderImpl(...a)}))
const React={createElement:(type:any,props:any,...children:any[])=>({type,props:props||{},children}),useState:()=>[0,()=>{}]}
const api:any={commands:{commands:{registerCommand:(c:any)=>{command=c;return ()=>{}}}},plugin:{reportError:()=>{}},unscoped:{react:{React,ReactNative:{Text:'Text',Pressable:'Pressable'}},modules:{finders:{filters:{withProps:()=>null},lookupModule:()=>[{getToken:()=>tokenImpl()}]}},discord:{actions:{ToastActionCreators:{open:()=>{}}}}}}
;(globalThis as any).fetch=(...a:any[])=>{uploads++;return fetchImpl(...a)}
await import('../js/index.ts')
const invoke=()=>command.execute([{name:'text',value:'private text'}],{channel:{id:'123'}})
const all=(x:any):any[]=>[x,...(x?.children||[]).flatMap(all)]
const settings=()=>all(definition.SettingsComponent({api}))
test('sends directly without preview',async()=>{definition.start(api);await invoke();expect(uploads).toBe(1);definition.stop()})
test('settings contain sanitized stage and clear diagnostics',async()=>{definition.start(api);renderImpl=()=>{throw new TypeError('secret private text /path 123')};await invoke();let text=JSON.stringify(settings());expect(text).toContain('render');expect(text).toContain('TypeError');expect(text).not.toContain('private text');expect(text).not.toContain('/path'); const clear=settings().find(x=>x?.type==='Pressable'&&x.children[0]?.children[0]==='Clear diagnostics');clear.props.onPress();text=JSON.stringify(settings());expect(text).not.toContain('TypeError');renderImpl=()=>({base64:'R0lGODlh'});definition.stop()})
test('write failure is recorded without leaking path',async()=>{definition.start(api);writeImpl=async()=>{throw new Error('/private/path')};await invoke();const s=JSON.stringify(settings());expect(s).toContain('write: failed (Error)');expect(s).not.toContain('/private/path');writeImpl=async()=>'/cache/a.gif';definition.stop()})
test('upload failure shows status without leaking response data',async()=>{definition.start(api);fetchImpl=async()=>({ok:false,status:403});await invoke();expect(JSON.stringify(settings())).toContain('upload: failed (Error HTTP 403)');fetchImpl=async()=>({ok:true,status:200});definition.stop()})
test('new styles are selectable and passed to the renderer',async()=>{definition.start(api);let selected='';renderImpl=(options:any)=>{selected=options.style;return {base64:'R0lGODlh'}};for(const style of ['terminal','synthwave','glitch']){const button=settings().find(x=>x?.type==='Pressable'&&x.children[0]?.children[0]===style);expect(button).toBeDefined();button.props.onPress();await invoke();expect(selected).toBe(style)}definition.stop()})
