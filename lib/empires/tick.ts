/**
 * IMPERIOS — El año como pipeline declarativo.
 *
 * Mismo patrón que DAWN_PIPELINE en Primigenia: el orden de los pasos
 * es DATO, no control de flujo enterrado. Cada paso es puro
 * (`EmpireWorld -> EmpireWorld`); `advanceYear` los encadena y suma 1
 * al calendario. Un mundo con victoria está congelado.
 */

import {
  stepComercio,
  stepConstruccion,
  stepConsumoYPoblacion,
  stepInvestigacion,
  stepProduccion,
} from './economy';
import { stepIA } from './ai';
import { stepCultura, stepFe, stepGobernadores } from './society';
import { stepGuerras } from './war';
import { stepVictoria } from './victory';
import type { EmpireWorld } from './types';

export interface YearStep {
  id: string;
  run: (world: EmpireWorld) => EmpireWorld;
}

export const YEAR_PIPELINE: readonly YearStep[] = [
  { id: 'produccion', run: stepProduccion },
  { id: 'comercio', run: stepComercio },
  { id: 'consumo-y-poblacion', run: stepConsumoYPoblacion },
  { id: 'construccion', run: stepConstruccion },
  { id: 'investigacion', run: stepInvestigacion },
  { id: 'cultura', run: stepCultura },
  { id: 'gobernadores', run: stepGobernadores },
  { id: 'ia', run: stepIA },
  { id: 'guerras', run: stepGuerras },
  { id: 'fe', run: stepFe },
  { id: 'victoria', run: stepVictoria },
] as const;

export function advanceYear(world: EmpireWorld): EmpireWorld {
  if (world.victory) return world;
  let w = world;
  for (const step of YEAR_PIPELINE) {
    w = step.run(w);
  }
  return { ...w, year: w.year + 1 };
}

/** Avanza N años (útil en tests y autoplay). */
export function advanceYears(world: EmpireWorld, years: number): EmpireWorld {
  let w = world;
  for (let i = 0; i < years; i++) {
    w = advanceYear(w);
    if (w.victory) break;
  }
  return w;
}
