<script lang="ts">
  import { cycleSpeed, openPause, profile, startWave, toggleAuto, toggleBot, toggleLive, toggleTacticalPause, toggleTurbo } from '../game/engine';
  import { ic } from '../game/icons';
  import { ui } from '../game/ui.svelte';
  let { compact = false }: { compact?: boolean } = $props();
  const hasBot = $derived.by(() => { void ui.shop; return !!profile.ach.konami; });
</script>

<div class="ctrl" class:compact>
  <button class="g-green start" disabled={!ui.turbo && ui.running && !ui.paused} onclick={ui.paused ? toggleTacticalPause : startWave}>
    {#if ui.paused}
      {@html ic('play')} Reprendre
    {:else if ui.turbo}
      {@html ic('zap')} Résoudre V.{ui.wave + 1}
    {:else if ui.running}
      {@html ic('clock')} Vague {ui.wave}
    {:else}
      {@html ic('play')} Vague {ui.wave + 1}
    {/if}
  </button>
  {#if !ui.turbo}
    <button class="g-blue small" title="Vitesse x1, x2, x3 ou x5 (Espace pendant une vague)" onclick={cycleSpeed}>
      {@html ic('arrow-right')} x{ui.speed}
    </button>
  {/if}
  <button class={ui.auto ? 'g-yellow small' : 'g-blue small'} title="Enchaîner les vagues automatiquement" aria-pressed={ui.auto} onclick={toggleAuto}>
    {@html ic('clock')} Auto
  </button>
  <button class={ui.turbo ? 'g-yellow small' : 'g-blue small'} title="Turbo : calcul analytique instantané de la vague" aria-pressed={ui.turbo} onclick={toggleTurbo}>
    {@html ic('zap')} Turbo
  </button>
  {#if hasBot}
    <button class={ui.bot ? 'g-yellow small' : 'g-blue small'} title="L'IA place, améliore et lance les capacités à ta place" aria-pressed={ui.bot} onclick={toggleBot}>
      {@html ic('sparkles')} IA
    </button>
  {/if}
  {#if !compact}
    <button class={ui.showLive ? 'g-yellow small' : 'g-blue small'} title="Stats en temps réel sur le terrain (F2)" aria-pressed={ui.showLive} onclick={toggleLive}>
      {@html ic('grid')} Stats
    </button>
    <button class={ui.paused ? 'g-yellow small active-pause' : 'g-blue small'} title="Pause active (P) : fige le temps pour placer/améliorer vos tours" aria-pressed={ui.paused} onclick={toggleTacticalPause}>
      {@html ic(ui.paused ? 'play' : 'pause')} {ui.paused ? 'Reprendre' : 'Pause'}
    </button>
    <button class="g-blue small" title="Menu pause (Échap)" aria-label="Menu pause" onclick={openPause}>{@html ic('menu')}</button>
  {/if}
</div>
