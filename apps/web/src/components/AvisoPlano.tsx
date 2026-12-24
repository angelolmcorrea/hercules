import { Link } from "react-router-dom";
import { card } from "../lib/ui.ts";

export function AvisoPlano({ titulo, texto, para = "/assinatura", botao = "Ver assinatura" }: { titulo: string; texto: string; para?: string; botao?: string }) {
  return (
    <div className={`${card} p-5`}>
      <h2 className="font-bold">{titulo}</h2>
      <p className="mt-1 text-sm text-neutral-400">{texto}</p>
      <Link to={para} className="mt-4 block rounded-full bg-acento py-3 text-center font-bold text-black hover:bg-acento-escuro">{botao}</Link>
    </div>
  );
}
