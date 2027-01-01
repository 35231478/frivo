/**
 * Avisar o cliente do atraso pela conversa, no PostgreSQL real:
 *  1. o banco de frases: cada uma passa pelo chat com o modelo simulado, que manda os nomes como foram ditos, com o erro
 *     junto. O cartão é conferido (a OS, a previsão, para quem), o acerto é medido, nada sai e nenhuma tabela muda;
 *  2. o Confirmar: o e-mail sai uma vez, igual ao do cartão, e a agenda não muda.
 * O documento docs/frivo-ia/avisar-atraso-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-avisar-atraso-frases-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { criptografar } from "@/lib/crypto";
import { permissoesTotais, PRESETS } from "@/lib/permissoes";
import type { PropostaIA } from "@/lib/ia/proposta";
import { AGORA } from "./helpers/prova-ia/semente-fechar-os";
import { falaPede } from "@/lib/ia/falhas";
import { FRASES_ATRASO, NAO_PEDE_AVISO, PARECIDAS, semearFrasesAtraso, type Dito, type Frase } from "./helpers/prova-ia/frases-avisar-atraso";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_avisar_atraso_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const META = 0.98;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/eventos", async (orig) => ({ ...(await orig<typeof import("@/lib/push/eventos")>()), agendarPush: () => {} }));
const correio = vi.hoisted(() => ({ enviados: [] as any[], falha: null as string | null }));
vi.mock("resend", () => ({ Resend: class { emails = { send: async (m: any) => { if (correio.falha) return { error: { message: correio.falha } }; correio.enviados.push(m); return { data: { id: "1" } }; } }; } }));

const cru = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const trechos = (d: Dito) => [d.os, d.cliente, d.servico, d.tecnico, d.motivo].filter((x): x is string => !!x);

const FERRAMENTA = "preparar_aviso_atraso";

/** O que a pessoa vê no cartão: a OS, a previsão, para quem e a mensagem inteira */
function lido(p: PropostaIA) {
  const linha = (campo: string) => p.linhas.find((l) => l.startsWith(`${campo}: `))?.slice(campo.length + 2);
  const aPartir = p.linhas.findIndex((l) => l.startsWith("Mensagem: "));
  return { os: linha("OS")!.split(",")[0], previsao: linha("Previsão de chegada")!.split(" às ")[1], para: linha("Para"), mensagem: p.linhas.slice(aPartir).join(" ") };
}
function resultadoDe(c: Frase["certo"], veio: any): string {
  if ("escolher" in c) return `Pergunta qual ${c.escolher}: ${veio.opcoes.join("; ")}`;
  if ("faltando" in c) return `Pergunta ${veio.faltando}`;
  if ("erro" in c) return `Avisa: ${veio.erro}`;
  return `${veio.os} · chegada às ${veio.previsao} · para ${veio.para}`;
}
const ABERTURA = [
  "# Avisar o cliente do atraso: as frases de teste", "",
  "Gerado pelo teste `tests/unit/frivo-ia-avisar-atraso-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, OS e pessoas são fictícios.", "",
  "**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha a visita de hoje, calcula a previsão e, na dúvida, pergunta.", "",
  "**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.", "",
  "**Como o acerto foi medido:** em quatro levas, cada uma medida antes de corrigir. A primeira é de quem escreveu a regra. As outras três são de quem não viu o código. A tabela seguinte mostra o resultado depois das correções.", "",
  "| Leva | Frases | Certas na primeira medição | O que foi corrigido depois |", "| --- | --- | --- | --- |",
  "| 1 | 55 | 54 | Nada. |",
  "| 2, cega | 50 | 20 | A regra que confere o pedido dependia de poucos verbos. Agora vale dizer algo a alguém e falar em atraso, chegada ou hora. |",
  "| 3, cega | 40 | 28 | Mais jeitos de dizer e mais erros de digitação. Nome com duas letras trocadas (`santa calra`) passa a ser achado. |",
  "| 4, cega | 40 | 34 | `p/ eles`, `com eles por escrito`, `manda resposta`. |", "",
  `**O outro lado:** em ${NAO_PEDE_AVISO.length} perguntas e pedidos que não são aviso de atraso, também de quem não viu o código, a regra deixou passar ${PARECIDAS.length}. Nesses, quem escolhe a ferramenta é a IA, e nada sai sem o Confirmar.`, "",
];

