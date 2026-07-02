/**
 * IMPERIOS — Economía anual: producción, comercio, consumo, población
 * y construcción.
 *
 * Cada paso es `EmpireWorld -> EmpireWorld` puro. Aritmética entera en
 * centésimas donde hace falta precisión (§A4).
 */

import { nextInt } from '../prng';
import { BALANCE, BUILDING_BY_KIND, TECH_BY_ID } from './data';
import {
  civAlive,
  isqrt,
  pct,
  pushChronicle,
  totalPopulation,
} from './helpers';
import type { Civ, EmpireWorld, Province, ResourceKind } from './types';
import { FOOD_RESOURCES } from './types';

// ─── Producción ──────────────────────────────────────────────────────────────

/** Bonus % de producción del recurso de una provincia para su dueña. */
export function productionBonusPct(civ: Civ, province: Province): number {
  let bonus = 0;
  for (const techId of civ.techs) {
    const t = TECH_BY_ID[techId];
    if (t.yieldBonus && t.yieldBonus.resource === province.resource) {
      bonus += t.yieldBonus.pct;
    }
  }
  for (const b of province.buildings) {
    const def = BUILDING_BY_KIND[b];
    if (def.yieldBonus && def.yieldBonus.resource === province.resource) {
      bonus += def.yieldBonus.pct;
    }
  }
  const governor = civ.governors.find((g) => g.id === province.governorId);
  if (governor) bonus += Math.trunc(governor.skills.economia / 2);
  return bonus;
}

/** Producción anual de una provincia (unidades enteras). */
export function provinceOutput(civ: Civ, province: Province): number {
  const capacity = province.tiles.length * BALANCE.WORKERS_PER_TILE;
  const workers = Math.min(province.population, capacity);
  const isFood = (FOOD_RESOURCES as readonly string[]).includes(province.resource);
  const perCapita = isFood ? BALANCE.YIELD_FOOD : BALANCE.YIELD_MATERIAL;
  const raw = workers * perCapita; // centésimas
  return Math.trunc(pct(raw, 100 + productionBonusPct(civ, province)) / 100);
}

/**
 * Forrajeo de subsistencia: las provincias de material también comen.
 * Escala con los trabajadores, así que la capacidad de carga emerge
 * sola cuando la población desborda los tiles.
 */
export function provinceSubsistence(province: Province): number {
  const capacity = province.tiles.length * BALANCE.WORKERS_PER_TILE;
  const workers = Math.min(province.population, capacity);
  return Math.trunc((workers * BALANCE.YIELD_SUBSISTENCE) / 100);
}

/** Recolección lateral de materiales: toda provincia poseída aporta algo. */
export function provinceSideYield(province: Province): { madera: number; piedra: number } {
  const capacity = province.tiles.length * BALANCE.WORKERS_PER_TILE;
  const workers = Math.min(province.population, capacity);
  return {
    madera: Math.trunc((workers * BALANCE.YIELD_SIDE_WOOD) / 100),
    piedra: Math.trunc((workers * BALANCE.YIELD_SIDE_STONE) / 100),
  };
}

export function stepProduccion(world: EmpireWorld): EmpireWorld {
  const gains = new Map<string, Partial<Record<ResourceKind, number>>>();
  for (const p of world.provinces) {
    if (!p.ownerCivId) continue;
    const civ = world.civs.find((c) => c.id === p.ownerCivId)!;
    const out = provinceOutput(civ, p);
    const entry = gains.get(civ.id) ?? {};
    entry[p.resource] = (entry[p.resource] ?? 0) + out;
    if (!(FOOD_RESOURCES as readonly string[]).includes(p.resource)) {
      entry.trigo = (entry.trigo ?? 0) + provinceSubsistence(p);
    }
    const side = provinceSideYield(p);
    entry.madera = (entry.madera ?? 0) + side.madera;
    entry.piedra = (entry.piedra ?? 0) + side.piedra;
    gains.set(civ.id, entry);
  }
  return {
    ...world,
    civs: world.civs.map((c) => {
      const g = gains.get(c.id);
      if (!g) return c;
      const stock = { ...c.stockpile };
      for (const k of Object.keys(g) as ResourceKind[]) stock[k] += g[k]!;
      return { ...c, stockpile: stock };
    }),
  };
}

// ─── Comercio ────────────────────────────────────────────────────────────────

/** ¿Comparten frontera terrestre dos civs? */
export function civsAdjacent(world: EmpireWorld, aId: string, bId: string): boolean {
  for (const p of world.provinces) {
    if (p.ownerCivId !== aId) continue;
    for (const n of p.neighbors) {
      const other = world.provinces.find((x) => x.id === n);
      if (other?.ownerCivId === bId) return true;
    }
  }
  return false;
}

