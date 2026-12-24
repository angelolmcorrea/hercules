import type { AceiteInput } from "@hercules/shared";

const link = "text-acento underline";
export const ACEITE_VAZIO: AceiteInput = { maiorDe18ETermos: false, dadosSaudeELocal: false };
export const aceitou = (a: AceiteInput): boolean => a.maiorDe18ETermos && a.dadosSaudeELocal;

export function Aceites({ valor, aoMudar }: { valor: AceiteInput; aoMudar: (v: AceiteInput) => void }) {
  return (
    <div className="space-y-3 text-sm text-neutral-300">
      <label className="flex gap-3">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-acento" checked={valor.maiorDe18ETermos} onChange={(e) => aoMudar({ ...valor, maiorDe18ETermos: e.target.checked })} />
        <span>Tenho 18 anos ou mais e aceito os <a href="/termos" className={link}>Termos de uso</a>.</span>
      </label>
      <label className="flex gap-3">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-acento" checked={valor.dadosSaudeELocal} onChange={(e) => aoMudar({ ...valor, dadosSaudeELocal: e.target.checked })} />
        <span>Concordo com o uso dos meus dados de treino, peso, altura e localização nas corridas, como explica a <a href="/privacidade" className={link}>Política de privacidade</a>.</span>
      </label>
    </div>
  );
}
