<script lang="ts">
  import { onMount } from 'svelte';
  import { ANNEX_DEFS, DIR_NAME } from './game/annex';
  import { H, TOWERS, TRAPS, W } from './game/data';
  import {
    abilityGroups, attach, confirmTouchPlace, deselect, priceOf, rebootAllTowers, rotateAnnex, sel, selAnnex, toggleView,
  } from './game/engine';
  import { ic } from './game/icons';
  import { ui } from './game/ui.svelte';
  import Hud from './components/Hud.svelte';
  import Shop from './components/Shop.svelte';
  import Info from './components/Info.svelte';
  import TowerPanel from './components/TowerPanel.svelte';
  import NextWave from './components/NextWave.svelte';
  import Controls from './components/Controls.svelte';
  import AbilityBar from './components/AbilityBar.svelte';
  import BossBar from './components/BossBar.svelte';
  import Menu from './components/Menu.svelte';
  import Toasts from './components/Toasts.svelte';
  import LiveStats from './components/LiveStats.svelte';
  import TurboOverlay from './components/TurboOverlay.svelte';

  let canvas: HTMLCanvasElement;
  let view: HTMLDivElement;
  let size = $state({ w: W, h: H });
  let isMobile = $state(false);
  let mobTab = $state<'shop' | 'tower' | 'abil' | 'wave'>('shop');

  function fit() {
    if (!view) return;
    const pad = isMobile ? 6 : 20;
    const s = Math.max(.2, Math.min((view.clientWidth - pad) / W, (view.clientHeight - pad) / H));
    size = { w: Math.floor(W * s), h: Math.floor(H * s) };
  }

  onMount(() => {
    attach(canvas);
    const mq = window.matchMedia('(max-width: 767px) and (orientation: portrait), (max-width: 600px)');
    const syncMob = () => { isMobile = mq.matches; };
    syncMob();
    mq.addEventListener('change', syncMob);
    const ro = new ResizeObserver(fit);
    ro.observe(view);
    return () => {
      ro.disconnect();
      mq.removeEventListener('change', syncMob);
    };
  });

  $effect(() => {
    void isMobile;
    fit();
  });

  const hasSel = $derived.by(() => {
    void ui.sel; void ui.view;
    return !!(ui.view === 'annex' ? selAnnex() : sel());
  });

  const readyAbils = $derived.by(() => {
    void ui.tick; void ui.sel; void ui.money;
    return abilityGroups().filter(g => g.ready && g.affordable).length;
  });

  let lastSelKey = '';
  $effect(() => {
    void ui.sel; void ui.view;
    const cur = ui.view === 'annex' ? (selAnnex() ? 'ax:' + selAnnex()!.id : '') : (sel() ? 't:' + sel()!.id : '');
    if (cur && cur !== lastSelKey) mobTab = 'tower';
    else if (!cur && lastSelKey && mobTab === 'tower') mobTab = 'shop';
    lastSelKey = cur;
  });

  const placeLabel = $derived.by(() => {
    const k = ui.placing;
    if (!k) return '';
    if (k === 'wire') return ui.wiring ? 'Câble : toucher la cible' : 'Câble / Conduit';
    if (k === 'ax_delete') return 'Démolir (Annexe)';
    if (k.startsWith('ax_')) {
      const def = ANNEX_DEFS[k as keyof typeof ANNEX_DEFS];
      return def ? `${def.name} (${DIR_NAME[ui.annexRot]})` : k;
    }
    if (k.startsWith('trap:')) {
      const T = TRAPS[k.slice(5)];
      return T ? `${T.name} · ${priceOf(T.cost)} $` : k;
    }
    const T = TOWERS[k];
    return T ? `${T.name} · ${priceOf(T.cost)} $` : k;
  });
</script>