function foodOf(civ: Civ): number {
  return civ.stockpile.trigo + civ.stockpile.pescado;
}

function hasMercado(world: EmpireWorld, civId: string): boolean {
  return world.provinces.some(
    (p) => p.ownerCivId === civId && p.buildings.includes('mercado'),
  );
}

/**
 * Comercio bilateral determinista: pares en orden canónico; el
 * hambriento compra comida al excedentario pagando materiales 1:1.
 * La suma mundial de cada recurso se conserva (solo cambia de manos).
 */
export function stepComercio(world: EmpireWorld): EmpireWorld {
  let w = world;
  const ids = w.civs.map((c) => c.id).sort();
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const aId = ids[i];
      const bId = ids[j];
      if (!civAlive(w, aId) || !civAlive(w, bId)) continue;
      if (w.wars.some((war) => war.a === aId && war.b === bId)) continue;
      const a = w.civs.find((c) => c.id === aId)!;
      const b = w.civs.find((c) => c.id === bId)!;
      if ((a.relations[bId] ?? 0) < 0) continue;
      if (!civsAdjacent(w, aId, bId)) continue;

      // ¿Quién necesita comida? Necesidad = población; excedente = comida - 2×población.
      const needA = totalPopulation(w, aId) - foodOf(a);
      const needB = totalPopulation(w, bId) - foodOf(b);
      const [buyer, seller, need] =
        needA > 0 && needB <= 0
          ? [a, b, needA]
          : needB > 0 && needA <= 0
            ? [b, a, needB]
            : [null, null, 0];
      if (!buyer || !seller) continue;

      const surplus = foodOf(seller) - totalPopulation(w, seller.id) * 2;
      if (surplus <= 0) continue;
      const payCapacity = buyer.stockpile.madera + buyer.stockpile.piedra;
      const marketCap = hasMercado(w, buyer.id) || hasMercado(w, seller.id) ? 400 : 200;
      const amount = Math.min(need, surplus, payCapacity, marketCap);
      if (amount <= 0) continue;

      // Comida: sale del vendedor (trigo primero), entra al comprador.
      const sellerStock = { ...seller.stockpile };
      const fromTrigo = Math.min(sellerStock.trigo, amount);
      sellerStock.trigo -= fromTrigo;
      sellerStock.pescado -= amount - fromTrigo;
      // Pago en materiales: madera primero.
      const buyerStock = { ...buyer.stockpile };
      const payWood = Math.min(buyerStock.madera, amount);
      buyerStock.madera -= payWood;
      buyerStock.piedra -= amount - payWood;
      sellerStock.madera += payWood;
      sellerStock.piedra += amount - payWood;
      buyerStock.trigo += fromTrigo;
      buyerStock.pescado += amount - fromTrigo;

      w = {
        ...w,
        civs: w.civs.map((c) => {
          if (c.id === buyer.id) {
            return {
              ...c,
              stockpile: buyerStock,
              relations: { ...c.relations, [seller.id]: Math.min(100, (c.relations[seller.id] ?? 0) + 1) },
            };
          }
          if (c.id === seller.id) {
            const faithBonus = c.god === 'comercio' ? 2 : 0;
            return {
              ...c,
              stockpile: sellerStock,
              faith: c.faith + faithBonus,
              faithEarned: c.faithEarned + faithBonus,
              relations: { ...c.relations, [buyer.id]: Math.min(100, (c.relations[buyer.id] ?? 0) + 1) },
            };
          }
          return c;
        }),
      };
    }
  }
  return w;
}

// ─── Consumo y población ─────────────────────────────────────────────────────

/**
 * Consumo: cada civ alimenta a su población desde el stockpile (trigo
 * primero). La hambruna marca a la civ: sus provincias pierden
 * población y lealtad en este mismo paso. Después, merma por pudrición.
 * Las provincias libres crecen despacio hasta un tope natural.
 */
