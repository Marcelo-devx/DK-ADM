export async function verifyMPSignature(request: Request, secret: string): Promise<boolean> {
  const signature = request.headers.get('x-signature') ?? '';
  const parts = Object.fromEntries(signature.split(',').map(part => {
    const index = part.indexOf('=');
    return [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }));
  if (!/^\d+$/.test(parts.ts ?? '') || !/^[a-f0-9]{64}$/i.test(parts.v1 ?? '')) return false;
  const dataId = new URL(request.url).searchParams.get('data.id');
  const requestId = request.headers.get('x-request-id');
  const manifest = `${dataId ? `id:${dataId.toLowerCase()};` : ''}${requestId ? `request-id:${requestId};` : ''}ts:${parts.ts};`;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const bytes = Uint8Array.from(parts.v1.match(/.{2}/g)!, value => parseInt(value, 16));
  return crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(manifest));
}
