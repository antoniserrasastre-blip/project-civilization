/**
 * IMPERIOS — Generación procedural del mundo estratégico.
 *
 * Un continente (noise + falloff radial) partido en ~26 provincias por
 * Voronoi determinista (semillas por muestreo del punto más lejano,
 * distancia Chebyshev, desempate por índice de tile — §A4: jamás por
 * orden de inserción). Cada provincia se especializa según su terreno
 * dominante. Seis civs arrancan en capitales mutuamente lejanas.
 */

import { buildPermTable, normalizedNoise } from '../noise';
import type { PRNGState } from '../prng';
import { nextInt, seedState } from '../prng';
import {
  BALANCE,
  CIV_SEEDS,
  PROVINCE_NAME_PREFIX,
  PROVINCE_NAME_ROOT,
} from './data';
import { emptyStockpile, makeGovernor } from './helpers';
import type {
  Civ,
  EmpireWorld,
  Governor,
  MiracleId,
  Province,
  ResourceKind,
  Terrain,
} from './types';

// ─── Terreno ─────────────────────────────────────────────────────────────────

/**
 * Elevación y vegetación por noise seeded; continente por falloff
 * radial. Los floats viven solo aquí dentro: al estado únicamente
 * llegan las etiquetas de terreno.
 */
export function generateTerrain(seed: number, size: number): Terrain[] {
  const elevPerm = buildPermTable(seed);
  const vegPerm = buildPermTable(seed ^ 0x5eedf00d);
  const cells: Terrain[] = new Array(size * size);
  const half = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;
      const elevation = normalizedNoise(elevPerm, nx * 3.2, ny * 3.2);
      // Falloff radial: fuerza un continente central rodeado de mar.
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const height = elevation * 0.72 + (1 - dist) * 0.48;

      let t: Terrain;
      if (height < 0.52) {
        t = 'agua';
      } else if (height > 0.88) {
        t = 'montana';
      } else {
        const veg = normalizedNoise(vegPerm, nx * 4.1, ny * 4.1);
        t = veg > 0.58 ? 'bosque' : 'llanura';
      }
      cells[y * size + x] = t;
    }
  }

  // Costa: tierra adyacente (4-conexa) al agua.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (cells[i] === 'agua' || cells[i] === 'montana') continue;
      const touchesWater =
        (x > 0 && cells[i - 1] === 'agua') ||
        (x < size - 1 && cells[i + 1] === 'agua') ||
        (y > 0 && cells[i - size] === 'agua') ||
        (y < size - 1 && cells[i + size] === 'agua');
      if (touchesWater) cells[i] = 'costa';
    }
  }
  return cells;
}

// ─── Provincias ──────────────────────────────────────────────────────────────

function chebyshev(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

/**
 * Muestreo del punto más lejano sobre los tiles de tierra: semillas de
 * provincia bien repartidas y 100% deterministas (arranque en el tile
 * de tierra de menor índice; desempates por índice).
 */
function sampleProvinceSeeds(terrain: Terrain[], size: number, count: number): number[] {
  const land: number[] = [];
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] !== 'agua') land.push(i);
  }
  if (land.length === 0) throw new Error('worldgen: mapa sin tierra');

  const seeds: number[] = [land[0]];
  while (seeds.length < count && seeds.length < land.length) {
    let bestTile = -1;
    let bestDist = -1;
    for (const tile of land) {
      const tx = tile % size;
      const ty = Math.trunc(tile / size);
      let minDist = Infinity;
      for (const s of seeds) {
        const d = chebyshev(tx, ty, s % size, Math.trunc(s / size));
        if (d < minDist) minDist = d;
      }
      // Desempate estricto por índice: solo mejora con distancia mayor.
      if (minDist > bestDist) {
        bestDist = minDist;
        bestTile = tile;
      }
    }
    seeds.push(bestTile);
  }
  return seeds;
}

