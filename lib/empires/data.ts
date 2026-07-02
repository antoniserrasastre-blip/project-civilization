/**
 * IMPERIOS — Datos de juego: techs, edificios, milagros, civs, balance.
 *
 * Todo el balance vive aquí como dato declarativo (enteros y
 * porcentajes enteros). Los sistemas leen estas tablas; no hay números
 * mágicos repartidos por el motor.
 */

import type {
  BuildingKind,
  Civ,
  EmpireTechId,
  EraId,
  GodStrategy,
  MiracleId,
  ResourceKind,
} from './types';

// ─── Balance global ──────────────────────────────────────────────────────────

export const BALANCE = {
  /** Lado del mapa. */
  MAP_SIZE: 48,
  /** Provincias objetivo en la generación. */
  PROVINCE_COUNT: 26,
  /** Civilizaciones (1 jugador + resto dioses IA). */
  CIV_COUNT: 6,
  /** Población inicial de la capital. */
  START_POPULATION: 300,
  /** Población inicial de provincias libres. */
  FREE_PROVINCE_POPULATION: 60,

  /** Rendimiento per cápita en centésimas (comida). */
  YIELD_FOOD: 130,
  /** Rendimiento per cápita en centésimas (materiales). */
  YIELD_MATERIAL: 55,
  /**
   * Forrajeo de subsistencia (centésimas de comida per cápita) en
   * provincias de material: nadie muere de hambre por especializarse,
   * pero el excedente real solo sale de provincias alimentarias.
   */
  YIELD_SUBSISTENCE: 105,
  /**
   * Recolección lateral (centésimas per cápita) de madera y piedra en
   * TODA provincia poseída: sin esto, una civ sin bosques jamás
   * podría colonizar ni construir. La especialización sigue mandando
   * (55 vs 10/8 + bonus).
   */
  YIELD_SIDE_WOOD: 10,
  YIELD_SIDE_STONE: 8,
  /** Trabajadores máximos que absorbe una provincia por tile. */
  WORKERS_PER_TILE: 40,

  /** Cada poblador come 1 unidad de comida al año. */
  FOOD_PER_CAPITA: 1,
  /** % de crecimiento anual con comida de sobra. */
  GROWTH_FED_PCT: 3,
  /** % de pérdida anual bajo hambruna. */
  GROWTH_STARVING_PCT: -8,
  /** % de la comida almacenada que se pudre cada año (sin alfarería). */
  SPOILAGE_PCT: 20,
  /** % con alfarería. */
  SPOILAGE_ALFARERIA_PCT: 10,

  /** Avance base de construcción por año (0..100). */
  BUILD_SPEED: 25,

  /** Lealtad de equilibrio hacia la que deriva toda provincia. */
  LOYALTY_DRIFT_TARGET: 70,
  LOYALTY_DRIFT_STEP: 3,
  /** Golpe de lealtad por hambruna. */
  LOYALTY_STARVE_HIT: 10,
  /** Penalización anual por cultura ajena. */
  LOYALTY_FOREIGN_CULTURE: 4,
  /** Asimilación cultural por año bajo un dueño estable. */
  CULTURE_SHIFT_STEP: 4,

  /**
   * Coste base (madera) de colonizar. El coste real escala con las
   * provincias ya poseídas (freno anti-bola-de-nieve): base × poseídas.
   */
  COLONIZE_COST_WOOD: 100,

  /** 1 soldado por cada N pobladores. */
  POP_PER_SOLDIER: 3,
  /** Cansancio de guerra que fuerza la paz. */
  WAR_EXHAUSTION_LIMIT: 6,
  /** % de población que pierde una provincia conquistada. */
  CONQUEST_POP_LOSS_PCT: 30,
  /** Años de tregua obligatoria tras firmar la paz. */
  TRUCE_YEARS: 12,
  /** Defensa extra de una capital: aniquilar a un dios cuesta caro. */
  CAPITAL_DEFENSE: 100,

  /** Umbral de fe total generada para la Apoteosis. */
  VICTORY_FAITH: 8000,
  /** % de provincias del mundo para victoria por conquista. */
  VICTORY_CONQUEST_PCT: 70,
  /** % de población mundial con tu cultura para victoria cultural. */
  VICTORY_CULTURE_PCT: 80,

  /** Máximo de entradas retenidas en la crónica. */
  CHRONICLE_CAP: 200,
} as const;

// ─── Tecnologías ─────────────────────────────────────────────────────────────

export const ERA_ORDER: readonly EraId[] = ['piedra', 'bronce', 'hierro', 'clasica'];

export interface TechDef {
  id: EmpireTechId;
  name: string;
  era: EraId;
  /** Puntos de investigación necesarios. */
  cost: number;
  /** Bonus % de producción a un recurso. */
  yieldBonus?: { resource: ResourceKind; pct: number };
  /** Edificio que desbloquea. */
  unlocks?: BuildingKind;
  /** Bonus % militar. */
  militaryPct?: number;
  /** Bonus % a la velocidad de investigación. */
  researchPct?: number;
  /** Bonus plano de fe anual. */
  faithFlat?: number;
  /** Bonus de crecimiento poblacional (% extra). */
  growthPct?: number;
}

