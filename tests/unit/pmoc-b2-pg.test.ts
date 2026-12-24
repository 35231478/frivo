/**
 * PMOC B-2 — planejado × executado com o Prisma real num PostgreSQL real (schema descartável via `prisma db push`).
 * O plano é publicado em 12/11/2026 (gera as OS mensais, dia 25) e o relógio anda até 15/03/2027. Dados fictícios.
 *  - os números da lista (cumprido % e OS atrasadas) e os do documento saem da MESMA regra (lib/pmoc-cumprimento);
 *  - o Painel de Pendências conta as OS atrasadas só dos planos ativos e publicados, fora do número do sino, e só quando
 *    o painel pede (o sino não paga a leitura);
 *  - a data mudada à mão na agenda vale; o que é de outra empresa não entra.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-b2-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_b2_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const PUBLICADO_EM = new Date("2026-11-12T15:00:00.000Z");
const AGORA = new Date("2027-03-15T15:00:00.000Z"); // 15/03/2027, 12:00 em Brasília
/** A manutenção de março ainda não venceu: a situação do mês na lista é Prevista */
const SO_PREVISTAS = { devidas: 0, realizadas: 0, atrasadas: 0, naoRealizadas: 0, percentual: null };

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const ROTAS = { plano: "pmocs/[id]", cronograma: "pmocs/[id]/cronograma" } as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { id?: string; corpo?: unknown } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({ id: op.id ?? "", itemId: "" }) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}
const RT = { rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artNumero: "ART-0000-FICT" };

