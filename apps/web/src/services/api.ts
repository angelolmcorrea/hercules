// Cliente HTTP. Em dev o Vite faz proxy de /api -> :3001 (same-origin), então
// usamos paths relativos; VITE_API_URL sobrescreve em prod se a API morar noutra origem.
import { ApiError } from "./api-error.ts";
export { ApiError } from "./api-error.ts";
import { lerTokenNativo } from "./token-nativo.ts";

const BASE = import.meta.env.VITE_API_URL ?? "";

interface RequestOptions {
  method?: string;
  body?: unknown;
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
  const res = await fetch(`${BASE}${caminho}`, { method: opts.method ?? "GET", headers, body: corpo });
  if (res.status === 204) return undefined as T;
  const texto = await res.text();
  const data: unknown = texto ? JSON.parse(texto) : undefined;
  if (!res.ok) {
    const msg = data && typeof data === "object" && "error" in data ? String((data as { error: unknown }).error) : `Erro ${res.status}`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}
