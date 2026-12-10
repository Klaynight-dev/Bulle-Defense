<script lang="ts">
  import {
    ANNEX_DEFS,
    ANNEX_RECIPES,
    AX_RES_META,
    DIR_NAME,
  } from "../game/annex";
  import { KIND, TOWERS, mastLvl } from "../game/data";
  import {
    PRIO,
    aimMortar,
    buyUpgrade,
    cyclePrio,
    cycleSynthRecipe,
    deselect,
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
    rebootTower,
    rotateAnnex,
    sel,
    selAnnex,
    sell,
    sellAnnexSelected,
    sellValue,
    setAnnexRecipe,
    toggleWireTool,
    towerLinksCount,
    upState,
    withdraw,
  } from "../game/engine";
  import {
    RES_BUILDING,
    RES_META,
    SYNTH_RECIPES,
    TOWER_RES_REQ,
    canPayRes,
    upgradeResCost,
  } from "../game/resources";
  import type {
    AnnexBuildingType,
    AnnexRecipe,
    AnnexRes,
    ResKind,
  } from "../game/types";
  import { ic } from "../game/icons";
  import { ui } from "../game/ui.svelte";
  import { liveTowerIcon } from "../lib/actions";

  let confirmSellId = $state<number | null>(null);
  let confirmTimer: ReturnType<typeof setTimeout> | null = null;
  function handleSell(t: NonNullable<typeof v>["t"]) {
    if (t.spent >= 3000 && confirmSellId !== t.id) {
      confirmSellId = t.id;
      if (confirmTimer) clearTimeout(confirmTimer);
      confirmTimer = setTimeout(() => {
        confirmSellId = null;
      }, 3000);
      return;
    }
    confirmSellId = null;
    sell(t);
  }

  const ax = $derived.by(() => {
    void ui.sel;
    void ui.tick;
    void ui.money;
    if (ui.view !== "annex") return null;
    const b = selAnnex();
    if (!b) return null;
    const def =
      b.type === "ax_hub"
        ? null
        : ANNEX_DEFS[b.type as Exclude<AnnexBuildingType, "ax_hub">];
    return {
      b,
      def,
      inList: (Object.entries(b.inBuf) as [AnnexRes, number][]).filter(
        ([, n]) => n >= 0.1,
      ),
      outList: (Object.entries(b.outBuf) as [AnnexRes, number][]).filter(
        ([, n]) => n >= 0.1,
      ),
    };
  });

  const v = $derived.by(() => {
    void ui.sel;
    void ui.money;
    void ui.tick;
    if (ui.view === "annex") return null;
    const t = sel(),
      g = game();
    if (!t || !g) return null;
    const rb = RES_BUILDING[t.type];
    const spec =
      t.up[0] >= 5 || t.up[1] >= 5
        ? "Super Évolution"
        : t.up[0] >= 3
          ? "Spécialisation Gauche"
          : t.up[1] >= 3
            ? "Spécialisation Droite"
            : null;
    const stats = rb
      ? [
          rb.mwOut ? `+${Math.round(rb.mwOut * (t.resProdMul ?? 1))} MW` : "",
          rb.outKind && rb.outRate
            ? `+${(rb.outRate * (t.resProdMul ?? 1)).toFixed(1)}/s ${RES_META[rb.outKind].label}`
            : "",
          rb.batCap
            ? `Capacité : ${Math.round(rb.batCap * (t.resCapMul ?? 1))} MW·s`
            : "",
          rb.aura
            ? `Aura : ${Math.round(rb.aura * (t.resRangeMul ?? 1))} px`
            : "",
        ]
          .filter(Boolean)
          .join(" · ") || "Bâtiment logistique"
      : t.mode === "income"
        ? `Rapporte ${t.income} $ par vague${t.heal ? ` et ${t.heal} vies` : ""}`
        : t.mode === "bank"
          ? `Coffre : ${Math.floor(t.bank ?? 0)} / ${t.cap} $ · +${t.income} $ / vague · ${Math.round(t.interest * 100)} %`
          : t.mode === "support"
            ? `Soutien ${t.range} px : camo${t.bRate ? ", cadence" : ""}${t.bPierce ? ", perfo" : ""}${t.bArmor ? ", blindage" : ""}${t.bRange ? ", portée" : ""}${t.bDmg ? ", dégâts" : ""}`
            : "";
    const chips =
      !rb && !["income", "support", "bank"].includes(t.mode)
        ? [
            [
              "Portée",
              eRange(t) > 2000
                ? "Inf."
                : t.mode === "plane"
                  ? "Patrouille"
                  : String(Math.round(eRange(t))),
            ],
            ["Cadence", (1 / eRate(t)).toFixed(1) + "/s"],
            ["Dégâts", String(eDmg(t) || "-")],
            ["Perfo", String(ePierce(t))],
          ]
        : [];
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
        res: u
          ? Object.entries(upgradeResCost(g, t, p))
              .map(([k, n]) => `${n} ${RES_META[k as ResKind].short}`)
              .join(" ")
          : "",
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
    const resBars: {
      k: ResKind;
      label: string;
      cur: number;
      max: number;
      color: string;
    }[] = [];
    if (ui.resMode && t.resBuf) {
      const req = TOWER_RES_REQ[t.type];
      if (req) {
        for (const [k, sp] of Object.entries(req.need)) {
          if (!sp) continue;
          const rk = k as ResKind;
          resBars.push({
            k: rk,
            label: `${RES_META[rk].short} ${RES_META[rk].label}`,
            cur: t.resBuf[rk] ?? 0,
            max: sp.max,
            color: RES_META[rk].color,
          });
        }
      } else if (rb) {
        const capM = t.resCapMul ?? 1;
        if (rb.inKind)
          resBars.push({
            k: rb.inKind,
            label: `${RES_META[rb.inKind].short} Entrée (${RES_META[rb.inKind].label})`,
            cur: t.resBuf[rb.inKind] ?? 0,
            max: (rb.maxBuf ?? 50) * capM,
            color: RES_META[rb.inKind].color,
          });
        if (rb.outKind && rb.outKind !== "energy")
          resBars.push({
            k: rb.outKind,
            label: `${RES_META[rb.outKind].short} Stock (${RES_META[rb.outKind].label})`,
            cur: t.resBuf[rb.outKind] ?? 0,
            max: (rb.maxBuf ?? 50) * capM,
            color: RES_META[rb.outKind].color,
          });
        if (t.type === "res_synth") {
          for (const rk of ["fuel", "chem", "ammo"] as const) {
            if ((t.resBuf[rk] ?? 0) > 0.1)
              resBars.push({
                k: rk,
                label: `${RES_META[rk].short} ${RES_META[rk].label}`,
                cur: t.resBuf[rk] ?? 0,
                max: (rb.maxBuf ?? 70) * capM,
                color: RES_META[rk].color,
              });
          }
        }
      }
    }
    const heatPct =
      t.type === "laser"
        ? t.coolT && t.coolT > 0
          ? 100
          : Math.min(
              100,
              Math.round(
                ((t.overheat ?? 0) / Math.max(0.5, t.heatMax + 0.8)) * 100,
              ),
            )
        : 0;
    return {
      t,
      rb,
      spec,
      stats,
      chips,
      ups,
      owned,
      prio,
      resBars,
      heatPct,
      runwayOk: t.type === "avion" ? !!t.resRunway : true,
      links: ui.resMode ? towerLinksCount(t) : 0,
      sell: g.MD.noSell ? null : sellValue(t),
    };
  });
