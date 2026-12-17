// Bundles worker/sw.ts into one service worker per app scope.
import { build } from 'esbuild';
import { randomUUID } from 'node:crypto';

const buildId = process.env.VERCEL_GIT_COMMIT_SHA || randomUUID();
// The site's path on its host ('' or e.g. '/gym-pulse' on GitHub Pages), as in lib/base-path.ts.
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').trim().replace(/\/+$/, '').replace(/^(?=[^/])/, '/');
const minify = process.env.NODE_ENV !== 'development';

await Promise.all(
  ['m', 't', 'admin', 'hq'].map((app) =>
    build({
      entryPoints: ['worker/sw.ts'],
      outfile: `public/${app}/sw.js`,
      bundle: true,
      format: 'iife',
      target: 'es2020',
      minify,
      sourcemap: false,
      define: {
        __APP_PATH__: JSON.stringify(app),
        __BUILD_ID__: JSON.stringify(buildId),
        __BASE_PATH__: JSON.stringify(basePath),
        'process.env.NODE_ENV': JSON.stringify(minify ? 'production' : 'development'),
      },
      logLevel: 'warning',
    }),
  ),
);
console.log(`service workers built for /m /t /admin /hq (build ${buildId.slice(0, 8)})`);
