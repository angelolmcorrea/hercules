process.env.CADASTRO_ABERTO = "true";
process.env.GOOGLE_CLIENT_ID = "teste";
process.env.SMTP_HOST = "";
const { buildApp } = await import("../src/app.js");
const { pool } = await import("../src/db/pool.js");
const { config } = await import("../src/config.js");
const { emailsDeTeste } = await import("../src/lib/mailer.js");
const { trocarVerificadorNoTeste } = await import("../src/lib/google.js");
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(config.databaseUrl)) throw new Error("smoke só roda em banco local");

const app = buildApp(); await app.ready();
let falhas = 0;
function check(n: string, ok: boolean, extra?: unknown): void { console.log(`${ok ? "OK   " : "FALHA"} ${n}`, ok ? "" : extra ?? ""); if (!ok) falhas++; }
type Metodo = "GET" | "POST" | "DELETE";
let ip = 1;
// IP novo por chamada, salvo quando o teste é do próprio limite.
async function chamar(method: Metodo, url: string, payload?: object, token?: string, origem = "https://localhost", deIp = `10.9.${Math.floor(ip / 250)}.${ip++ % 250}`) {
  const r = await app.inject({ method, url: `/api/v1${url}`, payload, headers: { origin: origem, "x-forwarded-for": deIp, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  return { status: r.statusCode, corpo: (r.body ? r.json() : {}) as Record<string, any> };
}
const esperar = (ms = 150) => new Promise((r) => setTimeout(r, ms));
const codigoPara = (email: string): string => emailsDeTeste.filter((e) => e.para === email).at(-1)?.texto.match(/\b\d{6}\b/)?.[0] ?? "sem-codigo";
const t = Date.now();
const em = (n: string) => `smoke_${n}_${t}@exemplo.com`;
const aceite = { maiorDe18ETermos: true, dadosSaudeELocal: true };
const cad = (email: string, senha = "senha-boa-1") => ({ nome: "Ana Teste", email, senha, ...aceite });

// cadastro
const a = em("a");
check("sem aceite => 422", (await chamar("POST", "/cadastro", { ...cad(a), dadosSaudeELocal: false })).status === 422);
check("senha curta => 422", (await chamar("POST", "/cadastro", cad(a, "1234567"))).status === 422);
const p1 = await chamar("POST", "/cadastro", cad(` ${a.toUpperCase()} `));
check("cadastro => 202 com pedido", p1.status === 202 && typeof p1.corpo.pedido === "string", p1);
const cod1 = codigoPara(a);
check("código errado => 422", (await chamar("POST", "/cadastro/confirmar", { pedido: p1.corpo.pedido, codigo: cod1 === "000000" ? "111111" : "000000" })).status === 422);
const intruso = await chamar("POST", "/cadastro", cad(a, "senha-do-intruso"));
const codIntruso = codigoPara(a);
check("código de outro pedido não serve", (await chamar("POST", "/cadastro/confirmar", { pedido: p1.corpo.pedido, codigo: codIntruso === cod1 ? "999999" : codIntruso })).status === 422);
const dupla = await Promise.all([1, 2].map(() => chamar("POST", "/cadastro/confirmar", { pedido: p1.corpo.pedido, codigo: cod1 })));
check("código certo duas vezes ao mesmo tempo cria uma conta", dupla.map((r) => r.status).sort().join() === "200,422", dupla.map((r) => r.status));
const tokenA = dupla.find((r) => r.status === 200)!.corpo.token as string;
check("pedido do intruso não toma a conta", (await chamar("POST", "/cadastro/confirmar", { pedido: intruso.corpo.pedido, codigo: codIntruso })).status === 422);
const eu = await chamar("GET", "/auth/check", undefined, tokenA);
check("conta nova: nome, método e boas-vindas", eu.corpo.usuario === "Ana Teste" && eu.corpo.metodo === "email" && eu.corpo.boasVindas === true && !eu.corpo.admin, eu.corpo);
const repetido = await chamar("POST", "/cadastro", cad(a));
check("e-mail repetido responde igual e avisa por e-mail", repetido.status === 202 && typeof repetido.corpo.pedido === "string" && emailsDeTeste.at(-1)!.assunto.includes("já tem conta"), repetido);
const muitas = await chamar("POST", "/cadastro", cad(em("tent")));
for (let i = 0; i < 5; i++) await chamar("POST", "/cadastro/confirmar", { pedido: muitas.corpo.pedido, codigo: codigoPara(em("tent")) === "000000" ? "111111" : "000000" });
check("depois de 5 erros nem o código certo vale", (await chamar("POST", "/cadastro/confirmar", { pedido: muitas.corpo.pedido, codigo: codigoPara(em("tent")) })).status === 422);
const venc = await chamar("POST", "/cadastro", cad(em("venc")));
await pool!.query(`UPDATE codigos_email SET expira_em = now() - interval '1 second' WHERE id = $1`, [venc.corpo.pedido]);
check("código vencido => 422", (await chamar("POST", "/cadastro/confirmar", { pedido: venc.corpo.pedido, codigo: codigoPara(em("venc")) })).status === 422);

// boas-vindas
check("dias inválidos => 422", (await chamar("POST", "/conta/boas-vindas", { dias: 5 }, tokenA)).status === 422);
await Promise.all([chamar("POST", "/conta/boas-vindas", { dias: 3 }, tokenA), chamar("POST", "/conta/boas-vindas", { dias: 3 }, tokenA)]);
const rotinas = (await chamar("GET", "/rotinas", undefined, tokenA)).corpo as unknown as { id: string; diasSemana: number[] }[];
check("3 fichas, sem duplicar", rotinas.length === 3 && rotinas.map((r) => r.diasSemana[0]).join() === "1,3,5", rotinas);
const det = (await chamar("GET", `/rotinas/${rotinas[0]!.id}`, undefined, tokenA)).corpo;
check("ficha com 5 exercícios de 3 séries", det.exercicios.length === 5 && det.exercicios.every((e: any) => e.series.length === 3), det.exercicios?.length);

type Tr = { nome: string; ativo: boolean; fichas: unknown[] };
const prontos = (r: { corpo: unknown }) => (r.corpo as Tr[]).map((x) => `${x.nome}${x.ativo ? "*" : ""}:${x.fichas.length}`).join();
const trA = await chamar("GET", "/treinos", undefined, tokenA);
check("três treinos prontos, o escolhido ativo, sem duplicar", prontos(trA) === "Treino 2 dias:2,Treino 3 dias*:3,Treino 4 dias:4", prontos(trA));
await chamar("POST", "/conta/boas-vindas", { dias: 2 }, tokenA);
check("repetir com outra escolha não muda nada", prontos(await chamar("GET", "/treinos", undefined, tokenA)) === prontos(trA));

// senha
check("login por e-mail", (await chamar("POST", "/login", { usuario: a, senha: "senha-boa-1" })).status === 200);
const semConta = await chamar("POST", "/senha/codigo", { email: em("ninguem") });
const comConta = await chamar("POST", "/senha/codigo", { email: a }); await esperar();
check("recuperação responde igual com e sem conta", semConta.status === comConta.status && semConta.corpo.pedido.length === comConta.corpo.pedido.length && !emailsDeTeste.some((e) => e.para === em("ninguem")));
check("código de senha não serve para excluir", (await chamar("POST", "/conta/exclusao/confirmar", { pedido: comConta.corpo.pedido, codigo: codigoPara(a) })).status === 422);
const redef = await chamar("POST", "/senha/redefinir", { pedido: comConta.corpo.pedido, codigo: codigoPara(a), senhaNova: "senha-nova-2" });
check("redefinir entra de novo", redef.status === 200 && !!redef.corpo.token, redef);
check("redefinir derruba o acesso antigo", (await chamar("GET", "/auth/check", undefined, tokenA)).status === 401);
check("senha antiga não entra", (await chamar("POST", "/login", { usuario: a, senha: "senha-boa-1" })).status === 401);
const tokenA2 = redef.corpo.token as string;

// google (verificador falso; a conferência real é manual)
let pessoa = { sub: `g_${t}`, email: em("g"), email_verified: true, name: "Gil Google", nonce: "" };
trocarVerificadorNoTeste(async () => ({ ...pessoa }));
const nonce = async () => { pessoa = { ...pessoa, nonce: (await chamar("GET", "/login/google/nonce")).corpo.nonce as string }; };
await nonce();
const falta = await chamar("POST", "/login/google", { idToken: "x" });
check("google novo pede aceite", falta.status === 409 && falta.corpo.motivo === "aceite", falta);
check("google novo no site manda para o app", (await chamar("POST", "/login/google", { idToken: "x", aceite }, undefined, "https://hercules.correainfo.com.br")).corpo.motivo === "so-no-app");
const criouG = await chamar("POST", "/login/google", { idToken: "x", aceite });
check("google com aceite cria a conta", criouG.status === 200, criouG);
await chamar("POST", "/conta/boas-vindas", { dias: null }, criouG.corpo.token);
const trG = await chamar("GET", "/treinos", undefined, criouG.corpo.token);
check("quem pula recebe os três, nenhum ativo", prontos(trG) === "Treino 2 dias:2,Treino 3 dias:3,Treino 4 dias:4", prontos(trG));
check("e a lista de fichas fica vazia", ((await chamar("GET", "/rotinas", undefined, criouG.corpo.token)).corpo as unknown as unknown[]).length === 0);
check("mesmo token de novo => 401", (await chamar("POST", "/login/google", { idToken: "x" })).status === 401);
await nonce();
check("google existente entra pelo site", (await chamar("POST", "/login/google", { idToken: "x" }, undefined, "https://hercules.correainfo.com.br")).status === 200);
check("conta google não entra com senha", (await chamar("POST", "/login", { usuario: em("g"), senha: "qualquer-1" })).status === 401);
await chamar("POST", "/cadastro", cad(em("g")));
check("cadastro por e-mail em conta google orienta por e-mail", emailsDeTeste.at(-1)!.texto.includes("entra com o Google"));
const pessoaG = pessoa;
pessoa = { ...pessoa, sub: `outro_${t}`, email: a }; await nonce();
check("google com e-mail de conta por senha é recusado", (await chamar("POST", "/login/google", { idToken: "x", aceite })).corpo.motivo === "outro-metodo");
pessoa = { ...pessoaG, sub: `nv_${t}`, email: em("nv"), email_verified: false }; await nonce();
check("e-mail não verificado no google => 401", (await chamar("POST", "/login/google", { idToken: "x", aceite })).status === 401);

// cadastro fechado
(config as { cadastroAberto: boolean }).cadastroAberto = false;
check("fechado: e-mail", (await chamar("POST", "/cadastro", cad(em("f")))).status === 403);
pessoa = { ...pessoaG, sub: `f_${t}`, email: em("f") }; await nonce();
check("fechado: google", (await chamar("POST", "/login/google", { idToken: "x", aceite })).corpo.motivo === "cadastro-fechado");
(config as { cadastroAberto: boolean }).cadastroAberto = true;

// limites
const lim = em("lim"); let ultimo = 0;
for (let i = 0; i < 6; i++) ultimo = (await chamar("POST", "/senha/codigo", { email: lim })).status;
check("6º código no dia para o mesmo e-mail => 429", ultimo === 429, ultimo);
for (let i = 0; i < 5; i++) await chamar("POST", "/login", { usuario: a, senha: "errada-123" }, undefined, undefined, "10.200.0.1");
check("5 erros bloqueiam a conta naquela conexão", (await chamar("POST", "/login", { usuario: a, senha: "senha-nova-2" }, undefined, undefined, "10.200.0.1")).status === 429);
check("mesma conexão, outra pessoa entra", (await chamar("POST", "/login", { usuario: "angelo", senha: "142536" }, undefined, undefined, "10.200.0.1")).status === 200);

// exclusão com tudo dentro
const idA = (await chamar("GET", "/auth/check", undefined, tokenA2)).corpo.id as string;
await pool!.query(`INSERT INTO exercicios (id, nome, origem, usuario_id) VALUES ($1, 'Próprio', 'proprio', $2)`, [`ex_${t}`, idA]);
await pool!.query(`INSERT INTO rotina_exercicios (id, rotina_id, exercicio_id, posicao) VALUES ($1, $2, $3, 9)`, [`re_${t}`, rotinas[0]!.id, `ex_${t}`]);
await pool!.query(`INSERT INTO sessoes (id, usuario_id, status) VALUES ($1, $2, 'concluida')`, [`se_${t}`, idA]);
await pool!.query(`INSERT INTO series_registradas (id, sessao_id, exercicio_id, exercicio_nome, posicao_ex, num_serie) VALUES ($1, $2, $3, 'Próprio', 0, 1)`, [`sr_${t}`, `se_${t}`, `ex_${t}`]);
await pool!.query(`INSERT INTO perfil (id, usuario_id, peso_kg) VALUES ($1, $2, 70)`, [`pe_${t}`, idA]);
const corrida = await chamar("POST", "/corridas", { id: `co_${t}` }, tokenA2);
check("corrida de teste criada", corrida.status < 300, corrida);
check("excluir com senha errada => 401", (await chamar("DELETE", "/conta", { senha: "errada-123" }, tokenA2)).status === 401);
check("excluir com senha certa => 204", (await chamar("DELETE", "/conta", { senha: "senha-nova-2" }, tokenA2)).status === 204);
const { rows: tabelas } = await pool!.query<{ t: string }>(`SELECT table_name AS t FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'usuario_id'`);
for (const { t: tab } of tabelas) {
  const { rows } = await pool!.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${tab} WHERE usuario_id = $1`, [idA]);
  check(`nada sobra em ${tab}`, rows[0]!.n === 0, rows[0]);
}
const exc = await chamar("POST", "/conta/exclusao/codigo", { email: em("g") }); await esperar();
check("exclusão pela web com código, em conta google", (await chamar("POST", "/conta/exclusao/confirmar", { pedido: exc.corpo.pedido, codigo: codigoPara(em("g")) })).status === 204);
check("conta google sumiu, sem sobrar o e-mail", (await pool!.query(`SELECT email FROM usuarios WHERE email = $1 UNION ALL SELECT email FROM envios_email WHERE email = $1 UNION ALL SELECT email FROM codigos_email WHERE email = $1`, [em("g")])).rowCount === 0);
const adm = (await chamar("POST", "/login", { usuario: "angelo", senha: "142536" })).corpo.token as string;
const { rows: admins } = await pool!.query<{ n: number }>(`SELECT count(*)::int AS n FROM usuarios WHERE admin`);
if (admins[0]!.n === 1) check("último admin não se exclui", (await chamar("DELETE", "/conta", { senha: "142536" }, adm)).status === 422);
check("conta antiga não vê boas-vindas", (await chamar("GET", "/auth/check", undefined, adm)).corpo.boasVindas === false);

await pool!.query(`DELETE FROM usuarios WHERE email LIKE 'smoke\\_%'`);
await pool!.query(`DELETE FROM codigos_email WHERE email LIKE 'smoke\\_%'`);
await pool!.query(`DELETE FROM envios_email WHERE ip LIKE '10.9.%'`);
console.log(falhas === 0 ? "\nTODOS OS CHECKS PASSARAM" : `\n${falhas} FALHAS`);
await app.close(); await pool!.end(); process.exit(falhas === 0 ? 0 : 1);
