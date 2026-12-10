<script lang="ts">
  import { ui } from '../game/ui.svelte';
  import { ic } from '../game/icons';
  import { openPause, rebootAllTowers, toggleLive, toggleOverclock, toggleTacticalPause, toggleView } from '../game/engine';
  import { RES_META } from '../game/resources';

  let { mobileTop = false }: { mobileTop?: boolean } = $props();
  let anomOpen = $state(false);
  const lifePct = $derived(ui.maxLives > 0 ? Math.max(0, Math.min(100, (ui.lives / ui.maxLives) * 100)) : 100);
</script>

{#if mobileTop}
  <div class="mob-hud">
    <div class="mh-stat m" title="Argent">
      {@html ic('piggy-bank')}
      <b>{ui.money.toLocaleString('fr')} $</b>
    </div>
    <div class="mh-stat l" class:low={ui.maxLives > 5 && ui.lives <= ui.maxLives * .2} title="Vies">
      {@html ic('heart')}
      <b>{ui.lives}</b>
    </div>
    <div class="mh-wave">
      <span>V.{ui.wave}{ui.freeplay ? '' : '/' + ui.waves}</span>
      <i class="mh-prog"><b style:width="{Math.round(ui.waveProg * 100)}%"></b></i>
    </div>
    <button class="mh-btn" class:on={ui.showLive} onclick={toggleLive} aria-label="Stats en direct" title="Stats">
      {@html ic('grid')}
    </button>
    <button class="mh-btn" class:on={ui.paused} onclick={toggleTacticalPause} aria-label={ui.paused ? 'Reprendre' : 'Pause'} title="Pause">
      {@html ic(ui.paused ? 'play' : 'pause')}
    </button>
    <button class="mh-btn" onclick={openPause} aria-label="Menu pause" title="Menu">
      {@html ic('menu')}
    </button>
  </div>
{:else}
  <div class="hud">
    <div class="m" title="Argent">{@html ic('piggy-bank')}<b>{ui.money.toLocaleString('fr')} $</b></div>
    <div class="l" class:low={ui.maxLives > 5 && ui.lives <= ui.maxLives * .2} title="Vies : chaque couche de bulle qui passe en retire une">
      {@html ic('heart')}<b>{ui.lives}</b>
      <span class="hpbar" aria-hidden="true"><i style:width="{lifePct}%"></i></span>
    </div>
    <div class="w">
      <span>{@html ic('star')}Vague {ui.wave}{ui.freeplay ? '' : ' / ' + ui.waves}</span>
      {#if ui.dps && ui.showDps}<small class="dps-pill" title="Dégâts par seconde de toutes tes tours">{ui.dps.toLocaleString('fr')} dgt/s</small>{/if}
      {#if ui.running}<span class="wprog" aria-hidden="true"><i style:width="{Math.round(ui.waveProg * 100)}%"></i></span>{/if}
    </div>
  </div>
{/if}

{#if !mobileTop && ui.anomaly}
  <button type="button" class="anom-bar" class:open={anomOpen} aria-expanded={anomOpen} onclick={() => (anomOpen = !anomOpen)}>
    {@html ic('alert-triangle')}
    {#if ui.anomaly.tag}<em class="anom-chip" style:background={ui.anomaly.color}>{ui.anomaly.tag}</em>{/if}
    <b>{ui.anomaly.n}</b>
    <span>{ui.anomaly.desc}</span>
    <i class="chev" aria-hidden="true">{anomOpen ? '▴' : '▾'}</i>
  </button>
{/if}

{#if !mobileTop && ui.sabotagedCount > 0}
  <div class="sab-bar">
    <span class="sab-lbl">{@html ic('zap')} <b>{ui.sabotagedCount} sabotée{ui.sabotagedCount > 1 ? 's' : ''}</b></span>
    <button class="btn-act" disabled={ui.money < ui.rebootAllCost} onclick={rebootAllTowers}>
      Réactiver · {ui.rebootAllCost} $
    </button>
  </div>
{/if}

{#if !mobileTop && (ui.annexUnlocked || ui.wave >= 60)}
  <div class="zone-bar">
    {#if ui.annexUnlocked}
      <div class="zone-tabs">
        <button class:on={ui.view === 'front'} onclick={() => toggleView('front')}>Front</button>
        <button class:on={ui.view === 'annex'} onclick={() => toggleView('annex')} title="Raccourci [X]">Annexe [X]</button>
      </div>
      <div class="zone-meta">
        <span title="Multiplicateur dégâts du Front">Dgt ×{ui.annexStats.dmgMul.toFixed(2)}</span>
        <span title="Multiplicateur cadence du Front">Cad ×{(1 / ui.annexStats.rateMul).toFixed(2)}</span>
        <span title="Charges Pare-feu Anti-IEM">PF {ui.annexStats.empShields}</span>
        <span title="Énergie Annexe">{ui.annexStats.mwProd}/{ui.annexStats.mwUse} MW</span>
      </div>
    {:else}
      <div class="zone-lock">{@html ic('lock')} Zone 2 Annexe : débloquée vague 80</div>
    {/if}
  </div>
{/if}

{#if !mobileTop && ui.resMode}
  <div class="res-hud">
    <div class="res-top">
      <span class:warn={ui.resGrid.eff < 0.99} title="Production / Demande électrique (MW)">
        {@html ic('zap')} <b>{ui.resGrid.mwProd}</b>/{ui.resGrid.mwUse} MW{#if ui.resGrid.eff < 0.99} ({Math.round(ui.resGrid.eff * 100)}%){/if}
      </span>
      <span title="Batterie de secours">Bat. <b>{ui.resGrid.bat}</b>/{ui.resGrid.batMax}</span>
      <button class:on={ui.resGrid.overclock} onclick={toggleOverclock} title="Surcharge : +28 % cadence (+1 perfo si batterie > 10) sur les tours électriques, +50 % conso MW">
        Surcharge {ui.resGrid.overclock ? 'ON' : 'OFF'}
      </button>
    </div>
    <div class="res-stocks" title="Réserve commune QG / dépôts (paie les améliorations et redistribue via convoyeurs)">
      {#each (['uranium', 'ammo', 'fuel', 'chem'] as const) as k (k)}
        <span>{RES_META[k].short} <b>{Math.floor(ui.resGrid.stock[k] ?? 0)}</b></span>
      {/each}
      <small>/ {ui.resGrid.cap}</small>
    </div>
  </div>
{/if}
