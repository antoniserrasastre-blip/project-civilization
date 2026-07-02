/**
 * IMPERIOS — Sociedad: cultura, lealtad, gobernadores y fe.
 *
 * La cultura asimila despacio; la lealtad deriva hacia el equilibrio y
 * se hunde con hambre y cultura ajena. A lealtad 0 la provincia se
 * independiza (soft power real: se puede perder territorio sin guerra).
 */

import { BALANCE, BUILDING_BY_KIND, TECH_BY_ID } from './data';
import {
  civAlive,
  clamp,
  isqrt,
  makeGovernor,
  nextGovernorNum,
  pushChronicle,
  totalPopulation,
} from './helpers';
import type { EmpireWorld, Governor } from './types';

// ─── Cultura y lealtad ───────────────────────────────────────────────────────

export function stepCultura(world: EmpireWorld): EmpireWorld {
  let chronicle = world.chronicle;
  let civs = world.civs;

  const provinces = world.provinces.map((p) => {
    if (!p.ownerCivId) return p;

    let cultureCivId = p.cultureCivId;
    let cultureShift = p.cultureShift;
    if (cultureCivId === p.ownerCivId) {
      cultureShift = 100;
    } else {
      const temploBonus = p.buildings.includes('templo') ? 2 : 0;
      cultureShift += BALANCE.CULTURE_SHIFT_STEP + temploBonus;
      if (cultureShift >= 100) {
        cultureCivId = p.ownerCivId;
        cultureShift = 100;
        chronicle = pushChronicle(chronicle, {
          year: world.year,
          text: `${p.name} abraza la cultura de ${world.civs.find((c) => c.id === p.ownerCivId)!.name}.`,
          civId: p.ownerCivId,
        });
      }
    }

    // Lealtad: deriva al equilibrio, penaliza cultura ajena, premia templo.
    let loyalty = p.loyalty;
    const target = BALANCE.LOYALTY_DRIFT_TARGET;
    if (loyalty < target) loyalty = Math.min(target, loyalty + BALANCE.LOYALTY_DRIFT_STEP);
    else if (loyalty > target) loyalty = Math.max(target, loyalty - BALANCE.LOYALTY_DRIFT_STEP);
    if (cultureCivId !== p.ownerCivId) loyalty -= BALANCE.LOYALTY_FOREIGN_CULTURE;
    if (p.buildings.includes('templo')) loyalty += 2;
    loyalty = clamp(loyalty, 0, 100);

    return { ...p, cultureCivId, cultureShift, loyalty };
  });

  // Independencias: lealtad 0 → tierra libre. El gobernador vuelve a la corte.
  const finalProvinces = provinces.map((p) => {
    if (!p.ownerCivId || p.loyalty > 0) return p;
    const owner = world.civs.find((c) => c.id === p.ownerCivId)!;
    chronicle = pushChronicle(chronicle, {
      year: world.year,
      text: `⚑ ${p.name} se alza y expulsa a ${owner.name}.`,
      civId: p.ownerCivId,
    });
    if (p.governorId) {
      civs = civs.map((c) =>
        c.id !== p.ownerCivId
          ? c
          : {
              ...c,
              governors: c.governors.map((g) =>
                g.id === p.governorId ? { ...g, provinceId: null } : g,
              ),
            },
      );
    }
    return {
      ...p,
      ownerCivId: null,
      governorId: null,
      loyalty: BALANCE.LOYALTY_DRIFT_TARGET,
      buildQueue: null,
    };
  });

  return { ...world, provinces: finalProvinces, civs, chronicle };
}

// ─── Gobernadores ────────────────────────────────────────────────────────────

/**
 * Envejecimiento y sucesión. La muerte está decidida desde el
 * nacimiento (`diesAtAge`); el sucesor nace del PRNG del mundo y hereda
 * la provincia (y, si hay linaje Elegido, la mitad de las veces la
 * marca — Pilar 5).
 */
export function stepGobernadores(world: EmpireWorld): EmpireWorld {
  let rng = world.rng;
  let chronicle = world.chronicle;
  let govNum = nextGovernorNum(world);

  const civs = world.civs.map((civ) => {
    if (!civAlive(world, civ.id)) return civ;
    const governors: Governor[] = [];
    for (const g of civ.governors) {
      const aged = { ...g, age: g.age + 1 };
      if (aged.age < aged.diesAtAge) {
        governors.push(aged);
        continue;
      }
      chronicle = pushChronicle(chronicle, {
        year: world.year,
        text: `${g.name}${g.elegido ? ' (Elegido)' : ''} muere a los ${aged.age} años.`,
        civId: civ.id,
      });
      const born = makeGovernor(rng, govNum);
      rng = born.rng;
      govNum++;
      let heir = { ...born.governor, provinceId: g.provinceId };
      if (g.elegido) {
        // Herencia del linaje: 50% determinista vía PRNG.
        const parity = rng.cursor % 2 === 0;
        heir = parity
          ? {
              ...heir,
              elegido: true,
              skills: {
                economia: clamp(heir.skills.economia + 10, 0, 100),
                milicia: clamp(heir.skills.milicia + 10, 0, 100),
                fe: clamp(heir.skills.fe + 10, 0, 100),
              },
            }
          : heir;
      }
      governors.push(heir);
    }
    return { ...civ, governors };
  });

  // Provincias cuyo gobernador ya no existe → sin gobernador.
  const govIds = new Set(civs.flatMap((c) => c.governors.map((g) => g.id)));
  const provinces = world.provinces.map((p) =>
    p.governorId && !govIds.has(p.governorId) ? { ...p, governorId: null } : p,
  );

  // Reconciliación: provincia sin gobernador + gobernador que la reclama.
  const reconciled = provinces.map((p) => {
    if (!p.ownerCivId || p.governorId) return p;
    const civ = civs.find((c) => c.id === p.ownerCivId)!;
    const claimant = civ.governors.find((g) => g.provinceId === p.id);
    return claimant ? { ...p, governorId: claimant.id } : p;
  });

  return { ...world, rng, civs, provinces: reconciled, chronicle };
}

// ─── Fe ──────────────────────────────────────────────────────────────────────

/** Fe anual de una civ: raíz de la carne viva + techs + templos. */
export function faithIncome(world: EmpireWorld, civId: string): number {
  const civ = world.civs.find((c) => c.id === civId)!;
  let income = isqrt(totalPopulation(world, civId));
  for (const techId of civ.techs) {
    const t = TECH_BY_ID[techId];
    if (t.faithFlat) income += t.faithFlat;
  }
  for (const p of world.provinces) {
    if (p.ownerCivId !== civId) continue;
    for (const b of p.buildings) {
      const def = BUILDING_BY_KIND[b];
      if (def.faithFlat) income += def.faithFlat;
    }
  }
  return income;
}

export function stepFe(world: EmpireWorld): EmpireWorld {
  return {
    ...world,
    civs: world.civs.map((civ) => {
      if (!civAlive(world, civ.id)) return civ;
      const income = faithIncome(world, civ.id);
      return { ...civ, faith: civ.faith + income, faithEarned: civ.faithEarned + income };
    }),
  };
}
