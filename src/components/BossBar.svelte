<script lang="ts">
  import { ic } from '../game/icons';
  import { ui } from '../game/ui.svelte';
  const hasPhases = $derived((ui.boss?.bossNum ?? 0) >= 4);
</script>

{#if ui.boss}
  <div class="bossbar" class:shield={ui.boss.shield}>
    <div class="boss-head">
      {@html ic('crown')}
      <b>{ui.boss.name}</b>
      {#if ui.boss.shield}<span class="boss-sh">Bouclier</span>{/if}
    </div>
    <span class="bar">
      <i style:width="{Math.max(0, Math.min(100, (ui.boss.hp / ui.boss.max) * 100))}%"></i>
      {#if hasPhases}
        <b class="tick" style:left="25%"></b>
        <b class="tick" style:left="50%"></b>
        <b class="tick" style:left="75%"></b>
      {/if}
    </span>
    <small>{Math.ceil(ui.boss.hp).toLocaleString('fr')} / {ui.boss.max.toLocaleString('fr')}</small>
  </div>
{/if}