describe.skipIf(!URL_PG)("PMOC B-2: planejado × executado (PostgreSQL real)", () => {
  let prisma: any;
  let cumprimento: typeof import("@/lib/pmoc-cumprimento-server");
  let documento: typeof import("@/lib/pmoc-documento-server");
  let montar: typeof import("@/lib/pmoc-documento");
  let sinoServidor: typeof import("@/lib/alertas/sino-server");
  let sino: typeof import("@/lib/alertas/sino");

  /** Cria e publica (em 12/11/2026) um plano mensal no dia 25 com estes equipamentos */
  async function planoPublicado(nome: string, unidadeId: string, equipamentoIds: string[]) {
    vi.setSystemTime(PUBLICADO_EM);
    const id = (await prisma.pmoc.create({ data: {
      empresaId: "e1", clienteId: "c1", unidadeId, nome, status: "RASCUNHO", ...RT,
      dataInicio: new Date("2026-11-12T00:00:00Z"), dataExpiracao: new Date("2027-11-11T00:00:00Z"),
      equipamentos: { create: equipamentoIds.map((equipamentoId) => ({ equipamentoId })) },
    }, select: { id: true } })).id as string;
    const it = await chamar("cronograma", "POST", { id, corpo: { tipoOsId: "toMensal", dataInicio: "2026-11-12", intervaloMeses: 1, diaExecucao: 25, fimSemana: "MANTER" } });
    expect(it.status, JSON.stringify(it.json)).toBe(201);
    const pub = await chamar("plano", "PUT", { id, corpo: { nome, clienteId: "c1", unidadeId, dataInicio: "2026-11-12", dataExpiracao: "2027-11-11", ...RT, status: "PUBLICADO" } });
    expect(pub.status, JSON.stringify(pub.json)).toBe(200);
    vi.setSystemTime(AGORA);
    return id;
  }
  /** As OS do plano por competência ("2027-01" → OS) */
  async function osPorMes(pmocId: string): Promise<Record<string, { id: string; numero: string; atividadeId: string }>> {
    const ex = await prisma.pmocExecucao.findMany({ where: { pmocId }, select: { periodo: true, ordemServico: { select: { id: true, numero: true, atividades: { select: { id: true } } } } } });
    return Object.fromEntries(ex.map((x: any) => [x.periodo, { id: x.ordemServico.id, numero: x.ordemServico.numero, atividadeId: x.ordemServico.atividades[0].id }]));
  }
  /**
   * O que aconteceu até 15/03/2027 no plano: nov concluída; dez só o 1º equipamento marcado (OS aberta); jan cancelada;
   * fev esquecida (aberta); mar ainda vem (25/03); abr cancelada antes da data.
   */
  async function historia(pmocId: string, primeiro: string) {
    const os = await osPorMes(pmocId);
    await prisma.ordemServico.update({ where: { id: os["2026-11"].id }, data: { status: "CONCLUIDA" } });
    await prisma.atividadeEquipamento.updateMany({ where: { atividadeId: os["2026-12"].atividadeId, equipamentoId: primeiro }, data: { feito: true, feitoEm: new Date("2026-12-25T15:00:00Z") } });
    await prisma.ordemServico.updateMany({ where: { id: { in: [os["2027-01"].id, os["2027-04"].id] } }, data: { status: "CANCELADA" } });
    return os;
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    cumprimento = await import("@/lib/pmoc-cumprimento-server");
    documento = await import("@/lib/pmoc-documento-server");
    montar = await import("@/lib/pmoc-documento");
    sinoServidor = await import("@/lib/alertas/sino-server");
    sino = await import("@/lib/alertas/sino");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" }] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" } });
    await prisma.unidade.createMany({ data: [{ id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" }, { id: "u1b", empresaId: "e1", clienteId: "c1", nome: "Anexo Norte" }] });
    await prisma.tipoOs.create({ data: { id: "toMensal", empresaId: "e1", nome: "Manutenção Preventiva" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "teSplit", empresaId: "e1", nome: "Split", chaveEnum: "AR_CONDICIONADO_SPLIT" } });
    const eq = (id: string, unidadeId: string, nome: string, patrimonio: string) => ({ id, empresaId: "e1", unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: "S4", tipoEquipamentoId: "teSplit", nome, patrimonio });
    await prisma.equipamento.createMany({ data: [eq("q1", "u1", "Split recepção", "AC-001"), eq("q2", "u1", "Split consultório", "AC-002"), eq("q3", "u1b", "Split sala de espera", "AC-003")] });
  }, 180_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await prisma.pmoc.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    sessao.atual = { user: { id: "uA", name: "Gabriela", email: "g@x.exemplo", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  });

  const contar = (painel: boolean) => sinoServidor.contarSino({
    empresaId: "e1", usuarioId: "uA", escopo: sino.escopoDoSino({ permissoes: permissoesTotais(), role: "OPERADOR", restrito: false }), filtroTecnico: {}, agora: AGORA, painel,
  });

  it("a lista e o documento dizem a mesma coisa: 3 de 8 (37%), 2 OS atrasadas; as pendências com a OS e o motivo", async () => {
    const id = await planoPublicado("PMOC 2027 — Clínica", "u1", ["q1", "q2"]);
    const os = await historia(id, "q1");
    const plano = await prisma.pmoc.findUnique({ where: { id }, select: { id: true, dataInicio: true, dataExpiracao: true } });
    expect((await cumprimento.numerosDosPlanos([plano], AGORA)).get(id)).toEqual({ percentual: 37, osAtrasadas: 2, devidas: 8, mes: { ...SO_PREVISTAS, previstas: 2 } });

    const c = montar.montarDocumento((await documento.carregarDocumento({ id, empresaId: "e1" }, AGORA))!.dados).cumprimento!;
    expect([c.percentual, c.resumo]).toEqual(["37%", "Até 15/03/2027: 3 de 8 manutenções devidas realizadas (37%); 3 atrasadas e 2 não realizadas."]);
    expect(c.meses).toEqual(["2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]);
    expect(c.linhas.map((l) => [l.tag, l.celulas.map((x) => x?.sigla), l.percentual])).toEqual([
      ["AC-001", ["OK", "OK", "NÃO", "ATR", "PREV"], "50%"],
      ["AC-002", ["OK", "ATR", "NÃO", "ATR", "PREV"], "25%"],
    ]);
    expect(c.totalMes).toEqual(["100%", "50%", "0%", "0%", "—"]);
    expect(c.pendencias.map((p) => [p.data, p.equipamento, p.os, p.situacao])).toEqual([
      ["25/12/2026", "AC-002 · Split consultório", os["2026-12"].numero, "Atrasada"],
      ["25/01/2027", "AC-001 · Split recepção", os["2027-01"].numero, "Não realizada: OS cancelada"],
      ["25/01/2027", "AC-002 · Split consultório", os["2027-01"].numero, "Não realizada: OS cancelada"],
      ["25/02/2027", "AC-001 · Split recepção", os["2027-02"].numero, "Atrasada"],
      ["25/02/2027", "AC-002 · Split consultório", os["2027-02"].numero, "Atrasada"],
    ]);
  });

  it("Painel de Pendências: só quando o painel pede; um plano leva ao cronograma dele; a agenda adiantada à mão também atrasa", async () => {
    const id = await planoPublicado("PMOC 2027 — Clínica", "u1", ["q1", "q2"]);
    const os = await historia(id, "q1");
    expect((await contar(false)).foraDoNumero).toMatchObject({ pmocOsAtrasadas: 0, pmocAtrasadoId: null }); // o sino não paga a leitura
    const painel = await contar(true);
    expect(painel.foraDoNumero).toMatchObject({ pmocOsAtrasadas: 2, pmocAtrasadoId: id });
    expect(painel.total).toBe((await contar(false)).total); // fora do número do sino

    // a OS de março foi adiantada para 10/03 e ninguém foi: atrasou
    await prisma.atividadeOs.update({ where: { id: os["2027-03"].atividadeId }, data: { dataAgendada: new Date("2027-03-10T12:00:00Z") } });
    // e a de fevereiro foi empurrada para 20/03: ainda não atrasou
    await prisma.atividadeOs.update({ where: { id: os["2027-02"].atividadeId }, data: { dataAgendada: new Date("2027-03-20T12:00:00Z") } });
    expect(await cumprimento.contarOsPmocAtrasadas("e1", AGORA)).toEqual({ os: 2, planos: [id] }); // dezembro e março
  });

  it("só planos ativos e publicados cobram; dois planos levam à lista filtrada; outra empresa não vê nada", async () => {
    const a = await planoPublicado("PMOC 2027 — Clínica", "u1", ["q1", "q2"]);
    const b = await planoPublicado("PMOC 2027 — Anexo", "u1b", ["q3"]);
    await historia(a, "q1");
    // o plano B: nada feito — nov, dez, jan e fev atrasadas
    expect(await cumprimento.contarOsPmocAtrasadas("e1", AGORA)).toEqual({ os: 6, planos: expect.arrayContaining([a, b]) });
    expect((await contar(true)).foraDoNumero).toMatchObject({ pmocOsAtrasadas: 6, pmocAtrasadoId: null });

    await prisma.pmoc.update({ where: { id: b }, data: { ativo: false } });
    expect(await cumprimento.contarOsPmocAtrasadas("e1", AGORA)).toEqual({ os: 2, planos: [a] });
    // a lista ainda mostra os números do inativo (é o histórico dele)
    const planos = await prisma.pmoc.findMany({ select: { id: true, dataInicio: true, dataExpiracao: true } });
    expect((await cumprimento.numerosDosPlanos(planos, AGORA)).get(b)).toEqual({ percentual: 0, osAtrasadas: 4, devidas: 4, mes: { ...SO_PREVISTAS, previstas: 1 } });

    await prisma.pmoc.update({ where: { id: b }, data: { ativo: true, status: "RASCUNHO" } });
    expect((await cumprimento.contarOsPmocAtrasadas("e1", AGORA)).planos).toEqual([a]);
    expect(await cumprimento.contarOsPmocAtrasadas("e2", AGORA)).toEqual({ os: 0, planos: [] });
  });

  it("tudo em dia: nada no painel, 100% na lista; plano sem OS geradas: sem percentual", async () => {
    const id = await planoPublicado("PMOC 2027 — Clínica", "u1", ["q1", "q2"]);
    const os = await osPorMes(id);
    await prisma.ordemServico.updateMany({ where: { id: { in: ["2026-11", "2026-12", "2027-01", "2027-02"].map((m) => os[m].id) } }, data: { status: "CONCLUIDA" } });
    const plano = await prisma.pmoc.findUnique({ where: { id }, select: { id: true, dataInicio: true, dataExpiracao: true } });
    expect((await cumprimento.numerosDosPlanos([plano], AGORA)).get(id)).toEqual({ percentual: 100, osAtrasadas: 0, devidas: 8, mes: { ...SO_PREVISTAS, previstas: 2 } });
    expect(await cumprimento.contarOsPmocAtrasadas("e1", AGORA)).toEqual({ os: 0, planos: [] });

    const vazio = (await prisma.pmoc.create({ data: { empresaId: "e1", clienteId: "c1", unidadeId: "u1b", nome: "Rascunho", status: "RASCUNHO", dataInicio: new Date("2026-11-12"), dataExpiracao: new Date("2027-11-11") }, select: { id: true, dataInicio: true, dataExpiracao: true } }));
    expect((await cumprimento.numerosDosPlanos([vazio], AGORA)).get(vazio.id)).toEqual({ percentual: null, osAtrasadas: 0, devidas: 0, mes: null });
    expect(await cumprimento.numerosDosPlanos([], AGORA)).toEqual(new Map());
  });
});
