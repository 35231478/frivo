/**
 * Anotação do Edione (varredura operacional, PR 3): filtro de situação Parado e Atenção na lista de equipamentos.
 * A situação atual é a do atendimento mais recente (lib/equipamento/situacao-atual). PostgreSQL real, schema
 * descartável, dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/equipamento-situacao-filtro-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { lerFiltros } from "@/lib/equipamento-listagem";
import { idsDoFiltroSituacao, lerFiltroSituacao } from "@/lib/equipamento/situacao-filtro";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_eq_situacao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

describe("filtro de situação: leitura da URL (puro)", () => {
  it("aceita parado, atencao e defeito; outro valor some", () => {
    expect(lerFiltros({ situacao: "parado" }).situacao).toBe("parado");
    expect(lerFiltros({ situacao: "atencao" }).situacao).toBe("atencao");
    expect(lerFiltros({ situacao: "defeito" }).situacao).toBe("defeito");
    expect(lerFiltros({ situacao: "PARADO" }).situacao).toBe("");
    expect(lerFiltros({}).situacao).toBe("");
    expect(lerFiltroSituacao("normal")).toBe("");
  });

  it("cada filtro pega as suas situações", () => {
    const mapa = new Map([["x", "PARADO" as const], ["y", "COM_RESTRICAO" as const]]);
    expect(idsDoFiltroSituacao(mapa, "parado")).toEqual(["x"]);
    expect(idsDoFiltroSituacao(mapa, "atencao")).toEqual(["y"]);
    expect(idsDoFiltroSituacao(mapa, "defeito").sort()).toEqual(["x", "y"]);
  });
});

describe.skipIf(!URL_PG)("filtro de situação: situação atual pelo último atendimento (PostgreSQL real)", () => {
  let prisma: any;
  const dia = (d: number) => new Date(Date.UTC(2026, 10, d, 12));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@ficticio.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto Outra", email: "uB@ficticio.test", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Cliente Outra", cpfCnpj: "11222333000343" },
    ] });
    await prisma.unidade.createMany({ data: [
      { id: "un1", empresaId: "e1", clienteId: "c1", nome: "Matriz" },
      { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Sede" },
    ] });
    const eq = (id: string, empresaId = "e1", unidadeId = "un1", ativo = true) =>
      ({ id, empresaId, unidadeId, tipo: "AR_CONDICIONADO_SPLIT", marca: "LG", modelo: id, nome: id, ativo });
    await prisma.equipamento.createMany({ data: [
      eq("parado"), eq("consertado"), eq("atencao"), eq("paradoSemAtender"), eq("cancelada"), eq("normal"), eq("nunca"),
      eq("paradoInativo", "e1", "un1", false), eq("outraEmpresa", "e2", "un2"),
    ] });
    await prisma.ordemServico.createMany({ data: [
      { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", unidadeId: "un1", criadoPorId: "uA", descricao: "Preventiva" },
      { id: "os2", empresaId: "e2", numero: "OS-0001", clienteId: "c2", unidadeId: "un2", criadoPorId: "uB", descricao: "Preventiva" },
    ] });
    await prisma.atividadeOs.createMany({ data: [
      { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Visita de novembro", status: "CONCLUIDA", concluidaEm: dia(10) },
      { id: "a2", empresaId: "e1", ordemServicoId: "os1", titulo: "Retorno", status: "CONCLUIDA", concluidaEm: dia(20) },
      { id: "a3", empresaId: "e1", ordemServicoId: "os1", titulo: "Cancelada", status: "CANCELADA", dataAgendada: dia(25) },
      { id: "b1", empresaId: "e2", ordemServicoId: "os2", titulo: "Visita", status: "CONCLUIDA", concluidaEm: dia(10) },
    ] });
    const ae = (atividadeId: string, equipamentoId: string, d: Record<string, unknown>) => ({ atividadeId, equipamentoId, ...d });
    await prisma.atividadeEquipamento.createMany({ data: [
      ae("a1", "parado", { feito: true, feitoEm: dia(10), situacao: "PARADO" }),
      // Parado em novembro, atendido depois sem situação marcada: sai do filtro
      ae("a1", "consertado", { feito: true, feitoEm: dia(10), situacao: "PARADO" }),
      ae("a2", "consertado", { feito: true, feitoEm: dia(20) }),
      // Normal antes, Atenção depois
      ae("a1", "atencao", { feito: true, feitoEm: dia(10), situacao: "FUNCIONANDO" }),
      ae("a2", "atencao", { feito: true, feitoEm: dia(20), situacao: "COM_RESTRICAO" }),
      // O técnico marcou Parado sem conseguir atender (não marca como atendido)
      ae("a2", "paradoSemAtender", { situacao: "PARADO" }),
      // Parado numa atividade cancelada não conta; vale o Normal de antes
      ae("a1", "cancelada", { feito: true, feitoEm: dia(10), situacao: "FUNCIONANDO" }),
      ae("a3", "cancelada", { situacao: "PARADO" }),
      ae("a1", "normal", { feito: true, feitoEm: dia(10), situacao: "FUNCIONANDO" }),
      // Só vinculado, sem atender e sem situação: não é atendimento
      ae("a2", "nunca", {}),
      ae("a1", "paradoInativo", { feito: true, feitoEm: dia(10), situacao: "PARADO" }),
      ae("b1", "outraEmpresa", { feito: true, feitoEm: dia(10), situacao: "PARADO" }),
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a situação atual é a do atendimento mais recente, só da própria empresa", async () => {
    const { equipamentosComDefeito } = await import("@/lib/equipamento/situacao-atual");
    const mapa = await equipamentosComDefeito("e1");
    expect(Object.fromEntries(mapa)).toEqual({
      parado: "PARADO", atencao: "COM_RESTRICAO", paradoSemAtender: "PARADO", paradoInativo: "PARADO",
    });
    expect(Object.fromEntries(await equipamentosComDefeito("e2"))).toEqual({ outraEmpresa: "PARADO" });
  });

  it("a lista filtra Parado, Atenção e os dois, com os demais filtros (ativos por padrão)", async () => {
    const { whereListaEquipamentos } = await import("@/lib/equipamento/situacao-atual");
    const ids = async (sp: Record<string, string>) =>
      (await prisma.equipamento.findMany({ where: await whereListaEquipamentos("e1", lerFiltros(sp)), select: { id: true }, orderBy: { id: "asc" } }))
        .map((e: any) => e.id);
    expect(await ids({ situacao: "parado" })).toEqual(["parado", "paradoSemAtender"]);
    expect(await ids({ situacao: "parado", status: "todos" })).toEqual(["parado", "paradoInativo", "paradoSemAtender"]);
    expect(await ids({ situacao: "atencao" })).toEqual(["atencao"]);
    expect(await ids({ situacao: "defeito" })).toEqual(["atencao", "parado", "paradoSemAtender"]);
    expect(await ids({ situacao: "parado", q: "SemAtender" })).toEqual(["paradoSemAtender"]);
    // Sem o filtro: todos os ativos da empresa
    expect((await ids({})).length).toBe(7);
  });

  it("a seleção de todos os filtrados (ações em massa) usa o mesmo filtro", async () => {
    const { idsDoFiltro } = await import("@/lib/acoes-massa/server");
    const r = await idsDoFiltro("equipamentos", "situacao=parado", "e1");
    expect(r.total).toBe(2);
    expect([...r.ids].sort()).toEqual(["parado", "paradoSemAtender"]);
    expect((await idsDoFiltro("equipamentos", "situacao=parado", "e2")).ids).toEqual(["outraEmpresa"]);
  });

  it("sem nada em Parado ou Atenção, o filtro devolve a lista vazia (nunca a lista inteira)", async () => {
    const { montarWhere } = await import("@/lib/equipamento-listagem");
    const l = await prisma.equipamento.findMany({ where: montarWhere("e1", lerFiltros({ situacao: "parado" })), select: { id: true } });
    expect(l).toEqual([]);
  });
});