function dominantResource(terrain: Terrain[], tiles: number[]): ResourceKind {
  let bosque = 0;
  let montana = 0;
  let costa = 0;
  let llanura = 0;
  for (const t of tiles) {
    switch (terrain[t]) {
      case 'bosque': bosque++; break;
      case 'montana': montana++; break;
      case 'costa': costa++; break;
      default: llanura++;
    }
  }
  // Prioridad fija en empates para determinismo.
  const ranked: [number, ResourceKind][] = [
    [montana, 'piedra'],
    [bosque, 'madera'],
    [costa, 'pescado'],
    [llanura, 'trigo'],
  ];
  ranked.sort((a, b) => b[0] - a[0]);
  return ranked[0][1];
}

interface ProvincePartition {
  provinces: Province[];
  rng: PRNGState;
}

function partitionProvinces(
  terrain: Terrain[],
  size: number,
  rng: PRNGState,
): ProvincePartition {
  const seeds = sampleProvinceSeeds(terrain, size, BALANCE.PROVINCE_COUNT);

  // Voronoi Chebyshev; empate → provincia de menor índice.
  const assignment = new Map<number, number>();
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] === 'agua') continue;
    const x = i % size;
    const y = Math.trunc(i / size);
    let best = 0;
    let bestDist = Infinity;
    for (let s = 0; s < seeds.length; s++) {
      const d = chebyshev(x, y, seeds[s] % size, Math.trunc(seeds[s] / size));
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
    assignment.set(i, best);
  }

  const tilesBySeed: number[][] = seeds.map(() => []);
  for (const [tile, s] of assignment) tilesBySeed[s].push(tile);

  // Nombres: prefijo × raíz consumiendo PRNG (sin repetir raíz).
  let r = rng;
  const usedRoots = new Set<number>();
  const provinces: Province[] = [];

  for (let s = 0; s < seeds.length; s++) {
    const tiles = tilesBySeed[s];
    if (tiles.length === 0) continue;
    const prefixRoll = nextInt(r, 0, PROVINCE_NAME_PREFIX.length);
    r = prefixRoll.next;
    let rootIdx = 0;
    // Reintenta hasta raíz libre; el pool (32) dobla el nº de provincias.
    for (;;) {
      const rootRoll = nextInt(r, 0, PROVINCE_NAME_ROOT.length);
      r = rootRoll.next;
      if (!usedRoots.has(rootRoll.value)) {
        rootIdx = rootRoll.value;
        usedRoots.add(rootRoll.value);
        break;
      }
    }

    // Centro: tile de la provincia más cercano al centroide (desempate índice).
    let sumX = 0;
    let sumY = 0;
    for (const t of tiles) {
      sumX += t % size;
      sumY += Math.trunc(t / size);
    }
    const cxF = sumX / tiles.length;
    const cyF = sumY / tiles.length;
    let center = tiles[0];
    let centerDist = Infinity;
    for (const t of tiles) {
      const d =
        Math.abs((t % size) - cxF) + Math.abs(Math.trunc(t / size) - cyF);
      if (d < centerDist) {
        centerDist = d;
        center = t;
      }
    }

    provinces.push({
      id: `prov-${provinces.length}`,
      name: `${PROVINCE_NAME_PREFIX[prefixRoll.value]} ${PROVINCE_NAME_ROOT[rootIdx]}`,
      cx: center % size,
      cy: Math.trunc(center / size),
      tiles: [...tiles].sort((a, b) => a - b),
      neighbors: [],
      resource: dominantResource(terrain, tiles),
      ownerCivId: null,
      population: BALANCE.FREE_PROVINCE_POPULATION,
      loyalty: BALANCE.LOYALTY_DRIFT_TARGET,
      cultureCivId: null,
      cultureShift: 0,
      buildings: [],
      buildQueue: null,
      governorId: null,
    });
  }

  // Vecindad: dos provincias son vecinas si algún par de tiles comparte arista.
  const provinceOfTile = new Map<number, string>();
  for (const p of provinces) {
    for (const t of p.tiles) provinceOfTile.set(t, p.id);
  }
  const neighborSets = new Map<string, Set<string>>(
    provinces.map((p) => [p.id, new Set<string>()]),
  );
  for (const p of provinces) {
    for (const t of p.tiles) {
      const x = t % size;
      const y = Math.trunc(t / size);
      const around = [
        x > 0 ? t - 1 : -1,
        x < size - 1 ? t + 1 : -1,
        y > 0 ? t - size : -1,
        y < size - 1 ? t + size : -1,
      ];
      for (const n of around) {
        if (n < 0) continue;
        const other = provinceOfTile.get(n);
        if (other && other !== p.id) neighborSets.get(p.id)!.add(other);
      }
    }
  }
  const withNeighbors = provinces.map((p) => ({
    ...p,
    neighbors: [...neighborSets.get(p.id)!].sort(),
  }));

  return { provinces: withNeighbors, rng: r };
}

