'use client';

import { useEffect, useState } from 'react';
import type { AppKind } from '@/lib/types';
import { supabaseBrowser } from '@/lib/supabase/client';
import { dataUrlToBlob, extFor, shrinkPhoto } from '@/lib/trainer/photo';

type Bucket = 'branding' | 'checklists' | 'receipts' | 'members';
export type UploadResult = { ok: true; path: string } | { ok: false; error: string };

/** Photos are shrunk first (WebP, or JPEG where the browser can't make WebP); PDFs go up as they are. storage-js needs an ArrayBuffer (a Blob is sent as multipart). */
export async function uploadFile(app: AppKind, bucket: Bucket, folder: string, file: File): Promise<UploadResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return { ok: false, error: 'offline' };
  const pdf = file.type === 'application/pdf';
  if (!pdf && !file.type.startsWith('image/')) return { ok: false, error: 'bad_file' };
  const body = pdf ? file : dataUrlToBlob(await shrinkPhoto(file));
  if (body.size > 5 * 1024 * 1024) return { ok: false, error: 'photo_too_big' };
  const type = pdf ? 'application/pdf' : body.type || 'image/jpeg';
  const path = `${folder}/${crypto.randomUUID()}.${extFor(type)}`;
  const { error } = await supabaseBrowser(app).storage.from(bucket).upload(path, await body.arrayBuffer(), { contentType: type });
  return error ? { ok: false, error: 'upload_failed' } : { ok: true, path };
}

/** A displayable URL for a stored file: public URL for branding, a downloaded object URL for private buckets. */
export function useFileUrl(app: AppKind, bucket: Bucket, path: string | null): string | null {
  const [url, setUrl] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    if (!path || bucket === 'branding') return;
    let gone = false; let made: string | null = null;
    void supabaseBrowser(app).storage.from(bucket).download(path).then(({ data }) => {
      if (gone || !data) return;
      made = URL.createObjectURL(data);
      setUrl({ path, url: made });
    });
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [app, bucket, path]);
  if (!path) return null;
  if (bucket === 'branding') return supabaseBrowser(app).storage.from(bucket).getPublicUrl(path).data.publicUrl;
  return url?.path === path ? url.url : null;
}
