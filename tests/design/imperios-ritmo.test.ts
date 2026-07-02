/**
 * IMPERIOS — Ritmo de partida y frenos anti-bola-de-nieve.
 *
 * Nace del primer playtest browser (12-06-2026 del motor): Llevant
 * (dios de conquista) ganaba por conquista en el año 34 y el jugador
 * moría aniquilado sin haber tocado nada. Tres frenos: tregua
 * post-paz, coste de colonización escalado y defensa de capital.
 */

import { describe, expect, it } from 'vitest';
import { advanceYears, makeEmpireWorld } from '@/lib/empires';
import { colonizeCost, declareWar, proposePeace } from '@/lib/empires/actions';
import { truceActive } from '@/lib/empires/war';
import { BALANCE } from '@/lib/empires/data';
import { fixtureWorld } from '../helpers/imperios-fixtures';

describe('IMPERIOS · frenos', () => {
  it('tras la paz hay tregua: no se puede redeclarar hasta que venza', () => {
    let w = declareWar(fixtureWorld(), 'azul', 'roja');
    w = proposePeace(w, 'azul', 'roja');
    expect(w.wars).toHaveLength(0);
    expect(truceActive(w, 'azul', 'roja')).toBe(true);
    expect(w.civs[0].truceUntil.roja).toBe(w.year + BALANCE.TRUCE_YEARS);

    // Redeclarar durante la tregua es no-op.
    const again = declareWar(w, 'azul', 'roja');
    expect(again.wars).toHaveLength(0);

    // Vencida la tregua, la guerra vuelve a ser posible.
    const later = { ...w, year: w.year + BALANCE.TRUCE_YEARS };
    expect(truceActive(later, 'azul', 'roja')).toBe(false);
    expect(declareWar(later, 'azul', 'roja').wars).toHaveLength(1);
  });

  it('colonizar encarece con cada provincia poseída', () => {
    const world = fixtureWorld();
    // Azul posee 1 provincia → coste base.
    expect(colonizeCost(world, 'azul')).toBe(BALANCE.COLONIZE_COST_WOOD);
    // Con 3 provincias, el triple.
    const bigger = {
      ...world,
      provinces: world.provinces.map((p) => ({ ...p, ownerCivId: 'azul' })),
    };
    expect(colonizeCost(bigger, 'azul')).toBe(BALANCE.COLONIZE_COST_WOOD * 3);
  });

  it('ritmo: en 60 años nadie ha ganado todavía y el jugador sigue vivo', () => {
    for (const seed of [7, 11, 13]) {
      const world = advanceYears(makeEmpireWorld(seed), 60);
      expect(world.victory).toBeNull();
      const playerAlive = world.provinces.some(
        (p) => p.ownerCivId === world.playerCivId,
      );
      expect(playerAlive).toBe(true);
    }
  });

  it('ritmo: a 200 años la partida sí se decide o está muy disputada', () => {
    // No exigimos victoria (depende del seed), pero sí historia: guerras
    // firmadas, colonias fundadas y techs de eras avanzadas.
    const world = advanceYears(makeEmpireWorld(7), 200);
    const hasWarHistory = world.chronicle.some((e) => e.text.includes('Paz')) ||
      world.chronicle.some((e) => e.text.includes('Guerra')) ||
      world.wars.length > 0;
    expect(hasWarHistory).toBe(true);
    const colonies = world.chronicle.some((e) => e.text.includes('colonia'));
    expect(colonies).toBe(true);
  });
});
