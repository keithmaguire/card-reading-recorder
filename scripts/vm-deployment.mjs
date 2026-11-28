// VM fixtures use production URL policy with the VM's location, never Node globals.
import { BASE, routePath, routeUrl, resourceUrl, imageUrl } from '../web/deployment.js';
export function installDeployment(context) {
  Object.assign(context, {
    BASE, routeUrl, resourceUrl,
    routePath: () => routePath(context.window?.location ?? { pathname: '/', hash: '', origin: 'http://localhost' }),
    imageUrl: value => imageUrl(value, context.window?.location?.origin ?? 'http://localhost'),
  });
}
