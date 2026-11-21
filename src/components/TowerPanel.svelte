<script lang="ts">
  import { KIND, TOWERS, mastLvl } from "../game/data";
  import {
    PRIO,
    aimMortar,
    buyUpgrade,
    cyclePrio,
    disconnectTower,
    eCamo,
    eDmg,
    eKind,
    ePierce,
    eRange,
    eRate,
    game,
    priceOf,
    profile,
    sel,
    sell,
    sellValue,
    toggleWireTool,
    towerLinksCount,
    upState,
    withdraw,
  } from "../game/engine";
  import { RES_BUILDING, RES_META, TOWER_RES_REQ, canPayRes, upgradeResCost } from "../game/resources";
  import type { ResKind } from "../game/types";
  import { ic } from "../game/icons";
  import { ui } from "../game/ui.svelte";

  // Vue recalculée à chaque révision (sélection, amélioration, argent) : la tour elle-même est un objet non réactif.
  const v = $derived.by(() => {
    void ui.sel;
    void ui.money;
    void ui.tick;
    const t = sel(),
      g = game();
    if (!t || !g) return null;
    const rb = RES_BUILDING[t.type];
    const stats = rb
      ? [
          rb.mwOut ? `+${Math.round(rb.mwOut * (t.resProdMul ?? 1))} MW` : "",
          rb.outKind && rb.outRate ? `+${(rb.outRate * (t.resProdMul ?? 1)).toFixed(1)}/s ${RES_META[rb.outKind].label}` : "",
          rb.batCap ? `Capacité : ${Math.round(rb.batCap * (t.resCapMul ?? 1))} MW·s` : "",
          rb.aura ? `Aura : ${Math.round(rb.aura * (t.resRangeMul ?? 1))} px` : "",
        ].filter(Boolean).join(" · ") || "Bâtiment logistique"
      : t.mode === "income"
        ? `Rapporte ${t.income} $ par vague${t.heal ? ` et ${t.heal} vies` : ""}`
        : t.mode === "bank"
          ? `Coffre : ${Math.floor(t.bank ?? 0)} / ${t.cap} $ · +${t.income} $ par vague · intérêts ${Math.round(t.interest * 100)} %`
          : t.mode === "support"
            ? `Soutien à ${t.range} px : camouflage${t.bRate ? ", cadence" : ""}${t.bPierce ? ", perforation" : ""}${t.bArmor ? ", blindage" : ""}${t.bRange ? ", portée" : ""}${t.bDmg ? ", dégâts" : ""}`
            : `${eRange(t) > 2000 ? "Portée ∞" : t.mode === "plane" ? "Patrouille" : "Portée " + Math.round(eRange(t))} · ${(1 / eRate(t)).toFixed(1)} tir/s · ${eDmg(t) || "—"} dégât · perfo ${ePierce(t)}` +
              `${eKind(t) ? " · " + KIND[eKind(t)!] : ""}${eCamo(t) ? " · voit le camouflage" : ""}${t.critChance ? ` · critique ${Math.round(t.critChance * 100)} %` : ""}`;
    const ups = [0, 1].map((p) => {
      const state = upState(t, p),
        u = TOWERS[t.type].paths[p][t.up[p]];
      return {
        p,
        state,
        level: t.up[p],
        name: u?.[0] ?? "",
        desc: u?.[2] ?? "",
        cost: u ? priceOf(u[1]) : 0,
        res: u ? Object.entries(upgradeResCost(g, t, p)).map(([k, n]) => `${n} ${RES_META[k as ResKind].short}`).join(' ') : '',
        resOk: !u || canPayRes(g, upgradeResCost(g, t, p)),
      };
    });
    const prio =
      !rb &&
      (![
        "income",
        "support",
        "plane",
        "pulse",
        "ring",
        "factory",
        "mortar",
        "push",
        "bank",
      ].includes(t.mode) ||
      (t.mode === "plane" && t.missiles));
    const owned = [0, 1].map((p) =>
      TOWERS[t.type].paths[p]
        .slice(0, t.up[p])
        .map((u) => ({ name: u[0], desc: u[2] })),
    );
    const resBars: { k: ResKind; label: string; cur: number; max: number; color: string }[] = [];
    if (ui.resMode && t.resBuf) {
      const req = TOWER_RES_REQ[t.type];
      if (req) {
        for (const [k, sp] of Object.entries(req.need)) {
          if (!sp) continue;
          const rk = k as ResKind;
          resBars.push({ k: rk, label: `${RES_META[rk].short} ${RES_META[rk].label}`, cur: t.resBuf[rk] ?? 0, max: sp.max, color: RES_META[rk].color });
        }
      } else if (rb) {
        const capM = t.resCapMul ?? 1;
        if (rb.inKind) resBars.push({ k: rb.inKind, label: `${RES_META[rb.inKind].short} Entrée (${RES_META[rb.inKind].label})`, cur: t.resBuf[rb.inKind] ?? 0, max: (rb.maxBuf ?? 50) * capM, color: RES_META[rb.inKind].color });
        if (rb.outKind && rb.outKind !== "energy") resBars.push({ k: rb.outKind, label: `${RES_META[rb.outKind].short} Stock (${RES_META[rb.outKind].label})`, cur: t.resBuf[rb.outKind] ?? 0, max: (rb.maxBuf ?? 50) * capM, color: RES_META[rb.outKind].color });
      }
    }
    return {
      t,
      rb,
      stats,
      ups,
      owned,
      prio,
      resBars,
      runwayOk: t.type === "avion" ? !!t.resRunway : true,
      links: ui.resMode ? towerLinksCount(t) : 0,
      sell: g.MD.noSell ? null : sellValue(t),
    };
  });