</script>

{#if ax}
  <div class="panel sheet ax-panel">
    <div class="ph">
      <b>
        {ax.b.type === "ax_hub" ? "Portail d’Expédition (Hub)" : ax.def?.name}
      </b>
      <div class="ph-r">
        <small>{ax.b.type === "ax_hub" ? "Zone 2" : DIR_NAME[ax.b.dir]}</small>
        <button
          class="tp-close"
          onclick={deselect}
          title="Fermer (Échap)"
          aria-label="Fermer le panneau"
        >
          ✕
        </button>
      </div>
    </div>
    {#if ax.b.type === "ax_hub"}
      <div class="st">Modules acheminés et bonus actifs sur le Front :</div>
      <div class="ax-grid">
        {#each Object.entries(ANNEX_RECIPES) as [rk, rec] (rk)}
          {@const key = rk as AnnexRecipe}
          <div class="ax-stat">
            <b style:color={AX_RES_META[key].color}>{rec.name}</b>
            <span>{ui.annexStats.delivered[key] ?? 0} livrés</span>
          </div>
        {/each}
      </div>
    {:else}
      {#if ax.def}<div class="st">{ax.def.desc}</div>{/if}
      {#if ax.b.type === "ax_assembler"}
        <div class="ax-recipes">
          {#each Object.entries(ANNEX_RECIPES) as [rk, rec] (rk)}
            {@const key = rk as AnnexRecipe}
            <button
              class="ax-rec"
              class:on={ax.b.recipe === key}
              onclick={() => setAnnexRecipe(ax.b, key)}
            >
              <span class="ax-rec-top">
                <b>{rec.name}</b>
                <small>
                  {Object.entries(rec.inputs)
                    .map(
                      ([ik, n]) => `${n} ${AX_RES_META[ik as AnnexRes].short}`,
                    )
                    .join(" + ")}
                </small>
              </span>
              <em>{rec.desc}</em>
            </button>
          {/each}
        </div>
      {/if}
      {#if ax.inList.length || ax.outList.length}
        <div class="ax-bufs">
          {#each ax.inList as [rk, cnt] (rk)}<span>
              Entrée {AX_RES_META[rk].label} : <b>{Math.floor(cnt)}</b>
            </span>{/each}
          {#each ax.outList as [rk, cnt] (rk)}<span>
              Sortie {AX_RES_META[rk].label} : <b>{Math.floor(cnt)}</b>
            </span>{/each}
        </div>
      {/if}
      <div class="row">
        <button onclick={() => rotateAnnex(1)}>
          Pivoter ({DIR_NAME[ax.b.dir]})
        </button>
        <button class="g-red" onclick={sellAnnexSelected}>
          {@html ic("trash")} Démolir (+{Math.floor(ax.b.spent * 0.75)} $)
        </button>
      </div>
    {/if}
  </div>
{:else if v}
  <div class="panel sheet">
    <div class="tp-hero">
      <div class="tp-port" class:sab={v.t.sabotaged}>
        <canvas
          use:liveTowerIcon={{
            id: v.t.id,
            u0: v.t.up[0],
            u1: v.t.up[1],
            synth: v.t.synthRecipe,
          }}
          width="72"
          height="72"
        ></canvas>
      </div>
      <div class="tp-meta">
        <div class="ph">
          <b>{v.t.name}</b>
          <div class="ph-r">
            <small>{v.t.spent} $</small>
            <button
              class="tp-close"
              onclick={deselect}
              title="Fermer (Échap)"
              aria-label="Fermer le panneau"
            >
              ✕
            </button>
          </div>
        </div>
        <div class="tp-tags">
          {#if v.spec}<span class="tag spec">{v.spec}</span>{/if}
          {#if mastLvl(profile.mast[v.t.type])}<span class="tag mast">
              Maîtrise {mastLvl(profile.mast[v.t.type])}
            </span>{/if}
          {#if eKind(v.t)}<span class="tag">{KIND[eKind(v.t)!]}</span>{/if}
          {#if eCamo(v.t)}<span class="tag camo">Camo</span>{/if}
          {#if v.t.critChance}<span class="tag">
              Crit {Math.round(v.t.critChance * 100)}%
            </span>{/if}
        </div>
      </div>
    </div>

    {#if v.t.sabotaged}
      <div class="sab-panel">
        <span class="sab-lbl">
          {@html ic("zap")} <b>Sabotée</b> ({Math.ceil(v.t.disabledT ?? 0)} s)
        </span>
        <button
          class="btn-act"
          disabled={ui.money < (v.t.rebootCost ?? 0)}
          onclick={() => rebootTower(v.t)}
        >
          Réactiver · {v.t.rebootCost ?? 0} $
        </button>
      </div>
    {:else if v.t.disabledT && v.t.disabledT > 0}
      <div class="hacked-badge">
        {@html ic("zap")} <b>Tour piratée (IEM)</b> : inactive {Math.ceil(
          v.t.disabledT,
        )} s
      </div>
    {/if}

    {#if v.t.type === "laser"}
      <div class="heat-bar" class:cool={(v.t.coolT ?? 0) > 0}>
        <span>
          {v.t.coolT && v.t.coolT > 0
            ? `Refroidissement (${v.t.coolT.toFixed(1)} s)`
            : `Surchauffe : ${v.heatPct}%`}
        </span>
        <i style:width="{v.heatPct}%"></i>
      </div>
    {/if}

    {#if v.t.type === "res_synth"}
      <button class="synth-btn" onclick={() => cycleSynthRecipe(v.t)}>
        <b>Recette : {SYNTH_RECIPES[v.t.synthRecipe ?? 0].name}</b>
        <small>
          {SYNTH_RECIPES[v.t.synthRecipe ?? 0].desc} (cliquer pour changer)
        </small>
      </button>
    {/if}

    {#if v.chips.length}
      <div class="stat-grid">
        {#each v.chips as [lbl, val] (lbl)}
          <div><small>{lbl}</small><b>{val}</b></div>
        {/each}
      </div>
    {:else if v.stats}
      <div class="st">{v.stats}</div>
    {/if}

    {#if ui.resMode && (v.resBars.length || !v.runwayOk)}
      <div class="res-bars">
        {#if !v.runwayOk}
          <div class="res-warn">
            Piste de décollage requise à portée (190 px)
          </div>
        {/if}
        {#each v.resBars as b (b.k)}
          <div class="res-bar">
            <span>{b.label}</span>
            <b>{Math.floor(b.cur)} / {Math.round(b.max)}</b>
            <i
              style="width:{Math.min(
                100,
                (b.cur / b.max) * 100,
              )}%;background:{b.color}"
            ></i>
          </div>
        {/each}
      </div>
    {/if}
    {#if ui.showStats && !v.rb && !["income", "support", "bank"].includes(v.t.mode)}
      <div class="sx">
        <span>
          <b>
            {v.t.dps >= 10 ? Math.round(v.t.dps) : v.t.dps.toFixed(1)}
          </b>dégâts / s
        </span>
        <span><b>{v.t.pops.toLocaleString("fr")}</b>bulles éclatées</span>
        <span>
          <b>{Math.round(v.t.dealt).toLocaleString("fr")}</b>dégâts infligés
        </span>
        <span>
          <b>{v.t.spent ? (v.t.dealt / v.t.spent).toFixed(1) : "-"}</b>dégâts
          par $
        </span>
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
          <span class="pips">
            {#each [0, 1, 2, 3, 4] as i (i)}<i
                class:f={i < u.level}
                class:s={i === 4}
              ></i>{/each}
          </span>
          {#if u.state === "max"}{@html ic("check")} <b>Voie complète</b>
          {:else if u.state === "lock"}{@html ic("lock")}
            <b>Voie bloquée</b><small>L'autre voie dépasse le niveau 2</small>
          {:else if u.state === "mode"}{@html ic("lock")}
            <b>Limite du mode</b><small>Niveau 3 maximum</small>
          {:else if u.state === "unique"}{@html ic("lock")}
            <b>Déjà prise</b><small>
              Une seule super évolution de cette voie sur la carte
            </small>
          {:else}<b>
              {#if u.level === 4}{@html ic("crown")}
              {/if}{u.name}
            </b><small>{u.desc}</small><span class="c">
              {u.cost} $
            </span>{#if u.res}<small style:color={u.resOk ? null : "#f87171"}>
                Stock requis : {u.res}
              </small>{/if}{/if}
        </button>
      {/each}
    </div>
    <div class="row">
      {#if v.t.mode === "mortar"}<button onclick={() => aimMortar(v.t)}>
          {@html ic("map-pin")} Viser
        </button>{/if}
      {#if v.t.mode === "bank"}<button
          disabled={!v.t.bank}
          onclick={() => withdraw(v.t)}
        >
          {@html ic("piggy-bank")} Retirer
        </button>{/if}
      {#if v.prio}<button onclick={() => cyclePrio(v.t)}>
          {@html ic("filter")}
          {PRIO[v.t.prio]}
        </button>{/if}
      {#if ui.resMode}<button onclick={() => toggleWireTool(v.t.id)}>
          {@html ic("zap")} Relier
        </button>{/if}
      {#if v.links > 0}<button onclick={() => disconnectTower(v.t)}>
          Couper ({v.links})
        </button>{/if}
      {#if v.sell !== null}<button
          class="g-red"
          onclick={() => handleSell(v.t)}
        >
          {@html ic("card")}
          {confirmSellId === v.t.id
            ? `Confirmer +${v.sell} $`
            : `Vendre ${v.sell} $`}
        </button>{/if}
    </div>
  </div>
{/if}
