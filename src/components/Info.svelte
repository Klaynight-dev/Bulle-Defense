<script lang="ts">
  import { ANNEX_DEFS } from '../game/annex';
  import { HOTLABEL, KIND, TOWER_KEYS, TOWER_RANK, TOWERS, TRAPS } from '../game/data';
  import { priceOf, towerBanned, towerOk } from '../game/engine';
  import { RES_META, TOWER_RES_REQ } from '../game/resources';
  import type { AnnexBuildingType } from '../game/types';
  import { ui } from '../game/ui.svelte';

  const TERRAIN_SHORT: Record<string, string> = { eau: 'Eau', sable: 'Sable', herbe: 'Herbe' };

  const info = $derived.by(() => {
    void ui.shop;
    const k = ui.hover ?? ui.placing; // au doigt, pas de survol : on décrit la tour en cours de pose
    if (!k) return null;
    if (k === 'ax_delete') return { name: 'Démolir (Annexe)', cost: 0, meta: 'Remb. 75 %', desc: 'Clique ou glisse sur un bâtiment de l’Annexe pour le démonter.', stats: 'Portail central protégé' };
    if (k.startsWith('ax_')) {
      const def = ANNEX_DEFS[k as Exclude<AnnexBuildingType, 'ax_hub'>];
      if (!def) return null;
      return { name: def.name, cost: def.cost, meta: def.mw ? `${def.mw} MW` : 'Réseau', desc: def.desc, stats: def.mw ? `Consommation : ${def.mw} MW` : 'Raccordement réseau' };
    }
    if (k === 'wire') return { name: 'Câble / Conduit', cost: 0, meta: 'Portée 230', desc: 'Touche ou clique sur une source puis sur une cible pour les relier.', stats: 'Électricité, pétrole, uranium, carburant · Maj pour chaîner' };
    if (k.startsWith('trap:')) { const T = TRAPS[k.slice(5)]; return { name: T.name, cost: priceOf(T.cost), meta: 'Chemin', desc: T.desc, stats: 'Piège temporaire posé sur le trajet' }; }
    const T = TOWERS[k], b = T.base;
    const idx = TOWER_KEYS.indexOf(k);
    const hk = idx >= 0 && HOTLABEL[idx] ? `[${HOTLABEL[idx]}]` : '';
    const ter = T.terrain ? TERRAIN_SHORT[T.terrain] : '';
    const lock = !towerOk(k) ? (towerBanned(k) ? 'Interdite' : `Rang ${TOWER_RANK[k]}`) : '';
    const meta = lock || [ter, hk].filter(Boolean).join(' · ');
    let stats = b.mode.startsWith('res_') ? (b.range ? `Aura : ${b.range} px` : 'Bâtiment logistique')
      : b.mode === 'income' || b.mode === 'bank' ? 'Revenus par vague' : b.mode === 'support' ? `Portée de soutien ${b.range}`
      : `${(b.range ?? 0) > 2000 ? 'Portée ∞' : b.range ? 'Portée ' + b.range : 'Patrouille'} · ${(1 / (b.rate ?? 1)).toFixed(1)} tir/s · ${b.dmg ?? 0} dégât${b.kind ? ' · ' + KIND[b.kind] : ''}`;
    if (ui.resMode && TOWER_RES_REQ[k]) {
      const req = TOWER_RES_REQ[k];
      const needs = Object.keys(req.need).map(r => RES_META[r as keyof typeof RES_META].short + ' ' + RES_META[r as keyof typeof RES_META].label);
      if (req.runway) needs.unshift('Piste');
      stats = (stats ? stats + ' · ' : '') + 'Requiert : ' + needs.join(', ');
    }
    return { name: T.name, cost: priceOf(T.cost), meta, desc: T.desc, stats };
  });
</script>

<div class="info sheet" class:idle={!info}>
  {#if info}
    <div class="info-head">
      <b>{info.name}</b>
      <span class="info-r">
        {#if info.meta}<span class="info-tag">{info.meta}</span>{/if}
        {#if info.cost > 0}<span class="info-pr">{info.cost} $</span>{/if}
      </span>
    </div>
    <p>{info.desc}</p>
    <small>{info.stats || '\u00a0'}</small>
  {:else}
    <span class="info-idle">{ui.view === 'annex' ? 'Choisis un bâtiment pour voir sa fonction.' : 'Survole ou choisis une tour pour voir ses détails.'}</span>
  {/if}
</div>
