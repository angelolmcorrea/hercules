// Caminhos de mídia que vieram dentro do pacote Android. O arquivo da lista é gerado
// por scripts/android/embarcar-midia.ts; no site e no iOS ele não existe.
export const ARQUIVO_LISTA = "/midia-embarcada.json";

let embarcada: ReadonlySet<string> = new Set();

export const definirEmbarcada = (caminhos: string[]): void => { embarcada = new Set(caminhos); };
export const estaEmbarcada = (caminho: string): boolean => embarcada.has(caminho);

export function validarLista(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

// Falhar aqui não pode impedir o app de abrir: sem lista, a mídia vem do servidor.
export async function carregarMidiaEmbarcada(): Promise<void> {
  try {
    const r = await fetch(ARQUIVO_LISTA);
    if (r.ok) definirEmbarcada(validarLista(await r.json()));
  } catch { /* segue pelo servidor */ }
}
