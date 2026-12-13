import { useEffect, useState } from "react";

interface Props {
  videoUrl?: string | null;
  imagens: string[];
  alt: string;
}

// Demonstração do exercício: vídeo MP4 em loop quando existe; senão alterna o par de imagens.
// autoPlay + muted + playsInline é o trio que o iOS exige para tocar sozinho, sem tela cheia.
export function DemoMidia({ videoUrl, imagens, alt }: Props) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (videoUrl || imagens.length < 2) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % imagens.length), 1200);
    return () => clearInterval(t);
  }, [videoUrl, imagens.length]);
  if (!videoUrl && imagens.length === 0) {
    return <div className="aspect-video w-full bg-neutral-800" />;
  }
  return (
    <div className="relative">
      {videoUrl ? (
        // Os MP4 trazem uma moldura embutida (40 px nas laterais, 22-24 px em cima/embaixo):
        // a imagem útil é 880x495 dentro de 960x540. scale 1,092 (= 960/880) a corta no player.
        <div className="aspect-video w-full overflow-hidden bg-black">
          <video
            key={videoUrl}
            src={videoUrl}
            aria-label={alt}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            className="h-full w-full scale-[1.092] object-contain"
          />
        </div>
      ) : (
        <img src={imagens[frame]} alt={alt} className="aspect-video w-full bg-white object-contain" />
      )}
      <span className="absolute bottom-3 right-3 rounded-full bg-black/50 px-3 py-1 text-xs text-white">
        demonstração
      </span>
    </div>
  );
}
