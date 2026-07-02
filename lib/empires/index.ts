/**
 * IMPERIOS — API pública del motor multi-civilización.
 *
 * Capa estratégica de GODGAME: varias tribus (cada una con su dios; el
 * jugador es uno más) compitiendo por provincias especializadas.
 * Motor 100% §A4: puro, determinista, serializable.
 */

export * from './types';
export {
  BALANCE,
  BUILDINGS,
  BUILDING_BY_KIND,
  CIV_SEEDS,
  ERA_ORDER,
  MIRACLES,
  MIRACLE_BY_ID,
  TECHS,
  TECH_BY_ID,
} from './data';
export type { BuildingDef, MiracleDef, TechDef } from './data';
export { makeEmpireWorld, generateTerrain } from './worldgen';
export { advanceYear, advanceYears, YEAR_PIPELINE } from './tick';
export {
  assignGovernor,
  availableBuildings,
  availableTechs,
  canCastMiracle,
  castMiracle,
  colonizableProvinces,
  colonize,
  colonizeCost,
  declareWar,
  proposePeace,
  queueBuilding,
  setResearch,
} from './actions';
export type { MiracleTarget } from './actions';
export { civStrength, militaryPct, provinceDefense, truceActive } from './war';
export { faithIncome } from './society';
export {
  productionBonusPct,
  provinceOutput,
  provinceSideYield,
  provinceSubsistence,
  researchPoints,
  civsAdjacent,
} from './economy';
export {
  atWar,
  civAlive,
  civById,
  provinceById,
  provincesOf,
  totalPopulation,
} from './helpers';
