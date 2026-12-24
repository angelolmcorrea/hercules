// Quem sai do app para ler o e-mail volta na tela do código. A senha nunca é guardada.
export interface Pendente { tipo: "cadastro" | "senha"; pedido: string; email: string; expiraEm: number }
const CHAVE = "hercules.codigo-pendente";

export function lerPendente(bruto: string | null, agora: number): Pendente | null {
  try {
    const p = JSON.parse(bruto ?? "null") as Partial<Pendente> | null;
    if (!p || (p.tipo !== "cadastro" && p.tipo !== "senha") || !p.pedido || !p.email || !p.expiraEm || p.expiraEm <= agora) return null;
    return { tipo: p.tipo, pedido: p.pedido, email: p.email, expiraEm: p.expiraEm };
  } catch { return null; }
}
export const carregarPendente = (): Pendente | null => lerPendente(localStorage.getItem(CHAVE), Date.now());
export const salvarPendente = (p: Pendente): void => localStorage.setItem(CHAVE, JSON.stringify(p));
export const limparPendente = (): void => localStorage.removeItem(CHAVE);
