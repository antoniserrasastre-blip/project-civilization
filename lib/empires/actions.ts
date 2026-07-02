/**
 * IMPERIOS — Verbos del dios: investigar, construir, asignar
 * gobernadores, milagros, colonizar y diplomacia.
 *
 * Cada acción valida y devuelve un mundo nuevo; input inválido lanza
 * (la UI y la IA pre-validan con los helpers `can*`/`available*`).
 * Las usan por igual el jugador y los dioses IA: un solo camino de
 * código, cero divergencia de reglas.
 */

import { BALANCE, BUILDING_BY_KIND, ERA_ORDER, MIRACLE_BY_ID, TECH_BY_ID, TECHS } from './data';
import {
  atWar,
  civById,
  clamp,
  pct,
  provinceById,
  pushChronicle,
  replaceCiv,
  replaceProvince,
} from './helpers';
import type {
  BuildingKind,
  Civ,
  EmpireTechId,
  EmpireWorld,
  MiracleId,
} from './types';
import { openWar, closeWar } from './war';

// ─── Investigación ───────────────────────────────────────────────────────────

/** Techs investigables ahora mismo por una civ (prerreq de era: ≥3 de la previa). */
export function availableTechs(civ: Civ): EmpireTechId[] {
  return TECHS.filter((t) => {
    if (civ.techs.includes(t.id)) return false;
    const eraIdx = ERA_ORDER.indexOf(t.era);
    if (eraIdx === 0) return true;
    const prevEra = ERA_ORDER[eraIdx - 1];
    const prevCount = civ.techs.filter((id) => TECH_BY_ID[id].era === prevEra).length;
    return prevCount >= 3;
  }).map((t) => t.id);
}

export function setResearch(world: EmpireWorld, civId: string, techId: EmpireTechId): EmpireWorld {
  const civ = civById(world, civId);
  if (!availableTechs(civ).includes(techId)) {
    throw new Error(`setResearch: ${techId} no disponible para ${civId}`);
  }
  // Cambiar de tech a mitad pierde el progreso: decisión con peso.
  return {
    ...world,
    civs: replaceCiv(world.civs, { ...civ, research: { techId, progress: 0 } }),
  };
}

// ─── Construcción ────────────────────────────────────────────────────────────

/** Edificios encolables en una provincia por su dueña actual. */
export function availableBuildings(world: EmpireWorld, provinceId: string): BuildingKind[] {
  const p = provinceById(world, provinceId);
  if (!p.ownerCivId || p.buildQueue) return [];
  const civ = civById(world, p.ownerCivId);
  return Object.values(BUILDING_BY_KIND)
    .filter((b) => {
      if (p.buildings.includes(b.kind)) return false;
      if (b.requiresTech && !civ.techs.includes(b.requiresTech)) return false;
      return civ.stockpile.madera >= b.cost.madera && civ.stockpile.piedra >= b.cost.piedra;
    })
    .map((b) => b.kind)
    .sort();
}

export function queueBuilding(world: EmpireWorld, provinceId: string, kind: BuildingKind): EmpireWorld {
  if (!availableBuildings(world, provinceId).includes(kind)) {
    throw new Error(`queueBuilding: ${kind} no disponible en ${provinceId}`);
  }
  const p = provinceById(world, provinceId);
  const civ = civById(world, p.ownerCivId!);
  const def = BUILDING_BY_KIND[kind];
  return {
    ...world,
    civs: replaceCiv(world.civs, {
      ...civ,
      stockpile: {
        ...civ.stockpile,
        madera: civ.stockpile.madera - def.cost.madera,
        piedra: civ.stockpile.piedra - def.cost.piedra,
      },
    }),
    provinces: replaceProvince(world.provinces, {
      ...p,
      buildQueue: { kind, progress: 0 },
    }),
  };
}

// ─── Gobernadores ────────────────────────────────────────────────────────────

