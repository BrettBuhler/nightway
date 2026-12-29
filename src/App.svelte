<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { gsap } from 'gsap';
  import { ScrollTrigger } from 'gsap/ScrollTrigger';
  import Morning from './Morning.svelte';
  import { book, name, nav, paint, stops, track, type Stop } from './content';
  import { createScene } from './lib/scene';
  import { clock } from './lib/sky';

  type Scene = Awaited<ReturnType<typeof createScene>>;
  let canvas: HTMLCanvasElement;
  let scene: Scene | undefined;
  let calm = false;
  let route = $state(14000);
  let tops = $state<number[]>(stops.map(() => 0));
  let time = $state('9:52 PM');
  let moved = $state(false);
  let day = $state(false);
  let narrow = $state(false);
  let failed = $state(false);
  let ready = $state(false);
  let code = $state('');
  let answer = $state('');
  const signs: HTMLElement[] = [];

  const spot = (q: Stop) => (narrow && q.phone) || q.s;

  const go = (e: MouseEvent, to: string) => {
    if (failed || !scene) return; // plain anchor link
    e.preventDefault();
    const i = stops.findIndex((q) => q.id === to), target = document.getElementById(to)!;
    const top = i < 0 ? target.getBoundingClientRect().top + scrollY : scene.scrollFor(spot(stops[i]));
    const at = { y: scrollY };
    const done = () => target.focus({ preventScroll: true });
    if (calm) { scrollTo(0, top); done(); return; }
    const trip = gsap.to(at, { y: top, duration: Math.min(4.5, 1 + Math.abs(top - scrollY) / 3200), ease: 'power2.inOut', onUpdate: () => scrollTo(0, at.y), onComplete: done });
    addEventListener('wheel', () => trip.kill(), { once: true, passive: true });
    addEventListener('touchstart', () => trip.kill(), { once: true, passive: true });
  };

  const find = (e: SubmitEvent) => {
    e.preventDefault();
    const c = code.trim().slice(0, 14).toUpperCase();
    answer = c ? track.found(c) : track.empty;
    if (c) scene?.find();
  };

  onMount(() => {
    gsap.registerPlugin(ScrollTrigger);
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const trip = { p: 0 };
    let stop = () => {}, gone = false;

    (async () => {
      await document.fonts.load("900 80px 'Overpass Variable'", 'ASLEEP');
      const s = (scene = await createScene(canvas, calm));
      if (gone) return;
      const measure = async () => {
        narrow = s.narrow();
        route = s.pixels();
        tops = stops.map((q) => s.scrollFor(spot(q)) + innerHeight / 2);
        await tick();
        ScrollTrigger.refresh();
      };
      await measure();
      const drive = gsap.to(trip, { p: 1, ease: 'none', scrollTrigger: { start: 0, end: () => route, scrub: calm ? true : 0.7, invalidateOnRefresh: true } });
      const frame = (t: number, dt: number) => {
        s.draw(trip.p, t, Math.min(dt / 1000, 0.05));
        time = clock(trip.p);
        moved = trip.p > 0.004;
        day = trip.p > 0.885;
        ready = true;
        // Signs stay in the page, so links and the keyboard work. Each is nudged to match the town.
        const y0 = scrollY, h = innerHeight;
        stops.forEach((q, i) => {
          const top = tops[i] - y0, t = s.place(q, spot(q), signs[i], top);
          signs[i].style.visibility = t || Math.abs(top - h / 2) < h ? 'visible' : '';
          if (t) signs[i].style.transform = t;
        });
      };
      const resize = () => { s.resize(); measure(); };
      addEventListener('resize', resize);
      gsap.ticker.add(frame);
      stop = () => { gsap.ticker.remove(frame); removeEventListener('resize', resize); drive.scrollTrigger?.kill(); drive.kill(); };
    })().catch((e) => { console.error(e); failed = true; });
    return () => { gone = true; stop(); };
  });
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>
<div class="shade" aria-hidden="true"></div>

<header class={{ day }}>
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
    <section id={q.id} tabindex="-1" class={['sign', q.kind, { over: narrow || q.side === 0 }]} style:top="{tops[i]}px" bind:this={signs[i]}>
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
    </section>
  {/each}
</main>

