import { scanSelection } from './scan.js';

self.addEventListener('message', async ({ data }) => {
  try { self.postMessage(await scanSelection(data)); }
  catch { self.postMessage(null); }
}, { once: true });
