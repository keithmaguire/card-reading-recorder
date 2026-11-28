// Shared URL policy. The artifact builder emits deployment-config.js only.
import { BASE, ROOT_DECK_IDS } from './deployment-config.js';
export { BASE };
export const deploymentId = BASE === '/' ? '' : `repo-${Array.from(BASE, c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}-`;
export const resourceUrl = path => BASE + path.replace(/^\//, '');
export const routePath = (location = globalThis.location) => BASE === '/' ? location.pathname : (location.hash.slice(1) || '/');
export const routeUrl = path => BASE === '/' ? path : `${BASE}#${path}`;
export function imageUrl(value, origin = globalThis.location?.origin || 'http://localhost') {
  if (!value || BASE === '/') return value;
  try {
    const url = new URL(value, origin);
    if (url.origin === origin && url.pathname.startsWith('/decks/') && ROOT_DECK_IDS.includes(url.pathname.split('/')[2])) {
      return resourceUrl(url.pathname) + url.search + url.hash;
    }
  } catch {}
  return value;
}
