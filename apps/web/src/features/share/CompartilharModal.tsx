import { useEffect, useRef, useState, type ReactNode } from "react";
import { gerarPng, podeCompartilharArquivo, compartilharPng, baixarPng, ehCancelamento, podeBaixar } from "../../lib/share.ts";

// Renderiza `arte` (1080×1920) fora da tela, captura em PNG e mostra preview + ações.
export function CompartilharModal({ arte, nome, titulo, onFechar }: { arte: ReactNode; nome: string; titulo: string; onFechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);

  async function compartilhar(f: File) {
    setErroEnvio(null);
    try {
      await compartilharPng(f, titulo);
    } catch (e) {
      if (!ehCancelamento(e)) setErroEnvio("Não foi possível compartilhar a imagem.");
    }
  }

  useEffect(() => {
    let vivo = true;
    let objUrl: string | null = null;
    (async () => {
      try {
        if (!ref.current) return;
        const f = await gerarPng(ref.current, nome);
        if (!vivo) return;
        objUrl = URL.createObjectURL(f);
        setFile(f);
        setUrl(objUrl);
      } catch (e) {
        if (vivo) setErro((e as Error).message);
      }
    })();
    return () => { vivo = false; if (objUrl) URL.revokeObjectURL(objUrl); };
  }, [nome]);

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,.85)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 20 }}>
      {/* nó capturado, fora da tela */}
      <div style={{ position: "fixed", left: -10000, top: 0 }} aria-hidden>
        <div ref={ref}>{arte}</div>
      </div>

      {erro && <p className="text-red-300">{erro}</p>}
      {!erro && !url && <p className="text-neutral-300">Gerando imagem...</p>}
      {url && <img src={url} alt="prévia" style={{ maxHeight: "70vh", width: "auto", borderRadius: 16 }} />}

      <div className="mt-5 flex w-full max-w-sm flex-col gap-3">
        {erroEnvio && <p className="text-center text-sm text-red-300">{erroEnvio}</p>}
        {file && podeCompartilharArquivo(file) && (
          <button type="button" onClick={() => void compartilhar(file)} className="rounded-full bg-acento py-4 font-bold text-black">Compartilhar nos stories</button>
        )}
        {file && podeBaixar() && <button type="button" onClick={() => baixarPng(file)} className="rounded-full border border-neutral-600 py-3 font-semibold text-neutral-200">Baixar imagem</button>}
        <button type="button" onClick={onFechar} className="rounded-full py-3 font-semibold text-neutral-400">Fechar</button>
      </div>
    </div>
  );
}
