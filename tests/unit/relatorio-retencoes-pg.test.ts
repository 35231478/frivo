/**
 * 17/12, item 6 — relatório de retenções e DRE, Prisma real, PostgreSQL real:
 *  - só faturas da empresa, com retenção, pela competência da conta; cancelada e excluída ficam de fora; fatura com
 *    duas contas entra uma vez; a base é o valor da nota (sem os produtos);
 *  - o Excel sai pela rota, com a permissão do Contas a receber; sem ela, 403;
 *  - a DRE de competência mostra a receita bruta pelo valor da nota e as retenções em Deduções; o resultado não muda;
 *    a Visão de caixa não muda;
 *  - a receita avulsa com retenção (Nova receita, pela rota real) entra no relatório, no Excel e na DRE, uma vez mesmo
 *    parcelada; a da outra empresa e a cancelada não.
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

  it("fatura com contas em meses diferentes entra uma vez, no mês da primeira conta (caçada fiscal F-4)", async () => {
    const { relatorioRetencoesDaEmpresa } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const m = await fatura({ servico: 2000, ret: { iss: 5 }, competencia: "2026-05-10" });
    // a segunda conta da mesma fatura (fatura única de contratos) com competência em junho
    await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", medicaoId: m.id, numero: `CR-F4b`, descricao: "Fatura F4 (junho)", valor: 950, status: "A_RECEBER",
      categoriaId: "catServ", dataCompetencia: new Date("2026-06-10T00:00:00.000Z"),
    } });
    try {
      const maio = await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "5" }, AGORA);
      const junho = await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "6" }, AGORA);
      expect(maio.itens.map((i: any) => [i.numero, i.total])).toEqual([[m.numero, 100]]);
      expect(junho.itens).toHaveLength(0); // antes: 100 de novo em junho
      // no ano, uma vez só
      const ano = await relatorioRetencoesDaEmpresa("e1", { ano: "2026" }, AGORA);
      expect(ano.itens.filter((i: any) => i.numero === m.numero)).toHaveLength(1);
    } finally {
      await prisma.contaReceber.deleteMany({ where: { medicaoId: m.id } });
      await prisma.medicaoItem.deleteMany({ where: { medicaoId: m.id } });
      await prisma.medicao.delete({ where: { id: m.id } });
    }
  });

  it("formato do Conta Azul: a NFS-e de cada fatura (só da empresa), o filtro de situação e o de cliente", async () => {
    const { relatorioRetencoesDaEmpresa } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const faturas = await prisma.medicao.findMany({ where: { empresaId: "e1", numero: { in: ["MED-1", "MED-2"] } }, select: { id: true, numero: true, clienteId: true } });
    const id = (numero: string) => faturas.find((f: { numero: string }) => f.numero === numero)!;
    const nota = (empresaId: string, f: { id: string; clienteId: string }, status: string, numero: string | null) => prisma.notaFiscal.create({ data: {
      empresaId, medicaoId: f.id, clienteId: f.clienteId, origem: "MEDICAO", ambiente: "HOMOLOGACAO", status, grupo: "g", discriminacao: "x",
      tomadorCpfCnpj: "11111111000111", tomadorNome: "T", valorServicos: 1000, numero,
    } });
    await nota("e1", id("MED-1"), "CONCLUIDO", "777");
    await nota("e1", id("MED-2"), "REJEITADO", null);
    const r = await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "3" }, AGORA);
    const { rotuloNotaDoItem, brutoDoItem, descontoDoItem, liquidoDoItem } = await import("@/lib/financeiro/relatorio-retencoes");
    expect(r.itens.map((i: any) => [i.numero, rotuloNotaDoItem(i), brutoDoItem(i), descontoDoItem(i), liquidoDoItem(i)])).toEqual([
      ["MED-1", "NFS-e 777", 1000, 0, 938.5], // com peça: o bruto é só o serviço
      ["MED-2", "Com falha", 3000, 0, 2850],
    ]);
    expect((await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "3", situacao: "emitidas" }, AGORA)).itens.map((i: any) => i.numero)).toEqual(["MED-1"]);
    expect((await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "3", situacao: "falha" }, AGORA)).totais.total).toBe(150);
    expect((await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "3", cliente: "c2" }, AGORA)).itens.map((i: any) => i.numero)).toEqual(["MED-2"]);
    // cliente de outra empresa no filtro: nada
    expect((await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "3", cliente: "c9" }, AGORA)).itens).toHaveLength(0);
    await prisma.notaFiscal.deleteMany({ where: { empresaId: "e1" } });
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
    expect(secao("DEDUCOES").grupos[0].rotulo).toBe("02.1 Retenções na fonte (pelo cliente)");
    expect(secao("DEDUCOES").grupos[0].categorias.map((c: any) => [c.rotulo, c.valores[2]])).toEqual([
      ["COFINS", -30], ["CSLL", -10], ["IR", -15], ["ISS retido", -150], ["PIS", -6.5],
    ]);
    expect(resultado[2]).toBe(5527);

    const caixa = await dreDaEmpresa("e1", "caixa", { ano: "2026" }, AGORA);
    expect((caixa.linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === "DEDUCOES") as any).secao.valores[12]).toBe(0);
  });

  it("receita avulsa com retenção (Nova receita): relatório, Excel e DRE; parcelada entra uma vez; outra empresa não", async () => {
    const { POST } = await import("@/app/api/contas-receber/route");
    const criar = async (corpo: Record<string, unknown>) => {
      const res = await POST(new NextRequest("http://localhost/api/contas-receber", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }));
      return { status: res.status, json: await res.json() };
    };
    const base = { clienteId: "c1", descricao: "Laudo técnico", dataCompetencia: "2026-04-15", dataVencimento: "2026-05-10", categoriaId: "catServ" };
    // Abril: nota de 1.000 com IR/PIS/COFINS/CSLL (61,50) → conta de 938,50
    const a = await criar({ ...base, valor: 938.5, retencao: { valorBruto: 1000, aliquotas: { ir: 1.5, pis: 0.65, cofins: 3, csll: 1 } } });
    expect(a.status).toBe(201);
    // Abril: nota de 2.000 com ISS 5% (100), parcelada em duas de 950 — só o lançamento conta
    const b = await criar({
      ...base, clienteId: "c2", valor: 1900, retencao: { valorBruto: 2000, aliquotas: { iss: 5 } },
      parcelas: [{ vencimento: "2026-05-10", valor: 950 }, { vencimento: "2026-06-10", valor: 950 }],
    });
    expect(b.status).toBe(201);
    // Cancelada: fica de fora
    const c = await criar({ ...base, valor: 950, retencao: { valorBruto: 1000, aliquotas: { iss: 5 } } });
    await prisma.contaReceber.update({ where: { id: c.json.id }, data: { status: "CANCELADO" } });
    // Outra empresa (gravada como a rota grava): não aparece na e1
    await prisma.contaReceber.create({ data: {
      empresaId: "e2", clienteId: "c9", numero: "CR-E2-AV", descricao: "Avulsa da outra", valor: 950, status: "A_RECEBER",
      dataCompetencia: new Date("2026-04-20T00:00:00.000Z"), retIssAliquota: 5, valorRetencoes: 50, valorBruto: 1000,
    } });

    const { relatorioRetencoesDaEmpresa } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const r = await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "4" }, AGORA);
    expect(r.itens.map((i: any) => [i.numero, i.medicaoId, i.cliente, i.base, i.total])).toEqual([
      [a.json.numero, null, "Indústria Exemplo", 1000, 61.5],
      [b.json.numero, null, "Prefeitura Exemplo", 2000, 100],
    ]);
    expect(r.totais).toMatchObject({ faturas: 2, base: 3000, total: 161.5 });
    expect(r.totais.valores).toMatchObject({ iss: 100, ir: 15, pis: 6.5, cofins: 30, csll: 10 });
    // Março continua só com as faturas
    expect((await relatorioRetencoesDaEmpresa("e1", { ano: "2026", mes: "3" }, AGORA)).totais.total).toBe(211.5);
    expect((await relatorioRetencoesDaEmpresa("e2", { ano: "2026", mes: "4" }, AGORA)).itens.map((i: any) => i.numero)).toEqual(["CR-E2-AV"]);

    // Excel: a aba das notas (o formato do Conta Azul) leva a receita avulsa sem nota, com o nº da conta
    const { planilhaRetencoes } = await import("@/lib/financeiro/relatorio-retencoes");
    expect(planilhaRetencoes(r)[0].linhas[1].slice(1, 4)).toEqual(["Sem nota", a.json.numero, "Indústria Exemplo"]);

    // DRE de abril: as contas entraram pelo líquido (938,50 + 1.900); a receita bruta vai ao valor das notas (3.000)
    // e as retenções saem em Deduções; o resultado é o líquido
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const d = await dreDaEmpresa("e1", "competencia", { ano: "2026" }, AGORA);
    const secao = (x: string) => (d.linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === x) as any).secao;
    const resultado = (d.linhas.find((l: any) => l.tipo === "resultado" && l.resultado === "RESULTADO_LIQUIDO") as any).valores;
    expect(secao("RECEITA_BRUTA").valores[3]).toBe(3000);
    expect(secao("DEDUCOES").valores[3]).toBe(-161.5);
    expect(resultado[3]).toBe(2838.5);
  });

  it("Filtrar período por e as pílulas: a nota entra uma vez, no primeiro vencimento ou no primeiro recebimento; com rateio, a parte da categoria", async () => {
    const { relatorioRetencoesDaEmpresa } = await import("@/lib/financeiro/relatorio-retencoes-server");
    const dia = (x: string) => new Date(`${x}T00:00:00.000Z`);
    await prisma.cliente.create({ data: { id: "c7", empresaId: "e1", nome: "Cliente das datas", cpfCnpj: "44.444.444/0001-44" } });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "kA", empresaId: "e1", nome: "Projeto", tipo: "RECEITA" }, { id: "kB", empresaId: "e1", nome: "Montagem", tipo: "RECEITA" }] });
    const nova = (id: string, x: Record<string, unknown>) => prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c7", numero: id, descricao: id, valor: 950, status: "A_RECEBER", ...x } });
    const nota = { retIssAliquota: 5, valorRetencoes: 50, valorBruto: 1000, categoriaId: "kA" };
    await nova("AV-1", { ...nota, dataCompetencia: dia("2024-03-10"), dataVencimento: dia("2024-04-10"), status: "RECEBIDO", valorRecebido: 950, dataRecebimento: dia("2024-05-06") });
    await prisma.contaReceberRecebimento.create({ data: { empresaId: "e1", contaReceberId: "AV-1", origem: "MANUAL", valor: 950, data: dia("2024-05-06") } });
    // Parcelada em duas: o primeiro vencimento em maio e o primeiro recebimento em junho
    await nova("AV-2", { ...nota, dataCompetencia: dia("2024-03-20"), dataVencimento: dia("2024-05-15"), status: "PARCELADO" });
    await nova("AV-2-1", { valor: 475, lancamentoId: "AV-2", dataVencimento: dia("2024-05-15"), status: "RECEBIDO", valorRecebido: 475, dataRecebimento: dia("2024-06-02") });
    await nova("AV-2-2", { valor: 475, lancamentoId: "AV-2", dataVencimento: dia("2024-06-15") });
    const { normalizarRateio } = await import("@/lib/financeiro/rateio");
    const { gravarRateio } = await import("@/lib/financeiro/rateio-receber-server");
    await gravarRateio(prisma, { empresaId: "e1", contaId: "AV-1", linhas: normalizarRateio([
      { categoriaId: "kA", valor: 633.33, percentual: 0, centros: [] }, { categoriaId: "kB", valor: 316.67, percentual: 0, centros: [] },
    ], 950) });

    const rel = (sp: Record<string, string>) => relatorioRetencoesDaEmpresa("e1", { ano: "2024", ...sp }, AGORA);
    const meses = async (base: string) => (await rel({ base })).itens.map((i) => [i.numero, i.dia, i.total]);
    expect(await meses("competencia")).toEqual([["AV-1", "2024-03-10", 50], ["AV-2", "2024-03-20", 50]]);
    expect(await meses("vencimento")).toEqual([["AV-1", "2024-04-10", 50], ["AV-2", "2024-05-15", 50]]);
    expect(await meses("baixa")).toEqual([["AV-1", "2024-05-06", 50], ["AV-2", "2024-06-02", 50]]);
    // A parcela seguinte não repete a nota
    expect((await rel({ base: "vencimento", mes: "6" })).itens).toEqual([]);

    const [todas, a, b] = await Promise.all([rel({}), rel({ f_categoria: "kA" }), rel({ f_categoria: "kB" })]);
    expect(todas.filtros.find((f) => f.id === "categoria")!.opcoes.map((o) => o.rotulo)).toEqual(["Montagem", "Projeto"]);
    expect([a.itens.length, b.itens.length]).toEqual([2, 1]);
    for (const k of ["bruto", "liquido", "desconto"] as const) expect(Math.round((a.somas[k] + b.somas[k]) * 100) / 100, k).toBe(todas.somas[k]);
    expect(Math.round((a.totais.total + b.totais.total) * 100) / 100).toBe(100);
    // O centavo que sobra vai para a primeira linha do rateio, como em toda a casa
    expect([a.itens.find((i) => i.numero === "AV-1")!.total, b.totais.total]).toEqual([33.34, 16.66]);
  });
});
