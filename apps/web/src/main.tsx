import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { Capacitor } from "@capacitor/core";
import App from "./App.tsx";
import { AuthGate } from "./features/auth/AuthGate.tsx";
import { LicencasPage } from "./routes/LicencasPage.tsx";
import { ExcluirContaPage } from "./routes/publicas/ExcluirContaPage.tsx";
import { PrivacidadePage } from "./routes/publicas/PrivacidadePage.tsx";
import { TermosPage } from "./routes/publicas/TermosPage.tsx";
import { useAtualizacao } from "./features/pwa/useAtualizacao.ts";
import { pedirPermissaoNotificacao } from "./features/descanso/notificacoes-nativas.ts";
import { ehAndroid } from "./lib/plataforma.ts";
import { registrarBotaoVoltar } from "./lib/botao-voltar.ts";
import { carregarMidiaEmbarcada } from "./features/midia/midia-embarcada.ts";
import "./index.css";

if (!Capacitor.isNativePlatform()) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Versão nova esperando: mostra o banner; aplicar() ativa o SW novo e recarrega.
      useAtualizacao.getState().marcar(() => { void updateSW(true); });
    },
  });
} else {
  void pedirPermissaoNotificacao().catch(() => {});
}

if (ehAndroid()) void registrarBotaoVoltar().catch(() => {});

const queryClient = new QueryClient();

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Elemento #root não encontrado");

const raiz = createRoot(rootEl);
const desenhar = (): void => {
  raiz.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route path="/privacidade" element={<PrivacidadePage />} />
            <Route path="/termos" element={<TermosPage />} />
            <Route path="/excluir-conta" element={<ExcluirContaPage />} />
            <Route path="/licencas" element={<LicencasPage />} />
            <Route path="*" element={<AuthGate><App /></AuthGate>} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
};

if (ehAndroid()) void carregarMidiaEmbarcada().then(desenhar);
else desenhar();
