import { en, type MsgKey } from './en';

/** t('home.hi', { name: 'Aparna' }) → "Hi, Aparna". One language today; the key set is the contract for the next. */
export function t(key: MsgKey, vars: Record<string, string | number> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}
export type { MsgKey };
