import { toBlob } from "html-to-image";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { ehAndroid } from "./plataforma.ts";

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

export function somenteBase64(dataUrl: string): string {
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

export function ehCancelamento(e: unknown): boolean {
  return e instanceof Error && (e.name === "AbortError" || /cancell?ed/i.test(e.message));
}

function lerBase64(file: File): Promise<string> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(somenteBase64(String(leitor.result)));
    leitor.onerror = () => falha(leitor.error ?? new Error("Falha ao ler a imagem."));
    leitor.readAsDataURL(file);
  });
}

// Link blob: não baixa no WebView do Android; a folha do sistema já oferece salvar.
export const podeBaixar = (): boolean => !ehAndroid();

export function podeCompartilharArquivo(file: File): boolean {
  if (ehAndroid()) return true;
  return typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [file] });
}

export async function compartilharPng(file: File, title: string): Promise<void> {
  if (!ehAndroid()) {
    await navigator.share({ files: [file], title });
    return;
  }
  const { uri } = await Filesystem.writeFile({
    path: file.name, data: await lerBase64(file), directory: Directory.Cache,
  });
  await Share.share({ title, files: [uri] });
}

export function baixarPng(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
