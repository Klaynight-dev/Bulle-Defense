<script lang="ts">
  import { KIND, TOWERS, TRAPS } from '../game/data';
  import { priceOf } from '../game/engine';
  import { RES_META, TOWER_RES_REQ } from '../game/resources';
  import { ui } from '../game/ui.svelte';

  const info = $derived.by(() => {
    const k = ui.hover ?? ui.placing; // au doigt, pas de survol : on décrit la tour en cours de pose
    if (!k) return null;
    if (k === 'wire') return { name: 'Câble / Conduit', cost: 0, desc: 'Clique sur un bâtiment source puis sur une cible pour les relier (électricité, pétrole, uranium, carburant...).', stats: 'Portée max : 230 px · Maj+clic pour chaîner' };
    if (k.startsWith('trap:')) { const T = TRAPS[k.slice(5)]; return { name: T.name, cost: priceOf(T.cost), desc: T.desc, stats: '' }; }
    const T = TOWERS[k], b = T.base;
    let stats = b.mode.startsWith('res_') ? (b.range ? `Aura : ${b.range} px` : 'Bâtiment logistique')
      : b.mode === 'income' || b.mode === 'bank' ? '' : b.mode === 'support' ? `Portée de soutien ${b.range}`
      : `${(b.range ?? 0) > 2000 ? 'Portée ∞' : b.range ? 'Portée ' + b.range : 'Patrouille'} · ${(1 / (b.rate ?? 1)).toFixed(1)} tir/s · ${b.dmg ?? 0} dégât${b.kind ? ' · ' + KIND[b.kind] : ''}`;
    if (ui.resMode && TOWER_RES_REQ[k]) {
      const req = TOWER_RES_REQ[k];
      const needs = Object.keys(req.need).map(r => RES_META[r as keyof typeof RES_META].short + ' ' + RES_META[r as keyof typeof RES_META].label);
      if (req.runway) needs.unshift('🛫 Piste');
      stats = (stats ? stats + ' · ' : '') + 'Requiert : ' + needs.join(', ');
    }
    return { name: T.name, cost: priceOf(T.cost), desc: T.desc, stats };
  });
</script>

{#if info}
  <div class="info sheet">
    <b>{info.name}</b> — {info.cost} $
    <p>{info.desc}</p>
    {#if info.stats}<small>{info.stats}</small>{/if}
  </div>
{/if}
