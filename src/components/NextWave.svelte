<script lang="ts">
  import { BT, isBossWave, waveAnomaly, waveGroups } from "../game/data";
  import { resolveTurboWave } from "../game/engine";
  import { ic } from "../game/icons";
  import { ui } from "../game/ui.svelte";
  import { bubbleIcon } from "../lib/actions";

  const n = $derived(ui.wave + 1);
  const groups = $derived.by(() => {
    void ui.waveRev;
    return waveGroups(n);
  });
  const anom = $derived(waveAnomaly(n));
  const ev = $derived(ui.turboEval);
</script>

<div class="next sheet" class:boss={isBossWave(n)}>
  <div class="lbl">
    <span>Prochaine vague ({n}){isBossWave(n) ? " : BOSS" : ""}</span>
    {#if anom}
      <span class="anom-tag" style:background={anom.color} title={anom.desc}>{anom.n}</span>
    {/if}
  </div>
  <div class="grp">
    {#each groups as g, i (i)}
      <span
        class="g"
        title="{BT[g.t].n}{g.camo ? ' camouflée' : ''}{g.rg ? ' régénérante' : ''}{g.fort ? ' fortifiée' : ''}"
      >
        <canvas use:bubbleIcon={{ t: g.t, camo: g.camo, rg: g.rg }} width="30" height="30"></canvas>
        <b>×{g.c}</b>
        {#if g.camo}<i class="gflag camo">C</i>{/if}
        {#if g.rg}<i class="gflag rg">R</i>{/if}
        {#if g.fort}<i class="gflag fort">F</i>{/if}
      </span>
    {/each}
  </div>
  {#if ev && ev.wave === n}
    <div class="nw-turbo" class:ok={ev.pass} class:warn={!ev.pass && !ev.wouldLose} class:bad={ev.wouldLose}>
      <div class="nwt-top">
        <b>{@html ic(ev.pass ? 'check' : 'alert-triangle')} {ev.pass ? 'Ça passe' : ev.wouldLose ? 'Échec probable' : 'Risqué'} ({ev.marginPct >= 0 ? `+${ev.marginPct}` : ev.marginPct}%)</b>
        <span>+{ev.estCash.toLocaleString('fr')} $</span>
      </div>
      {#if !ev.pass}
        <small>{ev.weakestLink} : {ev.advice}</small>
      {/if}
      {#if ui.turbo}
        <button class="nwt-go g-green" onclick={resolveTurboWave}>{@html ic('zap')} Résoudre V.{n}</button>
      {/if}
    </div>
  {/if}
</div>
