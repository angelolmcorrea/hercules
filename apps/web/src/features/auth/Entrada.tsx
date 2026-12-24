import { CONTATO_EMAIL } from "@hercules/shared";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ApiError } from "../../services/api-error.ts";
import { ehAndroid } from "../../lib/plataforma.ts";
import { EVENTO_VOLTAR } from "../../lib/botao-voltar.ts";
import { btnPrimario, erro as erroCls, input, telaSimples } from "../../lib/ui.ts";
import { Aceites, ACEITE_VAZIO, aceitou } from "./Aceites.tsx";
import { BotaoGoogle } from "./BotaoGoogle.tsx";
import { CampoCodigo } from "./CampoCodigo.tsx";
import { cadastrar, confirmarCadastro, entrarGoogle, login, pedirCodigoSenha, redefinirSenha } from "./auth.api.ts";
import { carregarPendente, limparPendente, salvarPendente, type Pendente } from "./cadastro-pendente.ts";

type Etapa = "entrar" | "criar" | "esqueci" | "codigo" | "aceite-google";
const RASCUNHO = "hercules.rascunho-cadastro";
const lerRascunho = (): { nome: string; email: string } => {
  try { return { nome: "", email: "", ...(JSON.parse(sessionStorage.getItem(RASCUNHO) ?? "{}") as object) }; } catch { return { nome: "", email: "" }; }
};