// Costes por era calibrados con scripts/tune-imperios.ts: la partida
// debe decidirse hacia el año 120-200, no el 40.
export const TECHS: readonly TechDef[] = [
  // Piedra
  { id: 'agricultura', name: 'Agricultura', era: 'piedra', cost: 100, yieldBonus: { resource: 'trigo', pct: 50 }, unlocks: 'granero' },
  { id: 'pesca_organizada', name: 'Pesca organizada', era: 'piedra', cost: 100, yieldBonus: { resource: 'pescado', pct: 50 }, unlocks: 'puerto' },
  { id: 'talla_piedra', name: 'Talla de piedra', era: 'piedra', cost: 100, yieldBonus: { resource: 'piedra', pct: 50 }, unlocks: 'cantera' },
  { id: 'carpinteria', name: 'Carpintería', era: 'piedra', cost: 100, yieldBonus: { resource: 'madera', pct: 50 }, unlocks: 'aserradero' },
  // Bronce
  { id: 'alfareria', name: 'Alfarería', era: 'bronce', cost: 250 },
  { id: 'escritura', name: 'Escritura', era: 'bronce', cost: 250, researchPct: 50 },
  { id: 'bronce', name: 'Bronce', era: 'bronce', cost: 250, militaryPct: 20, unlocks: 'barraca' },
  { id: 'moneda', name: 'Moneda', era: 'bronce', cost: 250, unlocks: 'mercado' },
  // Hierro
  { id: 'hierro', name: 'Hierro', era: 'hierro', cost: 600, militaryPct: 40 },
  { id: 'calzadas', name: 'Calzadas', era: 'hierro', cost: 600, unlocks: 'atalaya' },
  { id: 'acueducto', name: 'Acueducto', era: 'hierro', cost: 600, growthPct: 2 },
  { id: 'filosofia', name: 'Filosofía', era: 'hierro', cost: 600, researchPct: 50, faithFlat: 3 },
  // Clásica
  { id: 'imperio', name: 'Imperio', era: 'clasica', cost: 1100 },
  { id: 'templo_mayor', name: 'Templo Mayor', era: 'clasica', cost: 1100, faithFlat: 8, unlocks: 'templo' },
  { id: 'logistica', name: 'Logística', era: 'clasica', cost: 1100, militaryPct: 60 },
  { id: 'astronomia', name: 'Astronomía', era: 'clasica', cost: 1100, researchPct: 100 },
] as const;

export const TECH_BY_ID: Record<EmpireTechId, TechDef> = Object.fromEntries(
  TECHS.map((t) => [t.id, t]),
) as Record<EmpireTechId, TechDef>;

/** Techs de la era previa necesarias para investigar la siguiente. */
export const ERA_PREREQ_COUNT = 3;

// ─── Edificios ───────────────────────────────────────────────────────────────

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  cost: { madera: number; piedra: number };
  /** Bonus % de producción al recurso indicado. */
  yieldBonus?: { resource: ResourceKind; pct: number };
  /** Defensa plana en batalla. */
  defense?: number;
  /** Fe anual. */
  faithFlat?: number;
  /** Requiere tech para construirse. */
  requiresTech: EmpireTechId | null;
}

export const BUILDINGS: readonly BuildingDef[] = [
  { kind: 'granero', name: 'Granero', cost: { madera: 80, piedra: 0 }, yieldBonus: { resource: 'trigo', pct: 40 }, requiresTech: 'agricultura' },
  { kind: 'puerto', name: 'Puerto', cost: { madera: 120, piedra: 40 }, yieldBonus: { resource: 'pescado', pct: 40 }, requiresTech: 'pesca_organizada' },
  { kind: 'cantera', name: 'Cantera', cost: { madera: 60, piedra: 40 }, yieldBonus: { resource: 'piedra', pct: 40 }, requiresTech: 'talla_piedra' },
  { kind: 'aserradero', name: 'Aserradero', cost: { madera: 40, piedra: 60 }, yieldBonus: { resource: 'madera', pct: 40 }, requiresTech: 'carpinteria' },
  { kind: 'mercado', name: 'Mercado', cost: { madera: 100, piedra: 100 }, requiresTech: 'moneda' },
  { kind: 'barraca', name: 'Barraca', cost: { madera: 100, piedra: 160 }, defense: 30, requiresTech: 'bronce' },
  { kind: 'atalaya', name: 'Atalaya', cost: { madera: 40, piedra: 120 }, defense: 50, requiresTech: 'calzadas' },
  { kind: 'templo', name: 'Templo', cost: { madera: 120, piedra: 260 }, faithFlat: 6, requiresTech: 'templo_mayor' },
] as const;

export const BUILDING_BY_KIND: Record<BuildingKind, BuildingDef> = Object.fromEntries(
  BUILDINGS.map((b) => [b.kind, b]),
) as Record<BuildingKind, BuildingDef>;

// ─── Milagros ────────────────────────────────────────────────────────────────

