// Cliente HTTP. Em dev o Vite faz proxy de /api -> :3001 (same-origin), então
// usamos paths relativos; VITE_API_URL sobrescreve em prod se a API morar noutra origem.
import { ApiError } from "./api-error.ts";
export { ApiError } from "./api-error.ts";
import { lerTokenNativo } from "./token-nativo.ts";
import { ehAndroid } from "../lib/plataforma.ts";
import { estaEmbarcada } from "../features/midia/midia-embarcada.ts";
import { buscarComCache, guardadorDoNavegador } from "./cache-api.ts";

// `?.` aqui não muda nada em dev/build (Vite sempre injeta import.meta.env);
// só evita que o módulo quebre ao ser importado fora do Vite (ex.: teste do
// urlMidia abaixo via `tsx --test`, onde import.meta.env não existe).
const BASE = import.meta.env?.VITE_API_URL ?? "";

interface RequestOptions {
  method?: string;
  body?: unknown;
}

// Lógica pura de urlMidia, parametrizada pela base — separada só pra dar pra
// testar com `tsx --test` puro (fora do Vite, BASE sempre resolve pra ""; sem
// isso não dá pra exercitar o caso de prefixo não-vazio, que é o caso real do
// app nativo).
export function prefixarMidia(base: string, caminho: string): string {
  if (/^https?:\/\//.test(caminho)) return caminho;
  return `${base}${caminho}`;
}

// Prefixa um caminho de mídia servido pela API (ex.: thumbUrl/demoImagens do
// catálogo, salvos como "/exercicios-media/...") com a mesma BASE usada por
// apiFetch. No PWA a BASE é vazia e o path relativo resolve normal (mesma
// origem do app e da API). No app nativo o WebView carrega o bundle a partir
// de `capacitor://localhost` — um <img src="/exercicios-media/..."> resolveria
// pra dentro do bundle, onde o arquivo não existe, em vez de ir pra API.
// URLs já absolutas passam direto: um registro futuro pode guardar o caminho
// já resolvido (ex.: CDN), e prefixar de novo quebraria a URL.
export function urlMidia(caminho: string): string {
  // Veio no pacote Android: o caminho relativo abre o arquivo local.
  if (estaEmbarcada(caminho)) return caminho;
  return prefixarMidia(BASE, caminho);
}

export async function apiFetch<T>(caminho: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  let corpo: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    corpo = JSON.stringify(opts.body);
  }
  // App nativo: cookie de sessão não atravessa a origem cruzada, usa Bearer.
  // No PWA (web) esse token nunca existe, então o header nunca é adicionado.
  const tokenNativo = lerTokenNativo();
  if (tokenNativo) headers["Authorization"] = `Bearer ${tokenNativo}`;
  const metodo = opts.method ?? "GET";
  const url = `${BASE}${caminho}`;
  const buscar = (): Promise<Response> => fetch(url, { method: metodo, headers, body: corpo });
  // No site quem guarda os GET é o service worker, que não existe no app nativo.
  // /auth/check fica de fora: offline ele tem de falhar, e o app usa a sessão local.
  // O nonce do Google também: só vale uma vez.
  const guardavel = ehAndroid() && metodo === "GET" && caminho !== "/api/v1/auth/check" && caminho !== "/api/v1/login/google/nonce";
  const res = guardavel ? await buscarComCache(url, buscar, guardadorDoNavegador) : await buscar();
  if (res.status === 204) return undefined as T;
  const texto = await res.text();
  const data: unknown = texto ? JSON.parse(texto) : undefined;
  if (!res.ok) {
    const msg = data && typeof data === "object" && "error" in data ? String((data as { error: unknown }).error) : `Erro ${res.status}`;
    const motivo = data && typeof data === "object" && "motivo" in data ? String((data as { motivo: unknown }).motivo) : undefined;
    throw new ApiError(res.status, msg, motivo);
  }
  return data as T;
}