export function assignGovernor(world: EmpireWorld, civId: string, governorId: string, provinceId: string | null): EmpireWorld {
  const civ = civById(world, civId);
  const governor = civ.governors.find((g) => g.id === governorId);
  if (!governor) throw new Error(`assignGovernor: gobernador desconocido ${governorId}`);
  if (provinceId !== null) {
    const p = provinceById(world, provinceId);
    if (p.ownerCivId !== civId) throw new Error('assignGovernor: la provincia no es tuya');
  }

  // Libera el destino y el origen antes de colocar.
  const provinces = world.provinces.map((p) => {
    if (p.governorId === governorId) return { ...p, governorId: null };
    if (provinceId !== null && p.id === provinceId) return { ...p, governorId };
    return p;
  });
  const governors = civ.governors.map((g) => {
    if (g.id === governorId) return { ...g, provinceId };
    // Si otro gobernador ocupaba el destino, vuelve a la corte.
    if (provinceId !== null && g.provinceId === provinceId) return { ...g, provinceId: null };
    return g;
  });
  return { ...world, provinces, civs: replaceCiv(world.civs, { ...civ, governors }) };
}

// ─── Colonización ────────────────────────────────────────────────────────────

/**
 * Coste real de colonizar: base × provincias poseídas. El imperio
 * grande paga cada colonia más cara — freno anti-bola-de-nieve.
 */
export function colonizeCost(world: EmpireWorld, civId: string): number {
  const owned = world.provinces.filter((p) => p.ownerCivId === civId).length;
  return BALANCE.COLONIZE_COST_WOOD * Math.max(1, owned);
}

/** Provincias libres adyacentes al territorio de una civ. */
export function colonizableProvinces(world: EmpireWorld, civId: string): string[] {
  const owned = new Set(
    world.provinces.filter((p) => p.ownerCivId === civId).map((p) => p.id),
  );
  return world.provinces
    .filter((p) => p.ownerCivId === null && p.neighbors.some((n) => owned.has(n)))
    .map((p) => p.id)
    .sort();
}

export function colonize(world: EmpireWorld, civId: string, provinceId: string): EmpireWorld {
  const civ = civById(world, civId);
  const cost = colonizeCost(world, civId);
  if (civ.stockpile.madera < cost) {
    throw new Error('colonize: madera insuficiente');
  }
  if (!colonizableProvinces(world, civId).includes(provinceId)) {
    throw new Error('colonize: provincia no colonizable');
  }
  const p = provinceById(world, provinceId);
  return {
    ...world,
    civs: replaceCiv(world.civs, {
      ...civ,
      stockpile: { ...civ.stockpile, madera: civ.stockpile.madera - cost },
    }),
    provinces: replaceProvince(world.provinces, {
      ...p,
      ownerCivId: civId,
      loyalty: 50,
      cultureShift: 0,
    }),
    chronicle: pushChronicle(world.chronicle, {
      year: world.year,
      text: `${civ.name} funda colonia en ${p.name}.`,
      civId,
    }),
  };
}

// ─── Diplomacia ──────────────────────────────────────────────────────────────

export function declareWar(world: EmpireWorld, civId: string, targetCivId: string): EmpireWorld {
  if (civId === targetCivId) throw new Error('declareWar: contra ti mismo no');
  return openWar(world, civId, targetCivId);
}

/**
 * Propuesta de paz: la IA acepta si su cansancio supera la mitad del
 * límite o va perdiendo territorio. Entre IAs y para el jugador que
 * recibe, la paz siempre se firma (el rechazo vive en el coste: la
 * relación queda tocada).
 */
export function proposePeace(world: EmpireWorld, civId: string, targetCivId: string): EmpireWorld {
  if (!atWar(world, civId, targetCivId)) return world;
  return closeWar(world, civId, targetCivId);
}

// ─── Milagros ────────────────────────────────────────────────────────────────

export interface MiracleTarget {
  governorId?: string;
  provinceId?: string;
  civId?: string;
}

