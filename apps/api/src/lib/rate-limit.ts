// Rate limit em memória (instância única). Cada chave tem o próprio máximo de falhas
// em 15 min; ao atingir, bloqueia por LOCK_MS. Reinício zera.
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

export function registrarFalha(chave: string, agora: number, max: number): void {
  let r = mapa.get(chave);
  if (!r || (agora - r.primeiro > JANELA_MS && r.travadoAte <= agora)) {
    r = { fails: 0, primeiro: agora, travadoAte: 0 };
  }
  r.fails++;
  if (r.fails >= max) r.travadoAte = agora + LOCK_MS;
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