export function stepConsumoYPoblacion(world: EmpireWorld): EmpireWorld {
  let rng = world.rng;
  const starving = new Set<string>();

  const civs = world.civs.map((civ) => {
    if (!civAlive(world, civ.id)) return civ;
    const needed = totalPopulation(world, civ.id) * BALANCE.FOOD_PER_CAPITA;
    const stock = { ...civ.stockpile };
    const fromTrigo = Math.min(stock.trigo, needed);
    stock.trigo -= fromTrigo;
    const fromPescado = Math.min(stock.pescado, needed - fromTrigo);
    stock.pescado -= fromPescado;
    if (fromTrigo + fromPescado < needed) starving.add(civ.id);

    // Pudrición de lo almacenado.
    const spoilPct = civ.techs.includes('alfareria')
      ? BALANCE.SPOILAGE_ALFARERIA_PCT
      : BALANCE.SPOILAGE_PCT;
    stock.trigo -= pct(stock.trigo, spoilPct);
    stock.pescado -= pct(stock.pescado, spoilPct);
    return { ...civ, stockpile: stock };
  });

  let chronicle = world.chronicle;
  const provinces = world.provinces.map((p) => {
    if (!p.ownerCivId) {
      // Tierra libre: crecimiento lento hasta tope natural.
      const cap = BALANCE.FREE_PROVINCE_POPULATION * 3;
      const grown = p.population < cap ? p.population + Math.max(1, pct(p.population, 1)) : p.population;
      return p.population === grown ? p : { ...p, population: grown };
    }
    const civ = civs.find((c) => c.id === p.ownerCivId)!;
    const isStarving = starving.has(civ.id);
    let growthPct = isStarving ? BALANCE.GROWTH_STARVING_PCT : BALANCE.GROWTH_FED_PCT;
    if (!isStarving && civ.techs.includes('acueducto')) {
      growthPct += TECH_BY_ID['acueducto'].growthPct!;
    }
    let population = p.population + (isStarving
      ? -Math.max(1, pct(p.population, -growthPct))
      : Math.max(1, pct(p.population, growthPct)));
    let loyalty = p.loyalty;
    if (isStarving) {
      loyalty = Math.max(0, loyalty - BALANCE.LOYALTY_STARVE_HIT);
    }

    // Epidemia: ciudades grandes sin acueducto.
    if (population > 1500 && !civ.techs.includes('acueducto')) {
      const roll = nextInt(rng, 0, 100);
      rng = roll.next;
      if (roll.value < 5) {
        population -= pct(population, 15);
        chronicle = pushChronicle(chronicle, {
          year: world.year,
          text: `Una epidemia asola ${p.name}: mueren miles.`,
          civId: civ.id,
        });
      }
    }
    population = Math.max(0, population);
    return { ...p, population, loyalty };
  });

  for (const civId of starving) {
    chronicle = pushChronicle(chronicle, {
      year: world.year,
      text: `El hambre muerde a ${civs.find((c) => c.id === civId)!.name}.`,
      civId,
    });
  }

  return { ...world, rng, civs, provinces, chronicle };
}

// ─── Construcción ────────────────────────────────────────────────────────────

export function stepConstruccion(world: EmpireWorld): EmpireWorld {
  let chronicle = world.chronicle;
  const provinces = world.provinces.map((p) => {
    if (!p.buildQueue || !p.ownerCivId) return p;
    const civ = world.civs.find((c) => c.id === p.ownerCivId)!;
    const governor = civ.governors.find((g) => g.id === p.governorId);
    const speed = BALANCE.BUILD_SPEED + (governor ? Math.trunc(governor.skills.economia / 5) : 0);
    const progress = p.buildQueue.progress + speed;
    if (progress < 100) {
      return { ...p, buildQueue: { ...p.buildQueue, progress } };
    }
    chronicle = pushChronicle(chronicle, {
      year: world.year,
      text: `${BUILDING_BY_KIND[p.buildQueue.kind].name} completado en ${p.name}.`,
      civId: p.ownerCivId,
    });
    return {
      ...p,
      buildings: [...p.buildings, p.buildQueue.kind].sort(),
      buildQueue: null,
    };
  });
  return { ...world, provinces, chronicle };
}

// ─── Investigación ───────────────────────────────────────────────────────────

/** Puntos de investigación anuales de una civ. */
export function researchPoints(world: EmpireWorld, civ: Civ): number {
  let bonusPct = 0;
  for (const techId of civ.techs) {
    const t = TECH_BY_ID[techId];
    if (t.researchPct) bonusPct += t.researchPct;
  }
  // Un tercio de la raíz demográfica: calibrado para que el árbol
  // entero cueste ~120-180 años al dios más sabio (tune-imperios.ts).
  const base = 5 + Math.trunc(isqrt(totalPopulation(world, civ.id)) / 3);
  return pct(base, 100 + bonusPct);
}

export function stepInvestigacion(world: EmpireWorld): EmpireWorld {
  let chronicle = world.chronicle;
  const civs = world.civs.map((civ) => {
    if (!civ.research || !civAlive(world, civ.id)) return civ;
    const def = TECH_BY_ID[civ.research.techId];
    const progress = civ.research.progress + researchPoints(world, civ);
    if (progress < def.cost) {
      return { ...civ, research: { ...civ.research, progress } };
    }
    chronicle = pushChronicle(chronicle, {
      year: world.year,
      text: `${civ.name} domina ${def.name}.`,
      civId: civ.id,
    });
    return {
      ...civ,
      techs: [...civ.techs, def.id].sort(),
      research: null,
    };
  });
  return { ...world, civs, chronicle };
}
