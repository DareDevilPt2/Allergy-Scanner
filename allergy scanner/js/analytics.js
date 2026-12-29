// Store-link tap counter. Sends ONLY the store id (e.g. "store-amazon") to
// GoatCounter. No page path, title, referrer, screen size or query string:
// the request is built by hand instead of loading GoatCounter's count.js,
// which would otherwise send those. Never throws; the app works if blocked.

import { ANALYTICS } from './app-config.js';

export function countUrl(code, storeId) {
  const name = `store-${storeId}`;
  const params = new URLSearchParams({ p: name, t: name, e: 'true', rnd: Math.random().toString(36).slice(2, 10) });
  return `https://${code}.goatcounter.com/count?${params.toString()}`;
}

export function countStoreTap(storeId, config = ANALYTICS) {
  try {
    const code = String(config.goatcounterCode || '').trim();
    if (!code || !/^[a-z0-9-]+$/i.test(code)) return false;
    if (!/^[a-z0-9-]+$/.test(String(storeId))) return false;
    if (typeof fetch !== 'function') return false;
    fetch(countUrl(code, storeId), {
      method: 'GET',
      mode: 'no-cors',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
