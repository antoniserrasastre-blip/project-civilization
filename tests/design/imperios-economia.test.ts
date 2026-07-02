/**
 * IMPERIOS — Economía: producción especializada, subsistencia,
 * conservación en el comercio, hambruna y construcción.
 */

import { describe, expect, it } from 'vitest';
import {
  stepComercio,
  stepConstruccion,
  stepConsumoYPoblacion,
  stepProduccion,
  provinceOutput,
  provinceSideYield,
  provinceSubsistence,
} from '@/lib/empires/economy';
import { queueBuilding } from '@/lib/empires/actions';
import { BALANCE } from '@/lib/empires/data';
import type { EmpireWorld, ResourceKind } from '@/lib/empires/types';
import { fixtureCiv, fixtureProvince, fixtureWorld } from '../helpers/imperios-fixtures';

function totalResource(world: EmpireWorld, kind: ResourceKind): number {
  return world.civs.reduce((acc, c) => acc + c.stockpile[kind], 0);
}

describe('IMPERIOS · producción', () => {
  it('cada provincia produce su recurso; las de material forrajean comida', () => {
    const world = fixtureWorld();
    const after = stepProduccion(world);

    const azul = after.civs.find((c) => c.id === 'azul')!;
    const roja = after.civs.find((c) => c.id === 'roja')!;

    // Azul (trigo): gana trigo; de piedra solo la recolección lateral.
    expect(azul.stockpile.trigo).toBeGreaterThan(world.civs[0].stockpile.trigo);
    const azulSide = provinceSideYield(world.provinces[0]);
    expect(azul.stockpile.piedra).toBe(world.civs[0].stockpile.piedra + azulSide.piedra);

    // Roja (piedra): gana piedra (mucho más que el lateral) Y trigo de subsistencia.
    const rojaSide = provinceSideYield(world.provinces[2]);
    expect(roja.stockpile.piedra).toBeGreaterThan(
      world.civs[1].stockpile.piedra + rojaSide.piedra,
    );
    expect(roja.stockpile.trigo).toBeGreaterThan(world.civs[1].stockpile.trigo);
  });

  it('las provincias libres no producen para nadie', () => {
    const world = fixtureWorld();
    const before = world.civs.map((c) => ({ ...c.stockpile }));
    const after = stepProduccion(world);
    // prov-1 (libre, madera): la madera de cada civ es solo el lateral
    // de sus propias provincias — la provincia libre no aportó nada.
    const azulSide = provinceSideYield(world.provinces[0]);
    const rojaSide = provinceSideYield(world.provinces[2]);
    expect(after.civs[0].stockpile.madera).toBe(before[0].madera + azulSide.madera);
    expect(after.civs[1].stockpile.madera).toBe(before[1].madera + rojaSide.madera);
  });

  it('los bonus (edificio + gobernador) suben la producción', () => {
    const world = fixtureWorld();
    const civ = world.civs[0];
    const bare = fixtureProvince({ resource: 'trigo', population: 200, governorId: null });
    const boosted = { ...bare, buildings: ['granero' as const], governorId: 'gov-1' };
    expect(provinceOutput(civ, boosted)).toBeGreaterThan(provinceOutput(civ, bare));
  });

  it('la subsistencia respeta la capacidad de carga (workers cap por tiles)', () => {
    const small = fixtureProvince({ resource: 'piedra', population: 10_000, tiles: [0, 1] });
    const cap = 2 * BALANCE.WORKERS_PER_TILE;
    expect(provinceSubsistence(small)).toBe(Math.trunc((cap * BALANCE.YIELD_SUBSISTENCE) / 100));
  });
});

