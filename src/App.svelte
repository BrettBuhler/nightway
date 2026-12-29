<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Morning from './Morning.svelte';
  import { book, name, nav, paint, stops, track, type Stop } from './content';
  import type { createLift, Spots } from './lib/lift';
  import { createLite, startLite } from './lib/lite';
  import { createPace } from './lib/pace';
  import { PHONE } from './lib/device';
  import { hasStrip, startPictures } from './lib/pictures';
  import { LENGTH, LIFTED, PANEL, SHARP, START, scrollLength } from './lib/road';
  import { clock } from './lib/sky';

  /** again: the window changed shape, so the page started over at this point of the drive. */
  let { again = -1, wide }: { again?: number; /** Called when a phone is turned sideways and needs the full street. */ wide: (p: number) => void } = $props();
  // A narrow screen gets the light version. The full street is most of the code, so only wide screens download it, and the page doesn't wait for it.
  const lite = hasStrip && innerWidth < 700;
  const phone = matchMedia(PHONE).matches, street = lite ? null : import('./lib/scene'), lifting = lite ? null : import('./lib/lift');
  if (lite) startLite(START); else startPictures(phone);
  type Scene = Awaited<ReturnType<(typeof import('./lib/scene'))['createScene']>>;
  let canvas: HTMLCanvasElement;
  let scene: Pick<Scene, 'scrollFor' | 'find'> | undefined;
  let calm = false;
  let route = $state(scrollLength(innerWidth, innerHeight));
  let tops = $state<number[]>(stops.map(() => 0));
  let boxes = stops.map(() => ({ w: 0, h: 0 }));
  let time = $state('9:52 PM');
  let moved = $state(false);
  let day = $state(false);
  let solid = $state(false);
  let narrow = $state(false);
  let failed = $state(false);
  let ready = $state(false);
  let code = $state('');
  let answer = $state('');
  let lifted = $state(-1);
  let lift: ReturnType<typeof createLift> | undefined;
  const signs: HTMLElement[] = [];

  const spot = (q: Stop) => (narrow && q.phone) || q.s;

  const go = (e: MouseEvent, to: string) => {
    if (failed || !scene) return; // plain anchor link
    e.preventDefault();
    const i = stops.findIndex((q) => q.id === to), target = document.getElementById(to)!;
    const top = i < 0 ? target.getBoundingClientRect().top + scrollY : scene.scrollFor(spot(stops[i]));
    const from = scrollY;
    const done = () => target.focus({ preventScroll: true });
    if (calm) { scrollTo(0, top); done(); return; }
    const long = Math.min(4500, 1000 + Math.abs(top - from) / 3.2), began = performance.now(), trip = new AbortController(), stop = () => trip.abort();
    const step = (now: number) => {
      if (trip.signal.aborted) return;
      const t = Math.min(1, Math.max(0, (now - began) / long)); scrollTo(0, from + (top - from) * (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2));
      if (t < 1) requestAnimationFrame(step); else { stop(); done(); }
    };
    requestAnimationFrame(step);
    for (const k of ['wheel', 'touchstart']) addEventListener(k, stop, { passive: true, signal: trip.signal });
  };

  const find = (e: SubmitEvent) => {
    e.preventDefault();
    const c = code.trim().slice(0, 14).toUpperCase();
    answer = c ? track.found(c) : track.empty;
    // Put the panel back, so the van it points to can be seen.
    if (c) { (document.activeElement as HTMLElement | null)?.blur(); setTimeout(() => { lift?.close(); scene?.find(); }, lifted >= 0 ? 750 : 0); }
  };

  // The loading screen is in index.html, so it shows before this script arrives.
  $effect(() => { if (ready) document.getElementById('curtain')?.classList.add('up'); });

  onMount(() => {
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let stop = () => {}, gone = false;

    (async () => {
      if (again >= 0) scrollTo(0, again * route);
      const at = START + Math.min(1, scrollY / route) * (LENGTH - START - 60);
      const full = async () => { const [{ createScene }] = await Promise.all([street!, document.fonts.load("900 80px 'Overpass Variable'", 'ASLEEP')]); return createScene(canvas, { calm, phone, landed: !!document.querySelector('#curtain img'), from: at }); };
      const s = lite ? await createLite(canvas, { calm, from: at }) : await full(); scene = s;
      if (gone) return;
      const pace = createPace(s);
      const weigh = () => signs.forEach((e, i) => (boxes[i] = { w: e.offsetWidth / SHARP, h: e.offsetHeight / SHARP }));
      const measure = async () => {
        narrow = s.narrow();
        route = s.pixels();
        tops = stops.map((q) => Math.round(s.scrollFor(spot(q))));
        await tick();
        weigh();
      };
      await measure();
      // The van follows the scrollbar like a weight on a spring, so speed never jumps, even with a clicky mouse wheel.
      let p = Math.min(1, scrollY / route), pull = 0;
      const follow = (dt: number) => {
        const to = Math.min(1, Math.max(0, scrollY / route)); if (calm) return void (p = to);
        const k = 2 / 0.24, x = k * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), gap = p - to, push = (pull + k * gap) * dt;
        pull = (pull - k * push) * e; p = to + (gap + push) * e; if (Math.abs(p - to) < 1e-7) { p = to; pull = 0; }
      };
      const spots: (Spots | null)[] = stops.map(() => null);
      const still = { focus: { k: 0 }, tilt: { x: 0, y: 0 }, state: stops.map(() => ({ k: 0, fade: 1 })), close: () => {}, stop: () => {} };
      const up = !lifting ? still : (lift = (await lifting).createLift({ count: stops.length, calm, allowed: () => ready && !narrow, spots: (i) => spots[i], sign: (i) => signs[i], changed: (i) => (lifted = i) }));
      const watch = new ResizeObserver(weigh); signs.forEach((e) => watch.observe(e));
      // Write to the page only when something changed: every write costs the browser work.
      const old = stops.map(() => ({ css: '', k: -1, fade: '', z: '', shine: '', seen: false }));
      let t = 0, y0 = -1, next = 0, after: (() => void) | null = null;
      const frame = (now: number) => {
        next = requestAnimationFrame(frame);
        solid = scrollY >= route + innerHeight - 64; // the booking page has slid under the menu bar
        if (scrollY >= route + innerHeight && p > 0.9999) return; // the booking page covers the street
        const still = scrollY === y0 && Math.abs(p - Math.min(1, scrollY / route)) < 1e-5 && up.focus.k === 0; y0 = scrollY;
        const dt = pace.tick(now, !still); if (!dt) return; t += dt; follow(dt);
        s.draw(p, t, dt, up.focus.k, up.state.flatMap(({ k }, i) => (k > 0 ? [[stops[i].s, Math.min(1, k * 40)]] : [])).concat([[0, 0], [0, 0]]).slice(0, 2).flat()); after?.();
        time = clock(p); moved = p > 0.004; day = p > 0.885; if (!ready) { ready = true; performance.mark('showing'); }
        stops.forEach((q, i) => {
          const { k, fade } = up.state[i], at = s.place(q, spot(q), boxes[i], k, up.tilt), style = signs[i].style, was = old[i], n = Math.min(1, Math.max(0, k));
          spots[i] = at?.spots ?? null;
          if (was.seen !== !!at) { was.seen = !!at; style.visibility = at ? 'visible' : ''; }
          if (at && at.css !== was.css) style.transform = was.css = at.css;
          if (n !== was.k) { was.k = n; style.setProperty('--k', String(n)); style.setProperty('--lag', String(calm ? 0 : Math.sin(Math.PI * n))); }
          const shine = n ? `${(50 - up.tilt.x * 420).toFixed(1)}% ${(20 - up.tilt.y * 420).toFixed(1)}%` : was.shine; if (shine !== was.shine) style.setProperty('--shine', (was.shine = shine));
          const see = (fade * (lifted >= 0 && lifted !== i ? 1 - 0.75 * up.focus.k * (1 - n) : 1)).toFixed(3); if (see !== was.fade) style.opacity = was.fade = see;
          const z = i === lifted ? '3' : k > 0.001 ? '2' : ''; if (z !== was.z) style.zIndex = was.z = z;
        });
      };
      const resize = () => { if (lite && innerWidth >= 700) return wide(p); up.close(); s.resize(); measure(); };
      addEventListener('resize', resize);
      next = requestAnimationFrame(frame); setTimeout(() => s.finish().catch(console.error), 200);
      if (location.search === '?speed') setTimeout(() => import('./lib/speed').then((m) => m.report(pace.state)), 6000);
      if (lite && location.search === '?lines') setTimeout(() => import('./lib/lines').then((m) => m.check(canvas, (f) => (after = f))), 3000);
      stop = () => { up.stop(); cancelAnimationFrame(next); removeEventListener('resize', resize); watch.disconnect(); };
    })().catch((e) => { console.error(e); failed = true; document.getElementById('curtain')?.remove(); });
    return () => { gone = true; stop(); };
  });
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<header class={{ day, solid }}>
  <a class="name" href="#top" onclick={(e) => { if (failed) return; e.preventDefault(); scrollTo({ top: 0, behavior: 'instant' }); }}>{name}</a>
  <nav>
    {#each nav as n}<a class="wide" href="#{n.to}" onclick={(e) => go(e, n.to)}>{n.text}</a>{/each}
    <a class="cta" href="#book" onclick={(e) => go(e, 'book')}>{book}</a>
  </nav>
  <time>{time}</time>
</header>

<main id="top" data-ready={ready} class={{ failed, narrow }} style:height={failed ? 'auto' : `calc(${route}px + 100vh)`}>
  <h1>{paint[0].lines.join(' ').toLowerCase().replace(/(^|\. )\w/g, (c) => c.toUpperCase())}</h1>
  {#each stops as q, i (q.id)}
    <section id={q.id} tabindex="-1" class="sign" data-scroll={tops[i]} bind:this={signs[i]}><div class={['card', q.kind, { over: narrow || q.side === 0, roof: !narrow && q.side !== 0 }]} style:--wide="{PANEL.wide}px" style:--len="{PANEL.len}px" style:--side="{LIFTED.side}px" style:--edge="{LIFTED.edge}px">
      {#if q.kind === 'quote'}
        <blockquote>{q.title}</blockquote>
        <p>{q.body}</p>
      {:else}
        {#if q.label}<p class="label">{q.label}</p>{/if}
        <h2>{q.title}</h2>
        <p>{q.body}</p>
      {/if}
      {#if q.kind === 'intro'}<a class="cta" href="#book" onclick={(e) => go(e, 'book')}>{book}</a>{/if}
      {#if q.kind === 'track'}
        <form onsubmit={find}>
          <label for="code">{track.label}</label>
          <div><input id="code" bind:value={code} autocomplete="off" maxlength="14" /><button>{track.button}</button></div>
          <p class="answer" role="status">{answer}</p>
        </form>
      {/if}
    </div></section>
  {/each}
</main>

<p class={['hint', { off: moved || !ready }]}>Scroll to drive</p>
<Morning />

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; }
  a { color: inherit; }

  header { position: fixed; inset: 0 0 auto; z-index: 4; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 16px 32px 34px; background: linear-gradient(#0a1028f2 30%, #0a102800); transition: color 0.6s; }
  header.day { background: linear-gradient(#fce9d4 35%, #fce9d400); color: #0e1733; }
  /* Over the booking page, a fade would let the text underneath show through. */
  header.solid, header.day.solid { background: #fce9d4; color: #0e1733; padding-bottom: 16px; }
  .name { font-weight: 900; font-size: 26px; letter-spacing: -0.02em; text-decoration: none; }
  nav { display: flex; gap: 30px; align-items: center; font-weight: 700; font-size: 17px; }
  nav a { text-decoration: none; }
  nav .wide:hover { text-decoration: underline; text-underline-offset: 5px; }
  time { justify-self: end; font: 600 20px 'Overpass Mono Variable', monospace; }
  .cta { display: inline-block; background: #ffb347; color: #0e1733; font-weight: 800; text-decoration: none; padding: 11px 18px 8px; border-radius: 6px; }
  .cta:hover { background: #ffc46b; }
  a:focus-visible, button:focus-visible, input:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
  .day a:focus-visible { outline-color: #0e1733; }

  main { position: relative; }
  h1 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

  /* Roof copy: sized in town units, then scaled with the town. */
  .sign { position: fixed; left: 0; top: 0; visibility: hidden; outline: 0; z-index: 1; transform-origin: 0 0; will-change: transform; }
  .card { position: relative; width: 300px; zoom: 2; }
  .sign h2 { font-weight: 900; font-size: 42px; line-height: 0.98; letter-spacing: -0.02em; text-wrap: balance; }
  .sign p { font-size: 18.5px; line-height: 1.42; font-weight: 500; margin-top: 14px; }
  .sign .label { margin: 0 0 8px; color: #ffb347; font-weight: 800; font-size: 19px; }
  .sign .cta { margin-top: 18px; font-size: 18px; }
  form { margin-top: 18px; }
  form label { font-weight: 700; font-size: 16px; }
  form div { display: flex; margin-top: 6px; }
  input { min-width: 0; flex: 1; font: 600 19px 'Overpass Mono Variable', monospace; text-transform: uppercase; padding: 11px 10px 9px; border: 0; border-radius: 6px 0 0 6px; background: #fff8ee; color: #0e1733; }
  form button { font: 800 17px 'Overpass Variable', sans-serif; padding: 4px 14px 0; border: 0; border-radius: 0 6px 6px 0; background: #ffb347; color: #0e1733; cursor: pointer; }
  .sign .answer { margin-top: 10px; font-weight: 700; color: #ffd890; }
  .sign .answer:empty { margin: 0; }
  blockquote { font-weight: 900; font-size: 36px; line-height: 1.04; letter-spacing: -0.02em; color: #fff6e6; text-wrap: balance; }
  .quote p { color: #fff6e6; font-weight: 700; }

  /* The panel that travels with lifted copy. It appears exactly over the roof it leaves, then shrinks to fit the copy. */
  .roof::before { content: ''; position: absolute; z-index: -1; left: 50%; top: 50%; translate: -50% -50%; opacity: calc(var(--k, 0) * 30); border-radius: 3px;
    width: calc(var(--wide) + 2 * var(--side) * var(--k, 0)); height: calc(var(--len) * (1 - var(--k, 0)) + (100% + 2 * var(--edge)) * var(--k, 0));
    background: var(--grit), radial-gradient(90% 80% at var(--shine, 50% 20%), #39405f88, transparent 70%), linear-gradient(#131a33, #090c1b); background-blend-mode: overlay, normal, normal;
    border: 2px solid #ffe3c4; box-shadow: 0 0 5px #ffa55a, 0 0 22px #ff8a3399, 0 0 70px #ff8a3340, inset 0 0 5px #ffa55a, inset 0 0 34px #ff8a3345, 0 calc(var(--k, 0) * 46px) calc(var(--k, 0) * 80px) #000c; }
  .roof.quote::before { background: var(--grit), radial-gradient(90% 80% at var(--shine, 50% 20%), #ffb08a55, transparent 70%), repeating-linear-gradient(90deg, #6d1a16 0 3px, #96302a 5px 7px, #6d1a16 9px, #4f110f 11px 12px); background-blend-mode: overlay, normal, normal;
    border: 0; box-shadow: inset 0 0 0 1px #d98a7a55, inset 0 -40px 60px #2a060655, 0 calc(var(--k, 0) * 46px) calc(var(--k, 0) * 80px) #000b; }
  .roof { --grit: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 .9 0 0 0 -.1'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23g)' opacity='.5'/%3E%3C/svg%3E"); }
  /* In flight, each line trails the one above it a little. */
  .card > * { translate: 0 calc(var(--lag, 0) * 5px); }
  .card > :nth-child(2) { translate: 0 calc(var(--lag, 0) * 13px); }
  .card > :nth-child(3) { translate: 0 calc(var(--lag, 0) * 22px); }
  .card > :nth-child(4) { translate: 0 calc(var(--lag, 0) * 30px); }

  /* Signs over the road. */
  .over { width: 410px; background: radial-gradient(70% 120% at var(--shine, 50% 0%), #2f9c7a77, transparent), #0b5f47; color: #fff; border: 4px solid #fff; border-radius: 16px; box-shadow: 0 0 0 5px #0b5f47, 0 34px 50px #0009; padding: 22px 26px 18px; }
  .price { display: grid; grid-template-columns: 1fr auto; align-items: end; }
  .price .label { color: #fff; font-size: 34px; font-weight: 900; margin: 0; line-height: 1; align-self: center; }
  .price h2 { font-size: 74px; line-height: 0.8; margin-top: 9px; }
  .price p:last-child { grid-column: 1 / -1; }
  .narrow .over { width: min(86vw, 420px); }
  .narrow .price .label { font-size: 28px; }
  .narrow .price h2 { font-size: 62px; }
  .narrow .quote { background: #a3352f; box-shadow: 0 0 0 5px #a3352f, 0 34px 50px #0006; }
  .narrow .quote blockquote { font-size: 30px; }

  .hint { position: fixed; left: 50%; bottom: 22px; translate: -50% 0; font-weight: 700; font-size: 17px; text-shadow: 0 0 10px #0a1028, 0 0 3px #0a1028; transition: opacity 0.4s; }
  .hint.off { opacity: 0; }


  /* No graphics: the copy still reads as a normal page. */
  .failed { padding: 120px 24px 60px; max-width: 640px; margin: auto; }
  .failed h1 { position: static; width: auto; height: auto; clip-path: none; font-size: 64px; line-height: 1; }
  .failed .sign { position: static; visibility: visible; margin-top: 48px; }
  .failed .card { width: auto; zoom: 1; }

  @media (max-width: 760px) {
    header { grid-template-columns: 1fr auto; padding: 12px 16px 42px; background: linear-gradient(#0a1028 66%, #0a102800); }
    header.day { background: linear-gradient(#fce9d4 66%, #fce9d400); }
    header.solid, header.day.solid { padding-bottom: 28px; }
    .wide { display: none; }
    nav { order: 3; font-size: 15px; }
    nav .cta { padding: 9px 13px 6px; }
    time { position: absolute; left: 16px; top: 46px; font-size: 15px; }
  }
</style>
