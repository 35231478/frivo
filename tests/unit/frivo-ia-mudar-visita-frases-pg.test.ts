/**
 * Remarcar a visita e trocar o técnico pela conversa, no PostgreSQL real:
 *  1. o banco de frases: cada uma passa pelo chat com o modelo simulado, que manda os nomes como foram ditos, com o erro
 *     junto. O cartão é conferido (a OS, o dia, a hora, quem vai), o acerto é medido e nenhuma tabela muda;
 *  2. o Confirmar: grava uma vez pela rota da tela; o e-mail ao cliente só com a caixa marcada, para quem o cartão mostrou.
 * O documento docs/frivo-ia/mudar-visita-frases.md sai daqui.
 *   PLACAR=1 PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/frivo-ia-mudar-visita-frases-pg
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
import { FRASES_VISITA, semearFrasesVisita, type Dito, type Frase } from "./helpers/prova-ia/frases-mudar-visita";
import { modeloSimulado } from "./helpers/prova-ia/modelo-simulado";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ia_mudar_visita_${process.pid}`;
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
const trechos = (d: Dito) => [d.os, d.cliente, d.servico, d.sai, d.tecnico].filter((x): x is string => !!x);

/** O que o cartão diz que fica depois do Confirmar, lido das linhas que a pessoa vê */
function lido(p: PropostaIA) {
  const linha = (campo: string) => p.linhas.find((l) => l.startsWith(`${campo}: `))?.slice(campo.length + 2).replace(/ \(antes: .*\)$/, "");
  const quem = linha("Quem executa") ?? [linha("Continua"), linha("Entra")].join(", ");
  return { os: linha("OS")!.split(",")[0], ...(linha("Quando") && { quando: linha("Quando") }), quem };
}
function resultadoDe(c: Frase["certo"], veio: any, avisos: string[]): string {
  if ("escolher" in c) return `Pergunta qual ${c.escolher}: ${veio.opcoes.join("; ")}`;
  if ("faltando" in c) return `Pergunta ${veio.faltando}`;
  if ("erro" in c) return `Avisa: ${veio.erro}`;
  return [veio.os, veio.quando, veio.quem, ...avisos].filter(Boolean).join(" · ");
}
const ABERTURA = [
  "# Remarcar a visita e trocar o técnico: as frases de teste", "",
  "Gerado pelo teste `tests/unit/frivo-ia-mudar-visita-frases-pg.test.ts`, contra o banco de teste (agora = terça, 15/12/2026, 10:00). Clientes, OS e pessoas são fictícios.", "",
  "**O que foi medido:** o caminho do Frivo, da frase ao cartão. O modelo é simulado e passa os nomes como foram ditos, com o erro junto. O Frivo confere se houve pedido, acha a visita e quem vai e, na dúvida, pergunta.", "",
  "**O que não foi medido:** a leitura da frase pela IA de verdade, que a CI não chama.", "",
  "**Como o acerto foi medido:** em quatro levas de frases, cada uma medida antes de corrigir. Quem escreveu as frases também escreveu a regra. A tabela seguinte mostra o resultado depois das correções.", "",
  "| Leva | Frases | Certas na primeira medição | O que foi corrigido depois |", "| --- | --- | --- | --- |",
  "| 1 | 66 | 58 | A regra que confere o pedido não conhecia `seg`, `p/` e alguns erros de digitação. |",
  "| 2 | 26 | 12 | A regra dependia de uma lista de verbos: `bota` e `joga` valiam, `leva` e `desce` não. |",
  "| 3 | 20 | 10 | A lista de verbos saiu. Vale a frase em que a pessoa diz a OS ou o cliente e o novo dia ou quem vai. |",
  "| 4 | 20 | 19 | Pedido em forma de pergunta: `pode mudar o sabor da serra pra amanhã 15h?`. |", "",
];

