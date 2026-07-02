/**
 * IMPERIOS §A4 — Los tres contratos sagrados sobre el motor
 * multi-civilización:
 *
 *   1. Pureza: advanceYear no muta su entrada (deepFreeze delata).
 *   2. Determinismo: mismo seed → trayectoria byte-idéntica; y ningún
 *      float se cuela en el estado (enteros o nada).
 *   3. Round-trip JSON: serializar/deserializar a mitad de partida no
 *      cambia la trayectoria.
 */

import { describe, expect, it } from 'vitest';
import { makeEmpireWorld, advanceYear, advanceYears } from '@/lib/empires';
import { deepFreeze, findNonIntegers } from '../helpers/imperios-fixtures';

describe('IMPERIOS · §A4', () => {
  it('pureza: advanceYear no muta el mundo de entrada (10 años congelados)', () => {
    let world = makeEmpireWorld(7);
    for (let i = 0; i < 10; i++) {
      deepFreeze(world);
      world = advanceYear(world);
    }
    expect(world.year).toBe(11);
  });

  it('determinismo: mismo seed → 50 años byte-idénticos en dos ejecuciones', () => {
    const a = advanceYears(makeEmpireWorld(42), 50);
    const b = advanceYears(makeEmpireWorld(42), 50);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('determinismo: seeds distintos → mundos distintos', () => {
    const a = makeEmpireWorld(1);
    const b = makeEmpireWorld(2);
    expect(JSON.stringify(a.terrain)).not.toBe(JSON.stringify(b.terrain));
  });

  it('sin floats en el estado: todos los números son enteros tras 30 años', () => {
    const world = advanceYears(makeEmpireWorld(13), 30);
    expect(findNonIntegers(world)).toEqual([]);
  });

  it('round-trip JSON: serializar en el año 20 y seguir → misma trayectoria', () => {
    const straight = advanceYears(makeEmpireWorld(99), 40);
    const half = advanceYears(makeEmpireWorld(99), 20);
    const revived = JSON.parse(JSON.stringify(half));
    const resumed = advanceYears(revived, 20);
    expect(JSON.stringify(resumed)).toBe(JSON.stringify(straight));
  });

  it('mundo con victoria queda congelado: advanceYear es identidad', () => {
    const world = makeEmpireWorld(7);
    const won = {
      ...world,
      victory: { civId: world.playerCivId, kind: 'conquista' as const, year: world.year },
    };
    expect(advanceYear(won)).toBe(won);
  });
});
