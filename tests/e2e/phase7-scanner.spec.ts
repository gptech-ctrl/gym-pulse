import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import QRCode from 'qrcode';
import { expect, sql, test } from './fixtures';
import { memberSignIn, onShift, quiet, trainerIn } from './helpers';

// One run per project is enough: the fake camera is the same for phone and desktop layouts.
test.skip(({ isMobile }) => !isMobile, 'camera flow runs in the phone project');

/** A few seconds of video showing one QR code, for Chromium's fake camera. */
async function qrVideo(text: string): Promise<string> {
  const dir = mkdtempSync(join(tmpdir(), 'gp-qr-'));
  const png = join(dir, 'qr.png');
  const y4m = join(dir, 'qr.y4m');
  await QRCode.toFile(png, text, { width: 480, margin: 2 });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-loop', '1', '-i', png, '-vf', 'scale=480:480,pad=640:480:80:0:white', '-t', '3', '-r', '10', '-pix_fmt', 'yuv420p', y4m]);
  return y4m;
}

async function withCamera(baseURL: string, video: string, ua?: string) {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`] });
  const context = await browser.newContext({ baseURL, viewport: { width: 393, height: 852 }, permissions: ['camera'], userAgent: ua, hasTouch: true });
  const page = await context.newPage();
  await quiet(page);
  return { browser, page };
}

test('member taps Scan QR code, reads the desk QR with the camera, and is checked in', async ({ baseURL }) => {
  const [b] = await sql<{ checkin_token: string }>(`select checkin_token from branches where name = 'Iron Temple Fitness'`);
  const { browser, page } = await withCamera(baseURL!, await qrVideo(`${new URL(baseURL!).origin}/m/checkin/?t=${b!.checkin_token}`));
  try {
    await memberSignIn(page, '9446022871', '418203');
    await page.waitForURL(/\/m\/$/);
    await page.goto('/m/?action=checkin'); // the Home-screen shortcut
    await page.waitForURL(/\/m\/checkin\/\?scan=1$/);
    await expect(page.getByRole('dialog')).toContainText('nothing is recorded');
    await page.getByRole('button', { name: 'Open camera' }).click();
    await expect(page.getByRole('heading', { name: "You're checked in" })).toBeVisible({ timeout: 15_000 });
    const [c] = await sql<{ n: number }>(`select count(*)::int n from checkins c join members m on m.id = c.member_id where m.member_no = 'IT-1001' and c.method = 'qr' and c.day = public.gym_today(m.gym_id)`);
    expect(c!.n).toBe(1);
  } finally {
    await browser.close();
  }
});

test('trainer scanning a member check-in QR for a sticker task is told it is the wrong code', async ({ baseURL }) => {
  await sql(`delete from public.checklist_done`);
  const { browser, page } = await withCamera(baseURL!, await qrVideo(`${new URL(baseURL!).origin}/m/checkin/?t=whatever`));
  try {
    await onShift(page, 'Neethu S.', sql as never);
    await trainerIn(page);
    await page.goto('/t/checklist/');
    await page.getByRole('list', { name: 'Tasks' }).getByRole('listitem').filter({ hasText: 'Lights, AC and music on' }).getByRole('button', { name: 'Scan sticker' }).click();
    await page.getByRole('button', { name: 'Open camera' }).click();
    await expect(page.getByRole('dialog').getByRole('status')).toHaveText('That’s not a checklist sticker.', { timeout: 15_000 });
  } finally {
    await browser.close();
  }
});
