import { describe, expect, it } from 'vitest';
import { dataUrlToBlob } from '@/lib/trainer/photo';

// Photos are decoded locally: the page's CSP does not let fetch() read data: URLs.
describe('dataUrlToBlob', () => {
  it('decodes a base64 JPEG data URL to its bytes and type', async () => {
    const blob = dataUrlToBlob('data:image/jpeg;base64,/9j/AQID');
    expect(blob.type).toBe('image/jpeg');
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 0x01, 0x02, 0x03]);
  });
  it('defaults the type to JPEG when the header has none', () => {
    expect(dataUrlToBlob('data:;base64,AA==').type).toBe('image/jpeg');
  });
  it('refuses anything that is not a base64 data URL', () => {
    expect(() => dataUrlToBlob('https://evil.example/x.jpg')).toThrow();
  });
});
