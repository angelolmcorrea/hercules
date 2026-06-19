import { toBlob } from "html-to-image";

// Captura um nó (1080×1920) em PNG. Aguarda as fontes (Anton) e um frame de layout.
// No iOS a primeira captura às vezes sai em branco (cache de imagens) — daí a 1ª
// passada descartada.
export async function gerarPng(node: HTMLElement, nome: string): Promise<File> {
  if (document.fonts?.ready) await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  const opts = { width: 1080, height: 1920, pixelRatio: 1, backgroundColor: "#0a0a0a", cacheBust: true };
  await toBlob(node, opts); // descartada (warm-up iOS)
  const blob = await toBlob(node, opts);
  if (!blob) throw new Error("Falha ao gerar a imagem.");
  return new File([blob], nome, { type: "image/png" });
}

export function podeCompartilharArquivo(file: File): boolean {
  return typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [file] });
}

export async function compartilharPng(file: File, title: string): Promise<void> {
  await navigator.share({ files: [file], title });
}

export function baixarPng(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
