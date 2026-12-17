/**
 * Keeps what the user typed across a session expiry: the form fields on the page are saved before signing out,
 * and filled back in when the same person signs in again and lands on the same page. Never restored for a
 * different account, and dropped after a day. Passwords, PINs and files are never saved.
 */
export type Draft = { path: string; userId: string | null; at: number; fields: Record<string, string | boolean> };

const KEY = 'gp-draft';
const MAX_AGE = 24 * 60 * 60 * 1000;
const SKIP = new Set(['password', 'hidden', 'file', 'submit', 'button', 'reset', 'image']);

type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

function controls(root: ParentNode): Control[] {
  return Array.from(root.querySelectorAll<Control>('input, textarea, select')).filter((el) => {
    if (el instanceof HTMLInputElement && SKIP.has(el.type)) return false;
    const hint = `${el.getAttribute('name') ?? ''} ${el.getAttribute('autocomplete') ?? ''} ${el.getAttribute('aria-label') ?? ''}`.toLowerCase();
    return !/pin|password|otp|one-time-code/.test(hint);
  });
}

function labelOf(el: Control): string {
  const byFor = el.id ? el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : null;
  return (el.getAttribute('name') || el.getAttribute('aria-label') || byFor || el.getAttribute('placeholder') || el.tagName).trim();
}

/** Stable names for the page's fields: label + position among fields with the same label. */
function keyed(root: ParentNode): [string, Control][] {
  const seen = new Map<string, number>();
  return controls(root).map((el) => {
    const base = `${el.tagName.toLowerCase()}:${labelOf(el)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return [`${base}#${n}`, el];
  });
}

export function snapshotFields(root: ParentNode): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const [k, el] of keyed(root)) {
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
      if (el.checked !== el.defaultChecked) out[k] = el.checked;
    } else if (el.value && el.value !== (el as HTMLInputElement).defaultValue) {
      out[k] = el.value;
    }
  }
  return out;
}

/** Sets a value so React's controlled inputs see it (through the native setter and a real input event). */
function setValue(el: Control, v: string | boolean) {
  if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) {
    if (el.checked !== v) el.click();
    return;
  }
  const proto = Object.getPrototypeOf(el) as object;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, String(v));
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
}

/** Fills back what it can; returns how many fields were restored. */
export function restoreFields(root: ParentNode, fields: Record<string, string | boolean>): number {
  let n = 0;
  for (const [k, el] of keyed(root)) {
    if (k in fields) {
      setValue(el, fields[k]!);
      n++;
    }
  }
  return n;
}

export function saveDraft(store: Storage, d: Draft) {
  if (Object.keys(d.fields).length) store.setItem(KEY, JSON.stringify(d));
}

/** The saved draft for this page and person, if any (a stale or other person's draft is deleted). */
export function takeDraft(store: Storage, path: string, userId: string | null, now = Date.now()): Draft | null {
  let d: Draft | null = null;
  try { d = JSON.parse(store.getItem(KEY) ?? 'null') as Draft | null; } catch { /* broken: drop it */ }
  if (!d) return null;
  if (now - d.at > MAX_AGE || (d.userId && userId && d.userId !== userId)) {
    store.removeItem(KEY);
    return null;
  }
  return d.path === path ? d : null;
}

export const clearDraft = (store: Storage) => store.removeItem(KEY);
