<script lang="ts">
  import { onMount } from 'svelte';
  import { gsap } from 'gsap';
  import { ScrollTrigger } from 'gsap/ScrollTrigger';
  import { createScene } from './lib/scene';
  import { clock } from './lib/sky';

  let canvas: HTMLCanvasElement;
  let route = $state(12000);
  let time = $state('9:52 PM');
  let moved = $state(false);
  let arrived = $state(false);
  let failed = $state(false);

  onMount(() => {
    gsap.registerPlugin(ScrollTrigger);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const trip = { p: 0 };
    let stop = () => {};
    let gone = false;

    (async () => {
      await document.fonts.load("900 80px 'Overpass Variable'", 'ASLEEP');
      const scene = await createScene(canvas, calm);
      if (gone) return;
      route = scene.pixels();
      const drive = gsap.to(trip, {
        p: 1, ease: 'none',
        scrollTrigger: { trigger: document.documentElement, start: 0, end: () => document.documentElement.scrollHeight - innerHeight, scrub: calm ? true : 0.7, invalidateOnRefresh: true },
      });
      const frame = (t: number, dt: number) => {
        scene.draw(trip.p, t, Math.min(dt / 1000, 0.05));
        time = clock(trip.p);
        moved = trip.p > 0.004;
        arrived = trip.p > 0.985;
      };
      const resize = () => { scene.resize(); route = scene.pixels(); requestAnimationFrame(() => ScrollTrigger.refresh()); };
      addEventListener('resize', resize);
      gsap.ticker.add(frame);
      requestAnimationFrame(() => ScrollTrigger.refresh());
      stop = () => { gsap.ticker.remove(frame); removeEventListener('resize', resize); drive.scrollTrigger?.kill(); drive.kill(); };
    })().catch((e) => { console.error(e); failed = true; });
    return () => { gone = true; stop(); };
  });
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>
<div class="shade" aria-hidden="true"></div>

<header>
  <span class="name">Nightway</span>
  <time>{time}</time>
</header>

<main style:height="calc({route}px + 100vh)">
  <h1 class={{ seen: failed }}>Asleep by ten. Delivered by six.</h1>
</main>

<p class={['hint', { off: moved }]}>Scroll to drive</p>
<footer class={{ on: arrived }}>A concept site by Brett Buhler. Nightway is a made-up business.</footer>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; }
  .shade { position: fixed; inset: 0; pointer-events: none; background: radial-gradient(ellipse at 50% 55%, transparent 45%, #0a1028a8 115%); }
  header { position: fixed; inset: 0 0 auto; z-index: 2; display: flex; justify-content: space-between; align-items: baseline; padding: 24px 32px; text-shadow: 0 1px 12px #0a1028, 0 0 3px #0a1028; }
  .name { font-weight: 800; font-size: 24px; letter-spacing: -0.01em; }
  time { font: 600 20px 'Overpass Mono Variable', monospace; font-variant-numeric: tabular-nums; }
  h1 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  h1.seen { position: static; width: auto; height: auto; clip-path: none; padding: 30vh 32px; font-size: 12vw; line-height: 1; }
  .hint { position: fixed; left: 50%; bottom: 22px; translate: -50% 0; font-weight: 700; font-size: 17px; text-shadow: 0 0 10px #0a1028, 0 0 3px #0a1028; transition: opacity 0.4s; }
  .hint.off { opacity: 0; }
  footer { position: fixed; left: 32px; bottom: 22px; font-size: 14px; opacity: 0; color: #0e1733; background: #fce9d4; padding: 8px 12px 6px; transition: opacity 0.5s; }
  footer.on { opacity: 1; }
  @media (max-width: 700px) { header { padding: 16px 18px; } footer { left: 0; right: 0; bottom: 0; } }
</style>
