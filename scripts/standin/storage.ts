// Storage-lite: upload and read objects, with the bucket rules (storage.objects RLS) checked as the caller.
// Bytes live on disk under STANDIN_STORAGE_DIR/<db>/<bucket>/<name>; storage.objects holds the row the policies see.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, normalize } from 'node:path';
import type { Pool } from 'pg';
import type { Claims } from './jwt.ts';
import { asCaller } from './rest.ts';

const ROOT = process.env.STANDIN_STORAGE_DIR ?? '/tmp/gympulse-standin-storage';
const SAFE = /^[A-Za-z0-9._\-/]+$/;

function where(db: string, bucket: string, name: string): string | null {
  if (!SAFE.test(bucket) || !SAFE.test(name) || name.includes('..') || name.startsWith('/')) return null;
  return normalize(join(ROOT, db, bucket, name));
}

export async function handleStorage(pool: Pool, db: string, claims: Claims, method: string, path: string, body: Buffer, contentType: string):
  Promise<{ status: number; body?: unknown; bytes?: Buffer; type?: string }> {
  // POST|PUT /object/<bucket>/<name>   GET /object/[authenticated/]<bucket>/<name> (storage-js download uses the bare form)   GET /object/public/<bucket>/<name>
  const m = /^\/object\/(?:(authenticated|public)\/)?([^/]+)\/(.+)$/.exec(path);
  if (!m) return { status: 404, body: { error: 'not_found' } };
  const [, mode, bucket, name] = m as unknown as [string, string | undefined, string, string];
  const file = where(db, bucket, decodeURIComponent(name));
  if (!file) return { status: 400, body: { error: 'bad_path' } };
  const key = decodeURIComponent(name);

  if ((method === 'POST' || method === 'PUT') && !mode) {
    const b = await pool.query<{ file_size_limit: string | null; allowed_mime_types: string[] | null }>('select file_size_limit, allowed_mime_types from storage.buckets where id = $1', [bucket]);
    const rule = b.rows[0];
    if (!rule) return { status: 404, body: { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' } };
    if (rule.file_size_limit && body.length > Number(rule.file_size_limit)) return { status: 413, body: { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' } };
    const type = contentType.split(';')[0]!.trim();
    if (rule.allowed_mime_types && !rule.allowed_mime_types.includes(type)) return { status: 415, body: { statusCode: '415', error: 'invalid_mime_type', message: `mime type ${type} is not supported` } };
    try {
      const id = await asCaller(pool, claims, async (c) => {
        await c.query('delete from storage.objects where bucket_id = $1 and name = $2', [bucket, key]);
        return (await c.query<{ id: string }>(`insert into storage.objects (bucket_id, name, owner, metadata) values ($1, $2, nullif($3, '')::uuid, $4) returning id`,
          [bucket, key, claims.sub ?? '', JSON.stringify({ mimetype: type, size: body.length })])).rows[0]!.id;
      });
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, body);
      return { status: 200, body: { Key: `${bucket}/${key}`, Id: id } };
    } catch (e) {
      const code = (e as { code?: string }).code;
      return code === '42501'
        ? { status: 403, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } }
        : { status: 400, body: { statusCode: '400', error: 'error', message: (e as Error).message } };
    }
  }

  if (method === 'GET') {
    const row = mode === 'public'
      ? (await pool.query('select o.metadata from storage.objects o join storage.buckets b on b.id = o.bucket_id where b.public and o.bucket_id = $1 and o.name = $2', [bucket, key])).rows[0]
      : await asCaller(pool, claims, async (c) => (await c.query('select metadata from storage.objects where bucket_id = $1 and name = $2', [bucket, key])).rows[0]);
    if (!row) return { status: 404, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } };
    try {
      return { status: 200, bytes: await readFile(file), type: (row.metadata as { mimetype?: string } | null)?.mimetype ?? 'application/octet-stream' };
    } catch {
      return { status: 404, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } };
    }
  }
  return { status: 405, body: { error: 'method_not_allowed' } };
}