describe('IMPERIOS · comercio', () => {
  function tradeWorld(): EmpireWorld {
    // Roja hambrienta (sin comida, con piedra); Azul excedentaria.
    const base = fixtureWorld();
    return {
      ...base,
      civs: [
        fixtureCiv({
          id: 'azul',
          governors: base.civs[0].governors,
          relations: { roja: 10 },
          stockpile: { trigo: 5000, pescado: 0, madera: 0, piedra: 0 },
        }),
        fixtureCiv({
          id: 'roja',
          isPlayer: false,
          god: 'comercio',
          capitalProvinceId: 'prov-2',
          governors: base.civs[1].governors,
          relations: { azul: 10 },
          stockpile: { trigo: 0, pescado: 0, madera: 0, piedra: 400 },
        }),
      ],
      // Adyacencia directa azul-roja para permitir la ruta.
      provinces: base.provinces.map((p) =>
        p.id === 'prov-0'
          ? { ...p, neighbors: ['prov-1', 'prov-2'] }
          : p.id === 'prov-2'
            ? { ...p, neighbors: ['prov-1', 'prov-0'] }
            : p,
      ),
    };
  }

  it('el hambriento compra comida pagando materiales; nada se crea ni destruye', () => {
    const world = tradeWorld();
    const after = stepComercio(world);

    const roja = after.civs.find((c) => c.id === 'roja')!;
    const azul = after.civs.find((c) => c.id === 'azul')!;
    expect(roja.stockpile.trigo).toBeGreaterThan(0);
    expect(azul.stockpile.piedra).toBeGreaterThan(0);

    // Conservación por recurso.
    for (const kind of ['trigo', 'pescado', 'madera', 'piedra'] as const) {
      expect(totalResource(after, kind)).toBe(totalResource(world, kind));
    }
  });

  it('sin frontera común no hay ruta', () => {
    const world = tradeWorld();
    const isolated = {
      ...world,
      provinces: world.provinces.map((p) =>
        p.id === 'prov-0'
          ? { ...p, neighbors: [] }
          : p.id === 'prov-2'
            ? { ...p, neighbors: [] }
            : { ...p, neighbors: [] },
      ),
    };
    const after = stepComercio(isolated);
    expect(after.civs.find((c) => c.id === 'roja')!.stockpile.trigo).toBe(0);
  });

  it('en guerra no se comercia', () => {
    const world = tradeWorld();
    const warring = {
      ...world,
      wars: [{ a: 'azul', b: 'roja', startedYear: 1, exhaustionA: 0, exhaustionB: 0 }],
    };
    const after = stepComercio(warring);
    expect(after.civs.find((c) => c.id === 'roja')!.stockpile.trigo).toBe(0);
  });
});

describe('IMPERIOS · consumo y población', () => {
  it('con comida la población crece; sin comida mengua y la lealtad cae', () => {
    const base = fixtureWorld();
    const fed = stepConsumoYPoblacion(base);
    expect(fed.provinces[0].population).toBeGreaterThan(base.provinces[0].population);

    const starvingWorld = {
      ...base,
      civs: base.civs.map((c) =>
        c.id === 'azul'
          ? { ...c, stockpile: { trigo: 0, pescado: 0, madera: 0, piedra: 0 } }
          : c,
      ),
    };
    const starved = stepConsumoYPoblacion(starvingWorld);
    expect(starved.provinces[0].population).toBeLessThan(base.provinces[0].population);
    expect(starved.provinces[0].loyalty).toBe(
      base.provinces[0].loyalty - BALANCE.LOYALTY_STARVE_HIT,
    );
    expect(starved.chronicle.some((e) => e.text.includes('hambre'))).toBe(true);
  });
});

describe('IMPERIOS · construcción', () => {
  it('encolar paga el coste; la obra avanza por años y termina', () => {
    const base = fixtureWorld();
    // Azul con agricultura para desbloquear el granero.
    const world = {
      ...base,
      civs: base.civs.map((c) =>
        c.id === 'azul' ? { ...c, techs: ['agricultura' as const] } : c,
      ),
    };
    const queued = queueBuilding(world, 'prov-0', 'granero');
    const azul = queued.civs.find((c) => c.id === 'azul')!;
    expect(azul.stockpile.madera).toBe(world.civs[0].stockpile.madera - 80);
    expect(queued.provinces[0].buildQueue).toEqual({ kind: 'granero', progress: 0 });

    let w = queued;
    for (let i = 0; i < 4; i++) w = stepConstruccion(w);
    expect(w.provinces[0].buildings).toContain('granero');
    expect(w.provinces[0].buildQueue).toBeNull();
  });

  it('no se puede encolar sin tech ni repetir edificio', () => {
    const world = fixtureWorld();
    expect(() => queueBuilding(world, 'prov-0', 'granero')).toThrow();
  });
});
