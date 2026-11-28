const test = require('node:test');
const assert = require('node:assert/strict');
const { deliverGif } = require('../js/delivery.ts');
function harness(answer = true) {
  const calls = []; const fields = [];
  return { calls, fields, deps: {
    files: { async writeFile(...args) { calls.push(['write', ...args]); return '/cache/name.gif'; }, async removeFile(...args) { calls.push(['remove', ...args]); } },
    async confirmPreview(info) { calls.push(['confirm', info]); return answer; },
    getToken() { calls.push(['token']); return 'mock-secret'; },
    async fetch(url, init) { calls.push(['fetch', url, init.method, init.headers.Authorization === 'mock-secret']); return {ok: true, status: 200}; },
    createFormData() { return { append(...args) { fields.push(args); } }; }
  }};
}
const input = {channelId: '123456789', base64: 'R0lGODlh'};
test('cancel never reads token or sends and cleans up', async () => {
 const h = harness(false); assert.equal(await deliverGif(h.deps, input), 'cancelled');
 assert.deepEqual(h.calls.map(c => c[0]), ['write','confirm','remove']); assert.equal(h.calls[1][1].uri, 'file:///cache/name.gif');
});
test('explicit confirmation uploads GIF to Discord then cleans up', async () => {
 const h = harness(); assert.equal(await deliverGif(h.deps, input), 'sent');
 assert.deepEqual(h.calls.map(c => c[0]), ['write','confirm','token','fetch','remove']);
 assert.equal(h.calls[3][1], 'https://discord.com/api/v9/channels/123456789/messages'); assert.equal(h.calls[3][3], true);
 assert.equal(JSON.parse(h.fields[0][1]).attachments[0].filename, 'name.gif'); assert.deepEqual(h.fields[1], ['files[0]', {uri:'file:///cache/name.gif', type:'image/gif', name:'name.gif'}]);
});
test('confirmation errors do not authorize or send', async () => {
 const h = harness(); h.deps.confirmPreview = async () => { throw Error('closed'); }; await assert.rejects(deliverGif(h.deps, input));
 assert.deepEqual(h.calls.map(c => c[0]), ['write','remove']);
});
test('upload errors redact exception and cleanup', async () => {
 const h = harness(); h.deps.fetch = async () => {throw Error('mock-secret');};
 await assert.rejects(deliverGif(h.deps, input), {message:'Discord upload failed.'}); assert.equal(h.calls.at(-1)[0], 'remove');
});
test('invalid input is rejected before filesystem or network', async () => {
 const h = harness(); await assert.rejects(deliverGif(h.deps, {...input, channelId:'../bad'})); await assert.rejects(deliverGif(h.deps, {...input, base64:'?'})); assert.equal(h.calls.length, 0);
});

test('abort after confirmation prevents authorization and send', async () => {
 const h = harness(); const controller = new AbortController();
 h.deps.confirmPreview = async () => { controller.abort(); return true; };
 assert.equal(await deliverGif(h.deps, {...input, signal: controller.signal}), 'cancelled');
 assert.deepEqual(h.calls.map(c => c[0]), ['write','remove']);
});
test('in-flight upload receives abort signal and cleans only after it settles', async () => {
 const h = harness(); const controller = new AbortController(); let finish, received;
 h.deps.fetch = async (_url, init) => { received = init.signal; return new Promise(resolve => { finish = resolve; }); };
 const pending = deliverGif(h.deps, {...input, signal: controller.signal});
 while (!finish) await new Promise(resolve => setTimeout(resolve, 0));
 controller.abort(); assert.equal(received, controller.signal); assert.equal(received.aborted, true);
 assert.equal(h.calls.some(c => c[0] === 'remove'), false); finish({ok:true,status:200});
 assert.equal(await pending, 'cancelled'); assert.equal(h.calls.at(-1)[0], 'remove');
});
test('failed write still attempts cleanup of its unique path', async () => {
 const h = harness(); h.deps.files.writeFile = async (...args) => { h.calls.push(['write', ...args]); throw Error('write failed'); };
 await assert.rejects(deliverGif(h.deps, input)); assert.equal(h.calls.at(-1)[0], 'remove');
 assert.equal(h.calls[0][2], h.calls.at(-1)[2]);
});
