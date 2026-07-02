'use client';

/**
 * IMPERIOS — Shell del modo estratégico.
 *
 * Estado = un EmpireWorld inmutable en React; el motor puro hace todo
 * el trabajo. Autoplay por intervalo (1 año por tick de reloj) con
 * pausa y dos velocidades. La victoria congela el mundo y muestra el
 * banner.
 */

import { useEffect, useMemo, useState } from 'react';
import { makeEmpireWorld } from '@/lib/empires/worldgen';
import { advanceYear } from '@/lib/empires/tick';
import type { EmpireWorld } from '@/lib/empires/types';
import { EmpireMap } from './EmpireMap';
import { PlayerPanel } from './PlayerPanel';
import { ProvincePanel } from './ProvincePanel';

const SPEED_MS: Record<number, number> = { 1: 900, 4: 220 };

const VICTORY_LABEL: Record<string, string> = {
  apoteosis: 'Apoteosis — su dios asciende',
  conquista: 'Conquista — el continente es suyo',
  cultural: 'Dominio cultural — el mundo piensa como ellos',
  cientifica: 'Dominio científico — todo el saber es suyo',
};

export function EmpireShell({ seed }: { seed: number }) {
  const initial = useMemo(() => makeEmpireWorld(seed), [seed]);
  const [world, setWorld] = useState<EmpireWorld>(initial);
  const [speed, setSpeed] = useState<0 | 1 | 4>(0);
  const [selectedProvinceId, setSelectedProvinceId] = useState<string | null>(null);

  useEffect(() => {
    if (speed === 0 || world.victory) return;
    const t = setInterval(() => {
      setWorld((w) => advanceYear(w));
    }, SPEED_MS[speed]);
    return () => clearInterval(t);
  }, [speed, world.victory]);

  const winner = world.victory
    ? world.civs.find((c) => c.id === world.victory!.civId)!
    : null;

  return (
    <main className="flex h-screen flex-col bg-slate-900 text-slate-100">
      {/* Barra superior */}
      <header className="flex items-center gap-3 border-b border-slate-800 px-4 py-2">
        <h1 className="text-sm font-bold tracking-wide">IMPERIOS · Año {world.year}</h1>
        <div className="flex gap-1" data-testid="speed-controls">
          <button
            onClick={() => setSpeed(0)}
            className={`rounded px-2 py-1 text-xs ${speed === 0 ? 'bg-slate-600' : 'bg-slate-800 hover:bg-slate-700'}`}
          >
            ⏸
          </button>
          <button
            onClick={() => setSpeed(1)}
            className={`rounded px-2 py-1 text-xs ${speed === 1 ? 'bg-slate-600' : 'bg-slate-800 hover:bg-slate-700'}`}
          >
            ▶ ×1
          </button>
          <button
            onClick={() => setSpeed(4)}
            className={`rounded px-2 py-1 text-xs ${speed === 4 ? 'bg-slate-600' : 'bg-slate-800 hover:bg-slate-700'}`}
          >
            ▶▶ ×4
          </button>
          <button
            onClick={() => setWorld((w) => advanceYear(w))}
            disabled={!!world.victory}
            className="rounded bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700 disabled:opacity-40"
            data-testid="next-year"
          >
            +1 año
          </button>
        </div>
        <span className="ml-auto text-xs text-slate-400">seed {world.seed}</span>
      </header>

      {/* Cuerpo: mapa + paneles */}
      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 items-center justify-center overflow-auto p-3">
          <EmpireMap
            world={world}
            selectedProvinceId={selectedProvinceId}
            onSelectProvince={setSelectedProvinceId}
          />
        </div>

        {selectedProvinceId && (
          <div className="absolute left-4 top-4 z-10">
            <ProvincePanel
              world={world}
              provinceId={selectedProvinceId}
              onWorldChange={setWorld}
              onClose={() => setSelectedProvinceId(null)}
            />
          </div>
        )}

        <aside className="border-l border-slate-800">
          <PlayerPanel
            world={world}
            selectedProvinceId={selectedProvinceId}
            onWorldChange={setWorld}
          />
        </aside>

        {winner && world.victory && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/80">
            <div className="rounded-xl border border-amber-500 bg-slate-900 p-8 text-center shadow-2xl">
              <div className="text-3xl">👑</div>
              <h2 className="mt-2 text-xl font-bold" style={{ color: winner.color }}>
                {winner.name}
              </h2>
              <p className="mt-1 text-slate-300">{VICTORY_LABEL[world.victory.kind]}</p>
              <p className="mt-1 text-xs text-slate-500">Año {world.victory.year}</p>
              <a
                href={`/imperios?seed=${world.seed + 1}`}
                className="mt-4 inline-block rounded border border-slate-600 px-3 py-1 text-sm hover:bg-slate-800"
              >
                Nuevo mundo
              </a>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
