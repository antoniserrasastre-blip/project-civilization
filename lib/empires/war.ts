/**
 * IMPERIOS — Guerra: fuerza militar, batallas anuales y paz por
 * cansancio.
 *
 * Una batalla por guerra y año: el bando más fuerte asalta la
 * provincia fronteriza enemiga más desleal. El azar (PRNG del mundo)
 * balancea ±25%; la defensa local (edificios + lealtad) cuenta. El
 * cansancio acumulado fuerza la paz — las guerras eternas no existen.
 */

import { nextInt } from '../prng';
import { BALANCE, BUILDING_BY_KIND, TECH_BY_ID } from './data';
import { pct, pushChronicle, totalPopulation } from './helpers';
import type { Civ, EmpireWorld, Province, War } from './types';

// ─── Fuerza ──────────────────────────────────────────────────────────────────

/** Bonus % militar acumulado por techs. */
export function militaryPct(civ: Civ): number {
  let bonus = 0;
  for (const techId of civ.techs) {
    const t = TECH_BY_ID[techId];
    if (t.militaryPct) bonus += t.militaryPct;
  }
  return bonus;
}

/** Fuerza de campo de una civ: soldados (pop/3) × tech + oficiales. */
export function civStrength(world: EmpireWorld, civId: string): number {
  const civ = world.civs.find((c) => c.id === civId)!;
  const soldiers = Math.trunc(totalPopulation(world, civId) / BALANCE.POP_PER_SOLDIER);
  const officers = civ.governors.reduce((acc, g) => acc + Math.trunc(g.skills.milicia / 10), 0);
  return pct(soldiers, 100 + militaryPct(civ)) + officers;
}

/** Defensa local de una provincia: edificios + lealtad. */
export function provinceDefense(province: Province): number {
  let d = Math.trunc(province.loyalty / 5);
  for (const b of province.buildings) {
    const def = BUILDING_BY_KIND[b];
    if (def.defense) d += def.defense;
  }
  return d;
}

// ─── Declarar y firmar ───────────────────────────────────────────────────────

/** ¿Hay tregua vigente entre dos civs? */
export function truceActive(world: EmpireWorld, aId: string, bId: string): boolean {
  const a = world.civs.find((c) => c.id === aId)!;
  return world.year < (a.truceUntil[bId] ?? 0);
}

/** Crea la guerra en orden canónico si no existía. La tregua la veta. */
export function openWar(world: EmpireWorld, aId: string, bId: string): EmpireWorld {
  const [a, b] = aId < bId ? [aId, bId] : [bId, aId];
  if (world.wars.some((w) => w.a === a && w.b === b)) return world;
  if (truceActive(world, a, b)) return world;
  const war: War = { a, b, startedYear: world.year, exhaustionA: 0, exhaustionB: 0 };
  return {
    ...world,
    wars: [...world.wars, war].sort((x, y) => (x.a + x.b).localeCompare(y.a + y.b)),
    civs: world.civs.map((c) => {
      if (c.id === a) return { ...c, relations: { ...c.relations, [b]: -60 } };
      if (c.id === b) return { ...c, relations: { ...c.relations, [a]: -60 } };
      return c;
    }),
    chronicle: pushChronicle(world.chronicle, {
      year: world.year,
      text: `⚔ Guerra entre ${world.civs.find((c) => c.id === a)!.name} y ${world.civs.find((c) => c.id === b)!.name}.`,
      civId: null,
    }),
  };
}

export function closeWar(world: EmpireWorld, aId: string, bId: string): EmpireWorld {
  const [a, b] = aId < bId ? [aId, bId] : [bId, aId];
  if (!world.wars.some((w) => w.a === a && w.b === b)) return world;
  const truceEnd = world.year + BALANCE.TRUCE_YEARS;
  return {
    ...world,
    wars: world.wars.filter((w) => !(w.a === a && w.b === b)),
    civs: world.civs.map((c) => {
      if (c.id === a) {
        return {
          ...c,
          relations: { ...c.relations, [b]: -20 },
          truceUntil: { ...c.truceUntil, [b]: truceEnd },
        };
      }
      if (c.id === b) {
        return {
          ...c,
          relations: { ...c.relations, [a]: -20 },
          truceUntil: { ...c.truceUntil, [a]: truceEnd },
        };
      }
      return c;
    }),
    chronicle: pushChronicle(world.chronicle, {
      year: world.year,
      text: `☮ Paz entre ${world.civs.find((c) => c.id === a)!.name} y ${world.civs.find((c) => c.id === b)!.name}.`,
      civId: null,
    }),
  };
}