<div class="app" class:mobile={isMobile}>
  {#if isMobile && ui.active && !ui.menu}
    <header class="mob-topbar"><Hud mobileTop /></header>
  {/if}
  <main class="stage">
    <div class="view" bind:this={view}>
      <div class="board" style:width="{size.w}px" style:height="{size.h}px">
        <canvas bind:this={canvas} width={W} height={H} class:placing={!!ui.placing}></canvas>
        {#if ui.boss && !ui.menu && ui.view === 'front' && !ui.turbo}<BossBar />{/if}
        {#if ui.active && ui.view === 'annex' && !ui.menu}
          <div class="annex-pill">
            <span>Zone 2 : Annexe{#if !isMobile} · <b>[R]</b> Pivoter{/if}</span>
            <button onclick={() => toggleView('front')}>Front{#if !isMobile} [X]{/if}</button>
          </div>
        {/if}
        {#if ui.active && ui.paused && !ui.menu}
          <div class="pause-badge">
            <b>PAUSE TACTIQUE</b>
            {#if !isMobile}
              <small>Temps suspendu · Pose et améliore tes tours à volonté ([P] ou [Espace] pour reprendre)</small>
            {/if}
          </div>
        {/if}
        {#if ui.active && ui.showLive && !ui.menu && !ui.turbo}<LiveStats />{/if}
        {#if ui.active && ui.turbo && !ui.menu}<TurboOverlay />{/if}
        {#if ui.active && !ui.menu && ui.placing}
          <div class="place-pill">
            <span>{placeLabel}</span>
            {#if ui.view === 'annex' && ui.placing !== 'ax_delete'}
              <button onclick={() => rotateAnnex(1)}>↻ Pivoter</button>
            {/if}
            {#if ui.touchPreview && ui.view === 'front'}
              <button class="ok" onclick={confirmTouchPlace}>✓ Poser</button>
            {/if}
            <button class="cancel" onclick={deselect}>✕ Annuler</button>
          </div>
        {/if}
        {#if ui.active && ui.hint && !ui.menu && !ui.turbo}<p class="tip" class:raised={!!ui.placing} role="status">{ui.hint}</p>{/if}
        {#if ui.menu}<Menu />{/if}
      </div>
    </div>
    {#if ui.active}
      <div class="bottombar">
        <Controls compact={isMobile} />
        {#if !isMobile}<AbilityBar />{/if}
      </div>
    {/if}
  </main>
  <aside class="side">
    {#if ui.active}
      {#if !isMobile}<div class="side-top"><Hud /></div>{/if}
      {#if isMobile}
        <nav class="mob-tabs" aria-label="Panneaux">
          <button class:on={mobTab === 'shop'} onclick={() => (mobTab = 'shop')}>
            {ui.view === 'annex' ? 'Usine' : 'Boutique'}
          </button>
          <button class:on={mobTab === 'tower'} onclick={() => (mobTab = 'tower')}>
            Tour{#if hasSel}<i class="dot" aria-hidden="true"></i>{/if}
          </button>
          <button class:on={mobTab === 'abil'} onclick={() => (mobTab = 'abil')}>
            Pouvoirs{#if readyAbils > 0}<b class="badge">{readyAbils}</b>{/if}
          </button>
          <button class:on={mobTab === 'wave'} onclick={() => (mobTab = 'wave')}>
            Vague{#if ui.sabotagedCount > 0}<b class="badge">{ui.sabotagedCount}</b>{/if}
          </button>
        </nav>
      {/if}
      <div class="side-body">
        {#if !isMobile}
          <TowerPanel />
          <Shop />
          <Info />
          <NextWave />
        {:else if mobTab === 'shop'}
          {#if ui.sabotagedCount > 0}
            <div class="sab-bar">
              <span class="sab-lbl">{@html ic('zap')} <b>{ui.sabotagedCount} sabotée{ui.sabotagedCount > 1 ? 's' : ''}</b></span>
              <button class="btn-act" disabled={ui.money < ui.rebootAllCost} onclick={rebootAllTowers}>
                Réactiver · {ui.rebootAllCost} $
              </button>
            </div>
          {/if}
          <Shop />
          <Info />
        {:else if mobTab === 'tower'}
          {#if hasSel}
            <TowerPanel />
          {:else}
            <div class="sheet mob-empty">Touche une tour sur le terrain pour voir ses stats, l'améliorer ou la vendre.</div>
          {/if}
        {:else if mobTab === 'abil'}
          <div class="mob-abil"><AbilityBar grid /></div>
        {:else}
          <NextWave />
          <Hud />
        {/if}
      </div>
    {:else}
      <div class="side-idle sheet">Choisis une carte pour commencer.</div>
    {/if}
  </aside>
  <Toasts />
</div>
