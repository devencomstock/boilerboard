import { send } from '../lib/messages.js';
import { refreshSource } from '../data/sync.js';

export async function start() {
  if (/^\/(login|users\/sign_in|saml)/.test(location.pathname)) return;
  const r = await send('refresh', { manual: false });
  if (r?.gs?.status === 'login') await refreshSource('gs', { mode: 'content-script' });
}
