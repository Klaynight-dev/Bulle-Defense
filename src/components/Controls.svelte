<script lang="ts">
  import { cycleSpeed, openPause, profile, startWave, toggleAuto, toggleBot, toggleLive, toggleTacticalPause, toggleTurbo } from '../game/engine';
  import { ic } from '../game/icons';
  import { ui } from '../game/ui.svelte';
  const hasTurbo = $derived.by(() => { void ui.shop; return !!profile.ach.devmode; });
  const hasBot = $derived.by(() => { void ui.shop; return !!profile.ach.konami; });
</script>

<div class="ctrl">
  <button class="g-green start" disabled={ui.running && !ui.paused} onclick={ui.paused ? toggleTacticalPause : startWave}>
    {#if ui.paused}
      {@html ic('play')} Reprendre la vague
    {:else if ui.running}
      {@html ic('clock')} Vague en cours
    {:else}
      {@html ic('play')} Vague {ui.wave + 1}
    {/if}
  </button>
  <button class="g-blue small" title="Vitesse x1, x2, x3 ou x5 (Espace pendant une vague)" onclick={cycleSpeed}>{@html ic('arrow-right')} x{ui.speed}</button>
  <button class={ui.auto ? 'g-yellow small' : 'g-blue small'} title="Enchaîner les vagues automatiquement" onclick={toggleAuto}>{@html ic('clock')} Auto</button>
  {#if hasBot}
    <button class={ui.bot ? 'g-yellow small' : 'g-blue small'} title="L'IA place, améliore et lance les capacités à ta place" onclick={toggleBot}>{@html ic('sparkles')} IA</button>
  {/if}
  {#if hasTurbo}
    <button class={ui.turbo ? 'g-yellow small' : 'g-blue small'} title="Turbo : calcule la partie à plein régime, sans affichage" onclick={toggleTurbo}>{@html ic('arrow-right')} Turbo</button>
  {/if}
  <button class={ui.showLive ? 'g-yellow small' : 'g-blue small'} title="Stats en temps réel sur le terrain (F2)" aria-pressed={ui.showLive} onclick={toggleLive}>{@html ic('grid')} Stats</button>
  <button class={ui.paused ? 'g-yellow small active-pause' : 'g-blue small'} title="Pause active (P) : fige le temps pour placer/améliorer vos tours" aria-pressed={ui.paused} onclick={toggleTacticalPause}>
    {@html ic(ui.paused ? 'play' : 'pause')} {ui.paused ? 'Reprendre' : 'Pause'}
  </button>
  <button class="g-blue small" title="Menu pause (Échap)" onclick={openPause}>{@html ic('menu')}</button>
</div>
