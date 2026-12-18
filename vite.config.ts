import crypto from 'crypto';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function collectRelativeFiles(dir: string, baseDir: string = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectRelativeFiles(full, baseDir));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return results;
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'earthquest-offline-pwa-build',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;

          // Exclude AI Studio development prompt files from production build output
          const distAistudioAssets = path.resolve(distDir, 'assets/aistudio');
          if (fs.existsSync(distAistudioAssets)) {
            fs.rmSync(distAistudioAssets, {recursive: true, force: true});
          }

          const allFiles = collectRelativeFiles(distDir)
            .filter((rel) => {
              if (rel === 'sw.js') return false;
              if (rel.startsWith('assets/aistudio/')) return false;
              if (rel.endsWith('.map')) return false;
              if (rel.startsWith('.')) return false;
              return true;
            })
            .sort();

          const coreAssetList = ['./', ...allFiles.map((rel) => `./${rel}`)];
          const hash = crypto.createHash('sha256');
          for (const rel of allFiles) {
            hash.update(rel);
            hash.update(fs.readFileSync(path.join(distDir, rel)));
          }
          const buildId = hash.digest('hex').slice(0, 12);

          const swSource = `/* EarthQuest V4 Production Service Worker (Build ${buildId}) */
const BUILD_ID = ${JSON.stringify(buildId)};
const CORE_CACHE = 'earthquest-core-' + BUILD_ID;
const RUNTIME_CACHE = 'earthquest-runtime-' + BUILD_ID;
const CORE_REL_PATHS = ${JSON.stringify(coreAssetList, null, 2)};

function getScopeUrls() {
  const scope = self.registration ? self.registration.scope : self.location.href;
  return CORE_REL_PATHS.map((p) => new URL(p, scope).href);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CORE_CACHE);
      const urls = getScopeUrls();
      for (const url of urls) {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (!res.ok) {
          throw new Error('Failed to precache core asset: ' + url + ' (' + res.status + ')');
        }
        await cache.put(url, res);
      }
      // Verify all expected assets exist in CORE_CACHE before completing install.
      for (const url of urls) {
        const match = await cache.match(url);
        if (!match) {
          throw new Error('Verification missing cached asset: ' + url);
        }
      }
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith('earthquest-core-') || key.startsWith('earthquest-runtime-')) &&
              key !== CORE_CACHE &&
              key !== RUNTIME_CACHE
          )
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data.type !== 'string') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CHECK_OFFLINE_READY' && event.ports && event.ports[0]) {
    event.waitUntil(
      (async () => {
        const urls = getScopeUrls();
        const cache = await caches.open(CORE_CACHE);
        const missing = [];
        let cachedCount = 0;
        for (const url of urls) {
          const hit = await cache.match(url);
          if (hit) cachedCount++;
          else missing.push(url);
        }
        event.ports[0].postMessage({
          ready: missing.length === 0,
          cacheName: CORE_CACHE,
          cachedCount,
          expectedCount: urls.length,
          missingAssets: missing,
        });
      })()
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/assets/aistudio/')) return;
  if (url.pathname.endsWith('/sw.js')) return;

  const scope = self.registration ? self.registration.scope : self.location.href;
  const shellUrl = new URL('./index.html', scope).href;
  const rootUrl = new URL('./', scope).href;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CORE_CACHE);
        const cachedShell = (await cache.match(shellUrl)) || (await cache.match(rootUrl));
        if (cachedShell) {
          return cachedShell;
        }
        try {
          return await fetch(req);
        } catch {
          return new Response(
            '<!doctype html><html><body style="background:#050814;color:#f1f5f9;font-family:sans-serif;padding:24px;"><h1>EarthQuest is Offline</h1><p>Core offline files were not finished downloading yet. Reconnect once and open EarthQuest again to save it for offline use.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
      })()
    );
    return;
  }

  const coreUrlSet = new Set(getScopeUrls());
  const normalizedHref = url.origin + url.pathname;
  if (coreUrlSet.has(req.url) || coreUrlSet.has(normalizedHref)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CORE_CACHE);
        const hit = (await cache.match(req.url)) || (await cache.match(normalizedHref));
        if (hit) return hit;
        const net = await fetch(req);
        if (net.ok) {
          await cache.put(normalizedHref, net.clone());
        }
        return net;
      })()
    );
  }
});
`;
          fs.writeFileSync(path.join(distDir, 'sw.js'), swSource, 'utf8');
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
