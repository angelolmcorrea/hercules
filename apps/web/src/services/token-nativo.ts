// Sessão do app nativo (Capacitor): o cookie de sessão não é confiável em origem
// cruzada (capacitor://localhost vs. o domínio da API), então o app nativo guarda o
// token que o login devolve no corpo e manda em Authorization: Bearer. No PWA (web)
// esta chave nunca é gravada, então lerTokenNativo() sempre retorna null lá.
const CHAVE = "hercules.tokenNativo";

export function salvarTokenNativo(token: string): void {
  try { localStorage.setItem(CHAVE, token); } catch { /* quota/privado: ignora */ }
}

export function lerTokenNativo(): string | null {
  try { return localStorage.getItem(CHAVE); } catch { return null; }
}

export function limparTokenNativo(): void {
  try { localStorage.removeItem(CHAVE); } catch { /* ignora */ }
}
