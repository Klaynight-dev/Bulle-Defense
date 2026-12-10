<script lang="ts">
  import { ABIL, ABLABEL } from '../game/data';
  import { abilityGroups, useAbilityGroup } from '../game/engine';
  import { ui } from '../game/ui.svelte';
  import { towerIcon } from '../lib/actions';

  let { grid = false }: { grid?: boolean } = $props();

  // Une capacité par type (et non par tour) : le bouton déclenche la première tour prête.
  const groups = $derived.by(() => { void ui.tick; void ui.sel; void ui.money; return abilityGroups(); });
</script>

<div class="abil" class:grid>
  {#each groups as g, i (g.k)}
    <button
      class="ab"
      class:ready={g.ready && g.affordable}
      class:poor={g.ready && !g.affordable}
      onclick={() => useAbilityGroup(g.k)}
      title="{ABIL[g.k].n}{g.cost ? ` · Coût ${g.cost} $` : ''}{i < ABLABEL.length ? ` (touche ${ABLABEL[i]})` : ''}"
      aria-label="{ABIL[g.k].n}{g.cost ? `, coût ${g.cost} $` : ''}{g.ready ? (g.affordable ? ', prête' : ', fonds insuffisants') : ', en recharge'}"
    >
      <canvas use:towerIcon={g.type} width="56" height="56"></canvas>
      {#if grid || groups.length <= 5}<span class="name">{ABIL[g.k].n}</span>{/if}
      {#if g.cost > 0}<span class="cost" class:no={!g.affordable}>{g.cost} $</span>{/if}
      {#if g.towers.length > 1}<span class="count">×{g.towers.length}</span>{/if}
      {#if !grid && i < ABLABEL.length}<span class="key">{ABLABEL[i]}</span>{/if}
      <i class="cd" style:width="{g.frac * 100}%"></i>
    </button>
  {:else}
    <span class="abil-empty">Les capacités des tours de niveau 4 apparaîtront ici.</span>
  {/each}
</div>
