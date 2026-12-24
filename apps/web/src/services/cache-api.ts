export interface Guardador {
  guardar: (url: string, r: Response) => Promise<void>;
  ler: (url: string) => Promise<Response | undefined>;
}

// Mesmo nome usado pelo service worker, porque limparCacheApi() apaga este cache no
// login e no logout: um usuário não pode ver a resposta guardada de outro.
const NOME = "hercules-api";

export const guardadorDoNavegador: Guardador = {
  guardar: async (url, r) => { await (await caches.open(NOME)).put(url, r); },
  ler: async (url) => (await caches.open(NOME)).match(url),
};

// Rede primeiro. A cópia só entra quando a rede falha, nunca no lugar de um erro do servidor.
export async function buscarComCache(url: string, buscar: () => Promise<Response>, g: Guardador): Promise<Response> {
  let resposta: Response;
  try {
    resposta = await buscar();
  } catch (e) {
    const copia = await g.ler(url).catch(() => undefined);
    if (copia) return copia;
    throw e;
  }
  if (resposta.ok) await g.guardar(url, resposta.clone()).catch(() => {});
  return resposta;
}
