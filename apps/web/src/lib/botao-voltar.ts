import { App } from "@capacitor/app";

export type AcaoVoltar = "voltar" | "minimizar";

export function acaoVoltar(caminho: string, temHistorico: boolean): AcaoVoltar {
  if (caminho === "/" || caminho === "/corrida/ativa" || !temHistorico) return "minimizar";
  return "voltar";
}

// Sem um ouvinte, o plugin não faz nada na primeira tela e o usuário não consegue sair.
export async function registrarBotaoVoltar(): Promise<void> {
  await App.addListener("backButton", ({ canGoBack }) => {
    if (acaoVoltar(window.location.pathname, canGoBack) === "voltar") window.history.back();
    else void App.minimizeApp();
  });
}
