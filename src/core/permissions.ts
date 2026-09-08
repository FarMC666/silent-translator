/**
 * Runtime host-permission helper (docs/PLAN.md §4 / §14.6).
 *
 * Provider endpoints are user-defined and unknown at build time, so we request
 * their origin at runtime (must be inside a user gesture, e.g. the translate
 * button click). Granted origins are tracked in storage.grantedHosts so the UI
 * can show what has been authorized (minimal-permission posture, §11).
 */

import { loadState, updateState, type StorageArea } from './storage';

/** Turn an endpoint URL into a permission origin pattern, e.g. "https://api.deepl.com/*". */
export function originFromEndpoint(endpoint: string): string {
  const url = new URL(endpoint);
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname) {
    throw new TypeError('Provider endpoint must be an HTTP or HTTPS URL');
  }
  return `${url.protocol}//${url.host}/*`;
}

/**
 * Ensure the extension holds host permission for the given endpoint's origin.
 * Returns true if already granted or newly granted; false if the user declined.
 */
export async function ensureHostPermission(
  endpoint: string,
  area?: StorageArea,
): Promise<boolean> {
  const origin = originFromEndpoint(endpoint);

  const has = await chrome.permissions.contains({ origins: [origin] });
  if (!has) {
    const granted = await chrome.permissions.request({ origins: [origin] });
    if (!granted) return false;
  }

  await updateState((draft) => {
    if (!draft.grantedHosts.includes(origin)) draft.grantedHosts.push(origin);
  }, area);
  return true;
}

/** List origins currently recorded as granted. */
export async function listGrantedHosts(area?: StorageArea): Promise<string[]> {
  const state = await loadState(area);
  return state.grantedHosts;
}
