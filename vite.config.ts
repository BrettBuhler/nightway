import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { viteSingleFile } from 'vite-plugin-singlefile';

const HOME = 'https://nightway.brettbuhler.com/';
const TITLE = 'Nightway. Asleep by ten, delivered by six.';
const ABOUT = 'Scroll to drive an overnight courier van from dusk to dawn. A concept site by Brett Buhler.';

/** For the hosted build: what search engines and link previews need, and a head start on every picture and font. */
const online = (): Plugin => ({
  name: 'online',
  transformIndexHtml: {
    order: 'post',
    handler: (_, { bundle }) => {
      const meta = (key: 'name' | 'property', name: string, content: string) => ({ tag: 'meta', attrs: { [key]: name, content }, injectTo: 'head' as const });
      const early = Object.keys(bundle ?? {}).filter((f) => /\.(avif|webp)$|overpass(-mono)?-latin-wght-normal.*\.woff2$/.test(f));
      return [
        meta('name', 'description', ABOUT), { tag: 'link', attrs: { rel: 'canonical', href: HOME }, injectTo: 'head' }, { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/icon.png' }, injectTo: 'head' },
        meta('property', 'og:type', 'website'), meta('property', 'og:url', HOME), meta('property', 'og:title', TITLE), meta('property', 'og:description', ABOUT),
        meta('property', 'og:image', `${HOME}share.jpg`), meta('property', 'og:image:width', '1200'), meta('property', 'og:image:height', '630'), meta('property', 'og:image:alt', 'A white van drives down a wet street at night, seen from above. The road reads: Asleep by ten. Delivered by six.'), meta('name', 'twitter:card', 'summary_large_image'),
        ...early.map((f) => ({ tag: 'link', attrs: { rel: 'preload', href: `/${f}`, as: f.endsWith('woff2') ? 'font' : 'image', crossorigin: '' }, injectTo: 'head' as const })),
      ];
    },
  },
});

// `npm run build` makes one file that opens offline. `npm run build:site` makes separate files for hosting.
export default defineConfig(({ mode }) => mode === 'site'
  ? { plugins: [svelte(), online()], build: { outDir: 'site', assetsInlineLimit: 0 } }
  : { plugins: [svelte(), viteSingleFile()], publicDir: false });
