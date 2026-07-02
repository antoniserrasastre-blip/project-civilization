/**
 * IMPERIOS — Dioses rivales (IA heurística).
 *
 * Cada dios IA juega con los MISMOS verbos que el jugador (módulo
 * actions): un solo camino de código, cero reglas especiales. La
 * personalidad viene de la estrategia divina: conquista presiona y
 * ataca, comercio alía, sabiduría acelera techs, fe cultiva población.
 *
 * Orden de proceso: civs por id ascendente (§A4 — nunca por orden de
 * inserción). Cada heurística pre-valida antes de actuar.
 */

import {
  assignGovernor,
  availableBuildings,
  availableTechs,
  canCastMiracle,
  castMiracle,
  colonize,
  colonizeCost,
  colonizableProvinces,
  declareWar,
  queueBuilding,
  setResearch,
} from './actions';
import { BALANCE, GOD_RESEARCH_PRIORITY, MIRACLE_BY_ID } from './data';
import { atWar, civAlive, clamp, provincesOf } from './helpers';
import { civsAdjacent } from './economy';
import { civStrength, truceActive } from './war';
import type { BuildingKind, Civ, EmpireWorld, GodStrategy } from './types';

const STRATEGY_BUILDING: Record<GodStrategy, BuildingKind> = {
  conquista: 'barraca',
  comercio: 'mercado',
  sabiduria: 'mercado',
  fe: 'templo',
};

function aiResearch(world: EmpireWorld, civ: Civ): EmpireWorld {
  if (civ.research) return world;
  const available = availableTechs(civ);
  const pick = GOD_RESEARCH_PRIORITY[civ.god].find((t) => available.includes(t));
  return pick ? setResearch(world, civ.id, pick) : world;
}

function aiGovernors(world: EmpireWorld, civId: string): EmpireWorld {
  let w = world;
  const civ = w.civs.find((c) => c.id === civId)!;
  const idle = civ.governors
    .filter((g) => g.provinceId === null)
    .sort((a, b) => b.skills.economia - a.skills.economia || a.id.localeCompare(b.id));
  const unmanned = provincesOf(w, civId)
    .filter((p) => p.governorId === null)
    .sort((a, b) => b.population - a.population || a.id.localeCompare(b.id));
  const n = Math.min(idle.length, unmanned.length);
  for (let i = 0; i < n; i++) {
    w = assignGovernor(w, civId, idle[i].id, unmanned[i].id);
  }
  return w;
}

function aiBuild(world: EmpireWorld, civId: string): EmpireWorld {
  let w = world;
  const civ = w.civs.find((c) => c.id === civId)!;
  const owned = provincesOf(w, civId).sort(
    (a, b) => b.population - a.population || a.id.localeCompare(b.id),
  );
  for (const p of owned) {
    const options = availableBuildings(w, p.id);
    if (options.length === 0) continue;
    // Primero el edificio de su recurso; si ya está, el de estrategia.
    const resourceBuilding = options.find((kind) => {
      const map: Record<string, BuildingKind> = {
        trigo: 'granero',
        pescado: 'puerto',
        madera: 'aserradero',
        piedra: 'cantera',
      };
      return map[p.resource] === kind;
    });
    const pick = resourceBuilding ?? (options.includes(STRATEGY_BUILDING[civ.god]) ? STRATEGY_BUILDING[civ.god] : null);
    if (pick) {
      w = queueBuilding(w, p.id, pick);
      // Una obra encolada por año: la IA no vacía el almacén de golpe.
      break;
    }
  }
  return w;
}

function aiColonize(world: EmpireWorld, civId: string): EmpireWorld {
  const civ = world.civs.find((c) => c.id === civId)!;
  // Coloniza solo con colchón: el coste escala con el imperio.
  if (civ.stockpile.madera < colonizeCost(world, civId) + BALANCE.COLONIZE_COST_WOOD) {
    return world;
  }
  const candidates = colonizableProvinces(world, civId);
  if (candidates.length === 0) return world;
  const best = candidates
    .map((id) => world.provinces.find((p) => p.id === id)!)
    .sort((a, b) => b.population - a.population || a.id.localeCompare(b.id))[0];
  return colonize(world, civId, best.id);
}

