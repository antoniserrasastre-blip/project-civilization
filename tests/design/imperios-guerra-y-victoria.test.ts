/**
 * IMPERIOS — Guerra (declaración, conquista, cansancio → paz,
 * aniquilación) y las cuatro condiciones de victoria.
 */

import { describe, expect, it } from 'vitest';
import { declareWar } from '@/lib/empires/actions';
import { civStrength, stepGuerras } from '@/lib/empires/war';
import { stepVictoria } from '@/lib/empires/victory';
import { stepCultura } from '@/lib/empires/society';
import { BALANCE, TECHS } from '@/lib/empires/data';
import type { EmpireWorld } from '@/lib/empires/types';
import { fixtureWorld } from '../helpers/imperios-fixtures';

/** Azul aplastante (pop 3000) contra Roja débil (pop 60), fronterizos. */
function lopsidedWar(): EmpireWorld {
  const base = fixtureWorld();
  const world = {
    ...base,
    provinces: base.provinces.map((p) => {
      if (p.id === 'prov-0') return { ...p, population: 3000, neighbors: ['prov-1', 'prov-2'] };
      if (p.id === 'prov-2') return { ...p, population: 60, neighbors: ['prov-1', 'prov-0'] };
      return p;
    }),
  };
  return declareWar(world, 'azul', 'roja');
}

describe('IMPERIOS · guerra', () => {
  it('declarar guerra crea el conflicto canónico y hunde relaciones', () => {
    const world = declareWar(fixtureWorld(), 'roja', 'azul');
    expect(world.wars).toEqual([
      { a: 'azul', b: 'roja', startedYear: 1, exhaustionA: 0, exhaustionB: 0 },
    ]);
    expect(world.civs.find((c) => c.id === 'azul')!.relations.roja).toBe(-60);
    // Redeclarar es no-op.
    expect(declareWar(world, 'azul', 'roja').wars).toHaveLength(1);
  });

  it('el fuerte conquista la frontera del débil; la provincia sangra población', () => {
    const world = lopsidedWar();
    const after = stepGuerras(world);
    const taken = after.provinces.find((p) => p.id === 'prov-2')!;
    expect(taken.ownerCivId).toBe('azul');
    expect(taken.population).toBeLessThan(60);
    expect(taken.loyalty).toBe(30);
    expect(after.chronicle.some((e) => e.text.includes('toma'))).toBe(true);
  });

  it('perder la última provincia es la aniquilación: la guerra muere con la civ', () => {
    const world = lopsidedWar();
    const after = stepGuerras(world);
    expect(after.provinces.some((p) => p.ownerCivId === 'roja')).toBe(false);
    expect(after.wars).toHaveLength(0);
    expect(after.chronicle.some((e) => e.text.includes('desaparece'))).toBe(true);
  });

  it('sin frontera común la guerra solo acumula cansancio y acaba en paz', () => {
    const base = fixtureWorld();
    // Sin vecindad entre territorios: nunca hay batalla.
    const world = declareWar(
      {
        ...base,
        provinces: base.provinces.map((p) => ({ ...p, neighbors: [] })),
      },
      'azul',
      'roja',
    );
    let w = world;
    for (let i = 0; i < BALANCE.WAR_EXHAUSTION_LIMIT; i++) w = stepGuerras(w);
    expect(w.wars).toHaveLength(0);
    expect(w.chronicle.some((e) => e.text.includes('Paz'))).toBe(true);
    expect(w.civs.find((c) => c.id === 'azul')!.relations.roja).toBe(-20);
  });

  it('la fuerza militar crece con población y techs', () => {
    const world = fixtureWorld();
    const base = civStrength(world, 'azul');
    const armed = {
      ...world,
      civs: world.civs.map((c) =>
        c.id === 'azul' ? { ...c, techs: ['bronce' as const, 'hierro' as const] } : c,
      ),
    };
    expect(civStrength(armed, 'azul')).toBeGreaterThan(base);
  });
});

describe('IMPERIOS · victoria', () => {
  it('apoteosis: fe total generada alcanza el umbral', () => {
    const world = fixtureWorld();
    const pious = {
      ...world,
      civs: world.civs.map((c) =>
        c.id === 'roja' ? { ...c, faithEarned: BALANCE.VICTORY_FAITH } : c,
      ),
    };
    const after = stepVictoria(pious);
    expect(after.victory).toEqual({ civId: 'roja', kind: 'apoteosis', year: 1 });
  });

  it('conquista: poseer el 60% de las provincias del mundo', () => {
    const world = fixtureWorld();
    const dominant = {
      ...world,
      provinces: world.provinces.map((p) => ({ ...p, ownerCivId: 'azul' })),
    };
    const after = stepVictoria(dominant);
    expect(after.victory).toEqual({ civId: 'azul', kind: 'conquista', year: 1 });
  });

  it('cultural: el 80% de la población mundial vive en tu cultura', () => {
    const world = fixtureWorld();
    const seductive = {
      ...world,
      provinces: world.provinces.map((p) => ({ ...p, cultureCivId: 'azul' })),
    };
    const after = stepVictoria(seductive);
    expect(after.victory).toEqual({ civId: 'azul', kind: 'cultural', year: 1 });
  });

  it('científica: todas las techs del árbol', () => {
    const world = fixtureWorld();
    const wise = {
      ...world,
      civs: world.civs.map((c) =>
        c.id === 'roja' ? { ...c, techs: TECHS.map((t) => t.id) } : c,
      ),
    };
    const after = stepVictoria(wise);
    expect(after.victory).toEqual({ civId: 'roja', kind: 'cientifica', year: 1 });
  });

  it('sin condición cumplida no hay victoria; la primera fijada no se pisa', () => {
    const world = fixtureWorld();
    expect(stepVictoria(world).victory).toBeNull();

    const won = {
      ...world,
      victory: { civId: 'azul', kind: 'conquista' as const, year: 1 },
      civs: world.civs.map((c) => ({ ...c, faithEarned: BALANCE.VICTORY_FAITH })),
    };
    expect(stepVictoria(won).victory).toEqual(won.victory);
  });
});

describe('IMPERIOS · cultura y lealtad', () => {
  it('una provincia conquistada se asimila con los años y puede independizarse antes', () => {
    const base = fixtureWorld();
    // prov-2 ahora es de azul pero con cultura roja y lealtad tocada.
    const conquered = {
      ...base,
      provinces: base.provinces.map((p) =>
        p.id === 'prov-2'
          ? { ...p, ownerCivId: 'azul', cultureCivId: 'roja', cultureShift: 0, loyalty: 30 }
          : p,
      ),
    };

    // Asimilación completa con el tiempo.
    let w = conquered;
    for (let i = 0; i < 30; i++) w = stepCultura(w);
    const assimilated = w.provinces.find((p) => p.id === 'prov-2')!;
    expect(assimilated.cultureCivId).toBe('azul');
    expect(assimilated.ownerCivId).toBe('azul');

    // Con lealtad 0 la provincia se alza y queda libre.
    const rebellious = {
      ...conquered,
      provinces: conquered.provinces.map((p) =>
        p.id === 'prov-2' ? { ...p, loyalty: 1, cultureShift: 0 } : p,
      ),
    };
    const risen = stepCultura(rebellious);
    expect(risen.provinces.find((p) => p.id === 'prov-2')!.ownerCivId).toBeNull();
    expect(risen.chronicle.some((e) => e.text.includes('se alza'))).toBe(true);
  });
});
