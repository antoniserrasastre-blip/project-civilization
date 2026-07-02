/**
 * Fixtures sintéticos para los tests de diseño de IMPERIOS.
 *
 * Mundo mínimo controlado (2 civs, 3 provincias en línea) para probar
 * sistemas aislados sin depender de la lotería del worldgen. Las
 * provincias son: azul-capital (trigo) — frontera libre (madera) —
 * roja-capital (piedra), mutuamente vecinas en cadena.
 */

import { seedState } from '@/lib/prng';
import type {
  Civ,
  EmpireWorld,
  Governor,
  Province,
  Terrain,
} from '@/lib/empires/types';

export function fixtureGovernor(over: Partial<Governor> = {}): Governor {
  return {
    id: 'gov-1',
    name: 'Talaia I',
    age: 30,
    diesAtAge: 70,
    skills: { economia: 50, milicia: 50, fe: 50 },
    elegido: false,
    provinceId: null,
    ...over,
  };
}

export function fixtureProvince(over: Partial<Province> = {}): Province {
  return {
    id: 'prov-0',
    name: 'Vall de Prova',
    cx: 1,
    cy: 1,
    tiles: [0, 1, 2, 3],
    neighbors: [],
    resource: 'trigo',
    ownerCivId: null,
    population: 100,
    loyalty: 70,
    cultureCivId: null,
    cultureShift: 0,
    buildings: [],
    buildQueue: null,
    governorId: null,
    ...over,
  };
}

export function fixtureCiv(over: Partial<Civ> = {}): Civ {
  return {
    id: 'azul',
    name: 'Azules',
    color: '#3b82f6',
    god: 'fe',
    isPlayer: true,
    capitalProvinceId: 'prov-0',
    stockpile: { trigo: 500, pescado: 0, madera: 500, piedra: 500 },
    faith: 100,
    faithEarned: 100,
    techs: [],
    research: null,
    governors: [],
    relations: {},
    miracleReadyAt: { bendecir: 1, revuelta: 1, alianza: 1, acelerar: 1, natalidad: 1 },
    truceUntil: {},
    ...over,
  };
}

/**
 * Mundo 4×4 de juguete: prov-0 (azul, trigo) — prov-1 (libre, madera)
 * — prov-2 (roja, piedra). Cadena de vecindad 0–1–2.
 */
export function fixtureWorld(over: Partial<EmpireWorld> = {}): EmpireWorld {
  const terrain: Terrain[] = new Array(16).fill('llanura');
  const govAzul = fixtureGovernor({ id: 'gov-1', provinceId: 'prov-0' });
  const govRojo = fixtureGovernor({ id: 'gov-2', name: 'Bruc I', provinceId: 'prov-2' });

  const provinces: Province[] = [
    fixtureProvince({
      id: 'prov-0',
      name: 'Pla Azul',
      resource: 'trigo',
      ownerCivId: 'azul',
      population: 300,
      cultureCivId: 'azul',
      cultureShift: 100,
      governorId: 'gov-1',
      neighbors: ['prov-1'],
      tiles: [0, 1, 4, 5],
      cx: 0,
      cy: 0,
    }),
    fixtureProvince({
      id: 'prov-1',
      name: 'Bosc Lliure',
      resource: 'madera',
      ownerCivId: null,
      population: 60,
      neighbors: ['prov-0', 'prov-2'],
      tiles: [2, 3, 6, 7],
      cx: 2,
      cy: 0,
    }),
    fixtureProvince({
      id: 'prov-2',
      name: 'Serra Roja',
      resource: 'piedra',
      ownerCivId: 'roja',
      population: 300,
      cultureCivId: 'roja',
      cultureShift: 100,
      governorId: 'gov-2',
      neighbors: ['prov-1'],
      tiles: [8, 9, 12, 13],
      cx: 0,
      cy: 2,
    }),
  ];

  const civs: Civ[] = [
    fixtureCiv({
      id: 'azul',
      name: 'Azules',
      isPlayer: true,
      capitalProvinceId: 'prov-0',
      governors: [govAzul],
      relations: { roja: 0 },
    }),
    fixtureCiv({
      id: 'roja',
      name: 'Rojas',
      isPlayer: false,
      god: 'conquista',
      capitalProvinceId: 'prov-2',
      governors: [govRojo],
      relations: { azul: 0 },
    }),
  ];

  return {
    version: 1,
    seed: 1,
    rng: seedState(1),
    year: 1,
    size: 4,
    terrain,
    provinces,
    civs,
    playerCivId: 'azul',
    wars: [],
    chronicle: [],
    victory: null,
    ...over,
  };
}

/** Congela recursivamente: cualquier mutación lanza en modo estricto. */
export function deepFreeze<T>(obj: T): T {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const value of Object.values(obj as object)) deepFreeze(value);
  }
  return obj;
}

/** Recorre el estado y devuelve rutas cuyos números no sean enteros. */
export function findNonIntegers(value: unknown, path = '$'): string[] {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? [] : [`${path} = ${value}`];
  }
  if (Array.isArray(value)) {
    return value.flatMap((v, i) => findNonIntegers(v, `${path}[${i}]`));
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => findNonIntegers(v, `${path}.${k}`));
  }
  return [];
}
