import { useEffect, useRef, useState } from "react";
import { desenharBotaoGoogle, googleDisponivel, googleNativo, tokenGoogleNoApp } from "./google.ts";

export function BotaoGoogle({ aoReceber, aoFalhar, texto = "Entrar com Google" }: { aoReceber: (idToken: string) => Promise<void>; aoFalhar: (msg: string) => void; texto?: string }) {
  const alvo = useRef<HTMLDivElement>(null);
  const receber = useRef(aoReceber);
  receber.current = aoReceber;
  const [versao, setVersao] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const nativo = googleNativo();

  useEffect(() => {
    if (nativo || !googleDisponivel() || !alvo.current) return;
    const el = alvo.current;
    // Se o script não carregar, o botão some e o login por e-mail continua.
    void desenharBotaoGoogle(el, (t) => void receber.current(t).finally(() => setVersao((v) => v + 1))).catch(() => el.replaceChildren());
  }, [nativo, versao]);

  if (!googleDisponivel()) return null;
  if (!nativo) return <div ref={alvo} className="flex min-h-11 justify-center" />;

  async function tocar(): Promise<void> {
    setOcupado(true);
    try {
      const t = await tokenGoogleNoApp();
      if (t) await aoReceber(t);
    } catch { aoFalhar("Não foi possível entrar com o Google. Tente de novo."); }
    finally { setOcupado(false); }
  }
  return (
    <button type="button" disabled={ocupado} onClick={() => void tocar()} className="flex w-full items-center justify-center gap-3 rounded-full bg-white py-4 font-semibold text-black disabled:opacity-50">
      <img src="/google-g.svg" alt="" width={20} height={20} />{texto}
    </button>
  );
}