{#if !failed}<div class={['curtain', { up: ready }]} aria-hidden="true"><span></span></div>{/if}
<p class={['hint', { off: moved || !ready }]}>Scroll to drive</p>
<Morning />

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; }
  .shade { position: fixed; inset: 0; pointer-events: none; background: radial-gradient(ellipse at 50% 55%, transparent 50%, #0a102880 120%); }
  a { color: inherit; }

  header { position: fixed; inset: 0 0 auto; z-index: 4; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 16px 32px 34px; background: linear-gradient(#0a1028f2 30%, #0a102800); transition: color 0.6s; }
  header.day { background: linear-gradient(#fce9d4 35%, #fce9d400); color: #0e1733; }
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
  .sign { position: absolute; left: 0; width: 300px; visibility: hidden; outline: 0; z-index: 1; transform-origin: 0 0; }
  .sign h2 { font-weight: 900; font-size: 42px; line-height: 0.98; letter-spacing: -0.02em; text-wrap: balance; }
  .sign p { font-size: 18.5px; line-height: 1.42; font-weight: 500; margin-top: 14px; }
  .sign .label { margin: 0 0 8px; color: #ffb347; font-weight: 800; font-size: 19px; }
  .sign .cta { margin-top: 18px; font-size: 18px; }
  form { margin-top: 18px; }
  form label { font-weight: 700; font-size: 16px; }
  form div { display: flex; margin-top: 6px; }
  input { min-width: 0; flex: 1; font: 600 19px 'Overpass Mono Variable', monospace; text-transform: uppercase; padding: 11px 10px 9px; border: 0; border-radius: 6px 0 0 6px; background: #fff8ee; color: #0e1733; }
  form button { font: 800 17px 'Overpass Variable', sans-serif; padding: 4px 14px 0; border: 0; border-radius: 0 6px 6px 0; background: #ffb347; color: #0e1733; cursor: pointer; }
  .sign .answer { min-height: 1.4em; margin-top: 10px; font-weight: 700; color: #ffd890; }
  blockquote { font-weight: 900; font-size: 36px; line-height: 1.04; letter-spacing: -0.02em; color: #fff6e6; text-wrap: balance; }
  .quote p { color: #fff6e6; font-weight: 700; }

  /* Signs over the road. */
  .over { width: 410px; background: #0b5f47; color: #fff; border: 4px solid #fff; border-radius: 16px; box-shadow: 0 0 0 5px #0b5f47, 0 34px 50px #0009; padding: 22px 26px 18px; }
  .price { display: grid; grid-template-columns: 1fr auto; align-items: end; }
  .price .label { color: #fff; font-size: 34px; font-weight: 900; margin: 0; line-height: 1; align-self: center; }
  .price h2 { font-size: 78px; line-height: 0.8; }
  .price p:last-child { grid-column: 1 / -1; }
  .narrow .over { width: min(86vw, 420px); transform-origin: 50% 50%; }
  .narrow .price .label { font-size: 28px; }
  .narrow .price h2 { font-size: 62px; }
  .narrow .quote { background: #a3352f; box-shadow: 0 0 0 5px #a3352f, 0 34px 50px #0006; }
  .narrow .quote blockquote { font-size: 30px; }

  .hint { position: fixed; left: 50%; bottom: 22px; translate: -50% 0; font-weight: 700; font-size: 17px; text-shadow: 0 0 10px #0a1028, 0 0 3px #0a1028; transition: opacity 0.4s; }
  .hint.off { opacity: 0; }

  /* Dashes run up the dark until the street is ready. */
  .curtain { position: fixed; inset: 0; z-index: 3; background: #05070f; display: grid; place-items: center; pointer-events: none; transition: opacity 0.9s, visibility 0s 0.9s; }
  .curtain.up { opacity: 0; visibility: hidden; }
  .curtain span { width: 6px; height: 260px; background: repeating-linear-gradient(#ffb347 0 44px, transparent 44px 86px); mask: linear-gradient(transparent, #000 40% 60%, transparent); animation: dash 0.7s linear infinite; }
  @keyframes dash { to { background-position-y: 86px; } }
  @media (prefers-reduced-motion: reduce) { .curtain span { animation: none; } }

  /* No graphics: the copy still reads as a normal page. */
  .failed { padding: 120px 24px 60px; max-width: 640px; margin: auto; }
  .failed h1 { position: static; width: auto; height: auto; clip-path: none; font-size: 64px; line-height: 1; }
  .failed .sign { position: static; visibility: visible; width: auto; margin-top: 48px; }

  @media (max-width: 760px) {
    header { grid-template-columns: 1fr auto; padding: 12px 16px 42px; background: linear-gradient(#0a1028 66%, #0a102800); }
    header.day { background: linear-gradient(#fce9d4 66%, #fce9d400); }
    .wide { display: none; }
    nav { order: 3; font-size: 15px; }
    nav .cta { padding: 9px 13px 6px; }
    time { position: absolute; left: 16px; top: 46px; font-size: 15px; }
  }
</style>