describe.skipIf(!URL_PG)("Frivo IA: avisar o cliente do atraso (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const contexto = async () => ({ ...(await (await import("@/lib/ia/contexto-server")).contextoDaSessao())!, agora: AGORA });
  const preparar = async (entrada: Dito) => (await (await import("@/lib/ia/ferramentas")).executarFerramenta(FERRAMENTA, { ...entrada }, await contexto()) as any).dados;
  const entrar = (extra: Record<string, unknown> = {}) => { sessao.atual = { user: { id: "u-e1", name: "Gestão", email: "x@x.exemplo", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), ...extra } }; };
  async function falar(x: Pick<Frase, "fala" | "dito">) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta: FERRAMENTA, entrada: { ...x.dito } }]);
    const r = await responderPergunta({ pergunta: x.fala, ctx: await contexto(), cliente, historico: [] });
    return { ...r, paraOModelo: JSON.stringify(pedidos) };
  }
  async function confirmar(token: string, extra: Record<string, unknown> = {}) {
    const mod = await import("@/app/api/ia/acoes/route");
    const res = await mod.POST(new NextRequest("http://localhost/api/ia/acoes", { method: "POST", body: JSON.stringify({ token, ...extra }), headers: { "content-type": "application/json" } }));
    return { status: res.status, json: await res.json().catch(() => null) as any };
  }
  async function banco(): Promise<Record<string, string>> {
    const tabelas: { t: string }[] = await prisma.$queryRawUnsafe(`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = '${SCHEMA}' AND table_type = 'BASE TABLE' ORDER BY 1`);
    const partes = tabelas.map(({ t }) => `SELECT '${t}' AS t, count(*)::text || ':' || coalesce(md5(string_agg(x::text, '|' ORDER BY x::text)), '') AS h FROM "${SCHEMA}"."${t}" x`);
    const l: { t: string; h: string }[] = await prisma.$queryRawUnsafe(partes.join(" UNION ALL "));
    return Object.fromEntries(l.map((x) => [x.t, x.h]));
  }

  beforeAll(async () => {
    process.env.AUTH_SECRET = "segredo-de-teste";
    vi.stubEnv("NEXTAUTH_URL", "http://localhost");
    vi.stubEnv("ENCRYPTION_KEY", "chave-de-teste");
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    prisma = (await import("@/lib/prisma")).prisma;
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await semearFrasesAtraso(prisma, { chaveEmail: criptografar("chave-ficticia") });
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    vi.stubGlobal("fetch", vi.fn(async (u: unknown) => { throw new Error(`chamada para fora: ${String(u)}`); }));
    correio.enviados = []; correio.falha = null;
    entrar();
  });
  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (segredoAntes === undefined) delete process.env.AUTH_SECRET; else process.env.AUTH_SECRET = segredoAntes;
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("as frases: cada trecho está na fala como foi dito, e são pelo menos 60 diferentes", () => {
    expect(new Set(FRASES_ATRASO.map((x) => x.fala)).size).toBeGreaterThanOrEqual(60);
    for (const x of FRASES_ATRASO) for (const t of trechos(x.dito)) if (!/quatrocentos/.test(x.fala) || !/^\d+$/.test(t)) expect(cru(x.fala), `${x.fala} -> ${t}`).toContain(cru(t));
  });

  it("consulta e outro pedido com palavras parecidas não passam como pedido de aviso", () => {
    expect(NAO_PEDE_AVISO.filter((x) => falaPede(FERRAMENTA, x))).toEqual(PARECIDAS);
  });

  it("o acerto do cartão em cada frase: a meta é 98%, nenhum e-mail sai e nenhuma tabela muda", async () => {
    const antes = await banco();
    const porJeito = new Map<string, { certas: number; total: number }>();
    const erradas: string[] = [], linhas: string[] = [];
    for (const x of FRASES_ATRASO) {
      const r = await falar(x);
      expect(r.paraOModelo + JSON.stringify(r)).not.toContain("SIGILOSO");
      const p = r.propostas?.[0], c = x.certo;
      if (p) expect(r.paraOModelo).not.toContain(p.token);
      // O cartão ou a pergunta que a pessoa vê: se o pedido foi barrado antes da ferramenta, a resposta não traz nenhum dos dois
      const veio: any = p ? lido(p) : await preparar(x.dito);
      const barrada = !p && r.paraOModelo.includes("não pediu esta ação");
      const certa = !barrada && ("escolher" in c ? !p && String(veio.escolher ?? "").startsWith(c.escolher) && veio.opcoes.length === c.opcoes.length && c.opcoes.every((o) => veio.opcoes.some((v: string) => v.startsWith(o)))
        : "faltando" in c ? !p && String(veio.faltando ?? "").startsWith(c.faltando)
          : "erro" in c ? !p && cru(String(veio.erro ?? "")).includes(cru(c.erro))
            : !!p && veio.os === c.os && veio.previsao === c.previsao && veio.para === c.para && veio.mensagem.includes(`às ${c.previsao}`) && (!c.mensagem || veio.mensagem.includes(c.mensagem)) && (!!c.mensagem || !veio.mensagem.includes("Motivo")));
      const j = porJeito.get(x.jeito) ?? { certas: 0, total: 0 };
      j.total++;
      if (certa) j.certas++;
      else erradas.push(`${x.fala}${barrada ? " (BARRADA)" : ""}\n     veio ${JSON.stringify(veio)} ${JSON.stringify(p?.avisos ?? [])}\n    certo ${JSON.stringify(c)}`);
      porJeito.set(x.jeito, j);
      linhas.push(`| ${linhas.length + 1} | ${x.jeito} | ${x.fala} | ${certa ? resultadoDe(c, veio) : "Errou"} |`);
    }
    expect(await banco()).toEqual(antes);
    expect(correio.enviados).toEqual([]);
    const certas = [...porJeito.values()].reduce((s, n) => s + n.certas, 0), total = FRASES_ATRASO.length;
    if (process.env.PLACAR) console.log([`ACERTO ${certas} de ${total}`, ...[...porJeito].map(([j, n]) => `${j}: ${n.certas} de ${n.total}`), ...erradas].join("\n"));
    const doc = [
      ...ABERTURA, "| Jeito de falar | Cartão certo |", "| --- | --- |", ...[...porJeito].map(([j, n]) => `| ${j} | ${n.certas} de ${n.total} |`), `| Todas | ${certas} de ${total} |`,
      "", "## Frase por frase", "", "| # | Jeito | Frase | O que o chat prepara |", "| --- | --- | --- | --- |", ...linhas, "",
    ].join("\n");
    const arquivo = path.join(RAIZ, "docs/frivo-ia/avisar-atraso-frases.md");
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(certas / total, erradas.join("\n")).toBeGreaterThanOrEqual(META);
    expect(readFileSync(arquivo, "utf8")).toBe(doc);
  }, 180_000);

  const cartao = async (entrada: Dito): Promise<PropostaIA> => (await preparar(entrada)).proposta;
  const PARA = "manutencao@santaclara.exemplo, diretoria@santaclara.exemplo";
  const historico = (acao: string) => prisma.osHistorico.count({ where: { ordemServicoId: "os-401", acao } });

  it("o cartão mostra o destinatário e a mensagem inteira; confirmar duas vezes envia uma; a agenda não muda e não há Desfazer", async () => {
    const p = await cartao({ cliente: "santa clara", atraso: 40, motivo: "trânsito" });
    expect(p.linhas).toEqual([
      "OS: OS-401, Santa Clara", "Visita: Split da UTI sem gelar, 15/12 às 11:00", "Quem executa: Rafael Lima", "Previsão de chegada: 15/12 às 11:40", `Para: ${PARA}`,
      "Assunto: Atraso na visita de hoje · Gelo Bom Climatização",
      "Mensagem: Olá, Santa Clara. A equipe vai chegar depois do horário marcado para a visita da ordem de serviço OS-401. Nova previsão de chegada: terça-feira, 15/12/2026 às 11:40. Para outro horário, responda a este e-mail. Local: Sede Motivo: trânsito",
    ]);
    expect(p.avisos).toEqual(["A agenda não muda: a visita continua em 15/12 às 11:00."]);
    const [a, b] = await Promise.all([confirmar(p.token), confirmar(p.token)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const ok = a.status === 200 ? a : b;
    expect(ok.json.feito).toMatchObject({ texto: `Aviso de atraso da OS-401 enviado para ${PARA}: previsão de chegada às 11:40.`, href: "/ordens/os-401" });
    expect(ok.json.feito.desfazer).toBeUndefined();
    expect(correio.enviados).toHaveLength(1);
    const e = correio.enviados[0], corpo = String(e.html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect([e.to, e.cc, e.subject].flat()).toEqual(["manutencao@santaclara.exemplo", "diretoria@santaclara.exemplo", "Atraso na visita de hoje · Gelo Bom Climatização"]);
    // O que o cartão mostrou é o que sai
    for (const trecho of ["A equipe vai chegar depois do horário marcado", "terça-feira, 15/12/2026 às 11:40", "trânsito", "Para outro horário, responda a este e-mail."]) expect(corpo).toContain(trecho);
    const v = await prisma.atividadeOs.findUnique({ where: { id: "os-401-v1" } });
    expect([v.dataAgendada.toISOString(), v.status]).toEqual(["2026-12-15T14:00:00.000Z", "AGENDADA"]);
    expect(await historico("Cliente avisado do atraso")).toBe(1);

    // O segundo aviso do dia diz que já houve um (a hora do histórico é a do banco, e não a da prova)
    await prisma.osHistorico.updateMany({ where: { ordemServicoId: "os-401" }, data: { criadoEm: AGORA } });
    const q = await cartao({ cliente: "santa clara", chegada: "12:10" });
    expect(q.avisos[0]).toBe("Cliente já avisado do atraso hoje, às 10:00.");
  });

  it("a mensagem escrita pela empresa é a que o cartão mostra; mudou depois do cartão, nada sai", async () => {
    const modelo = { nome: "Atraso na visita", assunto: "{{empresa_nome}}: chegada às novas horas", corpo: "<p>Prezado {{cliente_nome}},</p><p>a visita {{numero_os}} passa para {{data_visita}}.</p>", ativo: true };
    await prisma.emailTemplate.create({ data: { empresaId: "e1", tipo: "VISITA_ATRASO", ...modelo } });
    const p = await cartao({ cliente: "santa clara", atraso: 30 });
    expect(p.linhas.at(-1)).toBe("Mensagem: Prezado Santa Clara, a visita OS-401 passa para terça-feira, 15/12/2026 às 11:30. Local: Sede");
    await prisma.emailTemplate.updateMany({ where: { tipo: "VISITA_ATRASO" }, data: { corpo: "<p>Outro texto</p>" } });
    const r = await confirmar(p.token);
    expect([r.status, r.json.erro]).toEqual([409, "O modelo do e-mail mudou. Peça de novo no chat."]);
    await prisma.emailTemplate.updateMany({ where: { tipo: "VISITA_ATRASO" }, data: { ativo: false } });
    expect(await preparar({ cliente: "santa clara", atraso: 30 })).toMatchObject({ erro: "O modelo de e-mail Atraso na visita está desligado em Configurações." });
    await prisma.emailTemplate.deleteMany({ where: { tipo: "VISITA_ATRASO" } });
    expect(correio.enviados).toEqual([]);
  });

  it("a visita, o contato ou a hora mudou depois do cartão: nada sai, e a resposta diz o motivo", async () => {
    const preparado = () => cartao({ cliente: "sabor da serra", chegada: "15:00" });
    const visita = { where: { id: "os-403-v1" } };
    let p = await preparado();
    await prisma.atividadeOs.update({ ...visita, data: { dataAgendada: new Date("2026-12-16T17:00:00.000Z") } });
    expect(await confirmar(p.token)).toMatchObject({ status: 409, json: { erro: "A visita mudou depois que o cartão foi preparado. Peça de novo no chat." } });
    await prisma.atividadeOs.update({ ...visita, data: { dataAgendada: new Date("2026-12-15T17:00:00.000Z") } });

    p = await preparado();
    await prisma.contatoCliente.update({ where: { id: "k-c-ser" }, data: { email: "outro@sabordaserra.exemplo" } });
    expect(await confirmar(p.token)).toMatchObject({ status: 409, json: { erro: "O destinatário mudou no cadastro. Peça de novo no chat." } });
    await prisma.contatoCliente.update({ where: { id: "k-c-ser" }, data: { email: "gerencia@sabordaserra.exemplo" } });

    p = await cartao({ cliente: "padaria", daqui: 31 });
    vi.setSystemTime(new Date(AGORA.getTime() + 32 * 60_000));
    expect((await confirmar(p.token)).status).toBe(410);
    vi.setSystemTime(AGORA);
    await prisma.atividadeOs.update({ where: { id: "os-402-v1" }, data: { dataAgendada: new Date("2026-12-15T13:05:00.000Z") } });
    p = await cartao({ cliente: "padaria", daqui: 10 });
    vi.setSystemTime(new Date(AGORA.getTime() + 11 * 60_000));
    expect(await confirmar(p.token)).toMatchObject({ status: 409, json: { erro: "A previsão de 10:10 já passou. Peça de novo no chat." } });
    await prisma.atividadeOs.update({ where: { id: "os-402-v1" }, data: { dataAgendada: new Date("2026-12-15T13:30:00.000Z") } });
    expect(correio.enviados).toEqual([]);
  });

  it("o e-mail falhou: a resposta diz que não saiu e o histórico registra", async () => {
    const p = await cartao({ cliente: "santa clara", atraso: 50 });
    correio.falha = "fora do ar";
    const r = await confirmar(p.token);
    expect(r.status).toBe(502);
    expect(r.json.erro).toMatch(/^O e-mail não foi enviado: /);
    expect(await historico("Cliente não avisado do atraso")).toBe(1);
  });

  it("quem só vê a OS não prepara nem confirma; o técnico não vê o e-mail do cliente", async () => {
    const { ferramentasDisponiveis } = await import("@/lib/ia/ferramentas");
    const p = await cartao({ cliente: "santa clara", atraso: 50 });
    const so = permissoesTotais(); (so as any).ordens = { ...(so as any).ordens, editar: false };
    entrar({ role: "ATENDIMENTO", permissoes: so });
    expect(ferramentasDisponiveis(await contexto()).map((f) => f.nome)).not.toContain(FERRAMENTA);
    expect((await confirmar(p.token)).status).toBe(403);
    await prisma.usuario.create({ data: { id: "u-tec", empresaId: "e1", nome: "Rafael Lima", email: "rafael-app@gelobom.exemplo", senha: "x", role: "TECNICO" } });
    entrar({ id: "u-tec", role: "TECNICO", tecnicoId: "t-rafael", permissoes: PRESETS.TECNICO });
    expect(JSON.stringify(await preparar({ cliente: "santa clara", atraso: 40 }))).not.toContain("@");
    expect(correio.enviados).toEqual([]);
  });
});
