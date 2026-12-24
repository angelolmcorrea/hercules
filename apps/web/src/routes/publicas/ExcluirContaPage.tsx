import { CONTATO_EMAIL } from "@hercules/shared";
import { useState, type FormEvent } from "react";
import { ApiError } from "../../services/api-error.ts";
import { btnPrimario, erro as erroCls, input } from "../../lib/ui.ts";
import { CampoCodigo } from "../../features/auth/CampoCodigo.tsx";
import { confirmarExclusao, excluirConta, login, logout, pedirCodigoExclusao } from "../../features/auth/auth.api.ts";
import { GERENCIAR_PLAY } from "../../features/plano/textos.ts";
import { limparAuth } from "../../features/auth/auth-offline.ts";
import { limparDadosLocais } from "../../features/auth/dados-locais.ts";
import { PaginaPublica } from "./PaginaPublica.tsx";

type Etapa = "email" | "codigo" | "usuario" | "pronto";

export function ExcluirContaPage() {
  const [etapa, setEtapa] = useState<Etapa>("email");
  const [email, setEmail] = useState("");
  const [pedido, setPedido] = useState("");
  const [codigo, setCodigo] = useState("");
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent): Promise<void> {
    e.preventDefault(); setMsg(null);
    if (etapa !== "email" && !window.confirm("Excluir a conta e todos os dados? Isso não pode ser desfeito.")) return;
    setOcupado(true);
    try {
      if (etapa === "email") { setPedido((await pedirCodigoExclusao(email)).pedido); setEtapa("codigo"); return; }
      if (etapa === "codigo") await confirmarExclusao({ pedido, codigo });
      else {
        await login(usuario.trim(), senha);
        try { await excluirConta({ senha }); } catch (erro) { await logout().catch(() => {}); throw erro; }
      }
      limparAuth(); await limparDadosLocais(); setEtapa("pronto");
    } catch (erro) { setMsg(erro instanceof ApiError ? erro.message : "Sem conexão. Tente de novo."); }
    finally { setOcupado(false); }
  }

  if (etapa === "pronto") return <PaginaPublica titulo="Conta excluída"><p>Sua conta do Hércules e os dados dela foram apagados. As cópias de segurança somem em até 35 dias.</p></PaginaPublica>;
  const pronto = etapa === "email" ? !!email : etapa === "codigo" ? codigo.length === 6 : !!usuario && !!senha;
  return (
    <PaginaPublica titulo="Excluir conta">
      <p>Aqui você exclui sua conta do Hércules, da Corrêa Info, sem precisar do app.</p>
      <p>São apagados na hora: perfil, fichas, treinos, corridas com trajeto e exercícios que você criou. Não dá para desfazer. As cópias de segurança somem em até 35 dias, e os registros de acesso (data, hora e IP), em 6 meses.</p>
      <p>Se você tem assinatura, excluir a conta não cancela a cobrança do Google. Cancele antes em <a className="text-acento underline" href={GERENCIAR_PLAY} target="_blank" rel="noreferrer">assinaturas da Play Store</a>.</p>
      <form onSubmit={(e) => void enviar(e)} className="max-w-xs space-y-3">
        {etapa === "email" && <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail da conta" autoComplete="email" className={input} />}
        {etapa === "codigo" && <><p className="text-sm">Se existir uma conta com esse e-mail, o código chega em instantes.</p><CampoCodigo pedido={pedido} valor={codigo} aoMudar={setCodigo} /></>}
        {etapa === "usuario" && <>
          <input value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="Usuário" autoCapitalize="none" className={input} />
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Senha" className={input} />
        </>}
        {msg && <p role="alert" className={erroCls}>{msg}</p>}
        <button type="submit" disabled={ocupado || !pronto} className={btnPrimario}>{etapa === "email" ? "Enviar código" : "Excluir minha conta"}</button>
        <button type="button" onClick={() => { setMsg(null); setEtapa(etapa === "usuario" ? "email" : "usuario"); }} className="w-full py-2 text-sm underline">{etapa === "usuario" ? "Usar e-mail" : "Minha conta é antiga e entra com usuário"}</button>
      </form>
      <p className="text-sm">Não conseguiu? Escreva para <a className="text-acento underline" href={`mailto:${CONTATO_EMAIL}`}>{CONTATO_EMAIL}</a>.</p>
    </PaginaPublica>
  );
}
