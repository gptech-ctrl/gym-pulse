const KEY = 'gp-device';

/** "Android · Chrome", "iPhone · Safari" — shown to the gym when it manages a member's phones. */
export function deviceLabel(ua: string): string {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return [os, browser].filter(Boolean).join(' · ') || 'Browser';
}

function idbGet(): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open('gympulse', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => resolve(null);
      open.onsuccess = () => {
        const req = open.result.transaction('kv').objectStore('kv').get(KEY);
        req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
        req.onerror = () => resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}

function idbSet(v: string) {
  try {
    const open = indexedDB.open('gympulse', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onsuccess = () => open.result.transaction('kv', 'readwrite').objectStore('kv').put(v, KEY);
  } catch {
    /* private mode: localStorage copy is enough */
  }
}

/** A random id for this phone, kept in localStorage and IndexedDB so clearing one doesn't make a "new phone". */
export async function getDeviceId(): Promise<string> {
  let id = localStorage.getItem(KEY) ?? (await idbGet());
  if (!id) id = crypto.randomUUID();
  localStorage.setItem(KEY, id);
  idbSet(id);
  return id;
}
