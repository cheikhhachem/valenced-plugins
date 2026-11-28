import { readFileSync, writeFileSync } from 'node:fs';
import { SourceTextModule, createContext } from 'node:vm';
import { resolve, dirname } from 'node:path';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';

const root=resolve('plugins/vermillion.name-animation/js');
const context=createContext({process:undefined,Buffer:undefined,window:undefined,document:undefined,require:undefined,console});
const modules=new Map();
async function load(file) {
  if(modules.has(file)) return modules.get(file);
  const m=new SourceTextModule(readFileSync(file,'utf8'),{context,identifier:file});
  modules.set(file,m);
  await m.link((specifier, parent)=>load(resolve(dirname(parent.identifier),specifier)));
  return m;
}
const entry=await load(resolve(root,'renderer-mobile.js'));
await entry.evaluate();
const render=entry.namespace.renderMobileGif;
const font=modules.get(resolve(root,'renderer-mobile-font.js')).namespace.glyphs;
const levels=new Set(font['86'][1]);
assert.ok(levels.size>8, 'font must contain multiple antialiased coverage levels');

const timings=[];
for(const style of ['gold','chrome','ember','terminal','synthwave','glitch']) {
  const start=performance.now();
  const result=render({text:'VERMILLION',style,includeBase64:true});
  timings.push(Math.round(performance.now()-start));
  assert.equal(result.width,320); assert.equal(result.height,106); assert.equal(result.frames,24);
  assert.equal(result.durationMs,1920);
  assert.equal(Buffer.from(result.bytes).toString('ascii',0,6),'GIF89a');
  assert.deepEqual(Buffer.from(result.base64,'base64'),Buffer.from(result.bytes));
  writeFileSync(`tests/renderer-mobile-${style}.gif`,result.bytes);
  console.log(style,'bytes',result.bytes.length,'ms',timings.at(-1));
}
for(const text of ['Hello, 123!','مرحبا','éüñ']) assert.ok(render({text}).bytes.length>1000);
const maxStart=performance.now();
const max=render({text:'W'.repeat(48)});
console.log('48-character render bytes',max.bytes.length,'ms',Math.round(performance.now()-maxStart));
assert.ok(max.bytes.length<1000000);
for(const options of [{text:''},{text:'x'.repeat(49)},{text:'🙂'},{text:'a',style:'nope'},{text:'a',speed:'nope'}]) assert.throws(()=>render(options));
assert.equal(render({text:'a',speed:'fast'}).durationMs,1200);
console.log('isolated globals disabled; tests passed; host RSS MB',Math.round(process.memoryUsage().rss/1024/1024));
