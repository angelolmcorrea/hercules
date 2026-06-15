// Rate limit simples em memória pro login (instância única na VM). Janela por
// chave (IP do cliente): após MAX falhas, bloqueia por LOCK_MS. Reinício zera —
// aceitável pra app pessoal.
const MAX = 5;
const JANELA_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;

interface Reg { fails: number; primeiro: number; travadoAte: number }
const mapa = new Map<string, Reg>();

export interface ResultadoLimite { permitido: boolean; esperaSeg?: number }

export function checarLimite(chave: string, agora: number): ResultadoLimite {
  const r = mapa.get(chave);
  if (r && r.travadoAte > agora) return { permitido: false, esperaSeg: Math.ceil((r.travadoAte - agora) / 1000) };
  return { permitido: true };
}

export function registrarFalha(chave: string, agora: number): void {
  let r = mapa.get(chave);
  if (!r || (agora - r.primeiro > JANELA_MS && r.travadoAte <= agora)) {
    r = { fails: 0, primeiro: agora, travadoAte: 0 };
  }
  r.fails++;
  if (r.fails >= MAX) r.travadoAte = agora + LOCK_MS;
  mapa.set(chave, r);
  if (mapa.size > 1000) limpar(agora);
}

export function registrarSucesso(chave: string): void {
  mapa.delete(chave);
}

function limpar(agora: number): void {
  for (const [k, r] of mapa) {
    if (r.travadoAte <= agora && agora - r.primeiro > JANELA_MS) mapa.delete(k);
  }
}
