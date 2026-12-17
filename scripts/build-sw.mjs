// Bundles worker/sw.ts into one service worker per app scope.
import { build } from 'esbuild';
import { randomUUID } from 'node:crypto';

const buildId = process.env.VERCEL_GIT_COMMIT_SHA || randomUUID();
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
        'process.env.NODE_ENV': JSON.stringify(minify ? 'production' : 'development'),
      },
      logLevel: 'warning',
    }),
  ),
);
console.log(`service workers built for /m /t /admin /hq (build ${buildId.slice(0, 8)})`);
