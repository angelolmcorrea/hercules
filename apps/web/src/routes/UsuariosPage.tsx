import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { listarUsuarios, criarUsuario, excluirUsuario, resetarSenha, definirAdmin } from "../features/auth/usuarios.api.ts";
import { tela, card, input, btnPrimario, tituloPagina } from "../lib/ui.ts";

export function UsuariosPage() {
  const qc = useQueryClient();
  const { data: usuarios } = useQuery({ queryKey: ["usuarios"], queryFn: listarUsuarios });
  const [nome, setNome] = useState(""); const [senha, setSenha] = useState(""); const [admin, setAdmin] = useState(false);
  const [erro, setErro] = useState("");
  const inval = () => qc.invalidateQueries({ queryKey: ["usuarios"] });
  const criar = useMutation({ mutationFn: () => criarUsuario(nome.toLowerCase().trim(), senha, admin),
    onSuccess: () => { setNome(""); setSenha(""); setAdmin(false); setErro(""); void inval(); },
    onError: (e) => setErro((e as Error).message) });
  const excluir = useMutation({ mutationFn: (id: string) => excluirUsuario(id), onSuccess: inval, onError: (e) => setErro((e as Error).message) });
  const promover = useMutation({ mutationFn: (p: { id: string; admin: boolean }) => definirAdmin(p.id, p.admin), onSuccess: inval, onError: (e) => setErro((e as Error).message) });

  return (
    <main className={tela}>
      <header className="px-5 pt-10"><Link to="/mais" className="text-sm text-neutral-400">‹ Mais</Link><h1 className={`${tituloPagina} mt-1`}>Usuários</h1></header>
      <section className="px-5 pt-6">
        <div className={`${card} flex flex-col gap-3 p-5`}>
          <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="usuário" className={input} />
          <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="senha" className={input} />
          <label className="flex items-center gap-2 text-sm text-neutral-300"><input type="checkbox" checked={admin} onChange={(e) => setAdmin(e.target.checked)} /> admin</label>
          <button type="button" onClick={() => criar.mutate()} disabled={criar.isPending} className={btnPrimario}>Cadastrar</button>
          {erro && <p className="text-sm text-amber-300">{erro}</p>}
        </div>
      </section>
      <section className="px-5 pt-4">
        <ul className="flex flex-col gap-2">
          {usuarios?.map((u) => (
            <li key={u.id} className={`${card} flex items-center justify-between p-4`}>
              <span className="font-semibold">{u.usuario}{u.admin && <span className="ml-2 text-xs text-acento">admin</span>}
                {u.metodo !== "usuario" && <span className="block break-all text-xs font-normal text-neutral-500">{u.email} · {u.metodo}</span>}</span>
              <span className="flex gap-2 text-sm">
                {u.metodo !== "google" && <button type="button" onClick={() => { const s = window.prompt("Nova senha"); if (s) void resetarSenha(u.id, s).catch((e) => setErro((e as Error).message)); }} className="text-neutral-400">reset</button>}
                <button type="button" onClick={() => promover.mutate({ id: u.id, admin: !u.admin })} className="text-neutral-400">{u.admin ? "rebaixar" : "promover"}</button>
                <button type="button" onClick={() => { if (window.confirm(`Excluir ${u.usuario} e todos os dados dele?`)) excluir.mutate(u.id); }} className="text-red-300">excluir</button>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
