/**
 * DRE gerencial (lacunas do Conta Azul, 22/12; o "Editar" da DRE gerencial de lá): grupos próprios da DRE.
 *  - regras puras: o grupo próprio entra na linha dele, antes dos grupos do plano, na ordem da empresa, com o número
 *    da linha (04.1…); a categoria sai do grupo do plano; reordenar; as categorias que podem ir num grupo;
 *  - rotas com o Prisma num PostgreSQL REAL: criar, trocar categorias (cada uma num grupo só), mover, trocar de linha,
 *    renomear, excluir (as categorias voltam ao plano), nome repetido 409, categoria de outra empresa ou grupo do plano
 *    400, outra empresa 404, sem a permissão do plano 403; o resultado líquido não muda; a página mostra o botão.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/dre-grupos-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { montarDre, type CategoriaDre } from "@/lib/financeiro/dre";
import { categoriasDosGruposDre, categoriasEscolhiveis, reordenar, type GrupoDreProprio } from "@/lib/financeiro/grupos-dre";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_dre_grupos_${process.pid}`;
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

describe("regras dos grupos da DRE", () => {
  const cats: CategoriaDre[] = [
    { id: "g404", nome: "Despesas administrativas", grupo: true, codigo: "4.04" },
    { id: "aluguel", nome: "Aluguel", grupoId: "g404" },
    { id: "salario", nome: "Salários", grupoId: "g404", dreGrupoId: "p1" },
    { id: "prolabore", nome: "Pró-labore", grupoId: "g404", dreGrupoId: "p1" },
    { id: "frete", nome: "Fretes", grupoId: "g404", dreGrupoId: "p2" },
  ];
  const grupos: GrupoDreProprio[] = [
    { id: "p1", secao: "DESPESAS_OPERACIONAIS", nome: "Despesas com pessoal", ordem: 1 },
    { id: "p2", secao: "CUSTOS", nome: "Logística", ordem: 0 },
  ];
  const mov = (categoriaId: string, valor: number) => ({ tipo: "SAIDA" as const, dia: "2026-03-10", valor, categoriaId });

  it("o grupo próprio entra na linha dele, antes dos grupos do plano, com o número da linha; a categoria sai do grupo do plano", () => {
    const d = montarDre({ ano: 2026, categorias: [...cats, ...categoriasDosGruposDre(grupos)],
      movimentos: [mov("aluguel", 100), mov("salario", 1000), mov("prolabore", 500), mov("frete", 70)] });
    const secao = (s: string) => (d.linhas.find((l) => l.tipo === "secao" && l.secao.secao === s) as any).secao;
    expect(secao("DESPESAS_OPERACIONAIS").grupos.map((g: any) => [g.rotulo, g.valores[12], g.categorias.map((c: any) => c.rotulo)])).toEqual([
      ["04.1 Despesas com pessoal", -1500, ["Pró-labore", "Salários"]],
      ["04.2 Despesas administrativas", -100, ["Aluguel"]],
    ]);
    expect(secao("CUSTOS").grupos.map((g: any) => [g.rotulo, g.valores[12]])).toEqual([["03.1 Logística", -70]]);
    const liquido = (d.linhas.find((l) => l.tipo === "resultado" && l.resultado === "RESULTADO_LIQUIDO") as any).valores[12];
    expect(liquido).toBe(-1670);
  });

  it("dois grupos na mesma linha seguem a ordem da empresa; grupo apagado (sem a entrada) devolve a categoria ao plano", () => {
    const g2: GrupoDreProprio[] = [{ id: "p1", secao: "DESPESAS_OPERACIONAIS", nome: "Pessoal", ordem: 1 }, { id: "p2", secao: "DESPESAS_OPERACIONAIS", nome: "Logística", ordem: 0 }];
    const d = montarDre({ ano: 2026, categorias: [...cats, ...categoriasDosGruposDre(g2)], movimentos: [mov("salario", 10), mov("frete", 5)] });
    expect((d.linhas[6] as any).secao?.grupos?.map((g: any) => g.rotulo) ?? (d.linhas.find((l) => l.tipo === "secao" && l.secao.secao === "DESPESAS_OPERACIONAIS") as any).secao.grupos.map((g: any) => g.rotulo))
      .toEqual(["04.1 Logística", "04.2 Pessoal"]);
    const sem = montarDre({ ano: 2026, categorias: cats, movimentos: [mov("salario", 10)] });
    expect((sem.linhas.find((l) => l.tipo === "secao" && l.secao.secao === "DESPESAS_OPERACIONAIS") as any).secao.grupos.map((g: any) => g.rotulo)).toEqual(["04.1 Despesas administrativas"]);
  });

  it("reordenar dentro da linha: só os que mudam; no limite, nada", () => {
    const l: GrupoDreProprio[] = [
      { id: "a", secao: "CUSTOS", nome: "A", ordem: 0 }, { id: "b", secao: "CUSTOS", nome: "B", ordem: 1 },
      { id: "c", secao: "CUSTOS", nome: "C", ordem: 2 }, { id: "x", secao: "DEDUCOES", nome: "X", ordem: 0 },
    ];
    expect(reordenar(l, "c", "cima")).toEqual([{ id: "c", ordem: 1 }, { id: "b", ordem: 2 }]);
    expect(reordenar(l, "a", "cima")).toEqual([]);
    expect(reordenar(l, "x", "baixo")).toEqual([]);
    expect(reordenar(l, "nao-existe", "baixo")).toEqual([]);
  });

  it("as categorias que podem ir num grupo: só categorias (não os grupos do plano), por grupo do plano, e as sem grupo no fim", () => {
    const b = categoriasEscolhiveis([
      { id: "g2", nome: "Custos", cor: "", ativo: true, grupo: true, codigo: "4.02" },
      { id: "g1", nome: "Receitas", cor: "", ativo: true, grupo: true, codigo: "3.01" },
      { id: "m", nome: "Materiais", cor: "", ativo: true, grupoId: "g2" },
      { id: "s", nome: "Serviços", cor: "", ativo: true, grupoId: "g1" },
      { id: "j", nome: "Juros", cor: "", ativo: true },
    ]);
    expect(b.map((x) => [x.rotulo, x.categorias.map((c) => c.id)])).toEqual([["3.01 Receitas", ["s"]], ["4.02 Custos", ["m"]], ["Sem grupo", ["j"]]]);
  });
});

describe.skipIf(!URL_PG)("grupos da DRE pelas rotas (PostgreSQL real)", () => {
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

  async function totais() {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const d = await dreDaEmpresa("e1", "competencia", { ano: "2026" }, AGORA);
    return Object.fromEntries(d.linhas.map((l: any) => (l.tipo === "resultado" ? [l.resultado, l.valores[12]] : [l.secao.secao, l.secao.valores[12]])));
  }
  async function gruposDe(secao: string) {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const d = await dreDaEmpresa("e1", "competencia", { ano: "2026" }, AGORA);
    const s = d.linhas.find((l: any) => l.tipo === "secao" && l.secao.secao === secao) as any;
    return (s?.secao.grupos ?? []).map((g: any) => [g.rotulo, g.valores[12]]);
  }
  const criar = async (corpo: unknown) => {
    const { POST } = await import("@/app/api/categorias-financeiras/grupos-dre/route");
    const r = await POST(new NextRequest("http://localhost/api/categorias-financeiras/grupos-dre", { method: "POST", body: JSON.stringify(corpo) }));
    return { status: r!.status, json: await r!.json() };
  };
  const alterar = async (id: string, corpo: unknown) => {
    const { PATCH } = await import("@/app/api/categorias-financeiras/grupos-dre/[id]/route");
    const r = await PATCH(new NextRequest(`http://localhost/api/categorias-financeiras/grupos-dre/${id}`, { method: "PATCH", body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
    return { status: r!.status, json: await r!.json() };
  };
  const excluir = async (id: string) => {
    const { DELETE } = await import("@/app/api/categorias-financeiras/grupos-dre/[id]/route");
    const r = await DELETE(new NextRequest(`http://localhost/api/categorias-financeiras/grupos-dre/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });
    return { status: r!.status, json: await r!.json() };
  };
  let pessoal = "", obra = "";

  it("criar: o grupo aparece na linha dele, antes do plano; a categoria sai do grupo do plano; o resultado não muda", async () => {
    const antes = await totais();
    const r = await criar({ nome: "  Ocupação ", secao: "DESPESAS_OPERACIONAIS", categoriaIds: ["aluguel"] });
    expect(r.status).toBe(201);
    pessoal = r.json.id;
    expect(await prisma.dreGrupo.findUnique({ where: { id: pessoal }, select: { empresaId: true, nome: true, ordem: true } })).toEqual({ empresaId: "e1", nome: "Ocupação", ordem: 0 });
    expect(await gruposDe("DESPESAS_OPERACIONAIS")).toEqual([["04.1 Ocupação", -1000]]);
    // Um grupo em Custos com os juros (categoria sem grupo do plano): sai de Outras despesas
    const o = await criar({ nome: "Financeiro da obra", secao: "CUSTOS", categoriaIds: ["juros"] });
    obra = o.json.id;
    expect(await gruposDe("CUSTOS")).toEqual([["03.1 Financeiro da obra", -200], ["03.2 Custos dos serviços", -3000]]);
    const t = await totais();
    expect(t).toMatchObject({ CUSTOS: -3200, OUTRAS_DESPESAS: 0 });
    expect(t.RESULTADO_LIQUIDO).toBe(antes.RESULTADO_LIQUIDO);
  });

  it("cada categoria fica num grupo só: pôr num grupo tira do outro; trocar as categorias limpa as que saíram", async () => {
    expect((await alterar(pessoal, { categoriaIds: ["aluguel", "juros"] })).status).toBe(200);
    expect(await prisma.categoriaFinanceira.findMany({ where: { dreGrupoId: { not: null } }, select: { id: true, dreGrupoId: true }, orderBy: { id: "asc" } }))
      .toEqual([{ id: "aluguel", dreGrupoId: pessoal }, { id: "juros", dreGrupoId: pessoal }]);
    expect((await alterar(pessoal, { categoriaIds: ["juros"] })).status).toBe(200);
    expect((await prisma.categoriaFinanceira.findUnique({ where: { id: "aluguel" } })).dreGrupoId).toBeNull();
    expect(await gruposDe("DESPESAS_OPERACIONAIS")).toEqual([["04.1 Ocupação", -200], ["04.2 Despesas administrativas", -1000]]);
  });

  it("renomear, trocar de linha (vai para o fim da nova) e mover", async () => {
    expect((await alterar(pessoal, { nome: "Juros e tarifas", secao: "CUSTOS" })).status).toBe(200);
    // "Financeiro da obra" ficou sem categoria com valor: some da DRE (como os grupos do plano) e a numeração segue
    expect(await gruposDe("CUSTOS")).toEqual([["03.1 Juros e tarifas", -200], ["03.2 Custos dos serviços", -3000]]);
    expect((await alterar(obra, { categoriaIds: ["mat"] })).status).toBe(200);
    expect(await gruposDe("CUSTOS")).toEqual([["03.1 Financeiro da obra", -3000], ["03.2 Juros e tarifas", -200]]);
    expect((await alterar(pessoal, { mover: "cima" })).status).toBe(200);
    expect(await gruposDe("CUSTOS")).toEqual([["03.1 Juros e tarifas", -200], ["03.2 Financeiro da obra", -3000]]);
  });

  it("nome repetido na linha 409; categoria de outra empresa ou grupo do plano 400; linha inválida 400", async () => {
    expect((await criar({ nome: "juros E TARIFAS", secao: "CUSTOS", categoriaIds: [] })).status).toBe(409);
    expect((await criar({ nome: "Juros e tarifas", secao: "DEDUCOES", categoriaIds: [] })).status).toBe(201);
    expect((await criar({ nome: "Da outra", secao: "CUSTOS", categoriaIds: ["catOutra"] })).status).toBe(400);
    expect((await criar({ nome: "Plano", secao: "CUSTOS", categoriaIds: ["g402"] })).status).toBe(400);
    expect((await criar({ nome: "X", secao: "LUCRO", categoriaIds: [] })).status).toBe(400);
    expect((await criar({ nome: "", secao: "CUSTOS", categoriaIds: [] })).status).toBe(400);
  });

  it("outra empresa: 404 e nada muda; sem a permissão do plano: 403", async () => {
    entrar(permissoesTotais(), "e2");
    expect((await alterar(pessoal, { nome: "Tomado" })).status).toBe(404);
    expect((await excluir(pessoal)).status).toBe(404);
    expect((await prisma.dreGrupo.findUnique({ where: { id: pessoal } })).nome).toBe("Juros e tarifas");
    entrar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    expect((await criar({ nome: "Y", secao: "CUSTOS", categoriaIds: [] })).status).toBe(403);
    expect((await alterar(pessoal, { nome: "Y" })).status).toBe(403);
    entrar();
  });

  it("excluir: as categorias voltam ao grupo do plano; a DRE volta à de antes", async () => {
    for (const g of await prisma.dreGrupo.findMany({ where: { empresaId: "e1" }, select: { id: true } })) expect((await excluir(g.id)).status).toBe(200);
    expect(await prisma.categoriaFinanceira.count({ where: { dreGrupoId: { not: null } } })).toBe(0);
    expect(await totais()).toMatchObject({ CUSTOS: -3000, DESPESAS_OPERACIONAIS: -1000, OUTRAS_DESPESAS: -200, RESULTADO_LIQUIDO: 5800 });
  });

  it("a página: Grupos da DRE só para quem edita o plano de categorias", async () => {
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/dre/page");
    entrar();
    expect(renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ ano: "2026" }) }))).toContain("data-abrir-grupos-dre");
    entrar(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    expect(renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ ano: "2026" }) }))).not.toContain("data-abrir-grupos-dre");
    entrar();
  });
});
