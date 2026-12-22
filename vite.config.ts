import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** 端末に控えておく物の一覧を書き込んだ sw.js を出す */
function offline(): Plugin {
  let dir = 'dist';
  const skip = /^(_headers|robots\.txt|licenses\.txt|manifest\.webmanifest|sw\.js|art\/(card|(shot|maskable|apple)-.*|icon-512)\.(png|jpg))$/;
  return {
    name: 'offline',
    apply: 'build',
    configResolved(c) {
      dir = c.build.outDir;
    },
    closeBundle() {
      const files: Record<string, string> = {};
      for (const f of (readdirSync(dir, { recursive: true }) as string[]).map((x) => x.replaceAll('\\', '/')).sort()) {
        if (skip.test(f) || !statSync(`${dir}/${f}`).isFile()) continue;
        files[`/${f}`] = createHash('sha256').update(readFileSync(`${dir}/${f}`)).digest('hex').slice(0, 16);
      }
      writeFileSync(`${dir}/sw.js`, readFileSync('src/sw.js', 'utf8').replace('/*FILES*/ {}', JSON.stringify(files)));
    },
  };
}

export default defineConfig({
  plugins: [offline()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    target: ['es2022', 'safari16.4', 'chrome111'],
    outDir: 'dist',
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  server: {
    host: true,
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } },
  },
});
