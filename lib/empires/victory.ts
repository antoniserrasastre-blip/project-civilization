/**
 * IMPERIOS — Condiciones de victoria.
 *
 * Cuatro caminos, comprobados en orden fijo (apoteosis → conquista →
 * cultural → científica) y por civ en orden de id: si dos civs ganaran
 * el mismo año, el resultado es determinista. El primer triunfo
 * congela el mundo (advanceYear devuelve el estado tal cual).
 */

import { BALANCE, TECHS } from './data';
import { pushChronicle } from './helpers';
import type { EmpireWorld, VictoryKind } from './types';

const VICTORY_LABEL: Record<VictoryKind, string> = {
  apoteosis: 'Apoteosis: su dios asciende',
  conquista: 'Conquista: el continente es suyo',
  cultural: 'Dominio cultural: el mundo piensa como ellos',
  cientifica: 'Dominio científico: todo el saber es suyo',
};

function detectVictory(world: EmpireWorld): { civId: string; kind: VictoryKind } | null {
  const totalProvinces = world.provinces.length;
  const worldPop = world.provinces.reduce((acc, p) => acc + p.population, 0);

  const civs = [...world.civs].sort((a, b) => a.id.localeCompare(b.id));
  for (const civ of civs) {
    if (civ.faithEarned >= BALANCE.VICTORY_FAITH) {
      return { civId: civ.id, kind: 'apoteosis' };
    }
  }
  for (const civ of civs) {
    const owned = world.provinces.filter((p) => p.ownerCivId === civ.id).length;
    if (owned * 100 >= totalProvinces * BALANCE.VICTORY_CONQUEST_PCT) {
      return { civId: civ.id, kind: 'conquista' };
    }
  }
  for (const civ of civs) {
    const culturePop = world.provinces
      .filter((p) => p.cultureCivId === civ.id)
      .reduce((acc, p) => acc + p.population, 0);
    if (worldPop > 0 && culturePop * 100 >= worldPop * BALANCE.VICTORY_CULTURE_PCT) {
      return { civId: civ.id, kind: 'cultural' };
    }
  }
  for (const civ of civs) {
    if (civ.techs.length === TECHS.length) {
      return { civId: civ.id, kind: 'cientifica' };
    }
  }
  return null;
}

export function stepVictoria(world: EmpireWorld): EmpireWorld {
  if (world.victory) return world;
  const found = detectVictory(world);
  if (!found) return world;
  const civ = world.civs.find((c) => c.id === found.civId)!;
  return {
    ...world,
    victory: { civId: found.civId, kind: found.kind, year: world.year },
    chronicle: pushChronicle(world.chronicle, {
      year: world.year,
      text: `👑 ${civ.name} — ${VICTORY_LABEL[found.kind]}.`,
      civId: found.civId,
    }),
  };
}
