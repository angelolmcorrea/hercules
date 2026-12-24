import { ehAndroid } from "../../lib/plataforma.ts";
import { nonceGoogle } from "./auth.api.ts";

export const CLIENTE_GOOGLE: string = import.meta.env?.VITE_GOOGLE_CLIENT_ID ?? "";

// App: tela nativa do Android. Devolve null se a pessoa fechar.
export async function tokenGoogleNoApp(): Promise<string | null> {
  const { SocialLogin } = await import("@capgo/capacitor-social-login");
  await SocialLogin.initialize({ google: { webClientId: CLIENTE_GOOGLE, mode: "online" } });
  try {
    const { result } = await SocialLogin.login({ provider: "google", options: { nonce: await nonceGoogle(), style: "standard" } });
    return result.responseType === "online" ? result.idToken : null;
  } catch (e) {
    if (/cancel/i.test((e as Error).message ?? "")) return null;
    throw e;
  }
}

interface Gis {
  accounts: { id: {
    initialize: (o: { client_id: string; nonce: string; callback: (r: { credential: string }) => void }) => void;
    renderButton: (el: HTMLElement, o: object) => void;
  } };
}

// Site: o Google exige o botão desenhado por ele.
export async function desenharBotaoGoogle(el: HTMLElement, aoReceber: (idToken: string) => void): Promise<void> {
  const w = window as unknown as { google?: Gis };
  if (!w.google?.accounts) {
    await new Promise<void>((ok, erro) => {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.onload = () => ok();
      s.onerror = () => erro(new Error("Google indisponível"));
      document.head.append(s);
    });
  }
  w.google!.accounts.id.initialize({ client_id: CLIENTE_GOOGLE, nonce: await nonceGoogle(), callback: (r) => aoReceber(r.credential) });
  el.replaceChildren();
  w.google!.accounts.id.renderButton(el, { theme: "outline", size: "large", shape: "pill", text: "signin_with", locale: "pt-BR", width: 320 });
}

export const googleDisponivel = (): boolean => CLIENTE_GOOGLE !== "";
export const googleNativo = ehAndroid;
