/** Add ?speed to the address to see how a real device copes: when each part of loading finished, and how smoothly it draws. */
export const report = async (pace: { beat: number; stride: number; level: number }) => {
  const ms = (t?: number) => (t === undefined ? '?' : `${(t / 1000).toFixed(2)} s`), box = document.createElement('pre'), at = (n: string) => ms(performance.getEntriesByName(n)[0]?.startTime);
  Object.assign(box.style, { position: 'fixed', zIndex: '9', left: '8px', right: '8px', top: '90px', padding: '14px', background: '#000d', color: '#fff', font: '15px/1.5 monospace', whiteSpace: 'pre-wrap', borderRadius: '8px' });
  document.body.append(box); box.textContent = 'Scroll for 5 seconds';
  const gaps: number[] = []; let last = performance.now(); const end = last + 5000;
  await new Promise<void>((done) => { const f = (now: number) => { gaps.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
  gaps.sort((a, b) => a - b); const files = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  box.textContent = [
    `First picture  ${at('first-contentful-paint')}`, `Code ran       ${at('start')}`, `Street built   ${at('built')}`, `Pictures in    ${at('pictures')}`, `Graphics ready ${at('shaders')}`, `Street showing ${at('showing')}`, `All of it      ${at('rest')}`,
    `Downloaded     ${Math.round(files.reduce((a, r) => a + r.transferSize, 0) / 1000)} KB`, `Frames         ${Math.round(gaps.length / 5)} a second, slowest 5% over ${Math.round(gaps[Math.floor(gaps.length * 0.95)])} ms`,
    `Drawing        every ${pace.stride}, level ${pace.level}`, `Screen         ${innerWidth} x ${innerHeight} at ${devicePixelRatio}`,
  ].join('\n');
};
