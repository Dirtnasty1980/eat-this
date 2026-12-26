import type { NextConfig } from 'next';
import type { webpack as Webpack } from 'next/dist/compiled/webpack/webpack';
import { createHash, randomUUID } from 'crypto';
import path from 'path';
import { brotliCompressSync } from 'node:zlib';
import { buildSync } from 'esbuild';
import createNextIntlPlugin from 'next-intl/plugin';
import { withSentryConfig } from '@sentry/nextjs/config';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');
const firebaseAuthProjectId =
  process.env.NEXT_PUBLIC_FIREBASE_EXPECTED_PROJECT_ID || 'eat-this-8a13b';

if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(firebaseAuthProjectId)) {
  throw new Error('Invalid NEXT_PUBLIC_FIREBASE_EXPECTED_PROJECT_ID');
}

const GUIDE_TO_CATEGORY = [
  ['beste-pizza-berlin', 'pizza'],
  ['beste-fast-food-berlin', 'fast-food'],
  ['beste-cafes-berlin', 'coffee'],
] as const;

// Use the same filename patterns when emitting and serving Brotli variants.
const staticAssets = [
  { dir: 'chunks', pattern: '[a-z0-9-]+[.-][a-f0-9]{16}\\.js', type: 'application/javascript' },
  { dir: 'media', pattern: 'maplibre-gl-worker\\.[a-f0-9]{8}\\.mjs', type: 'application/javascript' },
  { dir: 'css', pattern: '[a-f0-9]{16}\\.css', type: 'text/css' },
].map(({ dir, pattern, type }) => ({
  match: new RegExp(`^static/${dir}/${pattern}$`),
  source: `/_next/static/${dir}/:file(${pattern})`,
  destination: `/_next/static/${dir}/:file.br`,
  type,
}));
const acceptsBrotli = [{ type: 'header' as const, key: 'accept-encoding', value: '(?:[^,]+,)* *br *(?:,.*)?' }];