export interface MiracleDef {
  id: MiracleId;
  name: string;
  cost: number;
  cooldownYears: number;
  target: 'governor' | 'enemyProvince' | 'civ' | 'none' | 'ownProvince';
  description: string;
}

export const MIRACLES: readonly MiracleDef[] = [
  { id: 'bendecir', name: 'Bendecir gobernador', cost: 50, cooldownYears: 3, target: 'governor', description: '+15 a todas las habilidades; marca su linaje como Elegido.' },
  { id: 'revuelta', name: 'Inducir revuelta', cost: 100, cooldownYears: 5, target: 'enemyProvince', description: '-30 lealtad en una provincia ajena.' },
  { id: 'alianza', name: 'Forzar concordia', cost: 75, cooldownYears: 2, target: 'civ', description: 'Paz inmediata y +40 de relación con una civilización.' },
  { id: 'acelerar', name: 'Iluminar sabios', cost: 30, cooldownYears: 2, target: 'none', description: '+50 de progreso a la investigación en curso.' },
  { id: 'natalidad', name: 'Vientres fecundos', cost: 20, cooldownYears: 2, target: 'ownProvince', description: '+8% de población en una provincia propia.' },
] as const;

export const MIRACLE_BY_ID: Record<MiracleId, MiracleDef> = Object.fromEntries(
  MIRACLES.map((m) => [m.id, m]),
) as Record<MiracleId, MiracleDef>;

// ─── Civilizaciones semilla ──────────────────────────────────────────────────

export interface CivSeed {
  id: string;
  name: string;
  color: string;
  god: GodStrategy;
}

/** Vientos baleares como linajes (§11 de la visión madre). */
export const CIV_SEEDS: readonly CivSeed[] = [
  { id: 'tramuntana', name: 'Hijos de Tramuntana', color: '#3b82f6', god: 'fe' },
  { id: 'llevant', name: 'Clan de Llevant', color: '#ef4444', god: 'conquista' },
  { id: 'ponent', name: 'Tribu de Ponent', color: '#22c55e', god: 'comercio' },
  { id: 'migjorn', name: 'Casa de Migjorn', color: '#eab308', god: 'sabiduria' },
  { id: 'gregal', name: 'Estirpe de Gregal', color: '#a855f7', god: 'conquista' },
  { id: 'xaloc', name: 'Pueblo de Xaloc', color: '#f97316', god: 'comercio' },
] as const;

/** Prioridad de investigación por estrategia divina. */
export const GOD_RESEARCH_PRIORITY: Record<GodStrategy, readonly EmpireTechId[]> = {
  conquista: ['bronce', 'hierro', 'logistica', 'talla_piedra', 'agricultura', 'carpinteria', 'calzadas', 'escritura', 'alfareria', 'moneda', 'acueducto', 'filosofia', 'imperio', 'templo_mayor', 'astronomia', 'pesca_organizada'],
  comercio: ['moneda', 'agricultura', 'pesca_organizada', 'carpinteria', 'escritura', 'alfareria', 'calzadas', 'talla_piedra', 'acueducto', 'filosofia', 'imperio', 'astronomia', 'templo_mayor', 'bronce', 'hierro', 'logistica'],
  sabiduria: ['escritura', 'filosofia', 'astronomia', 'agricultura', 'alfareria', 'carpinteria', 'talla_piedra', 'acueducto', 'moneda', 'calzadas', 'templo_mayor', 'imperio', 'pesca_organizada', 'bronce', 'hierro', 'logistica'],
  fe: ['agricultura', 'alfareria', 'escritura', 'filosofia', 'templo_mayor', 'carpinteria', 'talla_piedra', 'acueducto', 'moneda', 'calzadas', 'imperio', 'astronomia', 'pesca_organizada', 'bronce', 'hierro', 'logistica'],
};

// ─── Nombres ─────────────────────────────────────────────────────────────────

export const GOVERNOR_NAMES: readonly string[] = [
  'Marinor', 'Éider', 'Talaia', 'Bruc', 'Alzina', 'Coral',
  'Ferrutx', 'Randa', 'Galatzó', 'Espart', 'Murta', 'Savina',
  'Teix', 'Càrritx', 'Aladern', 'Estepa', 'Ullastre', 'Mata',
  'Romaní', 'Fonoll', 'Argelaga', 'Ginesta', 'Llampuga', 'Sirviola',
];

export const PROVINCE_NAME_PREFIX: readonly string[] = [
  'Vall de', 'Serra de', 'Pla de', 'Cala', 'Puig de', 'Coma de', 'Port de', 'Camp de',
];

export const PROVINCE_NAME_ROOT: readonly string[] = [
  'Migdia', 'Roca', 'Boira', 'Sal', 'Vent', 'Pi', 'Falcó', 'Mar',
  'Lluna', 'Espiga', 'Corb', 'Aram', 'Foc', 'Gel', 'Arena', 'Oliva',
  'Card', 'Ferro', 'Mel', 'Jonc', 'Teula', 'Vidre', 'Plata', 'Ombra',
  'Riu', 'Estel', 'Bou', 'Cabra', 'Aranya', 'Gavina', 'Pedra', 'Bosc',
];
