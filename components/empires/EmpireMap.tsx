'use client';

/**
 * IMPERIOS — Mapa canvas estilo WorldBox.
 *
 * Terreno base + tinte de civ por provincia + fronteras (finas entre
 * provincias, gruesas entre imperios) + emoji de recurso y estrella de
 * capital en el centro de cada provincia. Click → selección de
 * provincia. El canvas es render puro: todo el estado vive fuera.
 */

import { useEffect, useMemo, useRef } from 'react';
import type { EmpireWorld, Terrain } from '@/lib/empires/types';

const TILE = 14;

const TERRAIN_COLOR: Record<Terrain, string> = {
  agua: '#1d4468',
  llanura: '#86b25f',
  bosque: '#4a8a4e',
  montana: '#a8a294',
  costa: '#dccb90',
};

const RESOURCE_EMOJI: Record<string, string> = {
  trigo: '🌾',
  pescado: '🐟',
  madera: '🌲',
  piedra: '⛰️',
};

interface Props {
  world: EmpireWorld;
  selectedProvinceId: string | null;
  onSelectProvince: (id: string | null) => void;
}

export function EmpireMap({ world, selectedProvinceId, onSelectProvince }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  /** Provincia por tile, para fronteras y picking. */
  const provinceOfTile = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of world.provinces) {
      for (const t of p.tiles) map.set(t, p.id);
    }
    return map;
  }, [world.provinces]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = world.size;
    const px = size * TILE;
    canvas.width = px;
    canvas.height = px;

    const ownerOf = (tile: number): string | null => {
      const pid = provinceOfTile.get(tile);
      if (!pid) return null;
      return world.provinces.find((p) => p.id === pid)?.ownerCivId ?? null;
    };
    const civColor = new Map(world.civs.map((c) => [c.id, c.color]));

    // 1. Terreno.
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        ctx.fillStyle = TERRAIN_COLOR[world.terrain[y * size + x]];
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }

    // 2. Tinte de imperio por provincia.
    for (const p of world.provinces) {
      if (!p.ownerCivId) continue;
      const color = civColor.get(p.ownerCivId)!;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.38;
      for (const t of p.tiles) {
        ctx.fillRect((t % size) * TILE, Math.trunc(t / size) * TILE, TILE, TILE);
      }
      ctx.globalAlpha = 1;
    }

    // 3. Fronteras: finas entre provincias, gruesas entre dueños distintos.
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const here = provinceOfTile.get(i);
        if (!here) continue;
        const hereOwner = ownerOf(i);
        const edges: Array<[number, number, number, number, number]> = [
          [x + 1 < size ? i + 1 : -1, (x + 1) * TILE, y * TILE, 0, TILE],
          [y + 1 < size ? i + size : -1, x * TILE, (y + 1) * TILE, TILE, 0],
        ];
        for (const [n, ex, ey, dx, dy] of edges) {
          if (n < 0) continue;
          const there = provinceOfTile.get(n);
          if (there === here) continue;
          const thereOwner = n >= 0 ? ownerOf(n) : null;
          const civBorder = hereOwner !== thereOwner;
          ctx.strokeStyle = civBorder ? '#0f172a' : 'rgba(15,23,42,0.35)';
          ctx.lineWidth = civBorder ? 2.5 : 1;
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex + dx, ey + dy);
          ctx.stroke();
        }
      }
    }

    // 4. Selección.
    if (selectedProvinceId) {
      const p = world.provinces.find((x) => x.id === selectedProvinceId);
      if (p) {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        for (const t of p.tiles) {
          const tx = t % size;
          const ty = Math.trunc(t / size);
          const neighborsOutside = [
            tx > 0 ? t - 1 : -1,
            tx < size - 1 ? t + 1 : -1,
            ty > 0 ? t - size : -1,
            ty < size - 1 ? t + size : -1,
          ].some((n) => n === -1 || provinceOfTile.get(n) !== p.id);
          if (neighborsOutside) {
            ctx.strokeRect(tx * TILE + 1, ty * TILE + 1, TILE - 2, TILE - 2);
          }
        }
      }
    }

    // 5. Iconos por provincia: recurso + capital + guerra.
    const capitals = new Set(world.civs.map((c) => c.capitalProvinceId));
    const warring = new Set(world.wars.flatMap((w) => [w.a, w.b]));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const p of world.provinces) {
      const cx = p.cx * TILE + TILE / 2;
      const cy = p.cy * TILE + TILE / 2;
      ctx.font = '13px sans-serif';
      ctx.fillText(RESOURCE_EMOJI[p.resource], cx, cy);
      if (capitals.has(p.id) && p.ownerCivId) {
        ctx.font = '11px sans-serif';
        ctx.fillText('★', cx, cy - TILE);
      }
      if (p.ownerCivId && warring.has(p.ownerCivId)) {
        const enemyNear = p.neighbors.some((n) => {
          const other = world.provinces.find((x) => x.id === n);
          return (
            other?.ownerCivId &&
            other.ownerCivId !== p.ownerCivId &&
            world.wars.some(
              (w) =>
                (w.a === p.ownerCivId && w.b === other.ownerCivId) ||
                (w.b === p.ownerCivId && w.a === other.ownerCivId),
            )
          );
        });
        if (enemyNear) {
          ctx.font = '11px sans-serif';
          ctx.fillText('⚔️', cx + TILE, cy - TILE);
        }
      }
    }
  }, [world, provinceOfTile, selectedProvinceId]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = Math.trunc(((e.clientX - rect.left) * scaleX) / TILE);
    const y = Math.trunc(((e.clientY - rect.top) * scaleY) / TILE);
    const tile = y * world.size + x;
    onSelectProvince(provinceOfTile.get(tile) ?? null);
  };

  return (
    <canvas
      ref={canvasRef}
      onClick={handleClick}
      className="max-h-full max-w-full cursor-pointer rounded-lg border border-slate-700 shadow-lg"
      data-testid="empire-map"
    />
  );
}