const nextConfig: NextConfig = {
  output: 'standalone',
  // A defined false lets production bundles remove the local emulator wiring.
  env: {
    NEXT_PUBLIC_FIREBASE_EMULATORS:
      process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === 'true' ? 'true' : 'false',
  },
  // Trägt den Build-Zeitpunkt, weil die Dateien im App-Hosting-Image auf
  // 1980-01-01 stehen; cache-handler.cjs liest ihn hier heraus.
  generateBuildId: async () => `et-${Date.now()}-${randomUUID().slice(0, 8)}`,
  // `inlineCss` aus: Es schreibt das ganze CSS in jede Seite, ohne
  // Browser-Cache. `cssChunking` aus: Sonst lädt jede Seite auch fremde Module.
  // Ein Modul kann dadurch in mehreren Dateien stehen; zwischen Modulen also
  // nie mit gleicher Spezifität überschreiben.
  experimental: { cssChunking: false },
  /**
   * Metadaten in den `<head>`: App Hosting schickt bei jeder Anfrage den
   * blanken User-Agent `Google`, den Nexts Bot-Liste nicht trifft. Sonst landen
   * title und canonical im Body, und Google ignoriert ein canonical dort.
   * Auch die Such- und Abrufbots von KI-Diensten erhalten den vollständigen head.
   */
  htmlLimitedBots:
    /Google|OAI-SearchBot|ChatGPT-User|PerplexityBot|Perplexity-User|Claude-SearchBot|Claude-User|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti/i,
  // `.next-verify` for the isolated pre-push build, so it can run beside `next
  // dev`.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Für Safari vor 16.4 im Build auch die static-Blöcke von MapLibre übersetzen.
  // Im Dev-Server würde Fast Refresh React-Aufrufe in den separaten Worker schreiben.
  transpilePackages: process.env.NODE_ENV === 'development'
    ? ['intl-messageformat']
    : ['intl-messageformat', 'maplibre-gl'],
  // One tsconfig per dist dir: Next appends `<distDir>/types` to whichever
  // config it gets, and a shared one breaks the isolated build on the other
  // dir's stale route types.
  typescript: {
    tsconfigPath: process.env.NEXT_DIST_DIR ? 'tsconfig.verify.json' : 'tsconfig.json',
  },
  outputFileTracingRoot: path.resolve(__dirname),
  // Teilt Tag-Invalidierungen zwischen den Instanzen (siehe cache-handler.cjs).
  cacheHandler: path.resolve(__dirname, 'cache-handler.cjs'),
  // Next bündelt den Cache-Handler auch in die Edge-Middleware, wo sich
  // Firestore nicht übersetzen lässt. Dort bleibt es leer; der Node-Server lädt
  // den Handler ungebündelt und mit Firestore.
  webpack(config, { nextRuntime, isServer, dev, webpack }) {
    // Bundle the same menu controls into the first HTML response, before React.
    if (isServer && nextRuntime === 'nodejs') {
      const opening = buildSync({
        entryPoints: [path.join(__dirname, 'scripts/opening-input.ts')],
        bundle: true, minify: true, target: 'es2020', write: false,
      });
      config.plugins.push(new webpack.DefinePlugin({
        OPENING_BOOTSTRAP: JSON.stringify(opening.outputFiles[0].text),
      }));
    }
    // Next routes async CSS through the app router. A pending stylesheet
    // there suspends unrelated updates, including live search suggestions.
    // Ship Leaflet's styles and icons with the lazy overview instead.
    if (!isServer) {
      const leaflet = buildSync({
        entryPoints: [require.resolve('leaflet/dist/leaflet.css')],
        bundle: true, minify: true, write: false, loader: { '.png': 'dataurl' },
      });
      config.plugins.push(new webpack.DefinePlugin({
        LEAFLET_CSS: JSON.stringify(leaflet.outputFiles[0].text),
      }));
    }
    // Limit parallel script requests competing with the first photo.
    if (!dev && !isServer) {
      config.plugins.push({
        apply(compiler: Webpack.Compiler) {
          compiler.hooks.compilation.tap('OpeningPaint', (compilation: Webpack.Compilation) => {
            compilation.hooks.processAssets.tap({
              name: 'OpeningPaint',
              stage: webpack.Compilation.PROCESS_ASSETS_STAGE_REPORT,
            }, () => {
              const asset = 'build-manifest.json';
              const manifest = JSON.parse(compilation.getAsset(asset).source.source());
              // Only change document launches. React still resolves Flight
              // references normally on client navigation and for async imports.
              // If Next changes its manifest shape, keep its normal startup.
              if (!manifest.rootMainFiles?.length || !manifest.rootMainFilesTree) return;
              for (const route of ['(spa)', '(spa)/news', '(spa)/map', 'kategorie/[slug]', 'restaurant/[slug]']) {
                const page = `/[locale]/${route}/page`;
                const name = `server/app${page}_client-reference-manifest.js`;
                const original = compilation.getAsset(name)?.source.source().toString();
                const hints = '"moduleLoading":{"prefix":"/_next/"}';
                if (!original?.includes(hints) || manifest.rootMainFilesTree[page]) continue;
                // Fetch just this page and its ancestor layouts with React.
                const segments = ('app' + page).split('/');
                const entries = segments.slice(1).map((_, i) => segments.slice(0, i + 1).join('/') + '/layout');
                // Flight references these boundaries on every locale route.
                // Discovering them after the runtime costs an extra round trip.
                entries.push('app/[locale]/not-found', 'app/[locale]/error', 'app/global-error', 'app' + page);
                const files = new Set<string>(manifest.rootMainFiles);
                // On direct map visits, queue the controls just behind React.
                // Webpack registers these chunks without evaluating MapSection.
                // Phone map imports get separate hints after the first image.
                if (route === '(spa)/map') {
                  for (const file of compilation.namedChunkGroups.get('map-controller')?.getFiles() ?? []) {
                    if (file.endsWith('.js')) files.add(file);
                  }
                }
                for (const entry of entries) {
                  for (const file of compilation.entrypoints.get(entry)?.getFiles() ?? []) {
                    if (file.endsWith('.js')) files.add(file);
                  }
                }
                let runtime = [...files];
                if (route === '(spa)/map') {
                  // Register the shared dependencies together. Keep the framework
                  // and the controller independent so Webpack can still retry it.
                  const group = compilation.namedChunkGroups.get('map-controller');
                  const shared = new Set(group?.getFiles());
                  const controller = compilation.namedChunks.get('map-controller');
                  const separate = new Set([...manifest.rootMainFiles, ...(controller?.files ?? [])]);
                  const pack = (parts: string[], label: string) => {
                    if (parts.length < 2) return parts;
                    const code = parts.map(part => compilation.getAsset(part)!.source.source().toString()).join('\n;\n');
                    const hash = createHash('sha256').update(code).digest('hex').slice(0, 16);
                    const file = `static/chunks/map-${label}.${hash}.js`;
                    compilation.emitAsset(file, new webpack.sources.RawSource(code));
                    return [file];
                  };
                  const deps = runtime.filter(file => !separate.has(file));
                  runtime = [
                    ...runtime.filter(file => separate.has(file)),
                    ...pack(deps.filter(file => shared.has(file)), 'shared'),
                    ...pack(deps.filter(file => !shared.has(file)), 'page'),
                  ];
                }
                const phoneFiles = new Set<string>();
                if (route === '(spa)/map') {
                  for (const group of ['map-overview', 'map-streets']) {
                    for (const file of compilation.namedChunkGroups.get(group)?.getFiles() ?? []) {
                      if (!files.has(file) && /\.(js|css)$/.test(file)) phoneFiles.add(file);
                    }
                  }
                  for (const { name } of compilation.getAssets()) {
                    if (/^static\/media\/maplibre-gl-worker\.[^/]+\.mjs$/.test(name)) phoneFiles.add(name);
                  }
                }
                const loader = buildSync({
                  entryPoints: [path.join(__dirname, 'scripts/start-client.ts')],
                  define: { RUNTIME_FILES: JSON.stringify(runtime), PHONE_FILES: JSON.stringify([...phoneFiles]) },
                  bundle: true, minify: true, target: 'es2020', write: false,
                }).outputFiles[0].text;
                const hash = createHash('sha256').update(loader).digest('hex').slice(0, 16);
                const file = `static/chunks/start-${hash}.js`;
                compilation.emitAsset(file, new webpack.sources.RawSource(loader));
                const updated = original.replace(hints, '"moduleLoading":null');
                compilation.updateAsset(name, new webpack.sources.RawSource(updated));
                manifest.rootMainFilesTree[page] = [file];
              }
              compilation.updateAsset(asset, new webpack.sources.RawSource(JSON.stringify(manifest)));
            });

            // Compression also runs if the loader keeps Next's default manifest.
            compilation.hooks.processAssets.tap({
              name: 'BrotliAssets',
              stage: webpack.Compilation.PROCESS_ASSETS_STAGE_REPORT + 1,
            }, () => {
              for (const { name, source } of compilation.getAssets()) {
                if (!staticAssets.some(asset => asset.match.test(name))) continue;
                const encoded = brotliCompressSync(source.source());
                compilation.emitAsset(name + '.br', new webpack.sources.RawSource(encoded));
              }
            });
          });
        },
      });
      const split = config.optimization.splitChunks;
      split.maxInitialRequests = 8;
      // Keep the spot page's CSS in one blocking request, without merging scripts or layouts.
      split.cacheGroups.restaurantStyles = {
        type: 'css/mini-extract',
        chunks: (chunk: { name?: string }) => chunk.name === 'app/[locale]/restaurant/[slug]/page',
        name: 'restaurant-styles',
        enforce: true,
        priority: 50,
      };
    }
    if (nextRuntime === 'edge') {
      config.resolve.alias = { ...config.resolve.alias, '@google-cloud/firestore': false };
    }
    return config;
  },
  // Only the two public OG fonts belong in the server bundle; local brand fonts
  // stay on this machine.
  outputFileTracingExcludes: {
    '*': ['./assets/fonts/NeueHaasGroteskTextPro*'],
  },
  outputFileTracingIncludes: {
    '/api/og/restaurant': ['./assets/fonts/SairaCondensed-ExtraBold.ttf', './assets/fonts/Schoolbell-Regular.ttf'],
  },

  images: {
    // App Hosting disables the image optimizer unless this is explicitly false.
    unoptimized: false,
    // Eigene Bilder werden unter gleichem Namen ersetzt (siehe
    // `replaceableAssetHeaders`); der Optimierer nimmt diesen Wert als
    // Untergrenze.
    minimumCacheTTL: 86400,
    qualities: [75, 80, 90],
    // The 137px phone cards need 274px at 2x and 411px at 3x.
    imageSizes: [16, 32, 48, 64, 96, 128, 192, 256, 288, 384, 432, 480],
    // Sanity-Bilder gehen direkt an die Sanity-CDN (SiteImage setzt
    // `sanityImageLoader`); über den Optimierer kosteten sie auf Cloud Run
    // Speicher bis zur 1-GiB-Grenze. Kein globaler `loaderFile`, der schaltet
    // `/_next/image` ganz ab. Ohne `search`, damit Cache-Bust-Queries wie
    // `?v=6` gültig bleiben.
    localPatterns: [{ pathname: '/pics/**' }, { pathname: '/buddy/**' }],
  },

  async headers() {
    // Report-Only: blocks nothing, reports violations to /api/csp-report.
    // 'unsafe-inline' on script-src is required by the synchronous
    // CRITICAL_BOOTSTRAP (no nonces in the static output). Sentry is tunnelled
    // through same-origin /monitoring.
    const csp = [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'self'",
      `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''} https://apis.google.com`,
      // Only the Adobe font files are fetched from outside (font-src).
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://cdn.sanity.io https://*.googleusercontent.com",
      "font-src 'self' data: https://use.typekit.net",
      "connect-src 'self' https://cdn.sanity.io https://tiles.openfreemap.org https://*.googleapis.com https://*.firebaseio.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.firebaseapp.com",
      "frame-src 'self' https://*.firebaseapp.com https://checkout.stripe.com https://accounts.google.com",
      "worker-src 'self' blob:",
      "form-action 'self' https://checkout.stripe.com",
      'report-uri /api/csp-report',
    ].join('; ');
    // Bilder, die unter gleichem Namen ersetzt werden: kein `immutable`, sonst
    // zeigte jeder Browser nach einem Austausch weiter die alten Bytes. Eine
    // Stunde Frische kostet nur bedingte Anfragen mit 304.
    const replaceableAssetHeaders = [
      { key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' },
    ];

    return [
      ...(process.env.NODE_ENV === 'production' ? staticAssets.flatMap(({ source, type }) => [
        { source, headers: [{ key: 'Vary', value: 'Accept-Encoding' }] },
        { source, has: acceptsBrotli, headers: [
          { key: 'Content-Encoding', value: 'br' },
          { key: 'Content-Type', value: `${type}; charset=utf-8` },
        ] },
      ]) : []),
      {
        source: '/pics/:path*',
        headers: replaceableAssetHeaders,
      },
      {
        source: '/buddy/:path*',
        headers: replaceableAssetHeaders,
      },
      {
        // Der Kartenstyle (scripts/build-basemap-style.mts): kein `immutable`,
        // weil die Dateinamen keine Version tragen.
        source: '/basemap/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/basemap/streets/:tile.pbf.gz',
        headers: [
          { key: 'Content-Encoding', value: 'gzip' },
          { key: 'Content-Type', value: 'application/vnd.mapbox-vector-tile' },
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/basemap/overview/:theme(light|dark)/phone-vector.svg.gz',
        headers: [
          { key: 'Content-Encoding', value: 'gzip' },
          { key: 'Content-Type', value: 'image/svg+xml' },
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        // Overview tiles and CSS change revision together on palette updates.
        source: '/basemap/overview/:theme(light|dark)/:file.webp',
        has: [{ type: 'query', key: 'v', value: '[0-9]{8}[a-z]?' }],
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/:path*',
        headers: [
          // Firebase signInWithPopup polls popup.closed.
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          { key: 'Content-Security-Policy-Report-Only', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
        ],
      },
    ];
  },

  async rewrites() {
    // Same-origin Firebase Auth helper (Firebase's "Option 3" reverse proxy):
    // the popup credential returns same-origin, and Google's consent screen
    // names our domain. The helper also fetches /__/firebase/init.json.
    return {
      beforeFiles: process.env.NODE_ENV === 'production'
        ? staticAssets.map(({ source, destination }) => ({ source, destination, has: acceptsBrotli }))
        : [],
      afterFiles: [{
        source: '/__/:path*',
        destination: `https://${firebaseAuthProjectId}.firebaseapp.com/__/:path*`,
      }],
      fallback: [],
    };
  },

  async redirects() {
    return [
      {
        source: '/en/en/pack/:slug(coffee|drinks)',
        destination: '/en/pack/:slug',
        permanent: true,
      },
      {
        source: '/restaurant/engelsbecken',
        destination: '/restaurant/engelbecken',
        permanent: true,
      },
      {
        source: '/en/restaurant/engelsbecken',
        destination: '/en/restaurant/engelbecken',
        permanent: true,
      },
      {
        source: '/guides/beste-baeckereien-berlin',
        destination: '/news/beste-baeckereien-berlin',
        permanent: true,
      },
      {
        source: '/en/guides/beste-baeckereien-berlin',
        destination: '/en/news/beste-baeckereien-berlin',
        permanent: true,
      },
      // Die Guides doppelten ihre Kategorieseiten; die Kategorieseite ist das
      // Ziel.
      ...GUIDE_TO_CATEGORY.flatMap(([slug, category]) => [
        { source: `/guides/${slug}`, destination: `/kategorie/${category}`, permanent: true },
        {
          source: `/en/guides/${slug}`,
          destination: `/en/kategorie/${category}`,
          permanent: true,
        },
      ]),
      {
        source: '/news/markthalle9',
        destination: '/news/restaurants-kreuzberg',
        permanent: true,
      },
      {
        source: '/en/news/markthalle9',
        destination: '/en/news/restaurants-kreuzberg',
        permanent: true,
      },
    ];
  },
};

// Source maps upload only with SENTRY_AUTH_TOKEN; without it the build still
// succeeds.
export default withSentryConfig(withNextIntl(nextConfig), {
  telemetry: false,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  // Auch nachgeladene Kartenmodule liegen direkt unter static/chunks.
  // Ohne diese Option erfasst Webpack nur die Unterordner app und pages.
  widenClientFileUpload: true,
  silent: !process.env.CI,
  // `silent` verschluckt auch Fehler. Ohne eigenen Handler fiele ein
  // abgelehnter Token (Source Maps fehlen, Release wird nie angelegt) im
  // App-Hosting-Log nicht auf; der Build läuft trotzdem weiter.
  errorHandler: (error) => {
    console.warn(`[sentry] Source-Map-Upload fehlgeschlagen: ${error.message}`);
  },
  // Der Hook misst Seitenwechsel, und das Messen fliegt mit `removeTracing`
  // ohnehin aus dem Bundle.
  suppressOnRouterTransitionStartWarning: true,
  // `removeTracing` takes ~52 kB gzip off every page (error reporting is
  // untouched) and applies to server and edge bundles too, so no config sets
  // tracesSampleRate. Webpack builds only, hence `--webpack` in package.json.
  webpack: {
    treeshake: {
      removeTracing: true,
      removeDebugLogging: true,
      excludeReplayIframe: true,
      excludeReplayShadowDOM: true,
      excludeReplayCompressionWorker: true,
    },
  },
});
