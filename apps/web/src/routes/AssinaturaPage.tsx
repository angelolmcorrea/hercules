import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import type { Plano } from "@hercules/shared";
import { useAuth } from "../features/auth/useAuth.ts";
import { abrirLoja } from "../features/plano/loja.ts";
import { TEXTO_FALHA, lerFalha, primeiraCobranca, type Oferta } from "../features/plano/ofertas.ts";
import { enviarCompra } from "../features/plano/plano.api.ts";
import { resumoDoPlano } from "../features/plano/textos.ts";
import { useAcesso } from "../features/plano/useAcesso.ts";
import { ApiError } from "../services/api-error.ts";
import { ehAndroid } from "../lib/plataforma.ts";
import { btnPrimario, card, erro as erroCls, telaSimples, tituloPagina } from "../lib/ui.ts";

const LIBERA = [
  "Fichas prontas completas, com todos os exercícios",
  "Mudar as fichas prontas do seu jeito",
  "Quantas fichas suas você quiser",
  "Gráficos de evolução de carga",
];

export function AssinaturaPage() {
  const nav = useNavigate();
  useEffect(() => window.scrollTo(0, 0), []); // quem chega por um cadeado vem com a tela rolada
  const qc = useQueryClient();
  const { plano } = useAcesso();
  const playContaId = useAuth((s) => s.playContaId);
  const definirPlano = useAuth((s) => s.definirPlano);
  const [escolhido, setEscolhido] = useState<Oferta["plano"]>("anual");
  const [msg, setMsg] = useState<string | null>(null);
  const assina = plano.origem === "assinatura";
  const vende = ehAndroid() && (plano.origem === "gratis" || assina);

  const { data: ofertas, isError, isLoading, refetch } = useQuery({
    queryKey: ["ofertas", assina], enabled: vende, retry: false, networkMode: "always",
    queryFn: async () => (await (await abrirLoja())!.ofertas(!assina)),
  });
  // Assinante só vê o outro plano, para trocar.
  const mostrar = ofertas?.filter((o) => !assina || o.plano !== plano.periodo);
  const oferta = mostrar?.find((o) => o.plano === escolhido) ?? mostrar?.[0];

  async function aplicar(p: Plano): Promise<void> {
    definirPlano(p);
    await qc.invalidateQueries();
  }
  function explicar(e: unknown): void {
    if (e instanceof ApiError) return setMsg(e.message);
    const f = lerFalha(e);
    setMsg(f === "desistiu" ? null : TEXTO_FALHA[f]);
  }
  const comprar = useMutation({
    networkMode: "always",
    mutationFn: async (o: Oferta) => {
      const loja = (await abrirLoja())!;
      const atual = assina ? (await loja.compras()).find((c) => c.contaId === playContaId) ?? null : null;
      if (assina && !atual) throw new ApiError(409, "Para trocar de plano, use o aparelho e a conta Google em que você assinou.");
      const token = await loja.comprar(o, playContaId!, atual?.token ?? null);
      try { return await enviarCompra(token); } catch (e) {
        if (e instanceof ApiError && e.status < 500) throw e;
        throw new ApiError(503, "Compra feita, mas não conseguimos liberar agora. Ela está guardada: abra o app com internet daqui a pouco.");
      }
    },
    onMutate: () => setMsg(null), onError: explicar,
    onSuccess: async (p) => { await aplicar(p); if (p.completo) nav("/", { replace: true }); else setMsg(TEXTO_FALHA.pendente); },
  });
  const restaurar = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const compras = await (await abrirLoja())!.compras();
      if (compras.length === 0) throw new ApiError(404, "Nenhuma assinatura encontrada nesta conta Google.");
      let falha: unknown;
      for (const c of compras) { try { return await enviarCompra(c.token); } catch (e) { falha = e; } }
      throw falha;
    },
    onMutate: () => setMsg(null), onError: explicar,
    onSuccess: async (p) => { await aplicar(p); setMsg(p.completo ? "Assinatura restaurada." : "Essa assinatura não está mais ativa."); },
  });
  const ocupado = comprar.isPending || restaurar.isPending;

  return (
    <main className={`${telaSimples} px-5 pb-12 pt-6`}>
      <button type="button" onClick={() => nav(-1)} className="text-sm text-acento">&larr; Voltar</button>
      <h1 className={`${tituloPagina} mt-3`}>Hércules completo</h1>
      {(plano.completo || plano.estado) && <p className="mt-2 text-sm text-neutral-300">{resumoDoPlano(plano)}</p>}

      <ul className={`${card} mt-5 space-y-3 p-5`}>
        {LIBERA.map((t) => <li key={t} className="flex gap-3"><span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full bg-acento" />{t}</li>)}
      </ul>
      {!plano.completo && <p className="mt-3 text-sm text-neutral-400">No grátis: 2 exercícios de cada ficha pronta, 1 ficha sua sem limite de exercícios, corrida e histórico.</p>}

      {!ehAndroid() && !plano.completo && <p className={`${card} mt-5 p-5 text-sm`}>A assinatura é feita no app Hércules para Android. Depois de assinar, entre aqui com a mesma conta e tudo libera também no site.</p>}

      {vende && (
        <>
          {isLoading && <p className="mt-6 text-neutral-400">Buscando os planos na Play Store...</p>}
          {(isError || mostrar?.length === 0) && (
            <div role="alert" className={`${erroCls} mt-6`}>
              Não foi possível carregar os planos da Play Store. <button type="button" onClick={() => void refetch()} className="underline">Tentar de novo</button>
            </div>
          )}
          {mostrar && mostrar.length > 0 && (
            <>
              {assina && <h2 className="mt-6 font-bold">Trocar de plano</h2>}
              <div role="radiogroup" aria-label="Plano" className="mt-4 space-y-3">
                {mostrar.map((o) => (
                  <button key={o.plano} type="button" role="radio" aria-checked={oferta === o} onClick={() => setEscolhido(o.plano)}
                    className={`${card} flex w-full items-center justify-between border p-5 text-left ${oferta === o ? "border-acento" : "border-transparent"}`}>
                    <span className="text-lg font-bold">{o.plano === "mensal" ? "Mensal" : "Anual"}</span>
                    <span className="font-semibold">{o.preco}<span className="text-sm font-normal text-neutral-400">{o.plano === "mensal" ? " por mês" : " por ano"}</span></span>
                  </button>
                ))}
              </div>
              {oferta && (
                <>
                  <p className="mt-4 text-sm text-neutral-300">{assina ? `O tempo que falta do plano atual vira crédito no novo. Depois, ${oferta.preco} ${oferta.plano === "mensal" ? "todo mês" : "todo ano"}, até você cancelar.` : primeiraCobranca(oferta, new Date())}</p>
                  <button type="button" disabled={ocupado || !playContaId} onClick={() => comprar.mutate(oferta)} className={`${btnPrimario} mt-4`}>
                    {comprar.isPending ? "Abrindo a Play Store..." : assina ? "Trocar de plano" : oferta.diasGratis > 0 ? `Testar ${oferta.diasGratis} dias grátis` : "Assinar"}
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
      {msg && <p role="alert" className={`${card} mt-4 p-4 text-sm text-amber-300`}>{msg}</p>}
      {vende && !assina && <button type="button" disabled={ocupado} onClick={() => restaurar.mutate()} className="mt-3 w-full py-3 text-sm text-neutral-300 underline disabled:opacity-50">{restaurar.isPending ? "Procurando..." : "Restaurar compra"}</button>}
      {assina && ehAndroid() && <button type="button" onClick={() => void abrirLoja().then((l) => l?.gerenciar())} className="mt-3 w-full py-3 text-sm text-neutral-300 underline">Gerenciar ou cancelar na Play Store</button>}

      <p className="mt-6 text-center text-xs text-neutral-500">
        Cobrança pelo Google Play. <Link to="/termos" className="underline">Termos</Link> · <Link to="/privacidade" className="underline">Privacidade</Link>
      </p>
    </main>
  );
}
