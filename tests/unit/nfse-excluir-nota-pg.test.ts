/**
 * "Excluir nota com falha" da central de notas (lacuna do Conta Azul), com o Prisma num PostgreSQL REAL:
 *  - só a rejeitada e a interrompida saem; autorizada, em transmissão e cancelada ficam (409);
 *  - nota de outra empresa = 404; sem Financeiro › Fiscal = 403;
 *  - a medição da nota excluída continua "em aberto" na central (os serviços estavam livres desde a rejeição);
 *  - a OS da nota ganha a linha no histórico com o motivo da falha; itens e eventos da nota saem junto.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/nfse-excluir-nota-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { acoesDaNota, acoesDeLeitura } from "@/lib/nfse/central";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_excluir_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const FISCAL = montarPermissoes({ financeiro: ["visualizar", "medicoes", "fiscal"] });
const SO_MEDICOES = montarPermissoes({ financeiro: ["visualizar", "medicoes"] });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes, empresaId = "e1") => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId, role: "OPERADOR", permissoes } };
};
const AGORA = new Date("2026-10-20T15:00:00Z");
const d = (s: string) => new Date(s);

describe("as ações da nota: Excluir só na que falhou", () => {
  const base = { medicaoId: "m1", ordemServicoId: null, temPdf: false, temXml: false };
  it("rejeitada e interrompida oferecem Excluir; as outras não; o somente leitura nunca", () => {
    expect(["REJEITADO", "INTERROMPIDO", "CONCLUIDO", "ENVIANDO", "PROCESSANDO", "CANCELADO"].map((status) => acoesDaNota({ ...base, status }).excluir))
      .toEqual([true, true, false, false, false, false]);
    expect(acoesDeLeitura(acoesDaNota({ ...base, status: "REJEITADO" })).excluir).toBe(false);
  });
});

describe.skipIf(!URL_PG)("Excluir nota com falha (PostgreSQL real)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/fiscal/notas/[id]/route");
  let central: typeof import("@/lib/nfse/central-server");
  const excluir = (id: string) => rota.DELETE(new NextRequest(`http://x/api/fiscal/notas/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/fiscal/notas/[id]/route");
    central = await import("@/lib/nfse/central-server");
  }, 120_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const nota = (id: string, o: Record<string, unknown> = {}) => ({
    id, empresaId: "e1", clienteId: "c1", medicaoId: "m1", origem: "MEDICAO", ambiente: "HOMOLOGACAO", status: "REJEITADO",
    grupo: "g", valorServicos: 300, discriminacao: "Serviço", tomadorCpfCnpj: "60701190000104", tomadorNome: "Hospital Santa Clara",
    criadoEm: d("2026-10-16T12:00:00Z"), ...o,
  });

  beforeEach(async () => {
    for (const t of ["osHistorico", "notaFiscalEvento", "notaFiscalItem", "notaFiscal", "medicaoItem", "medicao", "ordemServico", "cliente", "usuario", "empresa"]) await prisma[t].deleteMany({});
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Hospital Santa Clara", cpfCnpj: "60.701.190/0001-04" }, { id: "c2", empresaId: "e2", nome: "Outro", cpfCnpj: "11.222.333/0001-81" }] });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-2026-8802", clienteId: "c1", criadoPorId: "u1", descricao: "x", status: "CONCLUIDA" } });
    await prisma.medicao.createMany({ data: [
      { id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-2026-0015", status: "PC_RECEBIDO", valorLiquido: 300, tokenPublico: "t1", criadoEm: d("2026-10-13T12:00:00Z") },
      { id: "m2", empresaId: "e2", clienteId: "c2", numero: "MED-2026-0001", status: "PC_RECEBIDO", valorLiquido: 999, tokenPublico: "t2", criadoEm: d("2026-10-12T12:00:00Z") },
    ] });
    await prisma.medicaoItem.create({ data: { id: "mi1", medicaoId: "m1", ordemServicoId: "os1", descricao: "Manutenção", quantidade: 1, valorUnitario: 300, valorTotal: 300 } });
    await prisma.notaFiscal.createMany({ data: [
      nota("nRej", { motivo: "E-SP 105: código não permitido" }),
      nota("nInt", { status: "INTERROMPIDO", valorServicos: 20 }),
      nota("nOk", { status: "CONCLUIDO", numero: "2026000122", autorizadaEm: d("2026-10-01T04:00:00Z") }),
      nota("nEnv", { status: "PROCESSANDO" }),
      nota("nCan", { status: "CANCELADO", numero: "2026000100" }),
      nota("nOutra", { empresaId: "e2", clienteId: "c2", medicaoId: "m2" }),
    ] });
    await prisma.notaFiscalItem.create({ data: { notaId: "nRej", medicaoItemId: "mi1", descricao: "Manutenção", quantidade: 1, valorTotal: 300 } });
    await prisma.notaFiscalEvento.create({ data: { notaId: "nRej", tipo: "STATUS", status: "REJEITADO", mensagem: "E-SP 105" } });
    logar(FISCAL);
  });

  it("a rejeitada sai com os itens e os eventos; a medição continua em aberto; a OS ganha o histórico", async () => {
    const antes = (await central.carregarCentral("e1", {}, AGORA)).resumo;
    const r = await excluir("nRej");
    expect(r.status).toBe(200);
    expect(await prisma.notaFiscal.findUnique({ where: { id: "nRej" } })).toBeNull();
    expect(await prisma.notaFiscalItem.count({ where: { notaId: "nRej" } })).toBe(0);
    expect(await prisma.notaFiscalEvento.count({ where: { notaId: "nRej" } })).toBe(0);
    const depois = (await central.carregarCentral("e1", {}, AGORA)).resumo;
    expect(depois.falha).toEqual({ q: antes.falha.q - 1, v: antes.falha.v - 300 });
    expect(depois.aberto).toEqual(antes.aberto); // a medição já estava em aberto e continua
    const hist = await prisma.osHistorico.findMany({ where: { ordemServicoId: "os1" } });
    expect(hist.map((h: any) => [h.acao, h.usuarioId, h.detalhes])).toEqual([["NFS-e com falha excluída", "u1", "Hospital Santa Clara. Motivo da falha: E-SP 105: código não permitido"]]);
    expect((await prisma.medicao.findUnique({ where: { id: "m1" } })).status).toBe("PC_RECEBIDO");
  });

  it("a interrompida também sai", async () => {
    expect((await excluir("nInt")).status).toBe(200);
    expect(await prisma.notaFiscal.count({ where: { id: "nInt" } })).toBe(0);
  });

  it("autorizada, em transmissão e cancelada ficam (409)", async () => {
    for (const id of ["nOk", "nEnv", "nCan"]) {
      const r = await excluir(id);
      expect(r.status).toBe(409);
      expect((await r.json()).erro).toMatch(/Só a nota com falha/);
    }
    expect(await prisma.notaFiscal.count({ where: { id: { in: ["nOk", "nEnv", "nCan"] } } })).toBe(3);
  });

  it("outra empresa = 404 e nada sai; sem Fiscal = 403", async () => {
    expect((await excluir("nOutra")).status).toBe(404);
    expect(await prisma.notaFiscal.count({ where: { id: "nOutra" } })).toBe(1);
    logar(SO_MEDICOES);
    expect((await excluir("nRej")).status).toBe(403);
    expect(await prisma.notaFiscal.count({ where: { id: "nRej" } })).toBe(1);
  });

  it("a nota autorizada no meio do caminho não sai (o DELETE confere o status de novo)", async () => {
    const mod = await import("@/lib/nfse/excluir-nota-server");
    const findFirst = prisma.notaFiscal.findFirst.bind(prisma.notaFiscal);
    // A leitura vê a nota rejeitada; antes do DELETE, o webhook a autoriza
    const espiao = vi.spyOn(prisma.notaFiscal, "findFirst").mockImplementationOnce(async (a: any) => {
      const r = await findFirst(a);
      await prisma.notaFiscal.update({ where: { id: "nRej" }, data: { status: "CONCLUIDO", numero: "2026000200" } });
      return r;
    });
    const r = await mod.excluirNotaComFalha("e1", "nRej", "u1");
    espiao.mockRestore();
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect((await prisma.notaFiscal.findUnique({ where: { id: "nRej" } })).numero).toBe("2026000200");
    expect(await prisma.osHistorico.count()).toBe(0);
  });
});
