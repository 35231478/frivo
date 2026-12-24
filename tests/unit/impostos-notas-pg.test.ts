/**
 * Frente E, item 8 — Impostos por nota fiscal, Prisma real, PostgreSQL real. Os números conferidos à mão contra os
 * registros gravados (hoje = 21/12/2026):
 *  - a fatura de 10.000 com 500 de desconto: 2 serviços (6.000 e 3.000) e 1 produto (1.000); PIS 0,65%, COFINS 3%,
 *    IR 1,5% e CSLL 1% sobre os serviços com desconto (8.550): 55,58, 256,50, 128,25 e 85,50, repartidos pelos itens
 *    como na emissão (o centavo da sobra no item de maior fração);
 *  - a nota de cada serviço (ISS de 5% a recolher e de 2% retido); a soma das notas dá a fatura;
 *  - a nota sem fatura (emitida da OS) só tem o ISS; a cancelada, a rejeitada e a da outra empresa ficam de fora;
 *  - o mês, o período e o filtro do ISS; as páginas e o Exportar; a permissão Financeiro › Fiscal.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/impostos-notas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_impostos_notas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-21T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/relatorios", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const entrar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("Impostos por nota fiscal (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const nota = (p: { empresaId?: string; cliente?: string; medicaoId?: string | null; status?: string; numero: string; emitida: string; autorizada?: string; servicos: number; desconto?: number; aliquota: number; retido?: boolean; itens?: string[] }) => {
    n += 1;
    return prisma.notaFiscal.create({ data: {
      empresaId: p.empresaId ?? "e1", clienteId: p.cliente ?? "c1", medicaoId: p.medicaoId ?? null, origem: p.medicaoId ? "MEDICAO" : "OS", ambiente: "PRODUCAO",
      status: p.status ?? "CONCLUIDO", grupo: `g${n}`, aliquotaIss: p.aliquota, issRetido: p.retido ?? false, valorServicos: p.servicos, valorDesconto: p.desconto ?? 0,
      discriminacao: "Serviços", tomadorCpfCnpj: "11111111000111", tomadorNome: "Indústria Exemplo", numero: p.numero,
      criadoEm: new Date(`${p.emitida}T15:00:00.000Z`), autorizadaEm: new Date(`${p.autorizada ?? p.emitida}T15:00:00.000Z`),
      itens: { create: (p.itens ?? [null as unknown as string]).map((medicaoItemId) => ({ medicaoItemId, descricao: "Serviço", quantidade: 1, valorTotal: p.servicos })) },
    } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e1", nome: "Hotel Fictício", cpfCnpj: "22.222.222/0001-22" },
      { id: "c9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "33.333.333/0001-33" },
    ] });
    await prisma.medicao.create({ data: {
      id: "m1", empresaId: "e1", clienteId: "c1", numero: "FAT-1", tokenPublico: "tok-m1", valorTotal: 10000, valorLiquido: 9500,
      retPisAliquota: 0.65, retCofinsAliquota: 3, retIrAliquota: 1.5, retCsllAliquota: 1,
      itens: { create: [
        { id: "i1", tipo: "SERVICO", descricao: "Manutenção", valorUnitario: 6000, valorTotal: 6000, ordem: 0 },
        { id: "i2", tipo: "SERVICO", descricao: "Instalação", valorUnitario: 3000, valorTotal: 3000, ordem: 1 },
        { id: "i3", tipo: "PRODUTO", descricao: "Peça", valorUnitario: 1000, valorTotal: 1000, ordem: 2 },
      ] },
    } });
    await nota({ medicaoId: "m1", numero: "101", emitida: "2026-12-03", servicos: 6000, desconto: 300, aliquota: 5, itens: ["i1"] });
    await nota({ medicaoId: "m1", numero: "102", emitida: "2026-12-10", autorizada: "2027-01-04", // prefeitura fora do ar: continua de dezembro
      servicos: 3000, desconto: 150, aliquota: 2, retido: true, itens: ["i2"] });
    await nota({ medicaoId: "m1", numero: "99", emitida: "2026-12-02", servicos: 6000, desconto: 300, aliquota: 5, itens: ["i1"], status: "CANCELADO" });
    await nota({ medicaoId: "m1", numero: "98", emitida: "2026-12-02", servicos: 3000, aliquota: 2, itens: ["i2"], status: "REJEITADO" });
    await nota({ cliente: "c2", numero: "95", emitida: "2026-11-05", servicos: 1000, aliquota: 3 });
    await nota({ empresaId: "e2", cliente: "c9", numero: "7", emitida: "2026-12-05", servicos: 7777, aliquota: 5 });
  }, 180_000);

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  it("o mês: o ISS de cada nota e as federais da fatura repartidas como na emissão; a soma das notas dá a fatura", async () => {
    const { impostosNotasDaEmpresa } = await import("@/lib/financeiro/impostos-notas-server");
    const r = await impostosNotasDaEmpresa("e1", {}, AGORA);
    expect(r.periodo.rotulo.toLowerCase()).toContain("dezembro");
    expect(r.linhas.map((l) => [l.numero, l.dia, l.cliente, l.fatura?.rotulo, l.base, l.iss, l.issRetido, l.federais, l.totalRetido, l.liquido])).toEqual([
      ["101", "2026-12-03", "Indústria Exemplo", expect.stringContaining("FAT-1"), 5700, 285, false, { pis: 37.05, cofins: 171, ir: 85.5, csll: 57, inss: 0 }, 350.55, 5349.45],
      ["102", "2026-12-10", "Indústria Exemplo", expect.stringContaining("FAT-1"), 2850, 57, true, { pis: 18.53, cofins: 85.5, ir: 42.75, csll: 28.5, inss: 0 }, 232.28, 2617.72],
    ]);
    expect(r.total).toEqual({
      notas: 2, valorServicos: 9000, desconto: 450, base: 8550, iss: 342, issRetido: 57, issRecolher: 285,
      federais: { pis: 55.58, cofins: 256.5, ir: 128.25, csll: 85.5, inss: 0 }, totalFederais: 525.83, totalRetido: 582.83, liquido: 7967.17,
    });
  });

  it("o período, a nota sem fatura e o filtro do ISS", async () => {
    const { impostosNotasDaEmpresa } = await import("@/lib/financeiro/impostos-notas-server");
    const nov = await impostosNotasDaEmpresa("e1", { mes: "2026-11" }, AGORA);
    expect(nov.linhas.map((l) => [l.numero, l.cliente, l.fatura, l.iss, l.totalRetido, l.liquido])).toEqual([["95", "Hotel Fictício", null, 30, 0, 1000]]);
    const ano = await impostosNotasDaEmpresa("e1", { periodo: "todos" }, AGORA);
    expect(ano.linhas.map((l) => l.numero)).toEqual(["95", "101", "102"]);
    const retido = await impostosNotasDaEmpresa("e1", { iss: "retido" }, AGORA);
    expect(retido.filtro).toBe("retido");
    expect(retido.linhas.map((l) => l.numero)).toEqual(["102"]);
    expect((await impostosNotasDaEmpresa("e1", { iss: "recolher", periodo: "todos" }, AGORA)).linhas.map((l) => l.numero)).toEqual(["95", "101"]);
  });

  it("os filtros do Conta Azul: o cliente (só os com nota no período, só da empresa) e a situação da nota (canceladas)", async () => {
    const { impostosNotasDaEmpresa } = await import("@/lib/financeiro/impostos-notas-server");
    const todos = await impostosNotasDaEmpresa("e1", { periodo: "todos" }, AGORA);
    expect(todos.clientes).toEqual([{ id: "c2", nome: "Hotel Fictício" }, { id: "c1", nome: "Indústria Exemplo" }]);
    const hotel = await impostosNotasDaEmpresa("e1", { periodo: "todos", cliente: "c2" }, AGORA);
    expect([hotel.cliente?.nome, hotel.linhas.map((l) => l.numero), hotel.total.iss]).toEqual(["Hotel Fictício", ["95"], 30]);
    // O cliente de outra empresa não filtra nem vaza
    const outra = await impostosNotasDaEmpresa("e1", { periodo: "todos", cliente: "c9" }, AGORA);
    expect([outra.cliente, outra.linhas.length]).toEqual([null, 3]);
    const canc = await impostosNotasDaEmpresa("e1", { situacao: "canceladas" }, AGORA);
    expect([canc.situacao, canc.linhas.map((l) => [l.numero, l.iss]), canc.total.notas]).toEqual(["canceladas", [["99", 285]], 1]);
    expect((await impostosNotasDaEmpresa("e1", { situacao: "x" }, AGORA)).situacao).toBe("autorizadas");
  });

  it("a página e o Exportar: PDF, planilha e CSV; sem a permissão Fiscal, 403 e sem-permissão", async () => {
    entrar();
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/impostos-notas/page");
    const h = renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ mes: "2026-12" }) }));
    expect(h).toContain("data-relatorio-impostos-notas");
    expect(h).toContain("NFS-e 101");
    expect(h).not.toContain("NFS-e 7<");

    const { GET } = await import("@/app/api/financeiro/relatorios/impostos-notas/route");
    const req = (q: string) => new NextRequest(`http://localhost/api/financeiro/relatorios/impostos-notas?${q}`);
    const csv = await GET(req("formato=csv&mes=2026-12"));
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-disposition")).toContain("impostos-por-nota-2026-12.csv");
    const texto = await csv.text();
    expect(texto).toContain("NFS-e 101");
    expect(texto).toContain("37,05");
    expect(texto).toContain("ISS a recolher");
    expect(texto).not.toContain("NFS-e 99");
    for (const f of ["pdf", "xlsx"]) expect((await GET(req(`formato=${f}&mes=2026-12`))).status).toBe(200);
    // Os filtros novos: a tela e o "Filtro" do PDF/planilha
    const hc = renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ periodo: "todos", cliente: "c2" }) }));
    expect(hc).toContain("NFS-e 95");
    expect(hc).not.toContain("NFS-e 101");
    expect(hc).toContain("data-filtro-cliente");
    const canc = await (await GET(req("formato=csv&mes=2026-12&situacao=canceladas"))).text();
    expect(canc).toContain("NFS-e 99");
    expect(canc).not.toContain("NFS-e 101");

    entrar(montarPermissoes({ financeiro: ["contasReceber"] }));
    expect((await GET(req("formato=csv"))).status).toBe(403);
    await expect(Pagina({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect /sem-permissao");
    entrar(montarPermissoes({ financeiro: ["fiscal"] }));
    expect((await GET(req("formato=csv&mes=2026-12"))).status).toBe(200);
    sessao.atual = null;
    expect((await GET(req("formato=csv"))).status).toBe(401);
    entrar();
  });
});
