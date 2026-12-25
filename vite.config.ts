import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const isTauri = !!process.env.TAURI_ENV_PLATFORM;

function socialMetadata(url: URL): Plugin {
  const image = new URL('og-image.png', url).href;
  return {
    name: 'site-metadata',
    transformIndexHtml() {
      return [
        { tag: 'link', attrs: { rel: 'canonical', href: url.href } },
        { tag: 'meta', attrs: { property: 'og:url', content: url.href } },
        { tag: 'meta', attrs: { property: 'og:image', content: image } },
        { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
        { tag: 'meta', attrs: { name: 'twitter:image', content: image } },
      ];
    },
  };
}

function appServiceWorker(base: string): Plugin {
  return {
    name: 'app-service-worker',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const assets = new Set(['paris.webp', 'practice.webp', 'favicon.svg', 'manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png']);
        function includeChunk(fileName: string) {
          if (assets.has(fileName)) return;
          assets.add(fileName);
          const chunk = bundle[fileName];
          if (chunk?.type !== 'chunk') return;
          chunk.imports.forEach(includeChunk);
          chunk.viteMetadata?.importedCss.forEach(asset => assets.add(asset));
        }

        const offlineRoutes = ['/src/pages/Home.tsx', '/src/pages/Lesson.tsx', '/src/pages/UnitDetail.tsx'];
        // Include the curriculum and lesson reader for offline startup.
        for (const output of Object.values(bundle)) {
          if (output.fileName.endsWith('.woff2')) assets.add(output.fileName);
          if (output.type === 'chunk' && (output.isEntry || offlineRoutes.some(route => output.facadeModuleId?.endsWith(route)))) {
            includeChunk(output.fileName);
          }
        }

        const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
        const hash = createHash('sha256').update(worker).update(base);
        for (const output of Object.values(bundle)) {
          hash.update(output.fileName);
          if (output.type === 'asset' && output.fileName === 'index.html') hash.update(output.source);
        }
        for (const asset of [...assets].filter(asset => !bundle[asset])) {
          hash.update(readFileSync(new URL(`./public/${asset}`, import.meta.url)));
        }
        const revision = hash.digest('hex').slice(0, 16);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `const BUILD_REVISION = ${JSON.stringify(revision)};\nconst BUILD_ASSETS = ${JSON.stringify([...assets])};\n${worker}`,
        });
      },
    },
  };
}

export default defineConfig(({ command, isPreview }) => {
  const mountPath = process.env.SITE_BASE_PATH?.replace(/^\/+|\/+$/g, '');
  const base = (command === 'build' || isPreview) && !isTauri && mountPath ? `/${mountPath}/` : '/';
  const plugins: PluginOption[] = [
    react(),
    tailwindcss(),
    viteStaticCopy({
      targets: [
        ...['cmaps', 'standard_fonts', 'wasm', 'iccs'].map(directory => ({
          src: `node_modules/pdfjs-dist/${directory}/*`,
          dest: `pdf-resources/${directory}`,
          rename: { stripBase: true as const },
        })),
        {
          src: 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
          dest: 'pdf-resources',
          rename: { stripBase: true as const },
        },
      ],
    }),
  ];
  if (!isTauri) {
    plugins.push(appServiceWorker(base));
    if (process.env.SITE_ORIGIN) plugins.push(socialMetadata(new URL(base, process.env.SITE_ORIGIN)));
  }
  return {
    base,
    plugins,
    clearScreen: false,
    server: {
      allowedHosts: ['mc5.leapmotorintl.com'],
      fs: { deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**', '**/server/data/**', '**/*.sqlite*'] },
      port: 5173,
      strictPort: true,
    },
  };
});
