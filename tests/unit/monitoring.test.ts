import { describe, expect, it, vi } from 'vitest';
import { buildEnvelope, parseDsn, scrub, sendToSentry } from '@/supabase/functions/_shared/sentry.ts';

const DSN = 'https://abc123@o42.ingest.sentry.io/4507';

describe('parseDsn', () => {
  it('splits a Sentry DSN into the envelope endpoint and key', () => {
    expect(parseDsn(DSN)).toEqual({ endpoint: 'https://o42.ingest.sentry.io/api/4507/envelope/', key: 'abc123' });
  });
  it('null for empty or broken values', () => {
    expect(parseDsn('')).toBeNull();
    expect(parseDsn(undefined)).toBeNull();
    expect(parseDsn('not a dsn')).toBeNull();
  });
});

describe('scrub', () => {
  it('removes phone numbers and 6-digit codes from text sent to Sentry', () => {
    expect(scrub('member +91 94460 22871 failed with 418203')).toBe('member [number] failed with [number]');
    expect(scrub('row 12 of 40')).toBe('row 12 of 40');
  });
  it('removes email addresses', () => {
    expect(scrub('Email address "owner@flex-zone.in" is invalid')).toBe('Email address "[email]" is invalid');
  });
});

describe('buildEnvelope', () => {
  it('is three JSON lines: header, item header, event', () => {
    const lines = buildEnvelope({ event_id: 'e1', message: 'x' }, DSN).split('\n');
    expect(lines).toHaveLength(3);
    expect(JSON.parse(lines[0]!)).toMatchObject({ event_id: 'e1', dsn: DSN });
    expect(JSON.parse(lines[1]!)).toEqual({ type: 'event' });
    expect(JSON.parse(lines[2]!)).toEqual({ event_id: 'e1', message: 'x' });
  });
});

describe('sendToSentry', () => {
  it('does nothing without a DSN', async () => {
    const f = vi.fn();
    await sendToSentry(undefined, new Error('boom'), {}, f);
    expect(f).not.toHaveBeenCalled();
  });
  it('posts a scrubbed exception event with tags', async () => {
    const f = vi.fn(async () => new Response(''));
    await sendToSentry(DSN, new Error('code 418203 wrong for 9446022871'), { app: 'member', where: '/m/' }, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://o42.ingest.sentry.io/api/4507/envelope/?sentry_key=abc123&sentry_version=7');
    const event = JSON.parse(String(init.body).split('\n')[2]!);
    expect(event.exception.values[0]).toMatchObject({ type: 'Error', value: 'code [number] wrong for [number]' });
    expect(event.tags).toEqual({ app: 'member', where: '/m/' });
    expect(event.level).toBe('error');
  });
  it('never throws, even if the network fails', async () => {
    await expect(sendToSentry(DSN, 'x', {}, (async () => { throw new Error('offline'); }) as unknown as typeof fetch)).resolves.toBeUndefined();
  });
});
