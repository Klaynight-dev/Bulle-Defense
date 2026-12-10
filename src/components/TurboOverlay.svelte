<script lang="ts">
  import { resolveTurboWave, runTurboBatch, toggleAuto, toggleTurbo } from '../game/engine';
  import { ic } from '../game/icons';
  import { ui } from '../game/ui.svelte';

  const ev = $derived(ui.turboEval);
  const last = $derived(ui.turboLast);
  const ratioPct = $derived(ev ? Math.min(100, Math.max(4, Math.round((ev.powerScore / Math.max(1, ev.powerScore + ev.threatScore)) * 100))) : 50);
  const statusClass = $derived(!ev ? 'bad' : ev.pass ? 'ok' : ev.wouldLose ? 'bad' : 'warn');
  const statusLabel = $derived(!ev ? '' : ev.pass ? 'ÇA PASSE' : ev.wouldLose ? 'ÉCHEC PROBABLE' : 'RISQUE DE FUITE');
</script>

{#if ev}
  <div class="turbo-overlay" role="region" aria-label="Calcul Turbo rapide">
    <div class="turbo-card">
      <div class="turbo-head">
        <div class="turbo-title">
          {@html ic('zap')}
          <b>Mode Turbo</b>
          <span class="turbo-tag">Vague {ev.wave}</span>
        </div>
        <button class="turbo-exit" onclick={toggleTurbo} title="Quitter le mode Turbo">Quitter</button>
      </div>

      <div class="turbo-verdict {statusClass}">
        <div class="tv-top">
          <strong>{statusLabel}</strong>
          <span class="tv-margin">{ev.marginPct >= 0 ? `+${ev.marginPct}` : ev.marginPct}% marge</span>
        </div>
        <div class="tv-bar" aria-hidden="true">
          <i class="tv-def" style:width="{ratioPct}%"></i>
          <i class="tv-mid"></i>
        </div>
        <div class="tv-meta">
          <span>Défense : <b>{ev.powerScore.toLocaleString('fr')}</b></span>
          <span>Menace : <b>{ev.threatScore.toLocaleString('fr')}</b></span>
          <span>Gain est. : <b>+{ev.estCash.toLocaleString('fr')} $</b></span>
        </div>
      </div>

      <div class="turbo-diag">
        {#if !ev.pass}
          <div class="td-warn">
            {@html ic('alert-triangle')}
            <span>
              <b>Point faible : {ev.weakestLink}</b>
              {#if ev.estimatedLivesLost > 0} · ~{ev.estimatedLivesLost.toLocaleString('fr')} vies perdues{/if}
            </span>
          </div>
        {/if}
        <p class="td-adv">{ev.advice}</p>
      </div>

      {#if last}
        <div class="turbo-last" class:ok={last.pass} class:bad={!last.pass}>
          <span>Dernière (V.{last.wave}) :</span>
          <b>{last.pass ? 'Passée' : `-${last.livesLost} vies (${last.reason})`}</b>
          <small>+{last.cash.toLocaleString('fr')} $</small>
        </div>
      {/if}

      <div class="turbo-acts">
        <button class={ev.wouldLose ? 'g-red' : 'g-green'} onclick={resolveTurboWave}>
          {@html ic('play')} {ev.wouldLose ? `Tester Vague ${ev.wave}` : `Résoudre Vague ${ev.wave}`}
        </button>
        <button class="g-blue" disabled={ev.wouldLose} onclick={() => runTurboBatch(5)}>
          {@html ic('arrow-right')} ×5
        </button>
        <button class={ui.auto ? 'g-yellow' : 'g-blue'} onclick={toggleAuto} title="Enchaîne automatiquement tant que ça passe">
          {@html ic('clock')} {ui.auto ? 'Auto ON' : 'Auto'}
        </button>
      </div>
    </div>
  </div>
{/if}
