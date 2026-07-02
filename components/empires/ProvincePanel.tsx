'use client';

/**
 * IMPERIOS — Ficha de la provincia seleccionada: quién la gobierna,
 * qué produce, qué construye; y los verbos del jugador sobre ella
 * (construir, asignar gobernador, colonizar).
 */

import {
  assignGovernor,
  availableBuildings,
  colonizableProvinces,
  colonize,
  colonizeCost,
  queueBuilding,
} from '@/lib/empires/actions';
import { BUILDING_BY_KIND } from '@/lib/empires/data';
import { provinceOutput } from '@/lib/empires/economy';
import type { EmpireWorld } from '@/lib/empires/types';

const RESOURCE_LABEL: Record<string, string> = {
  trigo: '🌾 Trigo',
  pescado: '🐟 Pescado',
  madera: '🌲 Madera',
  piedra: '⛰️ Piedra',
};

interface Props {
  world: EmpireWorld;
  provinceId: string;
  onWorldChange: (world: EmpireWorld) => void;
  onClose: () => void;
}

export function ProvincePanel({ world, provinceId, onWorldChange, onClose }: Props) {
  const p = world.provinces.find((x) => x.id === provinceId);
  if (!p) return null;
  const owner = p.ownerCivId ? world.civs.find((c) => c.id === p.ownerCivId)! : null;
  const player = world.civs.find((c) => c.id === world.playerCivId)!;
  const mine = p.ownerCivId === player.id;
  const governor = owner?.governors.find((g) => g.id === p.governorId) ?? null;
  const culture = p.cultureCivId ? world.civs.find((c) => c.id === p.cultureCivId) : null;

  const apply = (fn: () => EmpireWorld) => {
    try {
      onWorldChange(fn());
    } catch {
      /* pre-validado por la UI */
    }
  };

  const buildOptions = mine ? availableBuildings(world, p.id) : [];
  const colonyCost = colonizeCost(world, player.id);
  const canColonizeHere =
    !p.ownerCivId &&
    colonizableProvinces(world, player.id).includes(p.id) &&
    player.stockpile.madera >= colonyCost;

  return (
    <div
      className="w-72 rounded-lg border border-slate-700 bg-slate-800/90 p-3 text-sm text-slate-200"
      data-testid="province-panel"
    >
      <div className="flex items-start justify-between">
        <h3 className="font-bold">{p.name}</h3>
        <button onClick={onClose} className="text-slate-400 hover:text-white">✕</button>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
        <span>
          Dueño:{' '}
          {owner ? (
            <span style={{ color: owner.color }}>{owner.name}</span>
          ) : (
            <span className="text-slate-400">tierra libre</span>
          )}
        </span>
        <span>{RESOURCE_LABEL[p.resource]}</span>
        <span>👥 {p.population.toLocaleString('es')}</span>
        <span>Lealtad {p.loyalty}%</span>
        {owner && (
          <span>
            Prod. {provinceOutput(owner, p)}/año
          </span>
        )}
        <span>
          Cultura: {culture ? culture.name.split(' ').at(-1) : '—'}
          {p.ownerCivId && p.cultureCivId !== p.ownerCivId ? ` (${p.cultureShift}%)` : ''}
        </span>
      </div>

      {governor && (
        <div className="mt-2 rounded border border-slate-700 p-2 text-xs">
          <div>
            {governor.elegido ? '✨ ' : ''}
            {governor.name} · {governor.age} años
          </div>
          <div className="text-slate-400">
            eco {governor.skills.economia} · mil {governor.skills.milicia} · fe {governor.skills.fe}
          </div>
        </div>
      )}

      {/* Gobernadores en la corte, asignables aquí */}
      {mine && (
        <div className="mt-2 flex flex-col gap-1">
          {player.governors
            .filter((g) => g.provinceId === null)
            .map((g) => (
              <button
                key={g.id}
                onClick={() => apply(() => assignGovernor(world, player.id, g.id, p.id))}
                className="rounded border border-slate-600 px-2 py-1 text-left text-xs hover:bg-slate-700"
              >
                Asignar a {g.name} (eco {g.skills.economia})
              </button>
            ))}
        </div>
      )}

      {/* Edificios */}
      <div className="mt-2 text-xs">
        <div className="text-slate-400">Edificios:</div>
        <div>
          {p.buildings.length > 0
            ? p.buildings.map((b) => BUILDING_BY_KIND[b].name).join(', ')
            : '—'}
        </div>
        {p.buildQueue && (
          <div className="mt-1">
            🔨 {BUILDING_BY_KIND[p.buildQueue.kind].name} ({p.buildQueue.progress}%)
          </div>
        )}
      </div>

      {mine && !p.buildQueue && buildOptions.length > 0 && (
        <div className="mt-2 flex flex-col gap-1">
          {buildOptions.map((kind) => {
            const def = BUILDING_BY_KIND[kind];
            return (
              <button
                key={kind}
                onClick={() => apply(() => queueBuilding(world, p.id, kind))}
                className="flex justify-between rounded border border-slate-600 px-2 py-1 text-xs hover:bg-slate-700"
              >
                <span>Construir {def.name}</span>
                <span>
                  🌲{def.cost.madera} ⛰️{def.cost.piedra}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {canColonizeHere && (
        <button
          onClick={() => apply(() => colonize(world, player.id, p.id))}
          className="mt-2 w-full rounded border border-emerald-600 px-2 py-1 text-xs text-emerald-300 hover:bg-emerald-900/40"
        >
          Fundar colonia (🌲{colonyCost})
        </button>
      )}
    </div>
  );
}
