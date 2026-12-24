/**
 * Agendador de relatórios em PostgreSQL real, pelas rotas de verdade (o e-mail simulado: nada sai daqui).
 *
 *  - cadastro: cria, lista só a da empresa, valida os campos; outra empresa não vê, não edita, não envia (404);
 *  - permissão: só agenda o relatório que a pessoa abre; só mexe no agendamento quem vê todos os relatórios dele;
 *    o somente leitura (Contador) vê e não grava;
 *  - "Enviar agora": um e-mail por destinatário, os arquivos do período (PDF ou planilha) anexos, o histórico; um
 *    e-mail que falha deixa "em parte"; sem o e-mail da empresa, recusa;
 *  - rotina diária: sai o agendamento do dia, uma vez só (a chave do dia); pausado não sai; o responsável que perdeu
 *    um relatório manda o resto e o histórico diz o que ficou de fora; responsável inativo não manda nada;
 *  - a rota do cron sem o segredo: 401.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes } from "@/lib/permissoes";
import { LIVRES } from "@/lib/relatorios/modelos";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_agendador_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const correio = vi.hoisted(() => ({ configurado: true, enviados: [] as any[], falhaPara: null as string | null, foraDoAr: [] as string[] }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  emailConfigAtiva: vi.fn(async () => correio.configurado),
  enviarEmail: vi.fn(async (empresaId: string, m: any) => {
    if (correio.foraDoAr.includes(m.para)) return { ok: false, erro: "O serviço de e-mail está fora do ar ou lento. Tente de novo em alguns minutos." };
    correio.enviados.push({ empresaId, ...m });
    return m.para === correio.falhaPara ? { ok: false, erro: "caixa cheia" } : { ok: true };
  }),
}));

const SO_RECEBER = montarPermissoes({ financeiro: ["contasReceber"] });
const FLUXO_E_RECEBER = montarPermissoes({ financeiro: ["fluxoCaixa", "contasReceber"] });
const como = (id: string, empresaId: string, permissoes: unknown, role = "OPERADOR", extra: object = {}) => {
  const nomes: Record<string, string> = { uAdm: "Marina", uRec: "Rui", uMix: "Lia" };
  sessao.atual = { user: { id, name: nomes[id] ?? id, email: `${id}@ficticio.test`, empresaId, role, permissoes, ...extra } };
};
const TODOS = ["dre", "dre-centro-custo", "visao-de-caixa", "baixas", "relacao-contas", "margem"];
const TODOS_NA_ORDEM = ["dre", "dre-centro-custo", "visao-de-caixa", "baixas", "relacao-contas", "margem"];
const base = (o: object = {}) => ({
  nome: "Fechamento do mês", relatorios: TODOS, formato: "PDF", frequencia: "MENSAL", diaMes: 1,
  destinatarios: ["Contador@Escritorio.exemplo", "socia@climatotal.exemplo", "contador@escritorio.exemplo"], ...o,
});

describe.skipIf(!URL_PG)("agendador de relatórios (PostgreSQL real)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/relatorios/agendamentos/route");
  let rotaId: typeof import("@/app/api/relatorios/agendamentos/[id]/route");
  let rotaCron: typeof import("@/app/api/cron/relatorios-agendados/route");
  let servidor: typeof import("@/lib/relatorios/agendador-server");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/relatorios/agendamentos/route");
    rotaId = await import("@/app/api/relatorios/agendamentos/[id]/route");
    rotaCron = await import("@/app/api/cron/relatorios-agendados/route");
    servidor = await import("@/lib/relatorios/agendador-server");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total Ltda (fictícia)", nomeFantasia: "Clima Total", cnpj: "12.345.678/0001-90", email: "c@climatotal.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@outra.exemplo" },
    ] });
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pRec", empresaId: "e1", nome: "Recebimentos", cor: "#0EA5E9", permissoes: SO_RECEBER },
      { id: "pMix", empresaId: "e1", nome: "Financeiro", cor: "#0EA5E9", permissoes: FLUXO_E_RECEBER },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Marina", email: "marina@climatotal.exemplo", senha: "x", role: "ADMIN" },
      { id: "uRec", empresaId: "e1", nome: "Rui", email: "rui@climatotal.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pRec" },
      { id: "uMix", empresaId: "e1", nome: "Lia", email: "lia@climatotal.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pMix" },
      { id: "uAdm2", empresaId: "e2", nome: "Otávio", email: "otavio@outra.exemplo", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Cliente A", cpfCnpj: "1" } });
    await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Manutenção de novembro", valor: 1000, valorRecebido: 1000, status: "RECEBIDO",
      dataVencimento: new Date("2026-11-10T12:00:00Z"), dataRecebimento: new Date("2026-11-10T12:00:00Z"),
    } });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => {
    vi.useRealTimers();
    correio.enviados = []; correio.configurado = true; correio.falhaPara = null;
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
  });

  const criar = async (corpo: object) => {
    const res = await rota.POST(new NextRequest("http://localhost/api/relatorios/agendamentos", { method: "POST", body: JSON.stringify(corpo) }));
    return { status: res.status, d: await res.json() };
  };
  const listar = async () => (await (await rota.GET()).json()).agendamentos as any[];
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const patch = async (id: string, corpo: object) => {
    const res = await rotaId.PATCH(new NextRequest(`http://localhost/api/relatorios/agendamentos/${id}`, { method: "PATCH", body: JSON.stringify(corpo) }), ctx(id));
    return { status: res.status, d: await res.json() };
  };
  const enviarAgora = async (id: string) => {
    const res = await rotaId.POST(new NextRequest(`http://localhost/api/relatorios/agendamentos/${id}`, { method: "POST", body: JSON.stringify({ acao: "enviar" }) }), ctx(id));
    return { status: res.status, d: await res.json() };
  };
  const excluir = async (id: string) => (await rotaId.DELETE(new NextRequest(`http://localhost/api/relatorios/agendamentos/${id}`, { method: "DELETE" }), ctx(id))).status;

  it("a tela confere os destinatários: diz quais não são de usuário ativo da empresa e só salva depois de confirmar", async () => {
    await prisma.usuario.create({ data: { id: "uFora", empresaId: "e1", nome: "Saiu", email: "saiu@climatotal.exemplo", senha: "x", role: "OPERADOR", ativo: false } });
    const corpo = base({ destinatarios: ["RUI@climatotal.exemplo", "contador@escritorio.exemplo", "otavio@outra.exemplo", "saiu@climatotal.exemplo"] });
    const r = await criar({ ...corpo, conferirDestinatarios: true });
    expect(r.status).toBe(409);
    expect(r.d.deFora).toEqual(["contador@escritorio.exemplo", "otavio@outra.exemplo", "saiu@climatotal.exemplo"]);
    expect(await listar()).toEqual([]);
    // Só usuário da empresa: salva sem perguntar. E a edição pergunta também
    const salvo = await criar({ ...base({ destinatarios: ["Rui@ClimaTotal.exemplo"] }), conferirDestinatarios: true });
    expect(salvo.status).toBe(201);
    expect((await patch(salvo.d.agendamento.id, { ...corpo, conferirDestinatarios: true })).status).toBe(409);
    expect((await listar())[0].destinatarios).toEqual(["rui@climatotal.exemplo"]);
    expect((await patch(salvo.d.agendamento.id, { ...corpo, conferirDestinatarios: false })).status).toBe(200);
    expect(await excluir(salvo.d.agendamento.id)).toBe(200);
    await prisma.usuario.delete({ where: { id: "uFora" } });
  });

  let fechamento: string;

  it("cria, normaliza os e-mails e lista só a da empresa; a outra empresa não vê nem mexe (404)", async () => {
    const r = await criar(base());
    expect(r.status).toBe(201);
    fechamento = r.d.agendamento.id;
    expect(r.d.agendamento).toMatchObject({
      nome: "Fechamento do mês", itens: TODOS_NA_ORDEM.map((relatorio) => ({ relatorio, periodo: "mes-anterior" })), formato: "PDF", frequencia: "MENSAL", diaMes: 1, diaSemana: null, ativo: true,
      destinatarios: ["contador@escritorio.exemplo", "socia@climatotal.exemplo"], responsavel: "Marina", podeEditar: true, envios: [],
    });
    expect(r.d.agendamento.proximo).toMatch(/^\d{4}-\d{2}-01$/);
    expect((await listar()).map((a) => a.id)).toEqual([fechamento]);

    como("uAdm2", "e2", PRESETS.ADMINISTRADOR, "ADMIN");
    expect(await listar()).toEqual([]);
    expect((await patch(fechamento, { ativo: false })).status).toBe(404);
    expect((await enviarAgora(fechamento)).status).toBe(404);
    expect(await excluir(fechamento)).toBe(404);
    expect(correio.enviados).toHaveLength(0);
    expect(await prisma.agendamentoRelatorio.count({ where: { id: fechamento, ativo: true } })).toBe(1);
  });

  it("valida os campos (nome, relatórios, dia, e-mails) e o limite de destinatários", async () => {
    const r = await criar({ nome: " ", relatorios: ["nao-existe"], frequencia: "SEMANAL", diaSemana: 9, destinatarios: ["sem-arroba"] });
    expect(r.status).toBe(400);
    expect(Object.keys(r.d.campos).sort()).toEqual(["destinatarios", "diasSemana", "nome", "relatorios"]);
    const muitos = await criar(base({ destinatarios: Array.from({ length: 11 }, (_, i) => `p${i}@x.exemplo`) }));
    expect(muitos.d.campos.destinatarios).toMatch(/No máximo 10/);
    expect((await criar(base({ frequencia: "MENSAL", diaMes: 32 }))).d.campos.diaMes).toBeTruthy();
  });

  it("só agenda o que abre; só mexe quem vê todos os relatórios do agendamento", async () => {
    como("uRec", "e1", SO_RECEBER);
    const semDre = await criar(base({ relatorios: ["dre", "baixas"] }));
    expect(semDre.status).toBe(400);
    expect(semDre.d.campos.relatorios).toMatch(/fora das permissões/);
    const ok = await criar(base({ nome: "Recebimentos da semana", relatorios: ["baixas"], frequencia: "SEMANAL", diaSemana: 2 }));
    expect(ok.status).toBe(201);
    const lista = await listar();
    expect(lista.find((a) => a.id === fechamento).podeEditar).toBe(false);
    expect(lista.find((a) => a.id === ok.d.agendamento.id).podeEditar).toBe(true);
    expect((await patch(fechamento, { ativo: false })).status).toBe(403);
    expect((await enviarAgora(fechamento)).status).toBe(403);
    expect(await excluir(fechamento)).toBe(403);
    expect(correio.enviados).toHaveLength(0);
  });

  it("somente leitura (Contador): vê a lista e não grava", async () => {
    como("uCont", "e1", PRESETS.CONTADOR, "OPERADOR", { somenteLeitura: true });
    expect((await listar()).length).toBeGreaterThan(0);
    expect((await criar(base())).status).toBe(403);
    expect((await patch(fechamento, { ativo: false })).status).toBe(403);
    expect((await enviarAgora(fechamento)).status).toBe(403);
  });

  it("Enviar agora: um e-mail por destinatário, os PDFs do mês anterior anexos e o histórico", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T13:00:00Z"));
    const r = await enviarAgora(fechamento);
    expect(r.status).toBe(201);
    expect(r.d.envio).toMatchObject({ periodo: "Novembro de 2026", situacao: "ENVIADO", automatico: false, enviadoPor: "Marina", pendencias: [], erro: null });
    expect(correio.enviados.map((e) => e.para)).toEqual(["contador@escritorio.exemplo", "socia@climatotal.exemplo"]);
    const m = correio.enviados[0];
    expect(m).toMatchObject({ tipo: "RELATORIO_AGENDADO", referenciaTipo: "RELATORIO_AGENDADO", variaveis: { agendamento_nome: "Fechamento do mês", periodo: "Novembro de 2026" } });
    const nomes = m.anexos.map((a: any) => a.nome);
    expect(nomes).toEqual(expect.arrayContaining(["dre-2026-11.pdf", "visao-de-caixa-2026-11.pdf", "relacao-contas-2026-11-vencimento.pdf"]));
    expect(nomes).toEqual(expect.arrayContaining(["recebimentos-2026-11.pdf", "pagamentos-2026-11.pdf"])); // o admin vê os dois lados
    expect(nomes.some((n: string) => n.includes("margem"))).toBe(true);
    expect(nomes.some((n: string) => n.includes("centro"))).toBe(true);
    for (const a of m.anexos) expect(Buffer.from(a.conteudo).subarray(0, 4).toString()).toBe("%PDF");
    expect(m.variaveis.mensagem_relatorio).toContain("<li>dre-2026-11.pdf</li>");
    expect(r.d.envio.arquivos).toEqual(nomes);
    expect(r.d.envio.tamanho).toBeGreaterThan(0);
    expect((await listar()).find((a) => a.id === fechamento).envios[0].id).toBe(r.d.envio.id);
  }, 60_000);

  it("planilha: os mesmos relatórios em .xlsx; um e-mail que falha deixa em parte; sem e-mail configurado, recusa", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T13:00:00Z"));
    expect((await patch(fechamento, { ...base(), relatorios: ["dre", "relacao-contas"], formato: "XLSX" })).status).toBe(200);
    correio.falhaPara = "socia@climatotal.exemplo";
    const r = await enviarAgora(fechamento);
    expect(r.d.envio.situacao).toBe("PARCIAL");
    expect(r.d.envio.erro).toContain("socia@climatotal.exemplo: caixa cheia");
    expect(correio.enviados[0].anexos.map((a: any) => a.nome)).toEqual(["dre-2026-11.xlsx", "relacao-contas-2026-11-vencimento.xlsx"]);
    for (const a of correio.enviados[0].anexos) expect(Buffer.from(a.conteudo).subarray(0, 2).toString()).toBe("PK");

    correio.configurado = false;
    const sem = await enviarAgora(fechamento);
    expect(sem.status).toBe(409);
    expect(sem.d.erro).toMatch(/e-mail da empresa/);
  }, 60_000);

  it("rotina diária: sai o do dia uma vez só; pausado não sai; a semanal pega segunda a domingo", async () => {
    const agora = new Date("2026-12-01T09:51:00Z"); // terça, dia 1
    const pausado = await criar(base({ nome: "Pausado", relatorios: ["dre"], frequencia: "DIARIA" }));
    expect((await patch(pausado.d.agendamento.id, { ativo: false })).d.agendamento).toMatchObject({ ativo: false, proximo: null });

    const r1 = await servidor.enviarAgendadosDoDia(agora);
    expect(r1).toMatchObject({ dia: "2026-12-01", agendamentos: 2, enviados: 2, falhas: 0 }); // o mensal do dia 1 e a semanal de terça
    const semanal = await prisma.envioRelatorioAgendado.findFirst({ where: { automatico: true, agendamento: { frequencia: "SEMANAL" } } });
    expect(semanal).toMatchObject({ periodo: "23/11/2026 a 29/11/2026", situacao: "ENVIADO", chaveAutomatica: expect.stringMatching(/:2026-12-01$/) });
    // a semanal do Rui sai com a permissão dele: só os recebimentos
    expect(semanal.arquivos).toEqual(["recebimentos-2026-11-23-a-2026-11-29.pdf"]);

    const antes = correio.enviados.length;
    const r2 = await servidor.enviarAgendadosDoDia(agora);
    expect(r2).toMatchObject({ agendamentos: 2, enviados: 0, jaSaiu: 2 });
    expect(correio.enviados.length).toBe(antes);
    expect(await prisma.envioRelatorioAgendado.count({ where: { agendamentoId: pausado.d.agendamento.id } })).toBe(0);

    const r3 = await servidor.enviarAgendadosDoDia(new Date("2026-12-02T09:51:00Z"));
    expect(r3.agendamentos).toBe(0);
    expect((await rotaCron.GET(new NextRequest("http://localhost/api/cron/relatorios-agendados"))).status).toBe(401);
  }, 60_000);

  it("o responsável que perdeu um relatório manda o resto (em parte); inativo não manda nada", async () => {
    como("uMix", "e1", FLUXO_E_RECEBER);
    const mix = await criar(base({ nome: "Diário da Lia", relatorios: ["dre", "baixas"], frequencia: "DIARIA" }));
    expect(mix.status).toBe(201);
    await prisma.perfilAcesso.update({ where: { id: "pMix" }, data: { permissoes: SO_RECEBER } });
    const agora = new Date("2026-12-03T09:51:00Z");
    const e = await servidor.enviarAgendamento({ empresaId: "e1", agendamentoId: mix.d.agendamento.id, agora });
    expect(e).toMatchObject({ situacao: "PARCIAL", periodo: "02/12/2026", pendencias: ["DRE Gerencial: Lia não tem acesso a este relatório"] });
    expect(e!.arquivos).toEqual(["recebimentos-2026-12-02-a-2026-12-02.pdf"]);
    expect(correio.enviados.at(-1).variaveis.mensagem_relatorio).toContain("Ficou de fora");

    await prisma.usuario.update({ where: { id: "uMix" }, data: { ativo: false } });
    correio.enviados = [];
    const f = await servidor.enviarAgendamento({ empresaId: "e1", agendamentoId: mix.d.agendamento.id, agora: new Date("2026-12-04T09:51:00Z") });
    expect(f).toMatchObject({ situacao: "FALHOU", arquivos: [] });
    expect(f!.erro).toMatch(/Lia não tem mais acesso/);
    expect(correio.enviados).toHaveLength(0);
  }, 60_000);

  it("caçada dos avisos: ex-usuário que ficou na lista não recebe; o contato de fora segue recebendo", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    const saiu = await prisma.usuario.create({ data: { empresaId: "e1", nome: "Saiu", email: "saiu@avisos.exemplo", senha: "x", role: "GERENTE", ativo: false } });
    const d = await criar(base({ nome: "Diário com ex-usuário", relatorios: ["baixas"], frequencia: "DIARIA", destinatarios: ["Saiu@avisos.exemplo", "contador@fora.exemplo"] }));
    expect(d.status).toBe(201);
    correio.enviados = [];
    const e = await servidor.enviarAgendamento({ empresaId: "e1", agendamentoId: d.d.agendamento.id, agora: new Date("2026-12-04T09:51:00Z") });
    expect(correio.enviados.map((x: any) => x.para)).toEqual(["contador@fora.exemplo"]);
    expect(e).toMatchObject({ situacao: "PARCIAL" });
    expect(e!.pendencias.join()).toMatch(/não tem mais acesso ao sistema/);
    await prisma.agendamentoRelatorio.delete({ where: { id: d.d.agendamento.id } });
    await prisma.usuario.delete({ where: { id: saiu.id } });
  }, 60_000);

  it("caçada FI2-1: empresa desativada não manda o agendado (nem pela rotina, nem pelo responsável)", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    const diario = await criar(base({ nome: "Diário da empresa parada", relatorios: ["dre"], frequencia: "DIARIA" }));
    await prisma.empresa.update({ where: { id: "e1" }, data: { ativo: false } });
    correio.enviados = [];
    const agora = new Date("2026-12-05T09:51:00Z");
    const r = await servidor.enviarAgendadosDoDia(agora);
    expect(r).toMatchObject({ enviados: 0 });
    const direto = await servidor.enviarAgendamento({ empresaId: "e1", agendamentoId: diario.d.agendamento.id, agora });
    expect(direto).toMatchObject({ situacao: "FALHOU", arquivos: [] });
    expect(correio.enviados).toHaveLength(0);
    await prisma.empresa.update({ where: { id: "e1" }, data: { ativo: true } });
    await prisma.agendamentoRelatorio.delete({ where: { id: diario.d.agendamento.id } });
  }, 60_000);

  it("excluir leva o histórico junto", async () => {
    expect(await excluir(fechamento)).toBe(200);
    expect(await prisma.envioRelatorioAgendado.count({ where: { agendamentoId: fechamento } })).toBe(0);
    expect((await listar()).some((a) => a.id === fechamento)).toBe(false);
  });

  it("em partes: para antes do prazo, a parte seguinte continua de onde parou; o envio preso em ENVIANDO sai de novo", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    await prisma.agendamentoRelatorio.updateMany({ data: { ativo: false } });
    const ids: string[] = [];
    for (const n of ["A", "B", "C"]) {
      const c = await criar(base({ nome: `Parte ${n}`, relatorios: ["baixas"], frequencia: "DIARIA", destinatarios: [`p${n.toLowerCase()}@escritorio.exemplo`] }));
      expect(c.status).toBe(201);
      ids.push(c.d.agendamento.id);
    }
    const agora = new Date("2026-12-10T09:51:00Z");
    correio.enviados = [];
    // Relógio de mentira: cada leitura anda 100 ms; com prazo de 250 ms a parte manda 2 e deixa 1
    let t = 0;
    const relogio = () => (t += 100);
    const p1 = await servidor.enviarAgendadosDoDia(agora, { prazoMs: 250, relogio });
    expect(p1).toMatchObject({ agendamentos: 3, enviados: 2, faltam: 1, jaSaiu: 0 });
    const p2 = await servidor.enviarAgendadosDoDia(agora, { prazoMs: 250, relogio });
    expect(p2).toMatchObject({ agendamentos: 3, enviados: 1, faltam: 0, jaSaiu: 2 });
    expect(correio.enviados.map((e) => e.para).sort()).toEqual(["pa@escritorio.exemplo", "pb@escritorio.exemplo", "pc@escritorio.exemplo"]);

    // A rodada que caiu no meio: o envio de hoje ficou em ENVIANDO. O recente espera (pode estar saindo agora)
    const dia2 = new Date("2026-12-11T09:51:00Z");
    const { chaveAutomatica } = await import("@/lib/relatorios/agendador");
    const preso = await prisma.envioRelatorioAgendado.create({ data: { empresaId: "e1", agendamentoId: ids[0], periodo: "10/12/2026", destinatarios: ["pa@escritorio.exemplo"], automatico: true, chaveAutomatica: chaveAutomatica(ids[0], "2026-12-11") } });
    correio.enviados = [];
    const q1 = await servidor.enviarAgendadosDoDia(dia2);
    expect(q1).toMatchObject({ enviados: 2, jaSaiu: 1, retomados: 0 });
    await prisma.$executeRawUnsafe(`UPDATE agendamento_relatorio_envios SET criado_em = now() - interval '1 hour' WHERE id = '${preso.id}'`);
    const q2 = await servidor.enviarAgendadosDoDia(dia2);
    expect(q2).toMatchObject({ enviados: 1, jaSaiu: 2, retomados: 1 });
    expect(await prisma.envioRelatorioAgendado.findUnique({ where: { id: preso.id } })).toMatchObject({ situacao: "FALHOU", chaveAutomatica: `${ids[0]}:2026-12-11:${preso.id}`, erro: servidor.MSG_ENVIO_INTERROMPIDO });
    expect(correio.enviados.map((e) => e.para).sort()).toEqual(["pa@escritorio.exemplo", "pb@escritorio.exemplo", "pc@escritorio.exemplo"]);
  }, 90_000);

  it("a retomada não manda de novo para quem já recebeu, mesmo depois de cair duas vezes", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    await prisma.agendamentoRelatorio.updateMany({ data: { ativo: false } });
    const id = (await criar(base({ nome: "Três pessoas", relatorios: ["baixas"], frequencia: "DIARIA", destinatarios: ["a@escritorio.exemplo", "b@escritorio.exemplo", "c@escritorio.exemplo"] }))).d.agendamento.id;
    const agora = new Date("2026-12-14T09:51:00Z"), chave = `${id}:2026-12-14`;
    // Caiu depois do primeiro e-mail; a parte seguinte caiu depois do segundo
    for (const para of ["a@escritorio.exemplo", "b@escritorio.exemplo"]) {
      const e = await prisma.envioRelatorioAgendado.create({ data: { empresaId: "e1", agendamentoId: id, periodo: "13/12/2026", destinatarios: ["a@escritorio.exemplo"], automatico: true, chaveAutomatica: chave, criadoEm: new Date(Date.now() - 3_600_000) } });
      await prisma.emailLog.create({ data: { empresaId: "e1", para, assunto: "Três pessoas", referenciaId: e.id, referenciaTipo: "RELATORIO_AGENDADO", status: "ENVIADO" } });
      if (para.startsWith("a@")) await prisma.envioRelatorioAgendado.update({ where: { id: e.id }, data: { situacao: "FALHOU", erro: servidor.MSG_ENVIO_INTERROMPIDO, chaveAutomatica: `${chave}:${e.id}` } });
    }
    correio.enviados = [];
    expect(await servidor.enviarAgendadosDoDia(agora)).toMatchObject({ enviados: 1, retomados: 1 });
    expect(correio.enviados.map((e) => [e.para, e.chaveUnica])).toEqual([["c@escritorio.exemplo", `relatorio:${chave}:c@escritorio.exemplo`]]);
    expect(await servidor.enviarAgendadosDoDia(agora)).toMatchObject({ enviados: 0, jaSaiu: 1 });
  }, 60_000);

  it("correio fora do ar: a rotina não insiste no mesmo dia e manda no dia seguinte, só para quem faltou", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    await prisma.agendamentoRelatorio.updateMany({ data: { ativo: false } });
    const id = (await criar(base({ nome: "Mensal", relatorios: ["baixas"], frequencia: "MENSAL", diaMes: 15, destinatarios: ["a@escritorio.exemplo", "b@escritorio.exemplo"] }))).d.agendamento.id;
    await prisma.$executeRawUnsafe(`UPDATE agendamentos_relatorio SET atualizado_em = '2026-12-01' WHERE id = '${id}'`);
    const dia15 = new Date("2026-12-15T09:51:00Z"), dia16 = new Date("2026-12-16T09:51:00Z");
    correio.enviados = []; correio.foraDoAr = ["b@escritorio.exemplo"];
    try {
      expect(await servidor.enviarAgendadosDoDia(dia15)).toMatchObject({ parciais: 1 });
      const [e] = await prisma.envioRelatorioAgendado.findMany({ where: { agendamentoId: id } });
      expect(e).toMatchObject({ situacao: "PARCIAL", chaveAutomatica: `${id}:2026-12-15:${e.id}`, erro: expect.stringContaining("fora do ar") });
      // O correio de mentira não grava o registro de e-mails: aqui vai o que saiu
      await prisma.emailLog.create({ data: { empresaId: "e1", para: "a@escritorio.exemplo", assunto: "Mensal", referenciaId: e.id, referenciaTipo: "RELATORIO_AGENDADO", status: "ENVIADO" } });
    } finally { correio.foraDoAr = []; }
    expect(await servidor.enviarAgendadosDoDia(dia15)).toMatchObject({ enviados: 0, jaSaiu: 1 });
    await prisma.$executeRawUnsafe(`UPDATE agendamento_relatorio_envios SET criado_em = '2026-12-15 09:51:00' WHERE agendamento_id = '${id}'`);
    expect(await servidor.enviarAgendadosDoDia(dia16)).toMatchObject({ enviados: 1, parciais: 0 });
    expect(correio.enviados.map((e) => e.para)).toEqual(["a@escritorio.exemplo", "b@escritorio.exemplo"]);
    expect(await servidor.enviarAgendadosDoDia(dia16)).toMatchObject({ enviados: 0 });
    await prisma.agendamentoRelatorio.updateMany({ data: { ativo: true } });
  }, 60_000);

  it("todos os relatórios agendáveis saem, em PDF e planilha, com qualquer período", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    const { RELATORIOS_AGENDAVEIS } = await import("@/lib/relatorios/agendador");
    const { PERIODOS_ENVIO } = await import("@/lib/relatorios/agendador-periodos");
    const empresa = { nome: "Clima Total", cnpj: "", logo: null }, quem = { id: "uAdm", permissoes: PRESETS.ADMINISTRADOR, role: "ADMIN" };
    const c = { empresaId: "e1", hoje: "2026-12-23", empresa, agora: new Date("2026-12-23T09:51:00Z"), quem };
    let n = 0;
    for (const r of RELATORIOS_AGENDAVEIS) {
      for (const formato of ["PDF", "XLSX"] as const) {
        const periodo = PERIODOS_ENVIO[n++ % PERIODOS_ENVIO.length].id;
        const arquivos = await servidor.gerarRelatorio({ relatorio: r.id, periodo }, { ...c, formato });
        expect(arquivos.length, `${r.id} ${periodo}`).toBeGreaterThan(0);
        for (const a of arquivos) {
          expect(a.nome.endsWith(formato === "PDF" ? ".pdf" : ".xlsx"), a.nome).toBe(true);
          expect(Buffer.from(a.bytes).subarray(0, 2).toString()).toBe(formato === "PDF" ? "%P" : "PK");
        }
      }
    }
  }, 120_000);

  it("os das telas de trabalho: o mês do período, a folha fechada pela foto e a permissão de exportar da tela", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    await prisma.contrato.create({ data: { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 850.5, dataInicio: new Date("2026-01-01T12:00:00Z"), faturamentoAutomatico: true, recorrencia: true } });
    await prisma.produto.create({ data: { empresaId: "e1", nome: "Filtro G4", controlaEstoque: true, saldo: 3 } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Bia", cpf: "1", telefone: "1", salario: 3000, folha: { create: { empresaId: "e1", regime: "CLT" } } } });
    // Novembro foi fechado com 2.000,00: o reajuste para 3.000,00 veio depois
    await prisma.folhaSnapshot.create({ data: { empresaId: "e1", competencia: "2026-11", colaboradorId: "t1", nome: "Bia", regime: "CLT", base: 2000, adicionais: 100, encargos: 700, beneficios: 50, descontos: 0, custoTotal: 2850, horasMes: 220, custoHora: 12.95 } });

    const { tabelasDoRelatorio } = await import("@/lib/relatorios/geradores");
    const { diasDoPeriodo, paramsDoPeriodo } = await import("@/lib/relatorios/agendador-periodos");
    const { alcanceDoRelatorio } = await import("@/lib/relatorios/agendador");
    const agora = new Date("2026-12-21T09:51:00Z"), quem = { id: "uAdm", permissoes: PRESETS.ADMINISTRADOR, role: "ADMIN" };
    const sai = async (id: string, periodo: Parameters<typeof diasDoPeriodo>[0]) =>
      (await tabelasDoRelatorio(id, { empresaId: "e1", sp: paramsDoPeriodo(alcanceDoRelatorio(id), diasDoPeriodo(periodo, "2026-12-21")), quem, agora }))[0];
    const total = (t: Awaited<ReturnType<typeof sai>>) => t.secoes[0].linhas.at(-1)!.celulas;

    const fat = await sai("faturamento-contratos", "mes-anterior");
    expect(fat.arquivo).toBe("faturamento-contratos-2026-11");
    expect(total(fat)[3]).toBe(850.5);
    const man = await sai("manutencoes", "ano-anterior"); // leva o mês em que o período termina
    expect(man).toMatchObject({ arquivo: "manutencoes-contratos-2025-12", filtros: ["Período: Dezembro de 2025"] });
    expect((await sai("manutencoes", "mes-anterior")).filtros).toEqual(["Período: Novembro de 2026"]);
    expect((await sai("posicao-estoque", "mes-anterior")).filtros[0]).toBe("Posição em 21/12/2026"); // sempre o dia do envio
    expect((await sai("posicao-estoque", "mes-anterior")).secoes[0].linhas[0].celulas.slice(0, 4)).toEqual(["Filtro G4", null, "un", 3]);
    expect((await sai("cumprimento-prazos", "semana-anterior")).filtros[0]).toContain("14/12/2026");
    const fechada = await sai("custo-pessoal", "mes-anterior");
    expect(fechada.arquivo).toBe("custo-pessoal-2026-11");
    expect(total(fechada).slice(4, 10)).toEqual([2000, 100, 700, 50, 0, 2850]);
    expect(total(await sai("custo-pessoal", "mes-atual"))[4]).toBe(3000);

    // Pela rota: um e-mail com os cinco
    const CINCO = ["faturamento-contratos", "posicao-estoque", "custo-pessoal", "manutencoes", "cumprimento-prazos"];
    const r = await criar(base({ nome: "Fechamento da operação", relatorios: CINCO, formato: "XLSX" }));
    expect(r.status, JSON.stringify(r.d)).toBe(201);
    correio.enviados = [];
    const e = await servidor.enviarAgendamento({ empresaId: "e1", agendamentoId: r.d.agendamento.id, agora });
    expect(e).toMatchObject({ situacao: "ENVIADO", pendencias: [], arquivos: ["faturamento-contratos-2026-11.xlsx", "posicao-estoque-2026-12-21.xlsx", "custo-pessoal-2026-11.xlsx", "manutencoes-contratos-2026-11.xlsx", "cumprimento-prazos-2026-12-21.xlsx"] });

    // Quem vê a tela e não pode exportar por ela não agenda, e o que já estava agendado fica de fora
    const pode = (permissoes: Parameters<typeof montarPermissoes>[0]) => servidor.agendaveisDe({ permissoes: montarPermissoes(permissoes) }, () => true).map((x) => x.id).filter((id) => CINCO.includes(id));
    expect(pode({ relatorios: ["visualizar"], ordens: ["visualizar"] })).toEqual([]);
    expect(pode({ relatorios: ["visualizar", "exportar"], ordens: ["visualizar"] })).toEqual(["cumprimento-prazos"]);
    expect(pode({ financeiro: ["visualizar", "folha"] })).toEqual(["custo-pessoal"]);
    como("uRec", "e1", SO_RECEBER);
    expect((await criar(base({ relatorios: ["custo-pessoal"] }))).d.campos.relatorios).toMatch(/fora das permissões/);
    await prisma.agendamentoRelatorio.delete({ where: { id: r.d.agendamento.id } });
  }, 60_000);

  it("o relatório feito em Novo relatório personalizado aparece na lista, é aceito e sai no e-mail", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    const corpo = (relatorio: string) => ({ nome: "Do zero", itens: [{ relatorio, periodo: "mes-atual" }], formato: "XLSX", frequencia: "MENSAL", diaMes: 1, destinatarios: ["contador@escritorio.exemplo"] });
    for (const { id: base } of LIVRES) {
      const perso = await prisma.relatorioPersonalizado.create({ data: { empresaId: "e1", criadoPorId: "uAdm", nome: `Meu ${base}`, relatorioId: base, periodoAtual: true, url: `/financeiro/relatorios/montado?modelo=${base}` } });
      const chave = `personalizado:${perso.id}`;
      expect((await servidor.personalizadosAgendaveis("e1", { role: "ADMIN", permissoes: PRESETS.ADMINISTRADOR }, () => true)).map((x) => x.id)).toContain(chave);
      const r = await criar(corpo(chave));
      expect(r.status, JSON.stringify(r.d)).toBe(201);
      const e = await servidor.enviarAgendamento({ empresaId: "e1", agendamentoId: r.d.agendamento.id, agora: new Date("2026-12-21T09:51:00Z") });
      expect(e).toMatchObject({ situacao: "ENVIADO", pendencias: [] });
      expect(e!.arquivos).toHaveLength(1);
      // Solto, fora de um personalizado, o relatório em branco não é agendável
      expect((await criar(corpo(base))).d.campos.relatorios).toBe("Escolha ao menos um relatório.");
      await prisma.agendamentoRelatorio.delete({ where: { id: r.d.agendamento.id } });
      await prisma.relatorioPersonalizado.delete({ where: { id: perso.id } });
    }
  }, 90_000);

  it("cada relatório leva o seu período; o personalizado leva os filtros dele; a mensagem vai no e-mail", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    const perso = await prisma.relatorioPersonalizado.create({ data: {
      empresaId: "e1", criadoPorId: "uAdm", nome: "Só a pagar", relatorioId: "relacao-contas", periodoAtual: false,
      url: "/financeiro/relatorios/relacao-contas?mes=2025-01&lados=pagar&filtro=competencia",
    } });
    const alheio = await prisma.relatorioPersonalizado.create({ data: { empresaId: "e2", criadoPorId: "uAdm2", nome: "Da outra", relatorioId: "margem", periodoAtual: true, url: "/financeiro/relatorios/margem" } });
    const corpo = (itens: object[]) => ({
      nome: "Semana que vem", itens, formato: "PDF", frequencia: "SEMANAL", intervalo: 2, diasSemana: [1, 4], inicio: "2026-12-21", mensagem: "Segue a <previsão>.", destinatarios: ["contador@escritorio.exemplo"],
    });
    expect((await criar(corpo([{ relatorio: `personalizado:${alheio.id}`, periodo: "mes-atual" }]))).d.campos.relatorios).toMatch(/fora das permissões/);
    const r = await criar(corpo([
      { relatorio: "relacao-contas", periodo: "proximos-30" }, { relatorio: "relacao-contas", periodo: "mes-anterior" }, { relatorio: `personalizado:${perso.id}`, periodo: "mes-atual" },
      { relatorio: "inadimplentes", periodo: "mes-anterior" },
    ]));
    expect(r.status).toBe(201);
    const a = r.d.agendamento;
    expect(a).toMatchObject({ intervalo: 2, diasSemana: [1, 4], inicio: "2026-12-21", mensagem: "Segue a <previsão>.", nomes: { [`personalizado:${perso.id}`]: "Só a pagar" } });
    correio.enviados = [];
    const e = await servidor.enviarAgendamento({ empresaId: "e1", agendamentoId: a.id, agora: new Date("2026-12-21T09:51:00Z") });
    expect(e).toMatchObject({ situacao: "ENVIADO", periodo: "01/11/2026 a 19/01/2027" });
    expect(e!.arquivos).toEqual([
      expect.stringMatching(/^inadimplentes?/), "relacao-contas-2026-12-21-a-2027-01-19-vencimento.pdf", "relacao-contas-2026-11-vencimento.pdf", "so-a-pagar-2026-12.pdf",
    ]);
    expect(correio.enviados[0].variaveis.mensagem_relatorio).toMatch(/^<p>Segue a &lt;previsão&gt;\.<\/p><ul>/);

    // Quinta 24 é da mesma semana; a semana seguinte pula; excluído o personalizado, o resto sai e o histórico diz
    await prisma.agendamentoRelatorio.updateMany({ where: { id: { not: a.id } }, data: { ativo: false } });
    expect(await servidor.enviarAgendadosDoDia(new Date("2026-12-28T09:51:00Z"))).toMatchObject({ enviados: 0 });
    await prisma.relatorioPersonalizado.delete({ where: { id: perso.id } });
    const q = await servidor.enviarAgendamento({ empresaId: "e1", agendamentoId: a.id, agora: new Date("2027-01-04T09:51:00Z") });
    expect(q).toMatchObject({ situacao: "PARCIAL", pendencias: ["Relatório personalizado: foi excluído de Relatórios › Personalizados"] });
    expect((await listar()).find((x) => x.id === a.id).podeEditar).toBe(true);
    await prisma.agendamentoRelatorio.delete({ where: { id: a.id } });
  }, 90_000);

  it("o agendamento gravado antes das colunas novas segue igual", async () => {
    const velho = await prisma.agendamentoRelatorio.create({ data: {
      empresaId: "e1", nome: "De antes", relatorios: ["dre", "relacao-contas"], frequencia: "MENSAL", diaMes: 5, destinatarios: ["contador@escritorio.exemplo"], responsavelId: "uAdm", responsavelNome: "Marina",
    } });
    const e = await servidor.enviarAgendamento({ empresaId: "e1", agendamentoId: velho.id, agora: new Date("2026-12-05T09:51:00Z") });
    expect(e).toMatchObject({ situacao: "ENVIADO", periodo: "Novembro de 2026", arquivos: ["dre-2026-11.pdf", "relacao-contas-2026-11-vencimento.pdf"] });
    await prisma.agendamentoRelatorio.delete({ where: { id: velho.id } });
  }, 60_000);

  it("excluir em lote: todos ou nenhum", async () => {
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    const [a, b] = [await criar(base({ nome: "L1", relatorios: ["dre"] })), await criar(base({ nome: "L2", relatorios: ["baixas"] }))].map((x) => x.d.agendamento.id as string);
    const lote = async (ids: string[]) => { const r = await rota.DELETE(new NextRequest("http://localhost/api/relatorios/agendamentos", { method: "DELETE", body: JSON.stringify({ ids }) })); return { status: r.status, d: await r.json() }; };
    como("uAdm2", "e2", PRESETS.ADMINISTRADOR, "ADMIN");
    expect((await lote([a, b])).status).toBe(404);
    como("uRec", "e1", SO_RECEBER);
    expect((await lote([a, b])).status).toBe(403);
    como("uAdm", "e1", PRESETS.ADMINISTRADOR, "ADMIN");
    expect((await lote([])).status).toBe(400);
    expect((await lote([a, "nao-existe"])).status).toBe(404);
    expect(await prisma.agendamentoRelatorio.count({ where: { id: { in: [a, b] } } })).toBe(2);
    expect(await lote([a, b])).toEqual({ status: 200, d: { excluidos: 2 } });
  }, 60_000);

  it("a parte seguinte: chama a mesma rota com o segredo; sem endereço ou sem segredo, não chama", async () => {
    const chamadas: [string, RequestInit][] = [];
    const falso = (async (u: string, i: RequestInit) => { chamadas.push([u, i]); return new Response("{}"); }) as unknown as typeof fetch;
    const antes = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "segredo-parte";
    expect(await servidor.chamarParte(2, "https://frivo.exemplo", falso)).toBe(true);
    expect(chamadas[0][0]).toBe("https://frivo.exemplo/api/cron/relatorios-agendados?parte=2");
    expect((chamadas[0][1].headers as Record<string, string>).authorization).toBe("Bearer segredo-parte");
    expect(await servidor.chamarParte(3, "", falso)).toBe(false);
    delete process.env.CRON_SECRET;
    expect(await servidor.chamarParte(3, "https://frivo.exemplo", falso)).toBe(false);
    expect(chamadas).toHaveLength(1);
    if (antes !== undefined) process.env.CRON_SECRET = antes;
  });
});
