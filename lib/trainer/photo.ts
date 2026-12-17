/** The WebP encoding if the browser made one (those that can't encode WebP quietly return PNG), else JPEG. */
export function pickEncoding(webp: string, jpeg: () => string): string {
  return webp.startsWith('data:image/webp') ? webp : jpeg();
}

/** File extension for a stored upload's type. */
export function extFor(type: string): string {
  return type === 'application/pdf' ? 'pdf' : type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg';
}

/**
 * Shrink a camera photo (longest side ≤ 1280 px) to WebP, or JPEG where the browser can't make WebP, so it
 * uploads fast and fits the offline queue. WebP is about a third smaller than JPEG at the same quality.
 */
export async function shrinkPhoto(file: Blob, max = 1280, quality = 0.7): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return pickEncoding(canvas.toDataURL('image/webp', quality), () => canvas.toDataURL('image/jpeg', quality));
}

/** Turn a base64 data URL back into a Blob without fetch(): the page's CSP keeps data: out of connect-src. */
export function dataUrlToBlob(dataUrl: string): Blob {
  const m = /^data:([^;,]*);base64,(.*)$/.exec(dataUrl);
  if (!m) throw new Error('not_a_data_url');
  const [, type, b64 = ''] = m;
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: type || 'image/jpeg' });
}
