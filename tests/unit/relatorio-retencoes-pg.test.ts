/**
 * 17/12, item 6 — relatório de retenções e DRE, Prisma real, PostgreSQL real:
 *  - só faturas da empresa, com retenção, pela competência da conta; cancelada e excluída ficam de fora; fatura com
 *    duas contas entra uma vez; a base é o valor da nota (sem os produtos);
 *  - o Excel sai pela rota, com a permissão do Contas a receber; sem ela, 403;
 *  - a DRE de competência mostra a receita bruta pelo valor da nota e as retenções em Deduções; o resultado não muda;
 *    a Visão de caixa não muda.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/relatorio-retencoes-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_rel_ret_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
const AGORA = new Date("2026-12-17T15:00:00.000Z");

describe.skipIf(!URL_PG)("Relatório de retenções e DRE (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  /** Uma fatura com a conta a receber dela (líquido − retenções), na competência pedida */
  async function fatura(p: { empresaId?: string; clienteId?: string; servico: number; produto?: number; ret: Record<string, number>; competencia: string; conta?: Record<string, unknown>; segundaConta?: boolean }) {
    n += 1;
    const empresaId = p.empresaId ?? "e1";
    const liquido = p.servico + (p.produto ?? 0);
    const { calcularRetencoes, camposDaMedicao } = await import("@/lib/financeiro/retencoes");
    const d = calcularRetencoes(p.servico, p.ret);
    const m = await prisma.medicao.create({ data: {
      empresaId, clienteId: p.clienteId ?? "c1", numero: `MED-${n}`, tipo: "ADICIONAL", status: "APROVADA",
      valorTotal: liquido, valorLiquido: liquido, tokenPublico: `t-${n}`, ...camposDaMedicao(p.ret), valorRetencoes: d.total,
      itens: { create: [
        { tipo: "SERVICO", descricao: "Serviço", quantidade: 1, valorUnitario: p.servico, valorTotal: p.servico },
        ...(p.produto ? [{ tipo: "PRODUTO", descricao: "Peça", quantidade: 1, valorUnitario: p.produto, valorTotal: p.produto }] : []),
      ] },
    } });
    const conta = (sufixo: string, extra: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
      empresaId, clienteId: p.clienteId ?? "c1", medicaoId: m.id, numero: `CR-${n}${sufixo}`, descricao: `Fatura ${n}`,
      valor: Math.round((liquido - d.total) * 100) / 100, status: "A_RECEBER", categoriaId: empresaId === "e1" ? "catServ" : null,
      dataCompetencia: new Date(`${p.competencia}T00:00:00.000Z`), ...p.conta, ...extra,
    } });
    await conta("");
    if (p.segundaConta) await conta("b");
    return m;
  }

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Termo Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e1", nome: "Prefeitura Exemplo", cpfCnpj: "22.222.222/0001-22" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.categoriaFinanceira.create({ data: { id: "g301", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" } });
    await prisma.categoriaFinanceira.create({ data: { id: "catServ", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA", grupoId: "g301" } });

    // Março: 1.000 de serviço + 200 de peça, IR/PIS/COFINS/CSLL (base 1.000 → 61,50), duas contas (entra uma vez)
    await fatura({ servico: 1000, produto: 200, ret: { ir: 1.5, pis: 0.65, cofins: 3, csll: 1 }, competencia: "2026-03-10", segundaConta: true });
    // Março: ISS 5% de 3.000 (150,00), outro cliente
    await fatura({ clienteId: "c2", servico: 3000, ret: { iss: 5 }, competencia: "2026-03-20" });
    // Fora: cancelada, excluída, outro ano, outra empresa
    await fatura({ servico: 500, ret: { iss: 5 }, competencia: "2026-03-05", conta: { status: "CANCELADO" } });
    await fatura({ servico: 500, ret: { iss: 5 }, competencia: "2026-03-06", conta: { excluidaEm: new Date() } });
    await fatura({ servico: 800, ret: { iss: 5 }, competencia: "2025-12-31" });
    await fatura({ empresaId: "e2", clienteId: "c9", servico: 900, ret: { iss: 5 }, competencia: "2026-03-15" });
    // Fatura sem retenção (a conta entra na DRE pelo valor; o relatório não a vê)
    await fatura({ servico: 400, ret: {}, competencia: "2026-03-25" });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("relatório: só a empresa, pela competência, uma vez por fatura, base sem os produtos", async () => {
    const { relatorioRetencoesDaEmpresa } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const r = await relatorioRetencoesDaEmpresa("e1", { ano: "2026" }, AGORA);
    expect(r.itens.map((i: any) => [i.numero, i.base, i.total])).toEqual([["MED-1", 1000, 61.5], ["MED-2", 3000, 150]]);
    expect(r.porMes[2]).toMatchObject({ faturas: 2, total: 211.5 });
    expect(r.porMes[2].valores).toMatchObject({ iss: 150, ir: 15, pis: 6.5, cofins: 30, csll: 10 });
    expect(r.porCliente.map((c: any) => [c.cliente, c.total])).toEqual([["Prefeitura Exemplo", 150], ["Indústria Exemplo", 61.5]]);
    expect((await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "4" }, AGORA)).itens).toHaveLength(0);
    expect((await relatorioRetencoesDaEmpresa("e1", { ano: "2025" }, AGORA)).totais.total).toBe(40);
    expect((await relatorioRetencoesDaEmpresa("e2", { ano: "2026" }, AGORA)).itens.map((i: any) => i.cliente)).toEqual(["Cliente da outra"]);
  });

  it("Excel pela rota, com a permissão do Contas a receber", async () => {
    const { GET } = await import("@/app/api/financeiro/relatorios/retencoes/route");
    const res = await GET(new NextRequest("http://localhost/api/financeiro/relatorios/retencoes?ano=2026&mes=3"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("spreadsheetml");
    expect(res.headers.get("Content-Disposition")).toContain("retencoes-2026-03.xlsx");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 2).toString()).toBe("PK");
    expect(bytes.toString("latin1")).toContain("Por cliente");

    logar("e1", montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR");
    expect((await GET(new NextRequest("http://localhost/api/financeiro/relatorios/retencoes?ano=2026"))).status).toBe(403);
    logar();
  });

  it("DRE: receita bruta pelo valor da nota, retenções em Deduções, resultado igual; Visão de caixa sem mudança", async () => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const d = await dreDaEmpresa("e1", "competencia", { ano: "2026" }, AGORA);
    const secao = (s: string) => (d.linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === s) as any).secao;
    const resultado = (d.linhas.find((l: any) => l.tipo === "resultado" && l.resultado === "RESULTADO_LIQUIDO") as any).valores;
    // As contas de março (cada conta é receita; a fatura 1 tem duas): 1.138,50 × 2 + 2.850 + 400 = 5.527,00.
    // As retenções entram uma vez por fatura (61,50 + 150): receita bruta 5.738,50, deduções −211,50
    expect(secao("RECEITA_BRUTA").valores[2]).toBe(5738.5);
    expect(secao("DEDUCOES").valores[2]).toBe(-211.5);
    expect(secao("DEDUCOES").grupos[0].rotulo).toBe("Retenções na fonte (pelo cliente)");
    expect(secao("DEDUCOES").grupos[0].categorias.map((c: any) => [c.rotulo, c.valores[2]])).toEqual([
      ["COFINS", -30], ["CSLL", -10], ["IR", -15], ["ISS retido", -150], ["PIS", -6.5],
    ]);
    expect(resultado[2]).toBe(5527);

    const caixa = await dreDaEmpresa("e1", "caixa", { ano: "2026" }, AGORA);
    expect((caixa.linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === "DEDUCOES") as any).secao.valores[12]).toBe(0);
  });
});