export function canCastMiracle(world: EmpireWorld, civId: string, miracleId: MiracleId): boolean {
  const civ = civById(world, civId);
  const def = MIRACLE_BY_ID[miracleId];
  return civ.faith >= def.cost && world.year >= civ.miracleReadyAt[miracleId];
}

export function castMiracle(
  world: EmpireWorld,
  civId: string,
  miracleId: MiracleId,
  target: MiracleTarget = {},
): EmpireWorld {
  if (!canCastMiracle(world, civId, miracleId)) {
    throw new Error(`castMiracle: ${miracleId} no disponible (fe o cooldown)`);
  }
  const civ = civById(world, civId);
  const def = MIRACLE_BY_ID[miracleId];

  const pay = (c: Civ): Civ => ({
    ...c,
    faith: c.faith - def.cost,
    miracleReadyAt: { ...c.miracleReadyAt, [miracleId]: world.year + def.cooldownYears },
  });

  let w: EmpireWorld = { ...world, civs: replaceCiv(world.civs, pay(civ)) };
  const payer = civById(w, civId);

  switch (miracleId) {
    case 'bendecir': {
      const g = payer.governors.find((x) => x.id === target.governorId);
      if (!g) throw new Error('bendecir: gobernador inválido');
      const blessed = {
        ...g,
        elegido: true,
        skills: {
          economia: clamp(g.skills.economia + 15, 0, 100),
          milicia: clamp(g.skills.milicia + 15, 0, 100),
          fe: clamp(g.skills.fe + 15, 0, 100),
        },
      };
      w = {
        ...w,
        civs: replaceCiv(w.civs, {
          ...payer,
          governors: payer.governors.map((x) => (x.id === g.id ? blessed : x)),
        }),
        chronicle: pushChronicle(w.chronicle, {
          year: w.year,
          text: `✨ ${payer.name} bendice a ${g.name}: su linaje queda marcado.`,
          civId,
        }),
      };
      break;
    }
    case 'revuelta': {
      const p = w.provinces.find((x) => x.id === target.provinceId);
      if (!p || !p.ownerCivId || p.ownerCivId === civId) {
        throw new Error('revuelta: la provincia debe ser ajena y tener dueño');
      }
      w = {
        ...w,
        provinces: replaceProvince(w.provinces, {
          ...p,
          loyalty: clamp(p.loyalty - 30, 0, 100),
        }),
      };
      break;
    }
    case 'alianza': {
      const other = target.civId;
      if (!other || other === civId || !w.civs.some((c) => c.id === other)) {
        throw new Error('alianza: civ objetivo inválida');
      }
      w = proposePeace(w, civId, other);
      w = {
        ...w,
        civs: w.civs.map((c) => {
          if (c.id === civId) {
            return { ...c, relations: { ...c.relations, [other]: clamp((c.relations[other] ?? 0) + 40, -100, 100) } };
          }
          if (c.id === other) {
            return { ...c, relations: { ...c.relations, [civId]: clamp((c.relations[civId] ?? 0) + 40, -100, 100) } };
          }
          return c;
        }),
        chronicle: pushChronicle(w.chronicle, {
          year: w.year,
          text: `🕊 Concordia divina entre ${payer.name} y ${w.civs.find((c) => c.id === other)!.name}.`,
          civId,
        }),
      };
      break;
    }
    case 'acelerar': {
      if (!payer.research) throw new Error('acelerar: no hay investigación en curso');
      w = {
        ...w,
        civs: replaceCiv(w.civs, {
          ...payer,
          research: { ...payer.research, progress: payer.research.progress + 50 },
        }),
      };
      break;
    }
    case 'natalidad': {
      const p = w.provinces.find((x) => x.id === target.provinceId);
      if (!p || p.ownerCivId !== civId) throw new Error('natalidad: la provincia debe ser tuya');
      w = {
        ...w,
        provinces: replaceProvince(w.provinces, {
          ...p,
          population: p.population + Math.max(1, pct(p.population, 8)),
        }),
      };
      break;
    }
  }
  return w;
}
