// Chrome side panel: the same task sidebar, for Gradescope and any other site.
import { createStore } from '../ui/store.js';
import { createSidebar } from '../ui/sidebar.js';
import { applyTheme } from '../ui/themes.js';
import { send } from '../lib/messages.js';

const store = await createStore();
const theme = () => applyTheme(document.documentElement, store.state.user.settings.theme, store.state.user.settings.style);
theme(); store.subscribe(theme);
createSidebar(document.getElementById('app'), store, { variant: 'panel' });
if (!store.state.demo) send('refresh', { manual: false });