export function Entrada({ aoEntrar, extra }: { aoEntrar: () => Promise<void>; extra?: ReactNode }) {
  const [pendente, setPendente] = useState<Pendente | null>(carregarPendente);
  const [rascunho, setRascunho] = useState(lerRascunho);
  const [etapa, setEtapa] = useState<Etapa>(pendente ? "codigo" : rascunho.nome ? "criar" : "entrar");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [aceite, setAceite] = useState(ACEITE_VAZIO);
  const [tokenGoogle, setTokenGoogle] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  function ir(e: Etapa): void { setEtapa(e); setMsg(null); setSenha(""); setCodigo(""); setAceite(ACEITE_VAZIO); }
  function mudarRascunho(r: typeof rascunho): void { setRascunho(r); sessionStorage.setItem(RASCUNHO, JSON.stringify(r)); }
  function esquecer(): void { limparPendente(); sessionStorage.removeItem(RASCUNHO); setPendente(null); }

  useEffect(() => {
    // Na etapa do código o voltar minimiza, para a pessoa ir ler o e-mail.
    if (etapa === "entrar" || etapa === "codigo") return;
    const voltar = (e: Event): void => { e.preventDefault(); ir("entrar"); };
    window.addEventListener(EVENTO_VOLTAR, voltar);
    return () => window.removeEventListener(EVENTO_VOLTAR, voltar);
  }, [etapa]);

  function mostrar(e: unknown): void {
    if (!(e instanceof ApiError)) return setMsg("Sem conexão. Confira a internet e tente de novo.");
    setMsg(e.message.charAt(0).toUpperCase() + e.message.slice(1) + ".");
  }
  async function tentar(fn: () => Promise<void>): Promise<void> {
    setOcupado(true); setMsg(null);
    try { await fn(); } catch (e) { mostrar(e); } finally { setOcupado(false); }
  }
  async function concluir(): Promise<void> { esquecer(); await aoEntrar(); }

  async function google(idToken: string): Promise<void> {
    await tentar(async () => {
      try { await entrarGoogle({ idToken }); } catch (e) {
        if (e instanceof ApiError && e.motivo === "aceite") { ir("aceite-google"); setTokenGoogle(idToken); return; }
        throw e;
      }
      await concluir();
    });
  }
  function abrirCodigo(tipo: Pendente["tipo"], pedido: string, email: string): void {
    const p: Pendente = { tipo, pedido, email, expiraEm: Date.now() + 15 * 60_000 };
    salvarPendente(p); setPendente(p); ir("codigo");
  }

  function enviar(e: FormEvent): void {
    e.preventDefault();
    void tentar(async () => {
      if (etapa === "entrar") { await login(usuario.trim(), senha); return concluir(); }
      if (etapa === "criar") return abrirCodigo("cadastro", (await cadastrar({ ...rascunho, senha, ...aceite })).pedido, rascunho.email.trim());
      if (etapa === "esqueci") return abrirCodigo("senha", (await pedirCodigoSenha(rascunho.email)).pedido, rascunho.email.trim());
      if (etapa === "aceite-google") { await entrarGoogle({ idToken: tokenGoogle, aceite }); return concluir(); }
      if (pendente!.tipo === "cadastro") await confirmarCadastro({ pedido: pendente!.pedido, codigo });
      else await redefinirSenha({ pedido: pendente!.pedido, codigo, senhaNova: senha });
      return concluir();
    });
  }

  const campoSenha = (rotulo: string, nova: boolean): ReactNode => (
    <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder={rotulo} autoComplete={nova ? "new-password" : "current-password"} className={input} />
  );
  const campoEmail = <input type="email" value={rascunho.email} onChange={(e) => mudarRascunho({ ...rascunho, email: e.target.value })} placeholder="E-mail" autoComplete="email" autoCapitalize="none" className={input} />;
  const redefinindo = etapa === "codigo" && pendente?.tipo === "senha";
  const pronto =
    etapa === "entrar" ? !!usuario.trim() && !!senha
    : etapa === "criar" ? !!rascunho.nome.trim() && !!rascunho.email && senha.length >= 8 && aceitou(aceite)
    : etapa === "esqueci" ? !!rascunho.email
    : etapa === "aceite-google" ? aceitou(aceite)
    : codigo.length === 6 && (!redefinindo || senha.length >= 8);
  const titulo = { entrar: null, criar: "Criar conta", esqueci: "Recuperar senha", codigo: redefinindo ? "Nova senha" : "Confirme seu e-mail", "aceite-google": "Falta pouco" }[etapa];
  const botao = { entrar: "Entrar", criar: "Continuar", esqueci: "Enviar código", codigo: redefinindo ? "Salvar e entrar" : "Confirmar", "aceite-google": "Criar conta" }[etapa];
  const texto = "w-full py-2 text-center text-sm text-neutral-300 underline";

  return (
    <main className={`${telaSimples} grid place-items-center px-6 py-10`}>
      <form onSubmit={enviar} className="w-full max-w-xs space-y-3">
        <h1 className="mb-6 text-center font-display text-5xl uppercase tracking-wide text-acento">Hércules</h1>
        {titulo && <h2 className="text-center text-xl font-bold">{titulo}</h2>}

        {(etapa === "entrar" || etapa === "criar") && <BotaoGoogle aoReceber={google} aoFalhar={setMsg} texto={etapa === "criar" ? "Criar com Google" : "Entrar com Google"} />}
        {etapa === "entrar" && <>
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="E-mail ou usuário" autoComplete="username" autoCapitalize="none" autoCorrect="off" className={input} />
          {campoSenha("Senha", false)}
        </>}
        {etapa === "criar" && <>
          <input value={rascunho.nome} onChange={(e) => mudarRascunho({ ...rascunho, nome: e.target.value })} placeholder="Nome" autoComplete="name" maxLength={60} className={input} />
          {campoEmail}
          {campoSenha("Senha (8 caracteres ou mais)", true)}
          <Aceites valor={aceite} aoMudar={setAceite} />
        </>}
        {etapa === "esqueci" && <>
          <p className="text-sm text-neutral-400">Enviaremos um código para o e-mail da conta. Se você entra com um nome de usuário, fale com {CONTATO_EMAIL}.</p>
          {campoEmail}
        </>}
        {etapa === "aceite-google" && <Aceites valor={aceite} aoMudar={setAceite} />}
        {etapa === "codigo" && pendente && <>
          <p className="text-sm text-neutral-400">Se o e-mail <span className="text-neutral-100">{pendente.email}</span> estiver certo, o código chega em instantes. Olhe também o spam.{!redefinindo && " Já tem conta? O e-mail explica como entrar."}</p>
          <CampoCodigo pedido={pendente.pedido} valor={codigo} aoMudar={setCodigo} />
          {redefinindo && campoSenha("Senha nova (8 caracteres ou mais)", true)}
        </>}

        {msg && <p role="alert" className={erroCls}>{msg}</p>}
        <button type="submit" disabled={ocupado || !pronto} className={btnPrimario}>{ocupado ? "Aguarde…" : botao}</button>

        {etapa === "entrar" && <>
          <button type="button" className={texto} onClick={() => ir("esqueci")}>Esqueci a senha</button>
          {ehAndroid()
            ? <button type="button" className={texto} onClick={() => ir("criar")}>Criar conta</button>
            : <p className="text-center text-sm text-neutral-400">Ainda não tem conta? Crie no app Android.</p>}
          {extra}
        </>}
        {etapa === "codigo" && <button type="button" className={texto} onClick={() => { const t = pendente?.tipo; limparPendente(); setPendente(null); ir(t === "senha" ? "esqueci" : "criar"); }}>Corrigir o e-mail</button>}
        {(etapa === "criar" || etapa === "esqueci" || etapa === "aceite-google") && <button type="button" className={texto} onClick={() => { esquecer(); setRascunho({ nome: "", email: "" }); ir("entrar"); }}>Voltar para entrar</button>}
      </form>
    </main>
  );
}