describe.skipIf(!URL_PG)("Frivo IA: remarcar e trocar o técnico (PostgreSQL real)", () => {
  let prisma: any;
  const segredoAntes = process.env.AUTH_SECRET;
  const contexto = async () => ({ ...(await (await import("@/lib/ia/contexto-server")).contextoDaSessao())!, agora: AGORA });
  const preparar = async (ferramenta: Frase["ferramenta"], entrada: Dito) => (await (await import("@/lib/ia/ferramentas")).executarFerramenta(ferramenta, { ...entrada }, await contexto()) as any).dados;
  const entrar = (extra: Record<string, unknown> = {}) => { sessao.atual = { user: { id: "u-e1", name: "Gestão", email: "x@x.exemplo", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), ...extra } }; };
  async function falar(x: Pick<Frase, "ferramenta" | "fala" | "dito">) {
    const { responderPergunta } = await import("@/lib/ia/assistente");
    const { cliente, pedidos } = modeloSimulado([{ ferramenta: x.ferramenta, entrada: { ...x.dito } }]);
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
  const visita = (id: string) => prisma.atividadeOs.findUnique({ where: { id }, select: { dataAgendada: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } } } });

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
    await semearFrasesVisita(prisma, { chaveEmail: criptografar("chave-ficticia") });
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
    expect(new Set(FRASES_VISITA.map((x) => x.fala)).size).toBeGreaterThanOrEqual(60);
    for (const x of FRASES_VISITA) for (const t of trechos(x.dito)) if (!/trezentos/.test(x.fala) || !/^\d+$/.test(t)) expect(cru(x.fala), `${x.fala} -> ${t}`).toContain(cru(t));
  });

  it("o acerto do cartão em cada frase: a meta é 98%, e nenhuma tabela muda", async () => {
    const antes = await banco();
    const porJeito = new Map<string, { certas: number; total: number }>();
    const erradas: string[] = [], linhas: string[] = [];
    for (const x of FRASES_VISITA) {
      const r = await falar(x);
      expect(r.paraOModelo + JSON.stringify(r)).not.toContain("SIGILOSO");
      const p = r.propostas?.[0], c = x.certo;
      if (p) expect(r.paraOModelo).not.toContain(p.token);
      // O cartão ou a pergunta que a pessoa vê: se o pedido foi barrado antes da ferramenta, a resposta não traz nenhum dos dois
      const veio: any = p ? lido(p) : await preparar(x.ferramenta, x.dito);
      const barrada = !p && r.paraOModelo.includes("não pediu esta ação");
      const certa = !barrada && ("escolher" in c ? !p && String(veio.escolher ?? "").startsWith(c.escolher) && veio.opcoes.length === c.opcoes.length && c.opcoes.every((o) => veio.opcoes.some((v: string) => v.startsWith(o)))
        : "faltando" in c ? !p && String(veio.faltando ?? "").startsWith(c.faltando)
          : "erro" in c ? !p && cru(String(veio.erro ?? "")).includes(cru(c.erro))
            : !!p && veio.os === c.os && veio.quando === c.quando && veio.quem === c.quem && (!c.aviso || p.avisos.some((a) => a.startsWith(c.aviso!))));
      const j = porJeito.get(x.jeito) ?? { certas: 0, total: 0 };
      j.total++;
      if (certa) j.certas++;
      else erradas.push(`${x.fala}${barrada ? " (BARRADA)" : ""}\n     veio ${JSON.stringify(veio)} ${JSON.stringify(p?.avisos ?? [])}\n    certo ${JSON.stringify(c)}`);
      porJeito.set(x.jeito, j);
      linhas.push(`| ${linhas.length + 1} | ${x.jeito} | ${x.fala} | ${certa ? resultadoDe(c, veio, p?.avisos ?? []) : "Errou"} |`);
    }
    expect(await banco()).toEqual(antes);
    expect(correio.enviados).toEqual([]);
    const certas = [...porJeito.values()].reduce((s, n) => s + n.certas, 0), total = FRASES_VISITA.length;
    if (process.env.PLACAR) console.log([`ACERTO ${certas} de ${total}`, ...[...porJeito].map(([j, n]) => `${j}: ${n.certas} de ${n.total}`), ...erradas].join("\n"));
    expect(certas / total, erradas.join("\n")).toBeGreaterThanOrEqual(META);
    const doc = [
      ...ABERTURA, "| Jeito de falar | Cartão certo |", "| --- | --- |", ...[...porJeito].map(([j, n]) => `| ${j} | ${n.certas} de ${n.total} |`), `| Todas | ${certas} de ${total} |`,
      "", "## Frase por frase", "", "| # | Jeito | Frase | O que o chat prepara |", "| --- | --- | --- | --- |", ...linhas, "",
    ].join("\n");
    const arquivo = path.join(RAIZ, "docs/frivo-ia/mudar-visita-frases.md");
    if (process.env.PLACAR) writeFileSync(arquivo, doc);
    expect(readFileSync(arquivo, "utf8")).toBe(doc);
  }, 180_000);

  const cartao = async (ferramenta: Frase["ferramenta"], entrada: Dito): Promise<PropostaIA> => (await preparar(ferramenta, entrada)).proposta;

  it("sem marcar a caixa, a visita muda e nenhum e-mail sai; confirmar duas vezes grava uma; o Desfazer volta", async () => {
    const p = await cartao("preparar_agendamento", { cliente: "santa clara", data: "2026-12-18", avisarCliente: true });
    // O contato que recebe os avisos da OS aparece antes do Confirmar
    expect(p.caixa).toEqual({ rotulo: "Avisar o cliente por e-mail", detalhe: "manutencao@santaclara.exemplo, diretoria@santaclara.exemplo" });
    const [a, b] = await Promise.all([confirmar(p.token), confirmar(p.token)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const ok = a.status === 200 ? a : b;
    expect(ok.json.feito.texto).toBe("Visita da OS-301 agendada para 18/12 às 09:00.");
    expect((await visita("os-301-v1")).dataAgendada.toISOString()).toBe("2026-12-18T12:00:00.000Z");
    expect(correio.enviados).toEqual([]);
    expect(ok.json.feito.desfazer.texto).toBe("A visita da OS-301 volta para 16/12 às 09:00.");
    const volta = await confirmar(ok.json.feito.desfazer.token);
    expect(volta.status).toBe(200);
    expect((await visita("os-301-v1")).dataAgendada.toISOString()).toBe("2026-12-16T12:00:00.000Z");
  });

  it("com a caixa marcada, o e-mail sai uma vez para quem o cartão mostrou, e o Desfazer diz que ele não volta", async () => {
    const p = await cartao("preparar_agendamento", { cliente: "santa clara", data: "2026-12-18", hora: "14:00", tecnico: "bruno" });
    const r = await confirmar(p.token, { caixa: true });
    expect(r.json.feito.texto).toBe("Visita da OS-301 agendada para 18/12 às 14:00, com Bruno Nunes. E-mail enviado ao cliente: manutencao@santaclara.exemplo, diretoria@santaclara.exemplo.");
    expect(correio.enviados).toHaveLength(1);
    expect(JSON.stringify(correio.enviados[0].to)).toContain("manutencao@santaclara.exemplo");
    expect((await visita("os-301-v1")).tecnicoId).toBe("t-bruno");
    expect(r.json.feito.desfazer.texto).toMatch(/^A visita da OS-301 volta para 16\/12 às 09:00, com Rafael Lima\. O e-mail enviado ao cliente não volta\.$/);
    expect((await confirmar(r.json.feito.desfazer.token)).status).toBe(200);
    expect(correio.enviados).toHaveLength(1);
  });

  it("o e-mail falhou ou o contato mudou depois do cartão: a visita fica gravada e a resposta diz o motivo", async () => {
    const t = await cartao("preparar_troca_tecnico", { cliente: "sabor da serra", tecnico: "bruno" });
    expect(t.caixa).toMatchObject({ motivo: expect.stringMatching(/^[A-Z].*\.$/) });
    expect((await confirmar(t.token, { caixa: true })).status).toBe(400);
    expect((await visita("os-305-v1")).tecnicoId).toBe("t-ana");

    const p = await cartao("preparar_troca_tecnico", { cliente: "santa clara", tecnico: "bruno" });
    correio.falha = "fora do ar";
    const r = await confirmar(p.token, { caixa: true });
    expect(r.json.feito.texto).toMatch(/^Visita da OS-301 de 16\/12 às 09:00 com Bruno Nunes\. O e-mail ao cliente não foi enviado: /);
    expect((await visita("os-301-v1")).tecnicoId).toBe("t-bruno");
    expect((await confirmar(r.json.feito.desfazer.token)).status).toBe(200);

    correio.falha = null;
    const q = await cartao("preparar_troca_tecnico", { cliente: "santa clara", tecnico: "ana" });
    await prisma.contatoCliente.update({ where: { id: "k-paula" }, data: { email: "outra@santaclara.exemplo" } });
    const s = await confirmar(q.token, { caixa: true });
    expect(s.json.feito.texto).toContain("O e-mail ao cliente não foi enviado: o destinatário mudou no cadastro.");
    expect(correio.enviados).toEqual([]);
    await prisma.contatoCliente.update({ where: { id: "k-paula" }, data: { email: "diretoria@santaclara.exemplo" } });
    await confirmar(s.json.feito.desfazer.token);
  });

  it("a visita que mudou entre o cartão e o Confirmar não grava; com dois na visita, quem não foi dito continua", async () => {
    const p = await cartao("preparar_agendamento", { cliente: "padaria pão quente", data: "2026-12-21" });
    await prisma.atividadeOs.update({ where: { id: "os-302-v1" }, data: { tecnicoId: "t-ana" } });
    const r = await confirmar(p.token);
    expect([r.status, r.json.erro]).toEqual([409, "A visita mudou depois que o cartão foi preparado. Peça de novo no chat."]);
    await prisma.atividadeOs.update({ where: { id: "os-302-v1" }, data: { tecnicoId: "t-rafael" } });

    const d = await cartao("preparar_agendamento", { cliente: "jardim azul", sai: "ana", tecnico: "bruno", data: "2026-12-18" });
    expect(d.linhas).toEqual(expect.arrayContaining(["Entra: Bruno Nunes", "Sai: Ana Costa", "Continua: Rafael Lima", "Quando: 18/12 às 10:00 (antes: 17/12 às 10:00)"]));
    expect((await confirmar(d.token)).status).toBe(200);
    const v = await visita("os-310-v1");
    expect([...new Set([v.tecnicoId, ...v.tecnicosEquipe.map((x: any) => x.tecnicoId)])].sort()).toEqual(["t-bruno", "t-rafael"]);
  });

  it("visita atrasada de hoje, remarcada ou passada a outro: sai de Precisa da sua atenção, de Equipe hoje e da próxima atrasada", async () => {
    const { dadosAtencao, dadosEquipe } = await import("@/lib/dashboard/visao-geral-server");
    const quem = { id: "u-e1", role: "ADMIN", permissoes: permissoesTotais() } as any;
    const painel = async () => {
      const linhas = (await dadosEquipe("e1", AGORA)).linhas, de = (t: string) => linhas.find((l) => l.chave === t);
      return { naoIniciadas: (await dadosAtencao("e1", quem, AGORA)).naoIniciadas, bruno: de("t-bruno")?.atraso ?? null, seguinte: de("t-bruno")?.seguinteAtrasada?.numero ?? null, marcos: de("t-md")?.atraso ?? null };
    };
    const base = await painel();
    expect([base.bruno, base.seguinte]).toEqual([null, null]);
    const visitaDe = (id: string, hora: string, status = "AGENDADA") => prisma.atividadeOs.create({ data: { id, empresaId: "e1", ordemServicoId: "os-308", titulo: "Retorno", status, tecnicoId: "t-bruno", dataAgendada: new Date(`2026-12-15T${hora}:00-03:00`) } });
    await visitaDe("at-manha", "09:20");
    expect(await painel()).toEqual({ ...base, naoIniciadas: base.naoIniciadas + 1, bruno: "Não iniciada há 40 min" });
    const p = await cartao("preparar_agendamento", { os: "308", visitaHora: "09:20", data: "2026-12-15", hora: "15:00" });
    expect((await confirmar(p.token)).status).toBe(200);
    expect(await painel()).toEqual(base);
    // Ocupado em outra visita, a seguinte atrasada aparece; remarcada para outro dia, some
    await visitaDe("at-agora", "08:00", "EM_ANDAMENTO"); await visitaDe("at-seguinte", "09:30");
    expect(await painel()).toEqual({ ...base, naoIniciadas: base.naoIniciadas + 1, seguinte: "OS-308" });
    const s = await cartao("preparar_agendamento", { os: "308", visitaHora: "09:30", data: "2026-12-17" });
    const r = await confirmar(s.token);
    expect(await painel()).toEqual(base);
    // O Desfazer devolve a hora, e o atraso volta; passada a outro técnico, o atraso vai com ela
    expect((await confirmar(r.json.feito.desfazer.token)).status).toBe(200);
    expect((await painel()).seguinte).toBe("OS-308");
    const t = await cartao("preparar_troca_tecnico", { os: "308", visitaHora: "09:30", tecnico: "marcos dias" });
    expect((await confirmar(t.token)).status).toBe(200);
    expect(await painel()).toEqual({ ...base, naoIniciadas: base.naoIniciadas + 1, marcos: "Não iniciada há 30 min" });
    await prisma.atividadeOs.deleteMany({ where: { id: { startsWith: "at-" } } });
  });

  it("visita atrasada presa na equipe inativa: passada a outro ou remarcada pelo cartão, sai das Pendências", async () => {
    const { contarVisitasDaEquipeInativa } = await import("@/lib/equipes/visitas-da-equipe-inativa");
    const presas = async () => (await contarVisitasDaEquipeInativa("e1", AGORA)).visitasEquipeInativa;
    await prisma.equipe.create({ data: { id: "eq-inativa", empresaId: "e1", nome: "Norte", status: "INATIVA", liderId: "t-bruno", membros: { connect: [{ id: "t-bruno" }] } } });
    await prisma.atividadeOs.create({ data: { id: "pr-1", empresaId: "e1", ordemServicoId: "os-308", titulo: "Retorno", status: "AGENDADA", tecnicoId: "t-bruno", equipeId: "eq-inativa", dataAgendada: new Date("2026-12-14T09:20:00-03:00") } });
    expect(await presas()).toBe(1);
    const t = await cartao("preparar_troca_tecnico", { os: "308", visitaHora: "09:20", tecnico: "marcos dias" });
    expect(t.avisos).toContain("A equipe Norte sai da visita.");
    const r = await confirmar(t.token);
    expect([r.status, await presas()]).toEqual([200, 0]);
    expect(await prisma.atividadeOs.findUnique({ where: { id: "pr-1" }, select: { tecnicoId: true, equipeId: true } })).toEqual({ tecnicoId: "t-md", equipeId: null });
    // A equipe inativa não recebe a visita de volta: o cartão não oferece um Desfazer que seria recusado
    expect(r.json.feito).not.toHaveProperty("desfazer");
    await prisma.atividadeOs.update({ where: { id: "pr-1" }, data: { tecnicoId: "t-bruno", equipeId: "eq-inativa", tecnicosEquipe: { deleteMany: {} } } });
    expect(await presas()).toBe(1);
    const d = await cartao("preparar_agendamento", { os: "308", visitaHora: "09:20", data: "2026-12-17", hora: "15:00" });
    const q = await confirmar(d.token);
    expect([q.status, await presas()]).toEqual([200, 0]);
    expect((await confirmar(q.json.feito.desfazer.token)).status).toBe(200);
    expect(await presas()).toBe(1);
    await prisma.atividadeOs.delete({ where: { id: "pr-1" } }); await prisma.equipe.delete({ where: { id: "eq-inativa" } });
  });

  it("quem só vê a OS não prepara; o perfil de técnico não vê o e-mail do cliente", async () => {
    const { ferramentasDisponiveis } = await import("@/lib/ia/ferramentas");
    const so = permissoesTotais(); (so as any).ordens = { ...(so as any).ordens, editar: false };
    entrar({ role: "ATENDIMENTO", permissoes: so });
    expect(ferramentasDisponiveis(await contexto()).map((f) => f.nome)).not.toContain("preparar_agendamento");
    await prisma.usuario.create({ data: { id: "u-tec", empresaId: "e1", nome: "Rafael Lima", email: "rafael-app@gelobom.exemplo", senha: "x", role: "TECNICO" } });
    entrar({ id: "u-tec", role: "TECNICO", tecnicoId: "t-rafael", permissoes: PRESETS.TECNICO });
    const r = await preparar("preparar_agendamento", { cliente: "santa clara", data: "2026-12-18", avisarCliente: true });
    expect(JSON.stringify(r)).not.toContain("@");
  });
});
