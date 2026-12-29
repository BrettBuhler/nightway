<script lang="ts">
  import { morning as m } from './content';
  let from = $state(m.towns[0]), to = $state(m.towns[7]), size = $state(1), note = $state('');
  const send = (e: SubmitEvent) => {
    e.preventDefault();
    note = from === to ? m.same : m.done(m.sizes[size].name, from, to, m.sizes[size].price);
  };
</script>

<section id="book" tabindex="-1" aria-labelledby="book-title">
  <div class="top">
    <div>
      <h2 id="book-title">{m.title}</h2>
      <p>{m.body}</p>
    </div>
    <form onsubmit={send}>
      <label>{m.from}<select bind:value={from}>{#each m.towns as t}<option>{t}</option>{/each}</select></label>
      <label>{m.to}<select bind:value={to}>{#each m.towns as t}<option>{t}</option>{/each}</select></label>
      <fieldset>
        <legend>{m.size}</legend>
        {#each m.sizes as s, i}
          <label class="size"><input type="radio" name="size" value={i} bind:group={size} /><span>{s.name}<b>${s.price}</b></span></label>
        {/each}
      </fieldset>
      <button>{m.submit}</button>
      <p class="note" role="status">{note}</p>
    </form>
  </div>
  <div class="faq">
    <h2>{m.faqTitle}</h2>
    <dl>{#each m.faq as [q, a]}<div><dt>{q}</dt><dd>{a}</dd></div>{/each}</dl>
  </div>
  <footer>{m.footer}</footer>
</section>

<style>
  section { position: relative; z-index: 3; background: #fce9d4; color: #0e1733; padding: clamp(56px, 9vw, 120px) clamp(20px, 6vw, 96px) 32px; outline: 0; }
  .top { display: grid; grid-template-columns: 1fr minmax(0, 560px); gap: clamp(32px, 6vw, 96px); align-items: start; max-width: 1280px; margin: auto; }
  h2 { font-weight: 900; font-size: clamp(40px, 5.6vw, 80px); line-height: 0.98; letter-spacing: -0.025em; text-wrap: balance; }
  .top p { font-size: 20px; line-height: 1.5; max-width: 34ch; margin-top: 24px; }
  form { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  label, legend { font-weight: 700; font-size: 16px; }
  select { display: block; width: 100%; margin-top: 8px; font: 600 20px 'Overpass Variable', sans-serif; color: inherit; background: #fff8ee; border: 2px solid #0e1733; border-radius: 6px; padding: 14px 12px 11px; }
  fieldset { grid-column: 1 / -1; border: 0; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  legend { margin-bottom: 8px; }
  .size { position: relative; }
  .size input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .size span { display: flex; flex-direction: column; border: 2px solid #0e1733; border-radius: 6px; padding: 14px 14px 10px; background: #fff8ee; }
  .size b { font-weight: 900; font-size: 32px; line-height: 1.1; }
  .size input:checked + span { background: #0e1733; color: #ffb347; }
  .size input:focus-visible + span, select:focus-visible, button:focus-visible { outline: 3px solid #b3261e; outline-offset: 3px; }
  button { grid-column: 1 / -1; font: 800 22px 'Overpass Variable', sans-serif; padding: 18px 20px 14px; border: 0; border-radius: 6px; background: #b3261e; color: #fff; cursor: pointer; }
  button:hover { background: #8f1c16; }
  .top .note { grid-column: 1 / -1; min-height: 3em; margin: 0; max-width: none; font-size: 18px; font-weight: 600; }
  .faq { max-width: 1280px; margin: clamp(64px, 9vw, 120px) auto 0; }
  .faq h2 { font-size: clamp(30px, 3.4vw, 46px); }
  dl { display: grid; grid-template-columns: repeat(2, 1fr); gap: 36px clamp(32px, 6vw, 96px); margin-top: 32px; }
  dt { font-weight: 800; font-size: 21px; }
  dd { margin: 6px 0 0; font-size: 18px; line-height: 1.5; max-width: 52ch; }
  footer { max-width: 1280px; margin: clamp(56px, 7vw, 96px) auto 0; font-size: 15px; }
  @media (max-width: 760px) { section { padding-top: 104px; } }
  @media (max-width: 900px) { .top, dl { grid-template-columns: 1fr; } }
</style>
