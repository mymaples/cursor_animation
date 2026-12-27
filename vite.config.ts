import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  build: { rolldownOptions: { input: ['index.html', 'hi.html'] } },
  plugins: [{
    // index.html and hi.html differ only in their title and description. The rest is in src/page.html.
    name: 'shared-page',
    transformIndexHtml: { order: 'pre', handler: (html) => html.replace('<!-- page -->', () => readFileSync('src/page.html', 'utf8').trim()) },
    handleHotUpdate({ file, server }) { if (file.endsWith('/src/page.html')) server.ws.send({ type: 'full-reload' }); },
  }],
});
