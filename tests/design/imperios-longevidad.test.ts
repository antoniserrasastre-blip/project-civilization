/**
 * IMPERIOS — Longevidad: el mundo entero (6 civs, dioses IA activos)
 * simula 200 años sin romper invariantes. Es el test que compra la
 * confianza en todo lo demás: si algo genera negativos, NaN o floats,
 * 200 años lo destapan.
 */

import { describe, expect, it } from 'vitest';
import { advanceYears, makeEmpireWorld } from '@/lib/empires';
import type { EmpireWorld } from '@/lib/empires/types';
import { findNonIntegers } from '../helpers/imperios-fixtures';

const SEEDS = [7, 11, 13];

function assertInvariants(world: EmpireWorld): void {
  expect(findNonIntegers(world)).toEqual([]);

  for (const p of world.provinces) {
    expect(p.population).toBeGreaterThanOrEqual(0);
    expect(p.loyalty).toBeGreaterThanOrEqual(0);
    expect(p.loyalty).toBeLessThanOrEqual(100);
    expect(p.cultureShift).toBeGreaterThanOrEqual(0);
    expect(p.cultureShift).toBeLessThanOrEqual(100);
    if (p.ownerCivId) expect(world.civs.some((c) => c.id === p.ownerCivId)).toBe(true);
    if (p.buildQueue) {
      expect(p.buildQueue.progress).toBeGreaterThanOrEqual(0);
      expect(p.buildQueue.progress).toBeLessThan(100);
    }
    // Sin edificios duplicados.
    expect(new Set(p.buildings).size).toBe(p.buildings.length);
  }

  for (const c of world.civs) {
    expect(c.stockpile.trigo).toBeGreaterThanOrEqual(0);
    expect(c.stockpile.pescado).toBeGreaterThanOrEqual(0);
    expect(c.stockpile.madera).toBeGreaterThanOrEqual(0);
    expect(c.stockpile.piedra).toBeGreaterThanOrEqual(0);
    expect(c.faith).toBeGreaterThanOrEqual(0);
    expect(c.faithEarned).toBeGreaterThanOrEqual(c.faith);
    expect(new Set(c.techs).size).toBe(c.techs.length);
    for (const r of Object.values(c.relations)) {
      expect(r).toBeGreaterThanOrEqual(-100);
      expect(r).toBeLessThanOrEqual(100);
    }
  }

  // Toda guerra referencia civs existentes y va en orden canónico.
  for (const w of world.wars) {
    expect(w.a < w.b).toBe(true);
    expect(world.civs.some((c) => c.id === w.a)).toBe(true);
    expect(world.civs.some((c) => c.id === w.b)).toBe(true);
  }

  // Cada gobernador asignado gobierna una provincia de su civ.
  for (const c of world.civs) {
    for (const g of c.governors) {
      if (!g.provinceId) continue;
      const p = world.provinces.find((x) => x.id === g.provinceId);
      if (p && p.governorId === g.id) {
        expect(p.ownerCivId).toBe(c.id);
      }
    }
  }
}

describe('IMPERIOS · longevidad', () => {
  it.each(SEEDS)(
    'seed %i: 200 años de historia sin romper invariantes; el mundo sigue habitado',
    (seed) => {
      const start = makeEmpireWorld(seed);
      const world = advanceYears(start, 200);

      assertInvariants(world);

      // El tiempo pasó (o alguien ganó antes).
      if (world.victory) {
        expect(world.victory.year).toBeLessThanOrEqual(world.year);
      } else {
        expect(world.year).toBe(201);
      }

      // Queda al menos una civ viva y el mundo tiene historia que contar.
      const alive = world.civs.filter((c) =>
        world.provinces.some((p) => p.ownerCivId === c.id),
      );
      expect(alive.length).toBeGreaterThanOrEqual(1);
      expect(world.chronicle.length).toBeGreaterThan(5);

      // La historia se movió: alguien investigó y la población mundial creció.
      const techsTotal = world.civs.reduce((acc, c) => acc + c.techs.length, 0);
      expect(techsTotal).toBeGreaterThan(0);
      const popStart = start.provinces.reduce((a, p) => a + p.population, 0);
      const popEnd = world.provinces.reduce((a, p) => a + p.population, 0);
      expect(popEnd).toBeGreaterThan(popStart);
    },
  );

  it('los dioses IA actúan: hay expansión más allá de las 6 capitales', () => {
    const world = advanceYears(makeEmpireWorld(7), 120);
    const owned = world.provinces.filter((p) => p.ownerCivId !== null).length;
    expect(owned).toBeGreaterThan(6);
  });
});
