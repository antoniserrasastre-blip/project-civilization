/**
 * IMPERIOS — Tecnología (prerrequisitos de era, progreso, efectos) y
 * milagros (coste, cooldown, efectos concretos).
 */

import { describe, expect, it } from 'vitest';
import {
  availableTechs,
  canCastMiracle,
  castMiracle,
  setResearch,
} from '@/lib/empires/actions';
import { stepInvestigacion, researchPoints } from '@/lib/empires/economy';
import { MIRACLE_BY_ID, TECH_BY_ID } from '@/lib/empires/data';
import { fixtureCiv, fixtureWorld } from '../helpers/imperios-fixtures';

describe('IMPERIOS · tecnología', () => {
  it('la era de bronce exige 3 techs de piedra', () => {
    const fresh = fixtureCiv();
    expect(availableTechs(fresh)).not.toContain('bronce');

    const veteran = fixtureCiv({
      techs: ['agricultura', 'talla_piedra', 'carpinteria'],
    });
    expect(availableTechs(veteran)).toContain('bronce');
    expect(availableTechs(veteran)).not.toContain('hierro');
  });

  it('setResearch valida disponibilidad; cambiar de tech pierde el progreso', () => {
    const world = fixtureWorld();
    expect(() => setResearch(world, 'azul', 'hierro')).toThrow();

    const started = setResearch(world, 'azul', 'agricultura');
    const mid = {
      ...started,
      civs: started.civs.map((c) =>
        c.id === 'azul' ? { ...c, research: { techId: 'agricultura' as const, progress: 40 } } : c,
      ),
    };
    const switched = setResearch(mid, 'azul', 'carpinteria');
    expect(switched.civs.find((c) => c.id === 'azul')!.research).toEqual({
      techId: 'carpinteria',
      progress: 0,
    });
  });

  it('la investigación acumula puntos y completa la tech', () => {
    let world = setResearch(fixtureWorld(), 'azul', 'agricultura');
    const points = researchPoints(world, world.civs[0]);
    expect(points).toBeGreaterThan(0);

    const yearsNeeded = Math.ceil(TECH_BY_ID.agricultura.cost / points);
    for (let i = 0; i < yearsNeeded; i++) world = stepInvestigacion(world);

    const azul = world.civs.find((c) => c.id === 'azul')!;
    expect(azul.techs).toContain('agricultura');
    expect(azul.research).toBeNull();
    expect(world.chronicle.some((e) => e.text.includes('Agricultura'))).toBe(true);
  });

  it('escritura acelera la investigación', () => {
    const world = fixtureWorld();
    const plain = researchPoints(world, world.civs[0]);
    const literate = researchPoints(world, {
      ...world.civs[0],
      techs: ['escritura'],
    });
    expect(literate).toBeGreaterThan(plain);
  });
});

describe('IMPERIOS · milagros', () => {
  it('bendecir: paga fe, sube skills, marca Elegido y arranca cooldown', () => {
    const world = fixtureWorld();
    const after = castMiracle(world, 'azul', 'bendecir', { governorId: 'gov-1' });
    const azul = after.civs.find((c) => c.id === 'azul')!;
    const g = azul.governors[0];

    expect(azul.faith).toBe(world.civs[0].faith - MIRACLE_BY_ID.bendecir.cost);
    expect(g.elegido).toBe(true);
    expect(g.skills.economia).toBe(65);
    expect(azul.miracleReadyAt.bendecir).toBe(world.year + MIRACLE_BY_ID.bendecir.cooldownYears);

    // Cooldown activo: no se puede repetir este año.
    expect(canCastMiracle(after, 'azul', 'bendecir')).toBe(false);
    expect(() => castMiracle(after, 'azul', 'bendecir', { governorId: 'gov-1' })).toThrow();
  });

  it('sin fe suficiente el milagro no sale', () => {
    const world = fixtureWorld();
    const poor = {
      ...world,
      civs: world.civs.map((c) => (c.id === 'azul' ? { ...c, faith: 5 } : c)),
    };
    expect(canCastMiracle(poor, 'azul', 'natalidad')).toBe(false);
  });

  it('revuelta hunde la lealtad ajena; natalidad fecunda la propia', () => {
    const world = fixtureWorld();

    const rebelled = castMiracle(world, 'azul', 'revuelta', { provinceId: 'prov-2' });
    expect(rebelled.provinces.find((p) => p.id === 'prov-2')!.loyalty).toBe(40);
    // Contra provincia propia, lanza.
    expect(() => castMiracle(world, 'azul', 'revuelta', { provinceId: 'prov-0' })).toThrow();

    const fertile = castMiracle(world, 'azul', 'natalidad', { provinceId: 'prov-0' });
    expect(fertile.provinces.find((p) => p.id === 'prov-0')!.population).toBeGreaterThan(300);
  });

  it('alianza firma la paz y sube la relación en ambos sentidos', () => {
    const world = fixtureWorld();
    const atWarWorld = {
      ...world,
      wars: [{ a: 'azul', b: 'roja', startedYear: 1, exhaustionA: 2, exhaustionB: 2 }],
    };
    const after = castMiracle(atWarWorld, 'azul', 'alianza', { civId: 'roja' });
    expect(after.wars).toHaveLength(0);
    // Paz deja -20; la concordia suma +40 → +20.
    expect(after.civs.find((c) => c.id === 'azul')!.relations.roja).toBe(20);
    expect(after.civs.find((c) => c.id === 'roja')!.relations.azul).toBe(20);
  });

  it('acelerar empuja la investigación en curso', () => {
    const world = setResearch(fixtureWorld(), 'azul', 'agricultura');
    const after = castMiracle(world, 'azul', 'acelerar');
    expect(after.civs.find((c) => c.id === 'azul')!.research!.progress).toBe(50);
    // Sin investigación en curso, lanza.
    expect(() => castMiracle(fixtureWorld(), 'azul', 'acelerar')).toThrow();
  });
});
