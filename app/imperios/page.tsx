/**
 * IMPERIOS — Modo estratégico multi-civilización.
 *
 * Server component espejo de la página principal: normaliza `?seed=`
 * y delega en el EmpireShell (client). Mismo contrato: SSR y cliente
 * renderizan el mismo seed.
 */

import { EmpireShell } from '@/components/empires/EmpireShell';

const DEFAULT_SEED = 1;

function parseSeed(raw: string | string[] | undefined): number {
  if (typeof raw !== 'string') return DEFAULT_SEED;
  const n = Number(raw);
  return Number.isFinite(n) && Number.isInteger(n) ? n : DEFAULT_SEED;
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const seed = parseSeed(params.seed);
  return <EmpireShell seed={seed} />;
}
