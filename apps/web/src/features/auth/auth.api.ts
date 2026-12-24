import type { BoasVindasInput, CadastroInput, ConfirmarCodigoInput, ExcluirContaInput, LoginGoogleInput, PedidoCodigo, RedefinirSenhaInput, UsuarioAtual } from "@hercules/shared";
import { Capacitor } from "@capacitor/core";
import type { ResultadoAuth } from "./auth-offline.ts";
import { apiFetch, ApiError } from "../../services/api.ts";
import { limparTokenNativo, salvarTokenNativo } from "../../services/token-nativo.ts";

// Só guarda o token no app nativo (sem cookie confiável em origem cruzada, usa
// Bearer). Na web o cookie HttpOnly da resposta já basta — guardar o token em
// localStorage ali exporia a sessão a qualquer XSS, o que o HttpOnly existe pra evitar.
function guardar({ token }: { token: string }): void {
  if (Capacitor.isNativePlatform() && token) salvarTokenNativo(token);
}
const post = <T>(rota: string, body: unknown): Promise<T> => apiFetch<T>(`/api/v1${rota}`, { method: "POST", body });

export const login = async (usuario: string, senha: string): Promise<void> => guardar(await post("/login", { usuario, senha }));

export const logout = async (): Promise<void> => {
  await apiFetch("/api/v1/logout", { method: "POST" });
  if (Capacitor.isNativePlatform()) limparTokenNativo();
};

export const trocarSenha = (senhaAtual: string, senhaNova: string): Promise<void> =>
  apiFetch("/api/v1/conta/senha", { method: "POST", body: { senhaAtual, senhaNova } });

// Distingue sessão inválida (401 -> deslogar) de falta de rede (offline -> manter sessão local).
export const checarAuth = async (): Promise<ResultadoAuth> => {
  try {
    return { tipo: "ok", conta: await apiFetch<UsuarioAtual>("/api/v1/auth/check") };
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return { tipo: "deslogar" };
    return { tipo: "offline" };
  }
};

export const cadastrar = (b: CadastroInput): Promise<PedidoCodigo> => post("/cadastro", b);
export const confirmarCadastro = async (b: ConfirmarCodigoInput): Promise<void> => guardar(await post("/cadastro/confirmar", b));
export const reenviarCodigo = (pedido: string): Promise<void> => post("/codigo/reenviar", { pedido });
export const pedirCodigoSenha = (email: string): Promise<PedidoCodigo> => post("/senha/codigo", { email });
export const redefinirSenha = async (b: RedefinirSenhaInput): Promise<void> => guardar(await post("/senha/redefinir", b));
export const nonceGoogle = async (): Promise<string> => (await apiFetch<{ nonce: string }>("/api/v1/login/google/nonce")).nonce;
export const entrarGoogle = async (b: LoginGoogleInput): Promise<void> => guardar(await post("/login/google", b));
export const boasVindas = (dias: BoasVindasInput["dias"]): Promise<void> => post("/conta/boas-vindas", { dias });
export const excluirConta = async (b: ExcluirContaInput): Promise<void> => {
  await apiFetch("/api/v1/conta", { method: "DELETE", body: b });
  if (Capacitor.isNativePlatform()) limparTokenNativo();
};
export const pedirCodigoExclusao = (email: string): Promise<PedidoCodigo> => post("/conta/exclusao/codigo", { email });
export const confirmarExclusao = (b: ConfirmarCodigoInput): Promise<void> => post("/conta/exclusao/confirmar", b);