/** Deriva de relaciones: la conquista enemista fronteras; el resto decae a 0. */
function aiRelations(world: EmpireWorld, civId: string): EmpireWorld {
  const civ = world.civs.find((c) => c.id === civId)!;
  const shift = (value: number, delta: number): number => clamp(value + delta, -100, 100);
  const civs = world.civs.map((c) => {
    if (c.id === civId) {
      const relations = { ...c.relations };
      for (const otherId of Object.keys(relations).sort()) {
        if (!civAlive(world, otherId)) continue;
        if (civ.god === 'conquista' && civsAdjacent(world, civId, otherId)) {
          relations[otherId] = shift(relations[otherId], -2);
        } else if (relations[otherId] < 0) {
          relations[otherId] = shift(relations[otherId], 1);
        }
      }
      return { ...c, relations };
    }
    // Espejo: los vecinos de un conquistador también desconfían.
    if (civ.god === 'conquista' && civsAdjacent(world, civId, c.id)) {
      return { ...c, relations: { ...c.relations, [civId]: shift(c.relations[civId] ?? 0, -2) } };
    }
    return c;
  });
  return { ...world, civs };
}

function aiMiracles(world: EmpireWorld, civId: string): EmpireWorld {
  let w = world;
  const civ = w.civs.find((c) => c.id === civId)!;
  switch (civ.god) {
    case 'conquista': {
      if (canCastMiracle(w, civId, 'bendecir') && civ.faith >= MIRACLE_BY_ID.bendecir.cost * 2) {
        const best = [...civ.governors].sort(
          (a, b) => b.skills.milicia - a.skills.milicia || a.id.localeCompare(b.id),
        )[0];
        if (best) w = castMiracle(w, civId, 'bendecir', { governorId: best.id });
      }
      break;
    }
    case 'comercio': {
      if (canCastMiracle(w, civId, 'alianza')) {
        const enemies = Object.entries(civ.relations)
          .filter(([id, r]) => r < 0 && civAlive(w, id))
          .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
        if (enemies.length > 0) w = castMiracle(w, civId, 'alianza', { civId: enemies[0][0] });
      }
      break;
    }
    case 'sabiduria': {
      const fresh = w.civs.find((c) => c.id === civId)!;
      if (fresh.research && canCastMiracle(w, civId, 'acelerar')) {
        w = castMiracle(w, civId, 'acelerar');
      }
      break;
    }
    case 'fe': {
      if (canCastMiracle(w, civId, 'natalidad')) {
        const own = provincesOf(w, civId).sort(
          (a, b) => a.population - b.population || a.id.localeCompare(b.id),
        );
        if (own.length > 0) w = castMiracle(w, civId, 'natalidad', { provinceId: own[0].id });
      }
      break;
    }
  }
  return w;
}

function aiWar(world: EmpireWorld, civId: string): EmpireWorld {
  const civ = world.civs.find((c) => c.id === civId)!;
  if (civ.god !== 'conquista') return world;
  if (world.wars.some((w) => w.a === civId || w.b === civId)) return world;

  const myStrength = civStrength(world, civId);
  const targets = world.civs
    .filter(
      (c) =>
        c.id !== civId &&
        civAlive(world, c.id) &&
        // Las guerras son entre imperios: a una civ que solo tiene su
        // capital no se le declara (protege al jugador que arranca).
        provincesOf(world, c.id).length >= 2 &&
        civsAdjacent(world, civId, c.id) &&
        (civ.relations[c.id] ?? 0) <= -30 &&
        !atWar(world, civId, c.id) &&
        !truceActive(world, civId, c.id),
    )
    .sort((a, b) => civStrength(world, a.id) - civStrength(world, b.id) || a.id.localeCompare(b.id));

  if (targets.length === 0) return world;
  const prey = targets[0];
  // Solo ataca con ventaja clara (≥130%).
  if (myStrength * 100 < civStrength(world, prey.id) * 130) return world;
  return declareWar(world, civId, prey.id);
}

/** Turno de todos los dioses IA, en orden de id. */
export function stepIA(world: EmpireWorld): EmpireWorld {
  let w = world;
  const ids = w.civs
    .filter((c) => !c.isPlayer)
    .map((c) => c.id)
    .sort();
  for (const civId of ids) {
    if (!civAlive(w, civId)) continue;
    w = aiResearch(w, w.civs.find((c) => c.id === civId)!);
    w = aiGovernors(w, civId);
    w = aiBuild(w, civId);
    w = aiColonize(w, civId);
    w = aiRelations(w, civId);
    w = aiMiracles(w, civId);
    w = aiWar(w, civId);
  }
  return w;
}
