/**
 * IMPERIOS — Generación de mundo: invariantes que todo seed debe
 * cumplir (sondeados sobre varios seeds, no sobre uno con suerte).
 */

import { describe, expect, it } from 'vitest';
import { makeEmpireWorld, BALANCE, CIV_SEEDS } from '@/lib/empires';

const SEEDS = [1, 2, 7, 11, 13, 42, 99, 1847];

describe('IMPERIOS · worldgen', () => {
  it.each(SEEDS)('seed %i: hay continente, provincias y 6 civs con capital propia', (seed) => {
    const world = makeEmpireWorld(seed);

    const landTiles = world.terrain.filter((t) => t !== 'agua').length;
    expect(landTiles).toBeGreaterThan(world.terrain.length / 5);

    expect(world.provinces.length).toBeGreaterThanOrEqual(10);
    expect(world.civs).toHaveLength(BALANCE.CIV_COUNT);

    for (const civ of world.civs) {
      const capital = world.provinces.find((p) => p.id === civ.capitalProvinceId);
      expect(capital).toBeDefined();
      expect(capital!.ownerCivId).toBe(civ.id);
      expect(capital!.population).toBe(BALANCE.START_POPULATION);
      expect(capital!.governorId).not.toBeNull();
    }

    // Cada capital pertenece a una civ distinta.
    const capitals = new Set(world.civs.map((c) => c.capitalProvinceId));
    expect(capitals.size).toBe(BALANCE.CIV_COUNT);

    // El jugador es la primera civ del registro (Tramuntana).
    expect(world.playerCivId).toBe(CIV_SEEDS[0].id);
    expect(world.civs.find((c) => c.isPlayer)!.id).toBe(world.playerCivId);
  });

  it.each(SEEDS)('seed %i: todo tile de tierra pertenece a exactamente una provincia', (seed) => {
    const world = makeEmpireWorld(seed);
    const seen = new Set<number>();
    for (const p of world.provinces) {
      for (const t of p.tiles) {
        expect(seen.has(t)).toBe(false);
        seen.add(t);
        expect(world.terrain[t]).not.toBe('agua');
      }
    }
    const landCount = world.terrain.filter((t) => t !== 'agua').length;
    expect(seen.size).toBe(landCount);
  });

  it.each(SEEDS)('seed %i: la vecindad es simétrica y sin auto-vecinos', (seed) => {
    const world = makeEmpireWorld(seed);
    for (const p of world.provinces) {
      expect(p.neighbors).not.toContain(p.id);
      for (const n of p.neighbors) {
        const other = world.provinces.find((x) => x.id === n)!;
        expect(other.neighbors).toContain(p.id);
      }
    }
  });

  it('la generación es determinista: mismo seed → mundo byte-idéntico', () => {
    expect(JSON.stringify(makeEmpireWorld(7))).toBe(JSON.stringify(makeEmpireWorld(7)));
  });
});
