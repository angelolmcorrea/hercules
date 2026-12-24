import { App } from "@capacitor/app";

export const EVENTO_VOLTAR = "hercules:voltar";
export type AcaoVoltar = "voltar" | "minimizar";

export function acaoVoltar(caminho: string, temHistorico: boolean): AcaoVoltar {
  if (caminho === "/" || caminho === "/corrida/ativa" || !temHistorico) return "minimizar";
  return "voltar";
}

// Sem um ouvinte, o plugin não faz nada na primeira tela e o usuário não consegue sair.
export async function registrarBotaoVoltar(): Promise<void> {
  await App.addListener("backButton", ({ canGoBack }) => {
    // A tela aberta pode tratar o voltar sozinha (etapas da entrada, que não mudam o endereço).
    if (!window.dispatchEvent(new Event(EVENTO_VOLTAR, { cancelable: true }))) return;
    if (acaoVoltar(window.location.pathname, canGoBack) === "voltar") window.history.back();
    else void App.minimizeApp();
  });
}
