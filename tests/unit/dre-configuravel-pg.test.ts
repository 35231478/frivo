/**
 * Relatórios, item 3 (21/12) — DRE configurável, Prisma real, PostgreSQL real:
 *  - sem escolha, a DRE é a de hoje (a seção pelo código do grupo);
 *  - a linha do grupo leva as categorias dele; a da categoria vale sobre a do grupo; categoria sem grupo também muda;
 *  - o resultado líquido não muda (só a linha onde cada valor aparece); null volta ao automático;
 *  - a rota grava só na empresa de quem chama; linha inválida 400; sem a permissão do plano, 403;
 *  - a página mostra Linhas da DRE só para quem edita o plano de categorias.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/dre-configuravel-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_dre_config_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-21T15:00:00.000Z");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/financeiro/relatorios/dre", useSearchParams: () => new URLSearchParams(),
}));
vi.setConfig({ testTimeout: 60_000 });

const entrar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

describe.skipIf(!URL_PG)("DRE configurável (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const dia = (d: string) => new Date(`${d}T12:00:00.000Z`);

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
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "OPERADOR" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Indústria Exemplo", cpfCnpj: "11.111.111/0001-11" } });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "g301", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
      { id: "g402", empresaId: "e1", nome: "Custos dos serviços", tipo: "DESPESA", grupo: true, codigo: "4.02" },
      { id: "g404", empresaId: "e1", nome: "Despesas administrativas", tipo: "DESPESA", grupo: true, codigo: "4.04" },
      { id: "gOutra", empresaId: "e2", nome: "Da outra", tipo: "DESPESA", grupo: true, codigo: "4.02" },
    ] });
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "serv", empresaId: "e1", nome: "Manutenção", tipo: "RECEITA", grupoId: "g301" },
      { id: "mat", empresaId: "e1", nome: "Materiais aplicados", tipo: "DESPESA", grupoId: "g402" },
      { id: "aluguel", empresaId: "e1", nome: "Aluguel do galpão", tipo: "DESPESA", grupoId: "g404" },
      { id: "juros", empresaId: "e1", nome: "Juros do cartão", tipo: "DESPESA" },
      { id: "catOutra", empresaId: "e2", nome: "Material da outra", tipo: "DESPESA", grupoId: "gOutra" },
    ] });
    await prisma.contaReceber.create({ data: {
      empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Receita", valor: 10000, status: "A_RECEBER", categoriaId: "serv",
      dataCompetencia: dia("2026-03-10"), dataVencimento: dia("2026-03-10"),
    } });
    for (const [valor, categoriaId] of [[3000, "mat"], [1000, "aluguel"], [200, "juros"]] as const) {
      n += 1;
      await prisma.contaPagar.create({ data: {
        empresaId: "e1", numero: `CP-${n}`, fornecedor: "Fornecedor Fictício", descricao: `Despesa ${n}`, valorTotal: valor, saldoRestante: valor,
        status: "PENDENTE", categoriaId, dataCompetencia: dia("2026-03-12"), dataVencimento: dia("2026-03-12"),
      } });
    }
    entrar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  /** O total do ano de cada seção e resultado */
  async function totais() {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const d = await dreDaEmpresa("e1", "competencia", { ano: "2026" }, AGORA);
    return Object.fromEntries(d.linhas.map((l: any) => (l.tipo === "resultado" ? [l.resultado, l.valores[12]] : [l.secao.secao, l.secao.valores[12]])));
  }
  const put = async (itens: unknown) => {
    const { PUT } = await import("@/app/api/categorias-financeiras/linhas-dre/route");
    const r = await PUT(new NextRequest("http://localhost/api/categorias-financeiras/linhas-dre", { method: "PUT", body: JSON.stringify({ itens }) }));
    return { status: r!.status, json: await r!.json() };
  };

  it("sem escolha, a DRE de hoje: a seção pelo código do grupo", async () => {
    expect(await totais()).toMatchObject({
      RECEITA_BRUTA: 10000, CUSTOS: -3000, LUCRO_BRUTO: 7000, DESPESAS_OPERACIONAIS: -1000, RESULTADO_OPERACIONAL: 6000,
      OUTRAS_DESPESAS: -200, RESULTADO_LIQUIDO: 5800,
    });
  });

  it("a linha do grupo leva as categorias; a da categoria vale sobre a do grupo; só a empresa de quem chama", async () => {
    const r = await put([
      { id: "g402", linhaDre: "DESPESAS_OPERACIONAIS" },
      { id: "aluguel", linhaDre: "CUSTOS" },
      { id: "juros", linhaDre: "DESPESAS_FINANCEIRAS" },
      { id: "catOutra", linhaDre: "CUSTOS" },
    ]);
    expect(r).toEqual({ status: 200, json: { alteradas: 3 } });
    expect((await prisma.categoriaFinanceira.findUnique({ where: { id: "catOutra" } })).linhaDre).toBeNull();
    const t = await totais();
    // Materiais seguem o grupo (agora despesa operacional); o aluguel vai para custos; os juros, para financeiras
    expect(t).toMatchObject({ CUSTOS: -1000, LUCRO_BRUTO: 9000, DESPESAS_OPERACIONAIS: -3000, RESULTADO_OPERACIONAL: 6000, DESPESAS_FINANCEIRAS: -200, RESULTADO_LIQUIDO: 5800 });
    expect(t.OUTRAS_DESPESAS).toBe(0);
    // A Visão de caixa usa as mesmas linhas (o mesmo plano): a página passa o plano para a tela
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const d = await dreDaEmpresa("e1", "caixa", { ano: "2026" }, AGORA);
    expect(d.categorias.find((c: any) => c.id === "g402")?.linhaDre).toBe("DESPESAS_OPERACIONAIS");
    // A DRE por centro de custo também (a mesma montagem)
    const { dreCentrosDaEmpresa } = await import("@/lib/financeiro/dre-centros-server");
    const c = await dreCentrosDaEmpresa("e1", { mes: "2026-03" }, AGORA);
    const totalDe = (secao: string) => (c.linhas.find((l: any) => l.tipo !== "resultado" && l.secao.secao === secao) as any)?.secao.valores.at(-1);
    expect([totalDe("CUSTOS"), totalDe("DESPESAS_OPERACIONAIS"), totalDe("DESPESAS_FINANCEIRAS")]).toEqual([-1000, -3000, -200]);
  });

  it("null volta ao automático; linha inválida 400; sem a permissão do plano, 403", async () => {
    expect((await put([{ id: "aluguel", linhaDre: null }, { id: "g402", linhaDre: null }])).json).toEqual({ alteradas: 2 });
    expect(await totais()).toMatchObject({ CUSTOS: -3000, DESPESAS_OPERACIONAIS: -1000, DESPESAS_FINANCEIRAS: -200, RESULTADO_LIQUIDO: 5800 });
    expect((await put([{ id: "juros", linhaDre: "LUCRO" }])).status).toBe(400);
    expect((await put([])).status).toBe(400);
    entrar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    expect((await put([{ id: "juros", linhaDre: null }])).status).toBe(403);
    entrar();
  });

  it("a página: Linhas da DRE só para quem edita o plano de categorias", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/dre/page");
    entrar();
    const h = renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ ano: "2026" }) }));
    expect(h).toContain("data-abrir-linhas-dre");
    entrar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    const sem = renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ ano: "2026" }) }));
    expect(sem).toContain('data-relatorio-dre="competencia"');
    expect(sem).not.toContain("data-abrir-linhas-dre");
    entrar();
  });
});
