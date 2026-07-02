/**
 * IMPERIOS — Tipos del motor multi-civilización.
 *
 * Capa estratégica sobre el mundo de GODGAME: varias tribus, cada una
 * con su dios (el jugador es uno más), compitiendo en un continente
 * dividido en provincias especializadas (visión EU4/Patrician sobre
 * lienzo WorldBox).
 *
 * §A4 aplica entero: estado inmutable, sin floats almacenados (todos
 * los números del estado son enteros), PRNG seedable serializado
 * dentro del propio estado, round-trip JSON sin pérdida.
 */

import type { PRNGState } from '../prng';

// ─── Terreno y recursos ──────────────────────────────────────────────────────

export type Terrain = 'agua' | 'llanura' | 'bosque' | 'montana' | 'costa';

export type ResourceKind = 'trigo' | 'pescado' | 'madera' | 'piedra';

/** Recursos que alimentan población (el resto son materiales). */
export const FOOD_RESOURCES: readonly ResourceKind[] = ['trigo', 'pescado'];

export type Stockpile = Record<ResourceKind, number>;

// ─── Edificios ───────────────────────────────────────────────────────────────

export type BuildingKind =
  | 'granero'
  | 'aserradero'
  | 'cantera'
  | 'puerto'
  | 'mercado'
  | 'barraca'
  | 'templo'
  | 'atalaya';

export interface BuildQueue {
  kind: BuildingKind;
  /** 0..100, avanza por año. El coste se paga al encolar. */
  progress: number;
}

// ─── Tecnología ──────────────────────────────────────────────────────────────

export type EraId = 'piedra' | 'bronce' | 'hierro' | 'clasica';

export type EmpireTechId =
  // Era de Piedra
  | 'agricultura'
  | 'pesca_organizada'
  | 'talla_piedra'
  | 'carpinteria'
  // Era de Bronce
  | 'alfareria'
  | 'escritura'
  | 'bronce'
  | 'moneda'
  // Era de Hierro
  | 'hierro'
  | 'calzadas'
  | 'acueducto'
  | 'filosofia'
  // Era Clásica
  | 'imperio'
  | 'templo_mayor'
  | 'logistica'
  | 'astronomia';

export interface Research {
  techId: EmpireTechId;
  /** Puntos acumulados; completa al alcanzar el coste de la tech. */
  progress: number;
}

// ─── Gobernadores ────────────────────────────────────────────────────────────

export interface Governor {
  id: string;
  name: string;
  age: number;
  /** Año de muerte, decidido al nacer (PRNG). Determinista y serializable. */
  diesAtAge: number;
  /** Habilidades 0..100 (enteros). */
  skills: { economia: number; milicia: number; fe: number };
  /** Linaje Elegido: bendecido por su dios en algún momento. */
  elegido: boolean;
  /** Provincia asignada, o null si está en la corte. */
  provinceId: string | null;
}

// ─── Provincias ──────────────────────────────────────────────────────────────

export interface Province {
  id: string;
  name: string;
  /** Centro (tile) para render y distancias. */
  cx: number;
  cy: number;
  /** Índices de tiles (y * size + x) que componen la provincia. */
  tiles: number[];
  /** Provincias adyacentes (comparten arista). */
  neighbors: string[];
  /** Especialización productiva, derivada del terreno dominante. */
  resource: ResourceKind;
  /** Dueño actual, o null (tierra libre, colonizable). */
  ownerCivId: string | null;
  population: number;
  /** 0..100. A 0, la provincia se independiza. */
  loyalty: number;
  /** Cultura dominante (civId) o null (sin asimilar). */
  cultureCivId: string | null;
  /** 0..100: progreso de asimilación hacia la cultura del dueño. */
  cultureShift: number;
  buildings: BuildingKind[];
  buildQueue: BuildQueue | null;
  governorId: string | null;
}

// ─── Civilizaciones y dioses ─────────────────────────────────────────────────

export type GodStrategy = 'conquista' | 'comercio' | 'sabiduria' | 'fe';

export type MiracleId =
  | 'bendecir'
  | 'revuelta'
  | 'alianza'
  | 'acelerar'
  | 'natalidad';

export interface Civ {
  id: string;
  name: string;
  /** Color CSS para el mapa. Dato de estado (identidad), no de render. */
  color: string;
  god: GodStrategy;
  isPlayer: boolean;
  capitalProvinceId: string;
  stockpile: Stockpile;
  /** Fe disponible (moneda de milagros). */
  faith: number;
  /** Fe total generada en la partida (victoria Apoteosis). */
  faithEarned: number;
  techs: EmpireTechId[];
  research: Research | null;
  governors: Governor[];
  /** Relación diplomática -100..100 con cada otra civ. */
  relations: Record<string, number>;
  /** Año en que cada milagro vuelve a estar disponible. */
  miracleReadyAt: Record<MiracleId, number>;
  /** Tregua: año hasta el que no se puede redeclarar guerra a cada civ. */
  truceUntil: Record<string, number>;
}

// ─── Guerra ──────────────────────────────────────────────────────────────────

export interface War {
  /** Ids de civ, orden canónico (a < b) para determinismo. */
  a: string;
  b: string;
  startedYear: number;
  /** Cansancio de guerra por bando; a >= umbral fuerza la paz. */
  exhaustionA: number;
  exhaustionB: number;
}

// ─── Crónica y victoria ──────────────────────────────────────────────────────

export interface ChronicleEntry {
  year: number;
  text: string;
  civId: string | null;
}

export type VictoryKind = 'apoteosis' | 'conquista' | 'cultural' | 'cientifica';

export interface Victory {
  civId: string;
  kind: VictoryKind;
  year: number;
}

// ─── Estado raíz ─────────────────────────────────────────────────────────────

export interface EmpireWorld {
  version: 1;
  seed: number;
  rng: PRNGState;
  year: number;
  /** Lado del mapa cuadrado. */
  size: number;
  /** size*size celdas, row-major. */
  terrain: Terrain[];
  provinces: Province[];
  civs: Civ[];
  playerCivId: string;
  wars: War[];
  chronicle: ChronicleEntry[];
  victory: Victory | null;
}
