'use client';

import { Button } from '@/components/ui/Button';
import { shareOrWhatsApp } from '@/lib/pwa/native';

/** "Share…": the phone's share sheet (any app), or WhatsApp where the browser has no Web Share. */
export function ShareButton({ title, text, url, phone, label = 'Share…' }: { title: string; text: string; url?: string; phone?: string; label?: string }) {
  return <Button size="sm" variant="line" onClick={() => void shareOrWhatsApp({ title, text, url }, { phone })}>{label}</Button>;
}
