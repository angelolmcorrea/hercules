import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { telaSimples, tituloPagina } from "../lib/ui.ts";

export function LicencasPage() {
  const nav = useNavigate();
  const [texto, setTexto] = useState("Carregando...");

  useEffect(() => {
    fetch("/licencas.txt")
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setTexto)
      .catch(() => setTexto("Não foi possível carregar as licenças."));
  }, []);

  return (
    <main className={`${telaSimples} px-5 pb-10 pt-6`}>
      <button type="button" onClick={() => nav(-1)} className="text-neutral-400">← Voltar</button>
      <h1 className={`${tituloPagina} mt-4`}>Licenças</h1>
      <pre className="mt-4 whitespace-pre-wrap break-words font-sans text-sm text-neutral-300">{texto}</pre>
    </main>
  );
}
