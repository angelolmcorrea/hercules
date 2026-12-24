import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { MOTIVO_PLANO } from "@hercules/shared";
import { ApiError } from "../../services/api-error.ts";
import { useAuth } from "../auth/useAuth.ts";
import { reenviarComprasPendentes } from "./reenviar.ts";

const INTERVALO_MS = 60_000;

// Mantém o plano em dia: reenvia compra que ficou no caminho, relê o plano quando a pessoa
// volta ao app (pode ter assinado ou cancelado na Play) e leva à assinatura se o servidor recusar.
export function SincronizarPlano() {
  const nav = useNavigate();
  const qc = useQueryClient();
  useEffect(() => {
    let ultima = Date.now();
    void reenviarComprasPendentes().catch(() => {});
    const aoVoltar = (): void => {
      if (document.visibilityState !== "visible" || Date.now() - ultima < INTERVALO_MS) return;
      ultima = Date.now();
      void useAuth.getState().carregar().then(reenviarComprasPendentes).catch(() => {});
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, []);
  useEffect(() => qc.getMutationCache().subscribe((ev) => {
    if (ev.type !== "updated" || ev.action.type !== "error") return;
    const e: unknown = ev.action.error;
    if (!(e instanceof ApiError) || e.motivo !== MOTIVO_PLANO) return;
    void useAuth.getState().carregar();
    nav("/assinatura");
  }), [qc, nav]);
  return null;
}
