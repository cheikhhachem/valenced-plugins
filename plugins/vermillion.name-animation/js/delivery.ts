// Local-file delivery prototype. The caller must provide a real preview/confirmation UI.
// No network request or token access occurs unless that UI returns exactly true.
export type DeliveryDependencies = {
  files: {
    writeFile(location: 'cache', path: string, data: string, encoding: 'base64'): Promise<string>;
    removeFile(location: 'cache', path: string): Promise<unknown> | unknown;
  };
  confirmPreview(info: { uri: string; filename: string; channelId: string }): Promise<boolean>;
  getToken(): string;
  fetch(url: string, init: { method: string; headers: { Authorization: string }; body: FormData; signal?: AbortSignal }): Promise<{ ok: boolean; status: number }>;
  createFormData(): FormData;
};

export async function deliverGif(
  deps: DeliveryDependencies,
  input: { channelId: string; base64: string; signal?: AbortSignal },
): Promise<'sent' | 'cancelled'> {
  if (!/^\d{1,20}$/.test(input.channelId)) throw new Error('Invalid channel ID.');
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.base64) || !input.base64) throw new Error('Invalid GIF data.');
  const filename = 'name.gif';
  const path = `rain/name-animation/${Date.now()}-${Math.random().toString(36).slice(2)}.gif`;
  let writeAttempted = false;
  try {
    if (input.signal?.aborted) return 'cancelled';
    writeAttempted = true;
    const result = await deps.files.writeFile('cache', path, input.base64, 'base64');
    if (input.signal?.aborted) return 'cancelled';
    if (!result || (result.includes('://') && !result.startsWith('file://'))) throw new Error('Invalid local file path.');
    const uri = result.startsWith('file://') ? result : `file://${result}`;
    if (await deps.confirmPreview({ uri, filename, channelId: input.channelId }) !== true || input.signal?.aborted) return 'cancelled';
    const form = deps.createFormData();
    form.append('payload_json', JSON.stringify({ content: '', channel_id: input.channelId, type: 0, attachments: [{ id: '0', filename }], nonce: Date.now().toString() }));
    form.append('files[0]', { uri, type: 'image/gif', name: filename } as any);
    let token: string;
    try { token = deps.getToken(); } catch { throw new Error('Discord authorization is unavailable.'); }
    if (!token) throw new Error('Discord authorization is unavailable.');
    let response: { ok: boolean; status: number };
    try {
      response = await deps.fetch(`https://discord.com/api/v9/channels/${input.channelId}/messages`, { method: 'POST', headers: { Authorization: token }, body: form, signal: input.signal });
    } catch {
      if (input.signal?.aborted) return 'cancelled';
      throw new Error('Discord upload failed.');
    }
    if (input.signal?.aborted) return 'cancelled';
    if (!response.ok) throw new Error(`Discord upload failed (HTTP ${Number(response.status) || 0}).`);
    return 'sent';
  } finally {
    if (writeAttempted) {
      try { await deps.files.removeFile('cache', path); } catch { /* best-effort cache cleanup */ }
    }
  }
}
