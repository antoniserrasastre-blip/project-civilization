/**
 * Tuning empírico de IMPERIOS: simula varios seeds y reporta cuándo y
 * cómo se decide la partida, más métricas de ritmo intermedias.
 *
 * Uso: npx tsx scripts/tune-imperios.ts
 */

import { makeEmpireWorld } from '../lib/empires/worldgen';
import { advanceYear } from '../lib/empires/tick';
import { TECHS } from '../lib/empires/data';

const SEEDS = [7, 11, 13, 42, 99];
const HORIZON = 300;

for (const seed of SEEDS) {
  let w = makeEmpireWorld(seed);
  const snapshots: string[] = [];
  for (let y = 0; y < HORIZON; y++) {
    w = advanceYear(w);
    if (w.victory) break;
    if (w.year % 50 === 0) {
      const maxTechs = Math.max(...w.civs.map((c) => c.techs.length));
      const maxFaith = Math.max(...w.civs.map((c) => c.faithEarned));
      const owned = w.provinces.filter((p) => p.ownerCivId).length;
      const maxOwned = Math.max(
        ...w.civs.map((c) => w.provinces.filter((p) => p.ownerCivId === c.id).length),
      );
      snapshots.push(
        `    año ${w.year}: techs_max=${maxTechs}/${TECHS.length} fe_max=${maxFaith} prov=${owned}/${w.provinces.length} max_civ=${maxOwned}`,
      );
    }
  }
  const alivePlayer = w.provinces.some((p) => p.ownerCivId === w.playerCivId);
  console.log(
    `seed ${seed}: ${
      w.victory
        ? `VICTORIA ${w.victory.kind} de ${w.victory.civId} en año ${w.victory.year}`
        : `sin victoria a ${HORIZON} años`
    } · jugador ${alivePlayer ? 'vivo' : 'MUERTO'}`,
  );
  for (const s of snapshots) console.log(s);
}
