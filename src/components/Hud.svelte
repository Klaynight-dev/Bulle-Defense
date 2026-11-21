<script lang="ts">
  import { ui } from '../game/ui.svelte';
  import { ic } from '../game/icons';
  import { toggleOverclock } from '../game/engine';
  import { RES_META } from '../game/resources';
</script>

<div class="hud">
  <div class="m" title="Argent">{@html ic('piggy-bank')}<b>{ui.money}</b></div>
  <div class="l" class:low={ui.maxLives > 5 && ui.lives <= ui.maxLives * .2} title="Vies : chaque couche de bulle qui passe en retire une">{@html ic('heart')}<b>{ui.lives}</b></div>
  {#if ui.dps && ui.showDps}<div class="d" title="Dégâts par seconde de toutes tes tours">{ui.dps} dgt/s</div>{/if}
  <div class="w">{@html ic('star')}Vague {ui.wave}{ui.freeplay ? '' : ' / ' + ui.waves}</div>
</div>
{#if ui.resMode}
  <div class="res-hud">
    <span class:warn={ui.resGrid.eff < 0.99} title="Production / Demande électrique (MW)">
      ⚡ <b>{ui.resGrid.mwProd}</b> / {ui.resGrid.mwUse} MW
      {#if ui.resGrid.eff < 0.99}({Math.round(ui.resGrid.eff * 100)}%){/if}
    </span>
    <span title="Réserve du QG / dépôts : paie les améliorations des tours gourmandes (câble une usine ou une foreuse à un QG)">📦 {#each (['uranium', 'ammo', 'fuel', 'chem'] as const) as k (k)}{RES_META[k].short}<b>{Math.floor(ui.resGrid.stock[k] ?? 0)}</b> {/each}/ {ui.resGrid.cap}</span>
    <span title="Batterie de secours">🔋 <b>{ui.resGrid.bat}</b>/{ui.resGrid.batMax}</span>
    <button class:on={ui.resGrid.overclock} onclick={toggleOverclock} title="Surcharge : +28 % cadence sur les tours électriques, +50 % conso MW">
      Surcharge {ui.resGrid.overclock ? 'ON' : 'OFF'}
    </button>
  </div>
{/if}