// ─── Resolución anual ────────────────────────────────────────────────────────

/** Provincia enemiga fronteriza más asaltable (menor lealtad, luego id). */
function pickTarget(world: EmpireWorld, attackerId: string, defenderId: string): Province | null {
  const candidates = world.provinces.filter((p) => {
    if (p.ownerCivId !== defenderId) return false;
    return p.neighbors.some(
      (n) => world.provinces.find((x) => x.id === n)?.ownerCivId === attackerId,
    );
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.loyalty - b.loyalty || a.id.localeCompare(b.id));
  return candidates[0];
}

export function stepGuerras(world: EmpireWorld): EmpireWorld {
  let w = world;
  // Copia del listado: la resolución muta la lista de guerras del mundo.
  const wars = [...w.wars];
  for (const war of wars) {
    // La guerra pudo cerrarse en una iteración anterior (aniquilación).
    if (!w.wars.some((x) => x.a === war.a && x.b === war.b)) continue;

    const strengthA = civStrength(w, war.a);
    const strengthB = civStrength(w, war.b);
    const [attackerId, defenderId] =
      strengthA >= strengthB ? [war.a, war.b] : [war.b, war.a];
    const target = pickTarget(w, attackerId, defenderId);

    let exhaustionA = war.exhaustionA + 1;
    let exhaustionB = war.exhaustionB + 1;

    if (target) {
      let rng = w.rng;
      const rollAtk = nextInt(rng, 75, 126);
      rng = rollAtk.next;
      const rollDef = nextInt(rng, 75, 126);
      rng = rollDef.next;

      const defenderCiv = w.civs.find((c) => c.id === defenderId)!;
      const capitalBonus =
        target.id === defenderCiv.capitalProvinceId ? BALANCE.CAPITAL_DEFENSE : 0;
      const atkScore = pct(civStrength(w, attackerId), rollAtk.value);
      const defScore =
        pct(civStrength(w, defenderId), rollDef.value) +
        provinceDefense(target) +
        capitalBonus;

      if (atkScore > defScore) {
        // Conquista: la provincia cambia de manos y sangra población.
        const attacker = w.civs.find((c) => c.id === attackerId)!;
        const defenderGovId = target.governorId;
        w = {
          ...w,
          rng,
          provinces: w.provinces.map((p) =>
            p.id !== target.id
              ? p
              : {
                  ...p,
                  ownerCivId: attackerId,
                  population: p.population - pct(p.population, BALANCE.CONQUEST_POP_LOSS_PCT),
                  loyalty: 30,
                  governorId: null,
                  buildQueue: null,
                },
          ),
          civs: w.civs.map((c) =>
            c.id === defenderId && defenderGovId
              ? {
                  ...c,
                  governors: c.governors.map((g) =>
                    g.id === defenderGovId ? { ...g, provinceId: null } : g,
                  ),
                }
              : c,
          ),
          chronicle: pushChronicle(w.chronicle, {
            year: w.year,
            text: `⚔ ${attacker.name} toma ${target.name}.`,
            civId: attackerId,
          }),
        };
        if (attackerId === war.a) exhaustionB += 2;
        else exhaustionA += 2;

        // ¿Aniquilación? La guerra muere con la civ.
        if (!w.provinces.some((p) => p.ownerCivId === defenderId)) {
          const fallen = w.civs.find((c) => c.id === defenderId)!;
          w = {
            ...w,
            wars: w.wars.filter((x) => x.a !== defenderId && x.b !== defenderId),
            chronicle: pushChronicle(w.chronicle, {
              year: w.year,
              text: `☠ ${fallen.name} desaparece de la historia.`,
              civId: defenderId,
            }),
          };
          continue;
        }
      } else {
        // Asalto repelido: el atacante se desgasta más.
        w = { ...w, rng };
        if (attackerId === war.a) exhaustionA += 1;
        else exhaustionB += 1;
      }
    }

    // Actualiza cansancio o firma la paz.
    if (
      exhaustionA >= BALANCE.WAR_EXHAUSTION_LIMIT ||
      exhaustionB >= BALANCE.WAR_EXHAUSTION_LIMIT
    ) {
      w = closeWar(w, war.a, war.b);
    } else {
      w = {
        ...w,
        wars: w.wars.map((x) =>
          x.a === war.a && x.b === war.b ? { ...x, exhaustionA, exhaustionB } : x,
        ),
      };
    }
  }
  return w;
}
