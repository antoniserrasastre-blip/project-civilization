/**
 * IMPERIOS — Utilidades puras compartidas por el motor.
 *
 * Aritmética entera (§A4: sin floats en estado), factoría de
 * gobernadores y helpers de crónica/stockpile. Todo devuelve valores
 * nuevos; nada muta argumentos.
 */

import type { PRNGState } from '../prng';
import { nextInt } from '../prng';
import { BALANCE, GOVERNOR_NAMES } from './data';
import type {
  ChronicleEntry,
  Civ,
  EmpireWorld,
  Governor,
  Province,
  Stockpile,
} from './types';

// ─── Aritmética entera ───────────────────────────────────────────────────────

/** Porcentaje entero: pct(150, 40) = 60. Trunca hacia cero. */
export function pct(value: number, percent: number): number {
  return Math.trunc((value * percent) / 100);
}

/** Raíz cuadrada entera (piso). */
export function isqrt(n: number): number {
  if (n <= 0) return 0;
  return Math.floor(Math.sqrt(n));
}

export function clamp(n: number, min: number, max: number): number {
  return n < min ? min : n > max ? max : n;
}

// ─── Stockpile ───────────────────────────────────────────────────────────────

export function emptyStockpile(): Stockpile {
  return { trigo: 0, pescado: 0, madera: 0, piedra: 0 };
}

export function addToStockpile(s: Stockpile, k: keyof Stockpile, amount: number): Stockpile {
  return { ...s, [k]: s[k] + amount };
}

// ─── Gobernadores ────────────────────────────────────────────────────────────

/**
 * Crea un gobernador nuevo consumiendo PRNG. El año de muerte se decide
 * al nacer (55–75) para que el envejecimiento sea puro y serializable.
 */
export function makeGovernor(
  rng: PRNGState,
  idNum: number,
): { governor: Governor; rng: PRNGState } {
  let r = rng;
  const name = (() => {
    const { value, next } = nextInt(r, 0, GOVERNOR_NAMES.length);
    r = next;
    return GOVERNOR_NAMES[value];
  })();
  const roll = (min: number, max: number): number => {
    const { value, next } = nextInt(r, min, max + 1);
    r = next;
    return value;
  };
  const age = roll(20, 40);
  const governor: Governor = {
    id: `gov-${idNum}`,
    name: `${name} ${toRoman((idNum % 30) + 1)}`,
    age,
    diesAtAge: roll(55, 75),
    skills: { economia: roll(30, 80), milicia: roll(30, 80), fe: roll(30, 80) },
    elegido: false,
    provinceId: null,
  };
  return { governor, rng: r };
}

function toRoman(n: number): string {
  const table: [number, string][] = [
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let rest = n;
  let out = '';
  for (const [v, sym] of table) {
    while (rest >= v) {
      out += sym;
      rest -= v;
    }
  }
  return out;
}

/** Siguiente id numérico de gobernador libre en el mundo. */
export function nextGovernorNum(world: EmpireWorld): number {
  let max = 0;
  for (const civ of world.civs) {
    for (const g of civ.governors) {
      const n = Number(g.id.slice('gov-'.length));
      if (n > max) max = n;
    }
  }
  return max + 1;
}

// ─── Crónica ─────────────────────────────────────────────────────────────────

/** Añade una entrada a la crónica respetando el tope. Devuelve array nuevo. */
export function pushChronicle(
  chronicle: ChronicleEntry[],
  entry: ChronicleEntry,
): ChronicleEntry[] {
  const out = [...chronicle, entry];
  return out.length > BALANCE.CHRONICLE_CAP
    ? out.slice(out.length - BALANCE.CHRONICLE_CAP)
    : out;
}

// ─── Consultas de mundo ──────────────────────────────────────────────────────

export function provinceById(world: EmpireWorld, id: string): Province {
  const p = world.provinces.find((x) => x.id === id);
  if (!p) throw new Error(`provincia desconocida: ${id}`);
  return p;
}

export function civById(world: EmpireWorld, id: string): Civ {
  const c = world.civs.find((x) => x.id === id);
  if (!c) throw new Error(`civ desconocida: ${id}`);
  return c;
}

export function provincesOf(world: EmpireWorld, civId: string): Province[] {
  return world.provinces.filter((p) => p.ownerCivId === civId);
}

export function totalPopulation(world: EmpireWorld, civId: string): number {
  return provincesOf(world, civId).reduce((acc, p) => acc + p.population, 0);
}

/** Una civ está viva si conserva al menos una provincia. */
export function civAlive(world: EmpireWorld, civId: string): boolean {
  return world.provinces.some((p) => p.ownerCivId === civId);
}

/** ¿Hay guerra activa entre a y b? */
export function atWar(world: EmpireWorld, a: string, b: string): boolean {
  const [x, y] = a < b ? [a, b] : [b, a];
  return world.wars.some((w) => w.a === x && w.b === y);
}

/** Reemplaza una provincia por id. Devuelve array nuevo. */
export function replaceProvince(provinces: Province[], updated: Province): Province[] {
  return provinces.map((p) => (p.id === updated.id ? updated : p));
}

/** Reemplaza una civ por id. Devuelve array nuevo. */
export function replaceCiv(civs: Civ[], updated: Civ): Civ[] {
  return civs.map((c) => (c.id === updated.id ? updated : c));
}
