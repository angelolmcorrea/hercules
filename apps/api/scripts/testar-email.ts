// Prova de entrega: manda um código de exemplo pela conta do Hércules.
// Uso: npx tsx scripts/testar-email.ts destino1@... destino2@...
// A senha de app é pedida na hora, não aparece na tela e não é gravada.
import { CONTATO_EMAIL } from "@hercules/shared";

const destinos = process.argv.slice(2);
if (destinos.length === 0) { console.error("Informe pelo menos um e-mail de destino."); process.exit(1); }

function lerEscondido(pergunta: string): Promise<string> {
  return new Promise((ok) => {
    const { stdin, stdout } = process;
    stdout.write(pergunta);
    if (stdin.isTTY) stdin.setRawMode(true);
    let texto = "";
    stdin.setEncoding("utf8").on("data", (pedaco: string) => {
      for (const c of pedaco) {
        if (c === "\u0003") process.exit(130);
        if (c === "\r" || c === "\n") {
          if (stdin.isTTY) stdin.setRawMode(false);
          stdin.pause().removeAllListeners("data");
          stdout.write("\n");
          return ok(texto);
        }
        texto = c === "\b" || c === "\u007f" ? texto.slice(0, -1) : texto + c;
      }
    });
  });
}

process.env.SMTP_HOST ||= "smtp.gmail.com";
process.env.SMTP_USER ||= CONTATO_EMAIL;
// O Google mostra a senha em grupos de 4; os espaços não fazem parte dela.
process.env.SMTP_PASS = (await lerEscondido(`Senha de app de ${process.env.SMTP_USER} (não aparece ao digitar): `)).replace(/\s/g, "");

const { enviarEmail } = await import("../src/lib/mailer.js");
const { emailCadastro } = await import("../src/lib/emails.js");
for (const para of destinos) {
  try {
    await enviarEmail(para, emailCadastro("123456"));
    console.log(`Enviado para ${para}`);
  } catch (e) {
    const { code, responseCode } = e as { code?: string; responseCode?: number };
    console.log(`FALHOU para ${para}: ${code ?? "erro"} ${responseCode ?? ""}`);
    process.exitCode = 1;
  }
}
process.exit();
