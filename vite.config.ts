import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

/** Where the site is published. Chat apps need the full address of the preview picture. */
const SITE = 'https://mymaples.github.io/cursor_animation/';

export default defineConfig({
  base: new URL(SITE).pathname,
  build: { rolldownOptions: { input: ['index.html', 'hi.html'] } },
  plugins: [{
    // index.html and hi.html differ only in their title and description. The rest is in src/page.html.
    name: 'shared-page',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const title = /<title>(.*)<\/title>/.exec(html)![1], description = /name="description" content="(.*)"/.exec(html)![1];
        // No og:url here: some apps would share that address instead and drop the dog's name from the link
        const preview = {
          'og:type': 'website', 'og:title': title, 'og:description': description,
          'og:image': `${SITE}preview.jpg`, 'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': 'A small corgi sitting on a lawn',
        };
        return {
          html: html.replace('<!-- page -->', () => readFileSync('src/page.html', 'utf8').trim()),
          tags: [
            ...Object.entries(preview).map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
            { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
          ],
        };
      },
    },
    handleHotUpdate({ file, server }) { if (file.endsWith('/src/page.html')) server.ws.send({ type: 'full-reload' }); },
  }],
});
