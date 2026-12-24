/**
 * Portal, rodada 3 (PR 3): a conformidade do PMOC e o relatório mensal do contrato num PostgreSQL real (schema
 * descartável, dados fictícios). Hoje = 05/12/2026:
 *  - eqA: preventiva de novembro com a OS remarcada para 12/12 → "Preventiva de novembro, reagendada para 12/12";
 *  - eqB: novembro com a OS de 20/11 parada, atraso marcado como causa do cliente (acesso negado) → "A agendar",
 *    "Aguardando liberação do local";
 *  - eqC: novembro feita em 15/11; dezembro marcado para 14/12 → em dia;
 *  - eqD: novembro sem OS → "A agendar";
 *  - a tolerância da empresa (10 dias) segura novembro até 10/12;
 *  - o relatório do contrato: só o contrato do cliente da sessão, só os meses da vigência, o PDF pela rota do portal.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/portal-rodada3-conformidade-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_portal_r3_conf_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ portal: null as any, escritorio: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.escritorio) }));
vi.mock("@/lib/auth-portal", () => ({ getPortalSession: vi.fn(async () => sessao.portal) }));
vi.mock("@/lib/portal-server", async (orig) => ({
  ...(await orig<typeof import("@/lib/portal-server")>()),
  requirePortalSession: vi.fn(async () => sessao.portal),
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); },
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/portal",
  useSearchParams: () => new URLSearchParams(),
}));

vi.setConfig({ testTimeout: 60_000 });

const TODAS = { verOS: true, abrirChamados: true, verEquipamentos: true, verDocumentos: true, verFinanceiro: true };
const logar = (permissoes: Record<string, boolean> = TODAS, clienteId = "c1", empresaId = "e1") => {
  sessao.portal = { user: { id: "ct1", name: "Paula (fictícia)", email: "paula@exemplo.test", clienteId, clienteNome: "Clínica (fictícia)", empresaId, permissoes } };
};
// 05/12/2026 12:00 em Brasília
const AGORA = new Date("2026-12-05T15:00:00Z");
const C1 = { empresaId: "e1", clienteId: "c1" };
const comHoje = () => vi.useFakeTimers({ toFake: ["Date"], now: AGORA });

describe.skipIf(!URL_PG)("rodada 3 (PR 3): conformidade do PMOC e relatório mensal do contrato (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@exemplo.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@exemplo.test" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana (fictícia)", email: "a@exemplo.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica (fictícia)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Padaria (fictícia)", cpfCnpj: "11222333000262" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "unC2", empresaId: "e1", clienteId: "c2", nome: "Padaria" },
    ] });
    const eq = (id: string, nome: string) => ({ id, empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Frescor", modelo: nome, nome });
    await prisma.equipamento.createMany({ data: [eq("eqA", "Split Recepção"), eq("eqB", "Split Consultório 1"), eq("eqC", "Split Consultório 2"), eq("eqD", "Cassete Sala de Espera")] });
    await prisma.contrato.createMany({ data: [
      { id: "ct1", empresaId: "e1", clienteId: "c1", numero: "CT-38", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-09-01T00:00:00Z") },
      { id: "ct2", empresaId: "e1", clienteId: "c2", numero: "CT-40", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2026-09-01T00:00:00Z") },
    ] });
    await prisma.tipoOs.create({ data: { id: "to1", empresaId: "e1", nome: "Manutenção preventiva" } });
    await prisma.pmoc.create({ data: {
      id: "p1", empresaId: "e1", clienteId: "c1", unidadeId: "un1", contratoId: "ct1", nome: "PMOC 2026/2027 (fictício)",
      dataInicio: new Date("2026-10-01"), dataExpiracao: new Date("2027-09-30"), status: "PUBLICADO",
    } });
    await prisma.pmocCronograma.create({ data: { id: "cr1", pmocId: "p1", tipoOsId: "to1", dataInicio: new Date("2026-10-01"), diaExecucao: 10 } });

    const os = (id: string, numero: string, extra: Record<string, unknown>) => ({ id, empresaId: "e1", numero, clienteId: "c1", unidadeId: "un1", contratoId: "ct1", criadoPorId: "uA", descricao: "Manutenção preventiva", criadoEm: new Date("2026-10-01T12:00:00Z"), ...extra });
    await prisma.ordemServico.createMany({ data: [
      os("osA", "OS-0001", { status: "AGENDADA" }),
      os("osB", "OS-0002", { status: "AGENDADA", atrasoJustificadoMotivo: "ACESSO_NEGADO", atrasoResponsavel: "CLIENTE", atrasoJustificadoObs: "texto livre que não vai ao cliente" }),
      os("osC", "OS-0003", { status: "CONCLUIDA", dataConclusao: new Date("2026-11-15T18:00:00Z") }),
      os("osC12", "OS-0004", { status: "AGENDADA" }),
      // o chamado do contrato no mês (não é do cronograma)
      os("osCh", "OS-0005", { chamadoNumero: "CHM-9", descricao: "Ar não gela", status: "CONCLUIDA", criadoEm: new Date("2026-11-05T13:00:00Z"), dataConclusao: new Date("2026-11-06T17:00:00Z") }),
    ] });
    const at = (id: string, osId: string, quando: string, eqId: string, feito = false) => [
      { id, empresaId: "e1", ordemServicoId: osId, tipoOsId: "to1", titulo: "Preventiva", status: feito ? "CONCLUIDA" : "AGENDADA", dataAgendada: new Date(quando) },
      { atividadeId: id, equipamentoId: eqId, feito, ...(feito ? { feitoEm: new Date(quando) } : {}) },
    ] as const;
    for (const [a, v] of [
      at("atA", "osA", "2026-12-12T13:00:00Z", "eqA"),
      at("atB", "osB", "2026-11-20T13:00:00Z", "eqB"),
      at("atC", "osC", "2026-11-15T13:00:00Z", "eqC", true),
      at("atC12", "osC12", "2026-12-14T13:00:00Z", "eqC"),
    ]) {
      await prisma.atividadeOs.create({ data: a });
      await prisma.atividadeEquipamento.create({ data: v });
    }
    const ex = (eqId: string, periodo: string, osId: string | null, dia: string) =>
      ({ pmocId: "p1", cronogramaId: "cr1", equipamentoId: eqId, periodo, dataPrevista: new Date(`${dia}T15:00:00Z`), ordemServicoId: osId });
    await prisma.pmocExecucao.createMany({ data: [
      ex("eqA", "2026-11", "osA", "2026-11-10"), ex("eqB", "2026-11", "osB", "2026-11-10"), ex("eqC", "2026-11", "osC", "2026-11-10"), ex("eqD", "2026-11", null, "2026-11-10"),
      ex("eqC", "2026-12", "osC12", "2026-12-10"),
    ] });
  });

  afterEach(() => { vi.useRealTimers(); });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("cada equipamento na língua da conformidade; o resumo 'PMOC em dia' e a próxima preventiva", async () => {
    const { equipamentosDoPortal } = await import("@/lib/portal/equipamentos-server");
    const { resumoDoPmoc } = await import("@/lib/portal/conformidade");
    const lista = await equipamentosDoPortal(C1, AGORA);
    const de = (id: string) => lista.find((e) => e.id === id)!;
    expect(de("eqA")).toMatchObject({ situacao: "REAGENDADA", proxima: "2026-12-12", pmoc: { estado: "REAGENDADA", competencia: "2026-11", reagendadaPara: "2026-12-12", motivo: null } });
    expect(de("eqB")).toMatchObject({ situacao: "A_AGENDAR", proxima: null, pmoc: { estado: "A_AGENDAR", competencia: "2026-11", motivo: "Aguardando liberação do local" } });
    expect(de("eqC")).toMatchObject({ situacao: "EM_DIA", proxima: "2026-12-14", ultima: "2026-11-15" });
    expect(de("eqD")).toMatchObject({ situacao: "A_AGENDAR", pmoc: { estado: "A_AGENDAR", motivo: null } });
    expect(resumoDoPmoc(lista)).toEqual({ emDia: 1, total: 4, proxima: "2026-12-12" });
    // o texto livre da justificativa nunca vai ao cliente
    expect(JSON.stringify(lista)).not.toContain("texto livre");
  });

  it("OS concluída com o equipamento marcado como não atendido: a preventiva do mês não conta como feita", async () => {
    const { equipamentosDoPortal } = await import("@/lib/portal/equipamentos-server");
    const situacao = async () => (await equipamentosDoPortal(C1, AGORA)).find((e) => e.id === "eqC")!.situacao;
    expect(await situacao()).toBe("EM_DIA");
    const onde = { atividadeId: "atC", equipamentoId: "eqC" };
    const { feitoEm } = await prisma.atividadeEquipamento.findFirst({ where: onde });
    await prisma.atividadeEquipamento.updateMany({ where: onde, data: { feito: false, feitoEm: null, observacao: "Equipamento parado." } });
    try { expect(await situacao()).not.toBe("EM_DIA"); }
    finally { await prisma.atividadeEquipamento.updateMany({ where: onde, data: { feito: true, feitoEm, observacao: null } }); }
  });

  it("a tolerância da empresa segura novembro até 10/12; sem configuração, vale o mês", async () => {
    const { equipamentosDoPortal } = await import("@/lib/portal/equipamentos-server");
    await prisma.configuracao.create({ data: { empresaId: "e1", preventivaToleranciaDias: 10 } });
    try {
      const lista = await equipamentosDoPortal(C1, AGORA);
      expect(lista.map((e) => [e.id, e.situacao])).toEqual(expect.arrayContaining([["eqA", "EM_DIA"], ["eqB", "EM_DIA"], ["eqC", "EM_DIA"], ["eqD", "EM_DIA"]]));
      // passado o prazo da tolerância, volta
      const depois = await equipamentosDoPortal(C1, new Date("2026-12-11T15:00:00Z"));
      expect(depois.find((e) => e.id === "eqD")!.situacao).toBe("A_AGENDAR");
    } finally {
      await prisma.configuracao.delete({ where: { empresaId: "e1" } });
    }
  });

  it("as páginas: Equipamentos e Início com 'PMOC em dia 1 de 4', o texto da reagendada e nenhum 'Atrasada'", async () => {
    comHoje();
    logar();
    const Lista = (await import("@/app/(portal)/portal/(protegido)/equipamentos/page")).default;
    const html = renderToStaticMarkup(await Lista({}));
    expect(html).toMatch(/data-pmoc-em-dia[^>]*>1 de 4</);
    expect(html).toMatch(/data-proxima-preventiva[^>]*>12\/12\/2026</);
    expect(html).toContain("Preventiva de novembro, reagendada para 12/12");
    expect(html).toContain("Aguardando liberação do local");
    expect(html).not.toMatch(/Atrasad/);
    expect(html).not.toContain("text-atrasado");

    const Inicio = (await import("@/app/(portal)/portal/(protegido)/dashboard/page")).default;
    const inicio = renderToStaticMarkup(await Inicio({}));
    // Painel (#607): o PMOC numa linha, com as mesmas palavras ("em dia", 1 de 4), e o resumo não se repete no bloco Equipamentos
    expect(inicio).toMatch(/data-inicio-pmoc[\s\S]*1 de 4 equipamentos em dia[\s\S]*Próxima preventiva 12\/12/);
    expect(inicio).not.toContain("data-resumo-pmoc");
    expect(inicio).toContain("Preventiva de novembro, reagendada para 12/12");
    expect(inicio).not.toMatch(/Atrasad/);
  });

  it("o relatório do mês: os números, as preventivas linha a linha e o chamado; só o contrato do cliente e da vigência", async () => {
    const { dadosDoRelatorioMensal } = await import("@/lib/contratos/relatorio-mensal-server");
    const { montarRelatorioMensal } = await import("@/lib/contratos/relatorio-mensal");
    const r = await dadosDoRelatorioMensal({ empresaId: "e1", contratoId: "ct1", clienteId: "c1" }, "2026-11", AGORA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const m = montarRelatorioMensal(r.dados);
    expect(m.numeros).toMatchObject({ pmocEmDia: "1 de 4", preventivasFeitas: "1 de 4", proximaPreventiva: "12/12/2026" });
    expect(Object.fromEntries(m.preventivasDoMes.map((l) => [l.equipamento, l.situacao]))).toEqual({
      "Split Recepção": "Reagendada para 12/12",
      "Split Consultório 1": "A agendar\nAguardando liberação do local",
      "Split Consultório 2": "Feita em 15/11",
      "Cassete Sala de Espera": "A agendar",
    });
    // o chamado do mês sim; a OS do cronograma não é chamado
    expect(m.chamados.map((c) => c.numero)).toEqual(["CHM-9"]);
    expect(JSON.stringify(m)).not.toMatch(/[—–]|texto livre|Atrasad/);

    // dezembro: a pendência de novembro aparece em "meses anteriores"
    const dez = await dadosDoRelatorioMensal({ empresaId: "e1", contratoId: "ct1", clienteId: "c1" }, "2026-12", AGORA);
    expect(dez.ok && montarRelatorioMensal(dez.dados).pendentesAnteriores.map((l) => l.equipamento)).toEqual(["Cassete Sala de Espera", "Split Consultório 1", "Split Recepção"]);

    // contrato de outro cliente, outra empresa, mês fora da vigência ou que ainda vem
    expect(await dadosDoRelatorioMensal({ empresaId: "e1", contratoId: "ct2", clienteId: "c1" }, "2026-11", AGORA)).toEqual({ ok: false, motivo: "CONTRATO" });
    expect(await dadosDoRelatorioMensal({ empresaId: "e2", contratoId: "ct1" }, "2026-11", AGORA)).toEqual({ ok: false, motivo: "CONTRATO" });
    for (const mes of ["2026-08", "2027-01", "11/2026", null]) {
      expect(await dadosDoRelatorioMensal({ empresaId: "e1", contratoId: "ct1", clienteId: "c1" }, mes, AGORA), String(mes)).toEqual({ ok: false, motivo: "MES" });
    }
  });

  it("trocar a tolerância não altera o relatório de mês encerrado; o mês aberto segue a de agora, e a troca fica no histórico", async () => {
    const { dadosDoRelatorioMensal } = await import("@/lib/contratos/relatorio-mensal-server");
    const { montarRelatorioMensal } = await import("@/lib/contratos/relatorio-mensal");
    const { PUT } = await import("@/app/api/configuracoes/route");
    const antesDe = (await prisma.configuracao.findUnique({ where: { empresaId: "e1" } }))?.preventivaToleranciaDias ?? 0;
    const relatorio = async (mes: string) => {
      const r = await dadosDoRelatorioMensal({ empresaId: "e1", contratoId: "ct1", clienteId: "c1" }, mes, AGORA);
      if (!r.ok) throw new Error("relatório");
      return { tol: r.dados.toleranciaDias, papel: JSON.stringify(montarRelatorioMensal(r.dados)) };
    };
    const trocas = () => prisma.empresaEvento.findMany({ where: { empresaId: "e1", detalhe: { startsWith: "Alterou a tolerância" } }, orderBy: { criadoEm: "asc" } });
    const trocar = async (dias: number, quando: string) => {
      const ja = (await trocas()).map((t: any) => t.id);
      const r = await PUT(new NextRequest("http://localhost/api/configuracoes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preventivaToleranciaDias: dias }) }));
      expect(r.status).toBe(200);
      await prisma.empresaEvento.updateMany({ where: { empresaId: "e1", detalhe: { startsWith: "Alterou a tolerância" }, id: { notIn: ja } }, data: { criadoEm: new Date(quando) } });
    };
    if (!(await prisma.configuracao.count({ where: { empresaId: "e1" } }))) await prisma.configuracao.create({ data: { empresaId: "e1" } });
    sessao.escritorio = { user: { id: "uA", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais() } };
    const antes = await relatorio("2026-11");
    expect(antes.tol).toBe(antesDe);
    await trocar(antesDe + 10, "2026-12-03T12:00:00Z");
    await trocar(antesDe + 10, "2026-12-03T13:00:00Z"); // igual: não é troca
    await trocar(antesDe + 20, "2026-12-04T12:00:00Z");
    expect((await trocas()).map((t: any) => t.detalhe.split("\n")[1])).toEqual([
      `Tolerância da preventiva (dias): ${antesDe} → ${antesDe + 10}`, `Tolerância da preventiva (dias): ${antesDe + 10} → ${antesDe + 20}`,
    ]);
    expect(await relatorio("2026-11")).toEqual(antes);
    expect((await relatorio("2026-12")).tol).toBe(antesDe + 20);
    // troca feita dentro do mês, e só ela: o mês encerrado leva a nova
    await prisma.empresaEvento.updateMany({ where: { empresaId: "e1" }, data: { criadoEm: new Date("2026-11-20T12:00:00Z") } });
    expect((await relatorio("2026-11")).tol).toBe(antesDe + 20);
    await prisma.empresaEvento.deleteMany({ where: { empresaId: "e1" } });
    await prisma.configuracao.update({ where: { empresaId: "e1" }, data: { preventivaToleranciaDias: antesDe } });
  });

  it("o responsável técnico e a ART do cadastro único: a do contrato; sem ela, a do plano; sem ART, os campos não aparecem", async () => {
    const { dadosDoRelatorioMensal } = await import("@/lib/contratos/relatorio-mensal-server");
    const { montarRelatorioMensal } = await import("@/lib/contratos/relatorio-mensal");
    const campos = async () => {
      const r = await dadosDoRelatorioMensal({ empresaId: "e1", contratoId: "ct1", clienteId: "c1" }, "2026-11", AGORA);
      if (!r.ok) throw new Error("relatório");
      return Object.fromEntries(montarRelatorioMensal(r.dados).identificacao.map((c) => [c.rotulo, c.valor]));
    };
    expect(await campos()).not.toHaveProperty("ART");

    await prisma.tecnico.create({ data: { id: "rt1", empresaId: "e1", nome: "Paula Rezende (fictícia)", cpf: "00000000000", telefone: "0", crea: "GO-0000123/D" } });
    const art = (id: string, extra: Record<string, unknown>) => ({ id, empresaId: "e1", clienteId: "c1", numero: id.toUpperCase(), responsavelTecnicoId: "rt1", ...extra });
    await prisma.art.createMany({ data: [
      art("art-plano", { termino: new Date("2027-09-30") }),
      art("art-contrato", { tipo: "MULTIPLA", termino: new Date("2027-12-31"), registroRt: "CREA-GO 999" }),
      art("art-encerrada", { encerradaEm: new Date("2026-11-01T12:00:00Z") }),
      art("art-outro", { clienteId: "c2" }),
    ] });

    // sem linha no contrato: a ART do plano ligado ao contrato
    await prisma.pmoc.update({ where: { id: "p1" }, data: { artId: "art-plano" } });
    expect(await campos()).toMatchObject({ "Responsável técnico": "Paula Rezende (fictícia)\nCREA GO-0000123/D", ART: "ART-PLANO\nValidade 30/09/2027" });

    // a linha encerrada, a ART encerrada e a de outro cliente não valem
    await prisma.artItem.createMany({ data: [
      { id: "it-velho", empresaId: "e1", artId: "art-contrato", contratoId: "ct1", encerradoEm: new Date("2026-10-01T12:00:00Z") },
      { id: "it-enc", empresaId: "e1", artId: "art-encerrada", contratoId: "ct1" },
      { id: "it-outro", empresaId: "e1", artId: "art-outro", contratoId: "ct1" },
    ] });
    expect((await campos()).ART).toBe("ART-PLANO\nValidade 30/09/2027");

    // a linha aberta do contrato vence o plano; na múltipla, a validade é a da linha
    await prisma.artItem.create({ data: { id: "it-ok", empresaId: "e1", artId: "art-contrato", contratoId: "ct1", termino: new Date("2027-02-06") } });
    expect(await campos()).toMatchObject({ "Responsável técnico": "Paula Rezende (fictícia)\nCREA-GO 999", ART: "ART-CONTRATO\nValidade 06/02/2027" });

    await prisma.pmoc.update({ where: { id: "p1" }, data: { artId: null } });
    await prisma.artItem.deleteMany({});
    await prisma.art.deleteMany({});
  });

  it("a rota do portal: o PDF do contrato do cliente; sem 'Ver documentos', 403; outro cliente, 404; mês inválido, 400", async () => {
    comHoje();
    const { GET } = await import("@/app/api/portal/contratos/[id]/relatorio-mensal/route");
    const pedir = (id: string, mes: string) => GET(new NextRequest(`http://localhost/x?mes=${mes}`), { params: Promise.resolve({ id }) });
    sessao.portal = null;
    expect((await pedir("ct1", "2026-11")).status).toBe(401);
    logar({ ...TODAS, verDocumentos: false });
    expect((await pedir("ct1", "2026-11")).status).toBe(403);
    logar();
    const ok = await pedir("ct1", "2026-11");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Content-Type")).toBe("application/pdf");
    expect(ok.headers.get("Content-Disposition")).toContain("attachment");
    expect(Buffer.from(await ok.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    expect((await pedir("ct2", "2026-11")).status).toBe(404);
    expect((await pedir("ct1", "2027-02")).status).toBe(400);
  });

  it("Documentos: o formulário do relatório mensal por contrato, só os do cliente, o mês mais novo primeiro", async () => {
    comHoje();
    logar();
    const Documentos = (await import("@/app/(portal)/portal/(protegido)/documentos/page")).default;
    const html = renderToStaticMarkup(await Documentos({}));
    expect(html).toContain('action="/api/portal/contratos/ct1/relatorio-mensal"');
    expect(html).not.toContain("/api/portal/contratos/ct2/");
    expect(html).toMatch(/<option value="2026-12"[^>]*>Dezembro de 2026<\/option><option value="2026-11"[^>]*>Novembro de 2026</);
    // já vem escolhido novembro, o último mês fechado
    expect(html).toMatch(/<option value="2026-11" selected="">Novembro de 2026</);
    expect(html).toContain("Setembro de 2026");
    expect(html).not.toContain("Agosto de 2026");
  });

  // por último: dá ao contrato um segundo local
  it("um local só do contrato: preventivas e chamados dele, com o CNPJ; o de outro contrato, 404; o do contrato inteiro, com o resumo", async () => {
    await prisma.unidade.create({ data: { id: "un9", empresaId: "e1", clienteId: "c1", nome: "Filial", cnpj: "11222333000262" } });
    await prisma.contratoUnidade.createMany({ data: [{ contratoId: "ct1", unidadeId: "un1" }, { contratoId: "ct1", unidadeId: "un9" }] });
    await prisma.ordemServico.create({ data: { id: "osF", empresaId: "e1", numero: "OS-0099", chamadoNumero: "CHM-99", clienteId: "c1", unidadeId: "un9", contratoId: "ct1", criadoPorId: "uA", descricao: "Vazamento", status: "ABERTA", criadoEm: new Date("2026-11-20T13:00:00Z") } });
    const { dadosDoRelatorioMensal } = await import("@/lib/contratos/relatorio-mensal-server");
    const { montarRelatorioMensal } = await import("@/lib/contratos/relatorio-mensal");
    const de = async (localId?: string) => {
      const r = await dadosDoRelatorioMensal({ empresaId: "e1", contratoId: "ct1", clienteId: "c1", localId }, "2026-11", AGORA);
      if (!r.ok) throw new Error(r.motivo);
      return montarRelatorioMensal(r.dados);
    };
    const tudo = await de(), filial = await de("un9"), matriz = await de("un1");
    expect(tudo.resumoPorLocal.map((l) => [l.local, l.pmocEmDia, l.preventivasFeitas, l.chamados])).toEqual([
      ["Filial", "Sem PMOC", "Nenhuma", "0 de 1 concluídos"], ["Matriz", "1 de 4", "1 de 4", "1 de 1 concluídos"],
    ]);
    expect([tudo, filial, matriz].map((r) => r.chamados.map((c) => c.numero))).toEqual([["CHM-9", "CHM-99"], ["CHM-99"], ["CHM-9"]]);
    expect([filial.semPmoc, filial.preventivasDoMes.length, matriz.preventivasDoMes.length]).toEqual([true, 0, 4]);
    expect(filial.identificacao.find((c) => c.rotulo === "Local")!.valor).toBe("Filial\n11.222.333/0002-62");

    comHoje();
    logar();
    const { GET } = await import("@/app/api/portal/contratos/[id]/relatorio-mensal/route");
    const pedir = (local: string) => GET(new NextRequest(`http://localhost/x?mes=2026-11&local=${local}`), { params: Promise.resolve({ id: "ct1" }) });
    const ok = await pedir("un9");
    expect([ok.status, ok.headers.get("Content-Disposition")]).toEqual([200, expect.stringContaining("Filial")]);
    expect((await pedir("")).status).toBe(200);
    expect((await pedir("unC2")).status).toBe(404);
    // o formulário do portal oferece os locais do contrato
    const Documentos = (await import("@/app/(portal)/portal/(protegido)/documentos/page")).default;
    expect(renderToStaticMarkup(await Documentos({}))).toMatch(/name="local"[\s\S]*Todos os locais, com resumo<\/option><option value="un9">Filial<\/option><option value="un1">Matriz/);
  });
});
