// Direct local-file delivery; callers own cancellation and diagnostics.
export type DeliveryDependencies = {
  files: {
    writeFile(location: 'cache', path: string, data: string, encoding: 'base64'): Promise<string>;
    removeFile(location: 'cache', path: string): Promise<unknown> | unknown;
  };
  onStage?(stage: 'write' | 'token' | 'upload'): void;
  getToken(): string;
  fetch(url: string, init: { method: string; headers: { Authorization: string }; body: FormData; signal?: AbortSignal }): Promise<{ ok: boolean; status: number }>;
  createFormData(): FormData;
};

export class UploadStatusError extends Error {
  readonly status: number;
  constructor(status: number) { super('HTTP_ERROR'); this.status = Number.isInteger(status) && status >= 100 && status <= 599 ? status : 0; }
}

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
    deps.onStage?.('write');
    writeAttempted = true;
    const result = await deps.files.writeFile('cache', path, input.base64, 'base64');
    if (input.signal?.aborted) return 'cancelled';
    if (!result || (result.includes('://') && !result.startsWith('file://'))) throw new Error('Invalid local file path.');
    const uri = result.startsWith('file://') ? result : `file://${result}`;
    if (input.signal?.aborted) return 'cancelled';
    deps.onStage?.('token');
    let token: string;
    try { token = deps.getToken(); } catch { throw new Error('TOKEN_UNAVAILABLE'); }
    if (!token) throw new Error('TOKEN_UNAVAILABLE');
    if (input.signal?.aborted) return 'cancelled';
    deps.onStage?.('upload');
    const form = deps.createFormData();
    form.append('payload_json', JSON.stringify({ content: '', channel_id: input.channelId, type: 0, attachments: [{ id: '0', filename }], nonce: Date.now().toString() }));
    form.append('files[0]', { uri, type: 'image/gif', name: filename } as any);
    let response: { ok: boolean; status: number };
    try {
      response = await deps.fetch(`https://discord.com/api/v9/channels/${input.channelId}/messages`, { method: 'POST', headers: { Authorization: token }, body: form, signal: input.signal });
    } catch {
      if (input.signal?.aborted) return 'cancelled';
      throw new Error('Discord upload failed.');
    }
    if (input.signal?.aborted) return 'cancelled';
    if (!response.ok) throw new UploadStatusError(response.status);
    return 'sent';
  } finally {
    if (writeAttempted) {
      try { await deps.files.removeFile('cache', path); } catch { /* best-effort cache cleanup */ }
    }
  }
}
