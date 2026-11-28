import { test, expect, mock } from 'bun:test'
let definition: any, command: any, unregisters = 0, preview: any, writes = 0, removes = 0, tokenReads = 0, uploads = 0, state: any[] = [], stateIndex = 0
;(globalThis as any).plugin = (x: any) => (definition = x)
mock.module('@valenced/components/Page', () => ({default: 'Page'}))
mock.module('@valenced/discord/design', () => ({Design: {BottomSheet:'BottomSheet'}}))
mock.module('@valenced/discord/native', () => ({FileModule: {writeFile: async () => {writes++; return '/cache/animation.gif'}, removeFile: async () => {removes++}}}))
mock.module('../js/renderer-mobile.js', () => ({renderMobileGif: () => ({base64: 'R0lGODlh'})}))
const React = {createElement: (type:any, props:any, ...children:any[]) => ({type, props:props || {}, children}), useState: (initial:any) => {const i=stateIndex++; if (!(i in state)) state[i]=initial; return [state[i], (v:any)=>state[i]=v]}, useEffect: (fn:any) => {cleanupEffect = fn()}}
let cleanupEffect: any
let openImpl: any = async (p: any) => {preview=(await p).default}
let hideCount = 0
const api = {commands:{commands:{registerCommand: (c:any) => { command=c; return () => unregisters++ }}}, plugin:{reportError: (e:any) => {throw e}}, unscoped:{react:{React,ReactNative:{Text:'Text',Image:'Image',Pressable:'Pressable'}}, modules:{finders:{filters:{withProps:()=>null},lookupModule:()=>[{getToken:()=>{tokenReads++; return 'secret'}}]}}, discord:{actions:{ToastActionCreators:{open:()=>{}},ActionSheetActionCreators:{openLazy:(p:any,key:any)=>openImpl(p,key),hideActionSheet:()=>{hideCount++}}}}}}
;(globalThis as any).fetch = async () => {uploads++;return {ok:true,status:200}}
await import('../js/index.ts')
const tick = () => new Promise(r=>setTimeout(r,0))
const invoke = () => command.execute([{name:'text',value:'Example'}],{channel:{id:'123'}})
function tree() {stateIndex=0;return preview()}
function descendants(t:any):any[] {return [t,...(t?.children || []).flatMap(descendants)]}
function button(t:any, label:string) {return descendants(t).find(x=>x?.type==='Pressable' && x.children[0]?.children[0]===label)}
test('registers once and unregisters on stop', () => {definition.start(api); definition.start(api); expect(command.name).toBe('nameanimation'); definition.stop(); definition.stop(); expect(unregisters).toBe(1)})
test('cancel and stop before confirmation never authorize or upload', async () => {
 definition.start(api); let pending=invoke(); await tick(); let t=tree(); expect(button(t,'Send GIF').props.disabled).toBe(true); button(t,'Cancel').props.onPress(); await pending; expect(tokenReads).toBe(0); expect(uploads).toBe(0); expect(removes).toBe(1)
 pending=invoke(); await tick(); definition.stop(); await pending; expect(tokenReads).toBe(0); expect(uploads).toBe(0); expect(removes).toBe(2)
})
test('loaded preview requires explicit send', async () => {
 definition.start(api); state=[]; const pending=invoke(); await tick(); let t=tree(); descendants(t).find(x=>x?.type==='Image').props.onLoad(); t=tree(); expect(button(t,'Send GIF').props.disabled).toBe(false); button(t,'Send GIF').props.onPress(); await pending; expect(tokenReads).toBe(1); expect(uploads).toBe(1); expect(writes).toBe(3); expect(removes).toBe(3); definition.stop()
})

test('rejected lazy sheet fails closed and releases the run', async () => {
 definition.start(api); openImpl = () => Promise.reject(Error('failure'));
 const pending=invoke(); const outcome=await Promise.race([pending.then(()=>'done'),new Promise(r=>setTimeout(()=>r('hung'),40))]);
 expect(outcome).toBe('done'); definition.stop(); openImpl=async (p:any)=>{preview=(await p).default};
});
test('old sheet callbacks cannot hide or release a restarted run', async () => {
 definition.start(api); const old=invoke(); await tick(); const oldTree=tree(); definition.stop();
 definition.start(api); const current=invoke(); await tick(); const currentTree=tree(); const hides=hideCount;
 button(oldTree,'Cancel').props.onPress(); expect(hideCount).toBe(hides);
 const before=writes; await invoke(); expect(writes).toBe(before);
 button(currentTree,'Cancel').props.onPress(); await Promise.all([old,current]); definition.stop();
});

test('dismissal settles without authorization', async () => {
 definition.start(api); const before=tokenReads; const pending=invoke(); await tick(); tree(); cleanupEffect(); await pending;
 expect(tokenReads).toBe(before); definition.stop();
});
test('sheet that never mounts times out without authorization', async () => {
 const original = globalThis.setTimeout; let timeout: any;
 globalThis.setTimeout = ((fn:any, ms:any) => { if (ms === 30000) { timeout=fn; return 123 as any } return original(fn,ms) }) as any;
 definition.start(api); openImpl=()=>new Promise(()=>{}); const before=tokenReads; const pending=invoke(); await tick();
 expect(typeof timeout).toBe('function'); timeout(); await pending; expect(tokenReads).toBe(before);
 definition.stop(); globalThis.setTimeout=original; openImpl=async (p:any)=>{preview=(await p).default};
});
test('preview render failure closes without authorization', async () => {
 definition.start(api); const pending=invoke(); await tick(); const original=React.createElement;
 React.createElement=()=>{throw Error('mount failure')}; const before=tokenReads; tree(); React.createElement=original; await pending;
 expect(tokenReads).toBe(before); definition.stop();
});

test('successive previews use distinct sheet keys', async () => {
 const keys:string[]=[]; openImpl=async (p:any, key:string)=>{keys.push(key); preview=(await p).default};
 definition.start(api); let pending=invoke(); await tick(); button(tree(),'Cancel').props.onPress(); await pending;
 pending=invoke(); await tick(); button(tree(),'Cancel').props.onPress(); await pending;
 expect(keys[0]).not.toBe(keys[1]); definition.stop(); openImpl=async (p:any)=>{preview=(await p).default};
});

test('owned command library decorates, registers, and unregisters this command', async () => {
 let library: any; const oldPlugin=(globalThis as any).plugin; let original=(_types:any)=>[{id:'-1',type:1}];
 const module = {getBuiltInCommands: (...args:any[])=>original(...args)};
 mock.module('@valenced/modules/finders',()=>({getModules:(_filter:any, cb:any)=>{cb(module); return ()=>{} }}));
 mock.module('@valenced/modules/finders/filters',()=>({withProps:()=>null}));
 mock.module('@valenced/patcher',()=>({instead:(target:any,key:string,cb:any)=>{const before=target[key]; target[key]=(...args:any[])=>cb(args,before); return ()=>{target[key]=before}}}));
 (globalThis as any).plugin=(x:any)=>(library=x); await import('../../vermillion.command-lib/js/index.ts'); (globalThis as any).plugin=oldPlugin;
 const decorated:any={api:{}}; library.start({decorate:(fn:any)=>fn(decorated)});
 const commandDefinition=(await import('../js/index.ts')).createCommand(api);
 const remove=decorated.api.commands.commands.registerCommand(commandDefinition);
 expect(module.getBuiltInCommands(1).includes(commandDefinition)).toBe(true);
 expect(typeof remove).toBe('function'); remove(); expect(module.getBuiltInCommands(1).includes(commandDefinition)).toBe(false); library.stop();
});
