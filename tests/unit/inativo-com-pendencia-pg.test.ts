/**
 * Inativo que ainda tem contrato, OS aberta ou conta vencida: o aviso, a prévia do lote, o filtro e a recusa de documento novo.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/inativo-com-pendencia-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { avisosInativarCliente } from "@/lib/cadastros/regras-arquivar";
import { fraseDoLote } from "@/lib/clientes/pendencias";
import { whereClientes, whereFornecedoresAvulsos } from "@/lib/listas/filtros";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inativo_pend_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: async () => sessao.atual }));

describe("textos (puros)", () => {
  it("o aviso diz vencida, suspenso, obra, conta a pagar e portal", () => {
    expect(avisosInativarCliente({ contratosAtivos: [], osAbertas: [], orcamentosAbertos: 0, contasAbertas: 3, pmocsAtivos: 0, contasVencidas: 2, contratosSuspensos: ["CT-2"], obras: ["OB-1"], contasAPagar: 1, acessosPortal: 2 })).toEqual([
      "Tem 1 contrato suspenso (CT-2).",
      "Tem 1 obra em andamento (OB-1).",
      "Tem 3 contas a receber em aberto, 2 vencidas: a cobrança continua.",
      "Tem 1 conta a pagar em aberto como fornecedor.",
      "2 contatos entram no Portal do Cliente.",
    ]);
  });
  it("a frase do lote", () => {
    const base = { total: 12, comPendencia: 0, contratos: 0, os: 0, vencidas: 0, nomes: [] };
    expect(fraseDoLote(base)).toBe("Nenhum dos selecionados tem contrato em vigor, OS em aberto ou conta vencida.");
    expect(fraseDoLote({ ...base, comPendencia: 3, contratos: 2, os: 5, vencidas: 1 })).toBe("3 cadastros com pendência: 2 contratos em vigor, 5 OS em aberto e 1 conta vencida.");
    expect(fraseDoLote({ ...base, comPendencia: 1, os: 1 })).toBe("1 cadastro com pendência: 1 OS em aberto.");
  });
  it("o fornecedor avulso não tem pendência de cliente: fica fora do filtro", () => {
    expect(whereFornecedoresAvulsos("e1", { pendencia: "1" })).toBeNull();
  });
});

describe.skipIf(!URL_PG)("inativo com pendência (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: ["e1", "e2"].map((id, i) => ({ id, nome: `Clima ${id}`, cnpj: `12.345.678/000${i + 1}-90`, email: `${id}@x.test` })) });
    await prisma.usuario.create({ data: { id: "us1", empresaId: "e1", nome: "Dono", email: "d@x.test", senha: "x", role: "ADMIN" } });
    await prisma.cliente.createMany({ data: [
      { id: "ct", empresaId: "e1", nome: "Com contrato", ativo: false },
      { id: "os", empresaId: "e1", nome: "Com OS", ativo: false },
      { id: "cr", empresaId: "e1", nome: "Com conta vencida", ativo: false },
      { id: "ok", empresaId: "e1", nome: "Sem nada", ativo: false },
      { id: "fim", empresaId: "e1", nome: "Tudo encerrado", ativo: false },
      { id: "outro", empresaId: "e2", nome: "De outra empresa", ativo: false },
    ] });
    const ct = (id: string, clienteId: string, status: string, empresaId = "e1") => ({ id, empresaId, clienteId, numero: id, tipo: "MANUTENCAO_PREVENTIVA", status, dataInicio: new Date("2026-01-01"), dataFim: new Date("2027-12-31"), valorMensal: 100, valorTotal: 1200 });
    await prisma.contrato.createMany({ data: [ct("CT-1", "ct", "ATIVO"), ct("CT-2", "ct", "SUSPENSO"), ct("CT-3", "fim", "ENCERRADO"), ct("CT-9", "outro", "ATIVO", "e2")] });
    const o = (id: string, clienteId: string, status: string) => ({ id, empresaId: "e1", clienteId, numero: id, descricao: "x", status, criadoPorId: "us1" });
    await prisma.ordemServico.createMany({ data: [o("OS-1", "os", "ABERTA"), o("OS-2", "fim", "CONCLUIDA")] });
    const c = (numero: string, clienteId: string, status: string, venc: string) => ({ empresaId: "e1", clienteId, numero, descricao: "x", valor: 10, status, dataVencimento: new Date(venc) });
    await prisma.contaReceber.createMany({ data: [
      c("1", "cr", "A_RECEBER", "2026-01-10"), c("2", "cr", "A_RECEBER", "2099-01-10"),
      c("3", "fim", "RECEBIDO", "2026-01-10"), c("4", "fim", "CANCELADO", "2026-01-10"),
    ] });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rui Fictício", cpf: "11122233344", telefone: "11999990000" } });
    await prisma.tipoOs.create({ data: { id: "tp1", empresaId: "e1", nome: "Corretiva", colaboradoresCompetentes: { connect: { id: "t1" } } } });
    sessao.atual = { user: { id: "us1", empresaId: "e1", role: "ADMIN", permissoes: {} } };
  }, 240_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("o aviso de cada um separa a conta vencida da que ainda vence", async () => {
    const { impactoCliente } = await import("@/lib/inativacao-server");
    expect((await impactoCliente("ct", "e1"))!.avisos).toEqual(["Tem 1 contrato ativo (CT-1): continua gerando OS e cobrança até o encerramento.", "Tem 1 contrato suspenso (CT-2)."]);
    expect((await impactoCliente("cr", "e1"))!.avisos).toEqual(["Tem 2 contas a receber em aberto, 1 vencida: a cobrança continua."]);
    expect((await impactoCliente("fim", "e1"))!.avisos).toEqual([]);
    expect(await impactoCliente("outro", "e1")).toBeNull();
  });

  it("a prévia do lote soma só o que é da empresa", async () => {
    const { POST } = await import("@/app/api/clientes/pendencias/route");
    const pede = (corpo: unknown) => POST(new NextRequest("http://x/api", { method: "POST", body: JSON.stringify(corpo) }));
    const r = await pede({ ids: ["ct", "os", "cr", "ok", "fim", "outro"] });
    expect(await r.json()).toEqual({ total: 6, comPendencia: 3, contratos: 2, os: 1, vencidas: 1, nomes: ["Com conta vencida", "Com contrato", "Com OS"] });
    expect((await pede({ ids: [] })).status).toBe(400);
  });

  it("o filtro da lista acha os inativos que ainda têm pendência", async () => {
    const lista = (sp: Record<string, string>, escopo = {}) => prisma.cliente.findMany({ where: whereClientes("e1", sp, [], undefined, escopo).where, select: { id: true }, orderBy: { id: "asc" } }).then((l: any[]) => l.map((x) => x.id));
    expect(await lista({ inativos: "1", pendencia: "1" })).toEqual(["cr", "ct", "os"]);
    expect(await lista({ pendencia: "1" })).toEqual([]);
    // "Ver só os próprios": a OS de outra pessoa não entra no filtro
    expect(await lista({ inativos: "1", pendencia: "1" }, { responsavelId: "us1" })).toEqual(["cr", "ct"]);
  });

  it("a ficha do inativo traz as pendências; a do ativo, não", async () => {
    const { carregarFichaCliente } = await import("@/lib/clientes/ficha-server");
    expect((await carregarFichaCliente("os", "e1"))!.dados.pendencias).toEqual(["Tem 1 OS em aberto (OS-1): segue normalmente."]);
    await prisma.cliente.update({ where: { id: "os" }, data: { ativo: true } });
    expect((await carregarFichaCliente("os", "e1"))!.dados.pendencias).toBeUndefined();
  });

  it("OS, orçamento e contrato novos para cliente inativo: recusados no campo, com o que fazer", async () => {
    const corpo = { clienteId: "ok" };
    const { POST: novaOs } = await import("@/app/api/ordens/route");
    const r = await novaOs(new NextRequest("http://x/api/ordens", { method: "POST", body: JSON.stringify({ ...corpo, descricao: "Limpeza geral", execucao: { tipoOsId: "tp1", tecnicoIds: ["t1"], responsavelId: "t1" } }) }));
    expect(r.status).toBe(400);
    expect((await r.json()).campos.clienteId).toBe("Cliente inativo: Sem nada. Reative o cadastro para continuar.");
    const { erroClienteInativo } = await import("@/lib/clientes/cliente-inativo-server");
    expect(await erroClienteInativo("e2", "ok")).toBeNull(); // de outra empresa: quem diz "inválido" é a conferência de sempre
    await prisma.cliente.update({ where: { id: "ok" }, data: { ativo: true } });
    expect(await erroClienteInativo("e1", "ok")).toBeNull();
  });
});
