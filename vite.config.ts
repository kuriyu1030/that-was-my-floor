import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** 端末に控えておく物の一覧を書き込んだ sw.js を出す */
const offline = (): Plugin => ({
  name: 'offline',
  apply: 'build',
  closeBundle() {
    const skip = /^(_headers|robots\.txt|licenses\.txt|manifest\.webmanifest|sw\.js|art\/(card|(shot|icon|maskable|apple)-.*)\.(png|jpg))$/;
    const files: Record<string, string> = {};
    for (const f of (readdirSync('dist', { recursive: true, withFileTypes: true })).filter((x) => x.isFile()).map((x) => `${x.parentPath}/${x.name}`.replace(/^dist\//, '')).sort()) {
      if (!skip.test(f)) files[`/${f}`] = createHash('sha256').update(readFileSync(`dist/${f}`)).digest('hex').slice(0, 16);
    }
    writeFileSync('dist/sw.js', readFileSync('src/sw.js', 'utf8').replace('/*FILES*/ {}', JSON.stringify(files)));
  },
});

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