// ─── Civilizaciones ──────────────────────────────────────────────────────────

/**
 * Capitales por muestreo del punto más lejano entre centros de
 * provincia (arranca en la provincia de mayor población de tiles para
 * que el jugador nunca nazca en un islote).
 */
function placeCivs(
  provinces: Province[],
  rng: PRNGState,
  year: number,
): { provinces: Province[]; civs: Civ[]; rng: PRNGState } {
  const sorted = [...provinces].sort(
    (a, b) => b.tiles.length - a.tiles.length || a.id.localeCompare(b.id),
  );
  const capitals: Province[] = [sorted[0]];
  while (capitals.length < BALANCE.CIV_COUNT && capitals.length < provinces.length) {
    let best: Province | null = null;
    let bestDist = -1;
    for (const p of provinces) {
      if (capitals.some((c) => c.id === p.id)) continue;
      let minDist = Infinity;
      for (const c of capitals) {
        const d = chebyshev(p.cx, p.cy, c.cx, c.cy);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestDist) {
        bestDist = minDist;
        best = p;
      }
    }
    if (!best) break;
    capitals.push(best);
  }

  let r = rng;
  let govNum = 1;
  const civs: Civ[] = [];
  let updated = [...provinces];

  const noCooldowns: Record<MiracleId, number> = {
    bendecir: year,
    revuelta: year,
    alianza: year,
    acelerar: year,
    natalidad: year,
  };

  for (let i = 0; i < capitals.length; i++) {
    const seed = CIV_SEEDS[i];
    const capital = capitals[i];
    const governors: Governor[] = [];
    for (let g = 0; g < 2; g++) {
      const made = makeGovernor(r, govNum);
      r = made.rng;
      govNum++;
      governors.push(made.governor);
    }
    // El primer gobernador rige la capital.
    governors[0] = { ...governors[0], provinceId: capital.id };

    civs.push({
      id: seed.id,
      name: seed.name,
      color: seed.color,
      god: seed.god,
      isPlayer: i === 0,
      capitalProvinceId: capital.id,
      stockpile: { ...emptyStockpile(), trigo: 200, madera: 100, piedra: 50 },
      faith: 20,
      faithEarned: 20,
      techs: [],
      research: null,
      governors,
      relations: {},
      miracleReadyAt: { ...noCooldowns },
      truceUntil: {},
    });

    updated = updated.map((p) =>
      p.id === capital.id
        ? {
            ...p,
            ownerCivId: seed.id,
            population: BALANCE.START_POPULATION,
            cultureCivId: seed.id,
            cultureShift: 100,
            governorId: governors[0].id,
          }
        : p,
    );
  }

  // Relaciones iniciales neutrales (0) entre todas las civs.
  const withRelations = civs.map((c) => ({
    ...c,
    relations: Object.fromEntries(
      civs.filter((o) => o.id !== c.id).map((o) => [o.id, 0]),
    ),
  }));

  return { provinces: updated, civs: withRelations, rng: r };
}

// ─── Punto de entrada ────────────────────────────────────────────────────────

export function makeEmpireWorld(seed: number): EmpireWorld {
  const size = BALANCE.MAP_SIZE;
  const terrain = generateTerrain(seed, size);
  let rng = seedState(seed);

  const partition = partitionProvinces(terrain, size, rng);
  rng = partition.rng;

  const placed = placeCivs(partition.provinces, rng, 1);
  rng = placed.rng;

  return {
    version: 1,
    seed,
    rng,
    year: 1,
    size,
    terrain,
    provinces: placed.provinces,
    civs: placed.civs,
    playerCivId: placed.civs[0].id,
    wars: [],
    chronicle: [
      {
        year: 1,
        text: 'Seis dioses despiertan sobre un mismo continente. Solo uno alcanzará la Apoteosis.',
        civId: null,
      },
    ],
    victory: null,
  };
}
