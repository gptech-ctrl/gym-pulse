// No imports: the web app loads this in every sign-in bundle, so it must not pull in a schema library.

/** Spec §9: at least 8 characters, not all digits. */
export function isStrongPassword(p: string): boolean {
  return p.length >= 8 && !/^\d+$/.test(p);
}