</script>

{#if v}
  <div class="panel sheet">
    <div class="ph">
      <b>{v.t.name}</b><small
        >{mastLvl(profile.mast[v.t.type])
          ? `maîtrise ${mastLvl(profile.mast[v.t.type])} · `
          : ""}{v.t.spent} $ investis</small
      >
    </div>
    {#if v.t.disabledT && v.t.disabledT > 0}
      <div class="hacked-badge">
        {@html ic("zap")} <b>Tour piratée (IEM) !</b> Inactive pendant {Math.ceil(
          v.t.disabledT,
        )} s
      </div>
    {/if}
    <div class="st">{v.stats}</div>
    {#if ui.resMode && (v.resBars.length || !v.runwayOk)}
      <div class="res-bars">
        {#if !v.runwayOk}
          <div class="res-warn">🛫 Piste de décollage requise à portée (190 px)</div>
        {/if}
        {#each v.resBars as b (b.k)}
          <div class="res-bar">
            <span>{b.label}</span>
            <b>{Math.floor(b.cur)} / {Math.round(b.max)}</b>
            <i style="width:{Math.min(100, (b.cur / b.max) * 100)}%;background:{b.color}"></i>
          </div>
        {/each}
      </div>
    {/if}
    {#if ui.showStats && !v.rb && !["income", "support", "bank"].includes(v.t.mode)}
      <div class="sx">
        <span
          ><b>{v.t.dps >= 10 ? Math.round(v.t.dps) : v.t.dps.toFixed(1)}</b
          >dégâts / s</span
        >
        <span><b>{v.t.pops.toLocaleString("fr")}</b>bulles éclatées</span>
        <span
          ><b>{Math.round(v.t.dealt).toLocaleString("fr")}</b>dégâts infligés</span
        >
        <span
          ><b>{v.t.spent ? (v.t.dealt / v.t.spent).toFixed(1) : "—"}</b>dégâts
          par $</span
        >
      </div>
    {/if}
    {#if v.t.up[0] || v.t.up[1]}
      <div class="owned">
        {#each v.owned as list, p (p)}
          <ul class="p{p}">
            {#each list as u, i (i)}<li class:s={i === 4} title={u.desc}>
                <i>{i + 1}</i>{u.name}
              </li>{/each}
          </ul>
        {/each}
      </div>
    {/if}
    <div class="ups">
      {#each v.ups as u (u.p)}
        <button
          class="up p{u.p}"
          disabled={!!u.state || ui.money < u.cost || !u.resOk}
          onclick={() => buyUpgrade(v.t, u.p)}
          title="Touche {u.p ? '.' : ','}"
        >
          <span class="pips"
            >{#each [0, 1, 2, 3, 4] as i (i)}<i
                class:f={i < u.level}
                class:s={i === 4}
              ></i>{/each}</span
          >
          {#if u.state === "max"}{@html ic("check")} <b>Voie complète</b>
          {:else if u.state === "lock"}{@html ic("lock")}
            <b>Voie bloquée</b><small>L'autre voie dépasse le niveau 2</small>
          {:else if u.state === "mode"}{@html ic("lock")}
            <b>Limite du mode</b><small>Niveau 3 maximum</small>
          {:else if u.state === "unique"}{@html ic("lock")}
            <b>Déjà prise</b><small
              >Une seule super évolution de cette voie sur la carte</small
            >
          {:else}<b
              >{#if u.level === 4}Super évolution :
              {/if}{u.name}</b
            ><small>{u.desc}</small><span class="c">{u.cost} $</span>{#if u.res}<small style:color={u.resOk ? null : '#f87171'}>Stock requis : {u.res}</small>{/if}{/if}
        </button>
      {/each}
    </div>
    <div class="row">
      {#if v.t.mode === "mortar"}<button onclick={() => aimMortar(v.t)}
          >{@html ic("map-pin")} Viser</button
        >{/if}
      {#if v.t.mode === "bank"}<button
          disabled={!v.t.bank}
          onclick={() => withdraw(v.t)}>{@html ic("piggy-bank")} Retirer</button
        >{/if}
      {#if v.prio}<button onclick={() => cyclePrio(v.t)}
          >{@html ic("filter")} {PRIO[v.t.prio]}</button
        >{/if}
      {#if ui.resMode}<button onclick={() => toggleWireTool(v.t.id)}
          >{@html ic("zap")} Relier</button
        >{/if}
      {#if v.links > 0}<button onclick={() => disconnectTower(v.t)}
          >Couper ({v.links})</button
        >{/if}
      {#if v.sell !== null}<button class="g-red" onclick={() => sell(v.t)}
          >{@html ic("card")} Vendre {v.sell} $</button
        >{/if}
    </div>
  </div>
{/if}
