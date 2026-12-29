// Externalized bootstrap module (removes inline script from index.html for strict CSP readiness).
if (navigator.onLine !== false && typeof caches !== 'undefined') {
  try {
    const ks = await caches.keys();
    const stale = ks.filter(k => /^ss-(shell|runtime)-v(?:[0-9]|10)$/.test(k));
    if (stale.length) await Promise.all(stale.map(k => caches.delete(k)));
  } catch { /* ignore cache cleanup errors */ }
}
await import('./main.js');
import('../pwa.js');
