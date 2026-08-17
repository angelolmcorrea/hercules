import { useEffect, useState } from "react";
import { urlMidia } from "../services/api.ts";

export function DemoImagens({ imagens, alt }: { imagens: string[]; alt: string }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (imagens.length < 2) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % imagens.length), 1200);
    return () => clearInterval(t);
  }, [imagens.length]);
  if (imagens.length === 0) {
    return <div className="aspect-video w-full bg-neutral-800" />;
  }
  return (
    <div className="relative">
      {/* Modulo tambem aqui: o componente nao tem key nas chamadas, entao trocar de
          exercicio reaproveita a instancia e o frame sobrevive apontando pra um indice
          que pode nao existir no array novo ate o proximo tick do intervalo. */}
      <img src={urlMidia(imagens[frame % imagens.length]!)} alt={alt} className="aspect-video w-full bg-white object-contain" />
      <span className="absolute bottom-3 right-3 rounded-full bg-black/50 px-3 py-1 text-xs text-white">
        demonstração
      </span>
    </div>
  );
}
