'use client';

/**
 * IMPERIOS — Panel del dominio divino del jugador: recursos, fe,
 * investigación, milagros, diplomacia y crónica.
 */

import { useMemo } from 'react';
import {
  availableTechs,
  canCastMiracle,
  castMiracle,
  declareWar,
  proposePeace,
  setResearch,
} from '@/lib/empires/actions';
import { ERA_ORDER, MIRACLES, TECH_BY_ID } from '@/lib/empires/data';
import { researchPoints } from '@/lib/empires/economy';
import { faithIncome } from '@/lib/empires/society';
import { atWar, civAlive, totalPopulation } from '@/lib/empires/helpers';
import { civStrength, truceActive } from '@/lib/empires/war';
import type { EmpireWorld, MiracleId } from '@/lib/empires/types';

interface Props {
  world: EmpireWorld;
  selectedProvinceId: string | null;
  onWorldChange: (world: EmpireWorld) => void;
}

export function PlayerPanel({ world, selectedProvinceId, onWorldChange }: Props) {
  const player = world.civs.find((c) => c.id === world.playerCivId)!;
  const selected = world.provinces.find((p) => p.id === selectedProvinceId) ?? null;

  const era = useMemo(() => {
    let label = 'Piedra';
    for (const e of ERA_ORDER) {
      if (player.techs.some((t) => TECH_BY_ID[t].era === e)) {
        label = e === 'clasica' ? 'Clásica' : e.charAt(0).toUpperCase() + e.slice(1);
      }
    }
    return label;
  }, [player.techs]);

  const apply = (fn: () => EmpireWorld) => {
    try {
      onWorldChange(fn());
    } catch {
      // Acción inválida: la UI ya deshabilita, esto es cinturón.
    }
  };

  const castTargeted = (id: MiracleId) => {
    switch (id) {
      case 'bendecir': {
        const best = [...player.governors].sort(
          (a, b) => b.skills.economia - a.skills.economia || a.id.localeCompare(b.id),
        )[0];
        if (best) apply(() => castMiracle(world, player.id, 'bendecir', { governorId: best.id }));
        break;
      }
      case 'revuelta':
        if (selected && selected.ownerCivId && selected.ownerCivId !== player.id) {
          apply(() => castMiracle(world, player.id, 'revuelta', { provinceId: selected.id }));
        }
        break;
      case 'natalidad':
        if (selected && selected.ownerCivId === player.id) {
          apply(() => castMiracle(world, player.id, 'natalidad', { provinceId: selected.id }));
        }
        break;
      case 'acelerar':
        apply(() => castMiracle(world, player.id, 'acelerar'));
        break;
      case 'alianza': {
        const worst = Object.entries(player.relations)
          .filter(([id]) => civAlive(world, id))
          .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))[0];
        if (worst) apply(() => castMiracle(world, player.id, 'alianza', { civId: worst[0] }));
        break;
      }
    }
  };

  const miracleTargetOk = (id: MiracleId): boolean => {
    switch (id) {
      case 'revuelta':
        return !!selected && !!selected.ownerCivId && selected.ownerCivId !== player.id;
      case 'natalidad':
        return !!selected && selected.ownerCivId === player.id;
      case 'acelerar':
        return player.research !== null;
      case 'bendecir':
        return player.governors.length > 0;
      case 'alianza':
        return Object.keys(player.relations).some((id) => civAlive(world, id));
    }
  };

  const points = researchPoints(world, player);

  return (
    <div className="flex w-80 flex-col gap-3 overflow-y-auto p-3 text-sm text-slate-200">
      {/* Cabecera del imperio */}
      <section className="rounded-lg border border-slate-700 bg-slate-800/60 p-3">
        <div className="flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-full" style={{ background: player.color }} />
          <h2 className="font-bold">{player.name}</h2>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <span>Año {world.year} · Era {era}</span>
          <span>👥 {totalPopulation(world, player.id).toLocaleString('es')}</span>
          <span>🛡 Fuerza {civStrength(world, player.id)}</span>
          <span>🕊 Fe {player.faith} (+{faithIncome(world, player.id)}/año)</span>
        </div>
        <div className="mt-2 flex gap-3 text-xs" data-testid="stockpile">
          <span>🌾 {player.stockpile.trigo}</span>
          <span>🐟 {player.stockpile.pescado}</span>
          <span>🌲 {player.stockpile.madera}</span>
          <span>⛰️ {player.stockpile.piedra}</span>
        </div>
      </section>

      {/* Investigación */}
      <section className="rounded-lg border border-slate-700 bg-slate-800/60 p-3">
        <h3 className="mb-2 font-semibold">Investigación (+{points}/año)</h3>
        {player.research ? (
          <div>
            <div className="flex justify-between text-xs">
              <span>{TECH_BY_ID[player.research.techId].name}</span>
              <span>
                {player.research.progress}/{TECH_BY_ID[player.research.techId].cost}
              </span>
            </div>
            <div className="mt-1 h-2 rounded bg-slate-700">
              <div
                className="h-2 rounded bg-sky-500"
                style={{
                  width: `${Math.min(100, Math.trunc((player.research.progress * 100) / TECH_BY_ID[player.research.techId].cost))}%`,
                }}
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {availableTechs(player).map((t) => (
              <button
                key={t}
                onClick={() => apply(() => setResearch(world, player.id, t))}
                className="rounded border border-slate-600 px-2 py-1 text-left text-xs hover:bg-slate-700"
              >
                {TECH_BY_ID[t].name} · {TECH_BY_ID[t].cost} pts
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Milagros */}
      <section className="rounded-lg border border-slate-700 bg-slate-800/60 p-3">
        <h3 className="mb-2 font-semibold">Milagros</h3>
        <div className="flex flex-col gap-1">
          {MIRACLES.map((m) => {
            const ready = canCastMiracle(world, player.id, m.id) && miracleTargetOk(m.id);
            const coolingUntil = player.miracleReadyAt[m.id];
            return (
              <button
                key={m.id}
                disabled={!ready}
                onClick={() => castTargeted(m.id)}
                title={m.description}
                className="flex justify-between rounded border border-slate-600 px-2 py-1 text-left text-xs enabled:hover:bg-slate-700 disabled:opacity-40"
              >
                <span>{m.name}</span>
                <span>
                  {m.cost} fe{coolingUntil > world.year ? ` · listo año ${coolingUntil}` : ''}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[10px] text-slate-400">
          Revuelta y natalidad actúan sobre la provincia seleccionada en el mapa.
        </p>
      </section>

      {/* Diplomacia */}
      <section className="rounded-lg border border-slate-700 bg-slate-800/60 p-3">
        <h3 className="mb-2 font-semibold">Los otros dioses</h3>
        <div className="flex flex-col gap-1">
          {world.civs
            .filter((c) => c.id !== player.id)
            .map((c) => {
              const alive = civAlive(world, c.id);
              const rel = player.relations[c.id] ?? 0;
              const war = atWar(world, player.id, c.id);
              return (
                <div key={c.id} className="flex items-center justify-between gap-1 text-xs">
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: c.color }} />
                    {alive ? c.name : <s className="text-slate-500">{c.name}</s>}
                  </span>
                  {alive && (
                    <span className="flex items-center gap-1">
                      <span className={rel < 0 ? 'text-red-400' : 'text-emerald-400'}>{rel}</span>
                      {war ? (
                        <button
                          onClick={() => apply(() => proposePeace(world, player.id, c.id))}
                          className="rounded border border-slate-600 px-1 hover:bg-slate-700"
                        >
                          ☮ paz
                        </button>
                      ) : truceActive(world, player.id, c.id) ? (
                        <span className="text-slate-500">
                          tregua→{player.truceUntil[c.id]}
                        </span>
                      ) : (
                        <button
                          onClick={() => apply(() => declareWar(world, player.id, c.id))}
                          className="rounded border border-slate-600 px-1 hover:bg-slate-700"
                        >
                          ⚔ guerra
                        </button>
                      )}
                    </span>
                  )}
                </div>
              );
            })}
        </div>
      </section>

      {/* Crónica */}
      <section className="rounded-lg border border-slate-700 bg-slate-800/60 p-3">
        <h3 className="mb-2 font-semibold">Crónica</h3>
        <ul className="flex flex-col gap-1 text-xs text-slate-300">
          {[...world.chronicle]
            .slice(-14)
            .reverse()
            .map((e, i) => (
              <li key={`${e.year}-${i}`}>
                <span className="text-slate-500">Año {e.year}·</span> {e.text}
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}
