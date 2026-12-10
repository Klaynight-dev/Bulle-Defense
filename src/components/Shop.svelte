<script lang="ts">
  import { ANNEX_DEFS, ANNEX_ORDER, DIR_NAME } from '../game/annex';
  import { CATS, HOTLABEL, TOWER_KEYS, TOWER_RANK, TOWERS, TRAPS } from '../game/data';
  import { priceOf, rotateAnnex, selectPlace, towerBanned, towerOk } from '../game/engine';
  import { ic } from '../game/icons';
  import { ui } from '../game/ui.svelte';
  import { towerIcon } from '../lib/actions';

  let cat = $state<'all' | 'tir' | 'zone' | 'soutien' | 'logistique'>('all');
  const items = $derived.by(() => {
    void ui.shop;
    return TOWER_KEYS.map((k, i) => ({ k, i, T: TOWERS[k], ok: towerOk(k), banned: towerBanned(k), price: priceOf(TOWERS[k].cost) }))
      .filter(x => (ui.resMode || x.T.cat !== 'logistique') && (cat === 'all' || x.T.cat === cat));
  });
  const tabs = $derived.by(() => {
    const base: ['all' | 'tir' | 'zone' | 'soutien' | 'logistique', string][] = [['all', 'Toutes'], ...CATS];
    return ui.resMode ? base : base.filter(t => t[0] !== 'logistique');
  });
  const TERRAIN_TAG: Record<string, string> = { eau: 'Eau uniquement', sable: 'Sable uniquement', herbe: 'Herbe uniquement' };
  const AX_SHORT: Record<string, string> = {
    ax_belt: 'Convoyeur',
    ax_splitter: 'Répartiteur',
    ax_miner: 'Extracteur',
    ax_smelter: 'Fonderie',
    ax_assembler: 'Assembleur',
    ax_reactor: 'Réacteur',
    ax_droneport: 'Station Drone',
  };
</script>

{#if ui.view === 'annex'}
  <div class="ax-head">
    <b>Usine Annexe</b>
    <div class="ax-dir">
      <button onclick={() => rotateAnnex(-1)} title="Pivoter gauche">↺</button>
      <span title="Orientation actuelle ([R])">{DIR_NAME[ui.annexRot]}</span>
      <button onclick={() => rotateAnnex(1)} title="Pivoter droite ([R])">↻</button>
    </div>
  </div>
  <div class="ax-shop">
    {#each ANNEX_ORDER as ak (ak)}
      {@const def = ANNEX_DEFS[ak]}
      <button
        class="ax-btn"
        class:poor={ui.money < def.cost}
        class:on={ui.placing === ak}
        onclick={() => selectPlace(ak)}
        onmouseenter={() => (ui.hover = ak)}
        onmouseleave={() => (ui.hover = null)}
      >
        <i class="dot" style:background={def.color}></i>
        <span class="ax-nm"><b>{AX_SHORT[ak] ?? def.name}</b>{#if def.mw}<small>{def.mw} MW</small>{/if}</span>
        <span class="ax-pr">{def.cost} $</span>
      </button>
    {/each}
    <button
      class="ax-btn del"
      class:on={ui.placing === 'ax_delete'}
      onclick={() => selectPlace('ax_delete')}
      onmouseenter={() => (ui.hover = 'ax_delete')}
      onmouseleave={() => (ui.hover = null)}
    >
      {@html ic('trash')}
      <span class="ax-nm"><b>Démolir</b><small>Outil</small></span>
      <span class="ax-pr">+75 %</span>
    </button>
  </div>
  <div class="ax-flow">Gisement → Extracteur → Fonderie → Assembleur → Portail</div>
{:else}
  {#if ui.resMode}
    <button class="wire-btn" class:on={ui.placing === 'wire'} onclick={() => selectPlace('wire')}
      onmouseenter={() => (ui.hover = 'wire')} onmouseleave={() => (ui.hover = null)}>
      {@html ic('zap')} {ui.wiring ? 'Mode câble actif · Toucher 2 tours' : 'Tirer un câble / conduit'}
    </button>
  {/if}
  <div class="tabs" class:res={ui.resMode}>
    {#each tabs as [k, label] (k)}
      <button class:on={cat === k} onclick={() => (cat = k)}>{label}</button>
    {/each}
  </div>
  <div class="shop">
    {#each items as it (it.k)}
      <button
        class="tbtn"
        class:locked={!it.ok}
        class:poor={it.ok && ui.money < it.price}
        class:on={ui.placing === it.k}
        aria-label={it.ok ? `${it.T.name}${it.T.terrain ? ` (${TERRAIN_TAG[it.T.terrain]})` : ''}, ${it.price} $` : it.banned ? `${it.T.name}, interdite dans ce mode` : `${it.T.name}, débloquée au rang ${TOWER_RANK[it.k]}`}
        aria-pressed={ui.placing === it.k}
        onclick={() => selectPlace(it.k)}
        onmouseenter={() => (ui.hover = it.k)}
        onmouseleave={() => (ui.hover = null)}
      >
        <canvas use:towerIcon={it.k} width="68" height="68"></canvas>
        <span class="tnm">{it.T.name}</span>
        {#if it.T.terrain}<i class="ter-dot {it.T.terrain}" aria-hidden="true"></i>{/if}
        {#if it.ok}
          <span class="pr">{it.price} $</span>
          {#if HOTLABEL[it.i]}<span class="hk">{HOTLABEL[it.i]}</span>{/if}
        {:else}
          <span class="pr">{it.banned ? 'Interdite' : 'Rang ' + TOWER_RANK[it.k]}</span>
        {/if}
      </button>
    {/each}
  </div>
  <div class="traps">
    {#each Object.entries(TRAPS) as [k, T] (k)}
      <button
        class="trbtn"
        class:poor={ui.money < priceOf(T.cost)}
        class:on={ui.placing === 'trap:' + k}
        title={T.name}
        onclick={() => selectPlace('trap:' + k)}
        onmouseenter={() => (ui.hover = 'trap:' + k)}
        onmouseleave={() => (ui.hover = null)}
      ><span>{@html ic(T.icon)} {T.short}</span><b>{priceOf(T.cost)} $</b></button>
    {/each}
  </div>
{/if}
