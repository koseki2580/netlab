import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { defineConfig, type Plugin } from 'vite';
import dts from 'vite-plugin-dts';

/**
 * Each worker the library starts, by the module that starts it from its own file (dev server, demo)
 * and the module that starts it from inlined code (REQ-540).
 */
const INLINE_WORKER_STARTERS = new Map([
  [
    resolve(__dirname, 'src/simulation/worker/startSimulationWorker.ts'),
    resolve(__dirname, 'src/simulation/worker/startSimulationWorker.inline.ts'),
  ],
  [
    resolve(__dirname, 'src/terminal/serverApp/startSandboxWorker.ts'),
    resolve(__dirname, 'src/terminal/serverApp/startSandboxWorker.inline.ts'),
  ],
]);

/**
 * In the library, every worker's code is inlined (REQ-540). A worker started from
 * `new URL('./worker.js', import.meta.url)` was emitted as `/assets/worker-<hash>.js`, a root-absolute
 * path a consumer's site does not serve, and no consumer bundler emitted it.
 */
function inlineWorkers(): Plugin {
  return {
    name: 'netlab:inline-workers',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!/start\w+Worker$/.test(source)) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return (resolved && INLINE_WORKER_STARTERS.get(resolved.id)) ?? null;
    },
  };
}

/**
 * What the README has an app import, each built apart from the package entry (REQ-700). Not public:
 * `exports` does not name them, and the package entry re-exports them. A consumer's bundler loads up
 * front every chunk that a file it uses imports, needed or not, and the package entry imports the
 * sandbox, the scenarios and the tutorials: code left in it brought all of them along.
 */
const INTERNAL_ENTRIES = {
  'internal/app': resolve(__dirname, 'src/components/NetlabApp.tsx'),
  'internal/ping': resolve(__dirname, 'src/simulation/buildPing.ts'),
  'internal/hooks': resolve(__dirname, 'src/hooks/useNetlabHooks.ts'),
  'internal/editor': resolve(__dirname, 'src/editor/components/TopologyEditorLazy.tsx'),
};

/** Entries a React Server Component may import only as client modules (REQ-571). */
const isClientEntry = (name: string) => name === 'netlab' || name.startsWith('layers/');

/** Packages the library imports at run time: its dependencies and peer dependencies. */
const EXTERNAL_PACKAGES = ['react', 'react-dom', 'zustand', '@maxgraph/core'];

export default defineConfig(({ command }) => {
  if (command === 'build') {
    return {
      plugins: [
        inlineWorkers(),
        react(),
        dts({
          include: ['src'],
          exclude: [
            'src/**/*.test.ts',
            'src/**/*.test.tsx',
            'src/**/*.spec.ts',
            'src/**/*.spec.tsx',
            'src/**/*.stories.ts',
            'src/**/*.stories.tsx',
            'src/**/__tests__/**',
            'src/**/__properties__/**',
            // Build-only modules, which reference Vite's client types.
            'src/**/*.inline.ts',
          ],
          // No outDir: the types go where the build goes (`--outDir`), `dist` by default.
          insertTypesEntry: true,
        }),
      ],
      // An ES-module worker (REQ-312), inlined as one file (REQ-540): a worker started from a blob URL
      // cannot import chunks beside it, so the wire tiers it loads on first use are in that file.
      // Strict execution order: without it, a module both imported statically and reached from a
      // dynamic import was left uninitialised ("ArpBuilder is not a constructor"), because the
      // eager importer's init call was dropped for a module the package marks side-effect free.
      worker: {
        format: 'es' as const,
        rolldownOptions: { output: { codeSplitting: false, strictExecutionOrder: true } },
      },
      build: {
        // public/ holds the demo site's favicon, social image and 404 page; not the library's.
        copyPublicDir: false,
        lib: {
          entry: {
            netlab: resolve(__dirname, 'src/index.ts'),
            ...INTERNAL_ENTRIES,
            'layers/l1-physical/index': resolve(__dirname, 'src/layers/l1-physical/index.ts'),
            'layers/l2-datalink/index': resolve(__dirname, 'src/layers/l2-datalink/index.ts'),
            'layers/l3-network/index': resolve(__dirname, 'src/layers/l3-network/index.ts'),
            'layers/l4-transport/index': resolve(__dirname, 'src/layers/l4-transport/index.ts'),
            'layers/l7-application/index': resolve(__dirname, 'src/layers/l7-application/index.ts'),
            'protocols/tls/index': resolve(__dirname, 'src/protocols/tls/index.ts'),
            'protocols/quic/index': resolve(__dirname, 'src/protocols/quic/index.ts'),
            'protocols/http2/index': resolve(__dirname, 'src/protocols/http2/index.ts'),
            'protocols/http3/index': resolve(__dirname, 'src/protocols/http3/index.ts'),
            // The Japanese words: loaded on demand by `I18nProvider` (REQ-356),
            // or imported here to pass as `catalog`.
            'locales/ja': resolve(__dirname, 'src/i18n/locales/ja.ts'),
          },
          name: 'Netlab',
          formats: ['es', 'cjs'],
          fileName: (format, entryName) => {
            if (entryName === 'netlab') {
              return `netlab.${format === 'es' ? 'es' : 'cjs'}.js`;
            }
            return `${entryName}.${format === 'es' ? 'js' : 'cjs.js'}`;
          },
        },
        rollupOptions: {
          // Dependencies and peers stay imports, subpaths included: a bundled
          // `react/jsx-runtime` called `require('react')`, which throws under
          // ESM, and a bundled @maxgraph/core shipped a second copy of it.
          external: (id: string) =>
            EXTERNAL_PACKAGES.some((name) => id === name || id.startsWith(`${name}/`)),
          output: {
            globals: {
              react: 'React',
              'react-dom': 'ReactDOM',
              zustand: 'zustand',
            },
            // The package entry and the layer entries are client modules (REQ-571):
            // they create React contexts when loaded, which React Server Components
            // do not have. The directive is each file's first statement.
            banner: (chunk) => (chunk.isEntry && isClientEntry(chunk.name) ? "'use client';" : ''),
            // Rolldown's own helpers in a chunk of their own (REQ-572). Left to it,
            // they went into the package entry, and in CommonJS every chunk then
            // required `netlab.cjs.js`: a layer entry loaded first left the entry
            // half-built (`useNetlabUI` undefined).
            codeSplitting: {
              groups: [{ name: 'runtime', test: /rolldown[\\/]runtime/ }],
            },
          },
        },
      },
    };
  }

  // dev server: serve the demo app
  return {
    plugins: [react()],
    resolve: {
      alias: {
        netlab: resolve(__dirname, 'src/index.ts'),
      },
    },
  };
});
