<script lang="ts">
  import App from './App.svelte';
  // A phone turned sideways needs the full street, so the page starts over from the same place.
  let start = $state({ again: -1 });
</script>

{#key start}<App again={start.again} wide={(p) => (start = { again: p })} />{/key}
