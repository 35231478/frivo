/**
 * Relatórios, lote 4 das diferenças com o Conta Azul: o Exportar em PDF, Excel e CSV das telas de trabalho (Faturamento
 * de contratos, Posição de estoque, Custo de pessoal, Manutenções e Cumprimento de prazos) e a sugestão da IA do relatório
 * personalizado. Rotas reais, Prisma real e PostgreSQL real; o cliente da IA é falso.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/relatorios-tabela-e-sugestao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_reltab_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
const ia = vi.hoisted(() => ({ texto: "", pedidos: [] as any[] }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@anthropic-ai/sdk", async (orig) => {
  const real = await orig<typeof import("@anthropic-ai/sdk")>();
  class Falso { beta = { messages: { create: async (p: any) => { ia.pedidos.push(p); return { content: [{ type: "text", text: ia.texto }], stop_reason: "end_turn", model: p.model, usage: { input_tokens: 10, output_tokens: 5 } }; } } }; }
  return { ...real, default: Object.assign(Falso, { APIConnectionTimeoutError: real.default.APIConnectionTimeoutError, AuthenticationError: real.default.AuthenticationError, RateLimitError: real.default.RateLimitError, APIError: real.default.APIError }) };
});
vi.setConfig({ testTimeout: 90_000 });

const logar = (permissoes: Permissoes, empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uX", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
const TODOS = ["faturamento-contratos", "posicao-estoque", "custo-pessoal", "manutencoes", "cumprimento-prazos"];

describe.skipIf(!URL_PG)("o Exportar das telas de trabalho e a sugestão da IA (PostgreSQL real)", () => {
  let prisma: any, rota: typeof import("@/app/api/relatorios/tabela/[id]/route"), sugestao: typeof import("@/app/api/financeiro/relatorios/sugestao/route");
  const baixar = async (id: string, busca = "") => {
    const r = await rota.GET(new NextRequest(`http://x/api/relatorios/tabela/${id}${busca}`), { params: Promise.resolve({ id }) });
    return { status: r.status, tipo: r.headers.get("content-type") ?? "", nome: r.headers.get("content-disposition") ?? "", bytes: Buffer.from(await r.arrayBuffer()) };
  };
  const csv = async (id: string, busca = "") => (await baixar(id, `?formato=csv${busca}`)).bytes.toString("utf8");
  const pedir = async (corpo: unknown) => {
    const r = await sugestao.POST(new NextRequest("http://x/api/financeiro/relatorios/sugestao", { method: "POST", body: JSON.stringify(corpo) }));
    return { status: r.status, corpo: await r.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/relatorios/tabela/[id]/route");
    sugestao = await import("@/app/api/financeiro/relatorios/sugestao/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" }, { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uX", empresaId: "e2", nome: "Xavier", email: "x@x.com", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hotel Exemplo", cpfCnpj: "10.111.111/0001-11" }, { id: "c2", empresaId: "e1", nome: "Escola Exemplo", cpfCnpj: "11.111.111/0001-11" },
    ] });
    for (const [i, valorMensal] of [1500.55, 1000.45].entries()) {
      await prisma.contrato.create({ data: { empresaId: "e1", clienteId: `c${i + 1}`, numero: `CT-${i + 1}`, tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal, dataInicio: new Date("2026-01-01T12:00:00Z"), dataFim: new Date("2027-12-31T12:00:00Z"), diaFaturamento: 5, recorrencia: true, periodicidade: "MENSAL" } });
    }
    await prisma.produto.createMany({ data: Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, empresaId: "e1", nome: `Filtro ${String(i).padStart(2, "0")}`, codigo: i + 1, unidade: "un", saldo: i, controlaEstoque: true })) });
  }, 240_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });

  it("os três formatos de cada relatório, com o nome do arquivo", async () => {
    logar(permissoesTotais(), "e1", "ADMIN");
    for (const id of TODOS) for (const [f, tipo] of [["pdf", "application/pdf"], ["xlsx", "spreadsheetml"], ["csv", "text/csv"]]) {
      const r = await baixar(id, `?formato=${f}&mes=2026-12&ano=2026`);
      expect([r.status, r.tipo.includes(tipo), r.nome.includes(`.${f}`), r.bytes.length > 50], `${id} ${f}`).toEqual([200, true, true, true]);
    }
  });

  it("o estoque sai inteiro, não só a página da tela; o custo só para quem vê custo; a busca vale", async () => {
    logar(permissoesTotais(), "e1", "ADMIN");
    // Sem aba no endereço, a da tela: Disponível (o produto com saldo zero fica em Esgotado e em Todos)
    expect((await csv("posicao-estoque", "&porPagina=25")).match(/Filtro \d\d/g)).toHaveLength(59);
    const tudo = await csv("posicao-estoque", "&porPagina=25&aba=todos");
    expect(tudo.match(/Filtro \d\d/g)).toHaveLength(60);
    expect(tudo).toContain("Custo médio");
    expect((await csv("posicao-estoque", "&busca=Filtro 07")).match(/Filtro 07/g)!.length).toBeGreaterThanOrEqual(1);
    expect(await csv("posicao-estoque", "&busca=Filtro 07")).not.toContain("Filtro 08");
  });

  it("as manutenções somam o valor mensal em centavos, e o filtro de cliente vale", async () => {
    logar(permissoesTotais(), "e1", "ADMIN");
    const t = await csv("manutencoes", "&mes=12&ano=2026");
    expect(t).toContain("Hotel Exemplo"); expect(t).toContain("Escola Exemplo");
    expect(t).toMatch(/Total.*2\.?501,00/);
    const um = await csv("manutencoes", "&mes=12&ano=2026&cliente=c1");
    expect(um).not.toContain("Escola Exemplo"); expect(um).toContain("Cliente: Hotel Exemplo");
  });

  it("a permissão é a da tela; outra empresa não vê; relatório que não existe é 404; sem sessão, 401", async () => {
    logar(montarPermissoes({ contratos: ["visualizar"] }));
    expect(await Promise.all(TODOS.map(async (id) => (await baixar(id)).status))).toEqual([403, 403, 403, 200, 403]);
    expect((await baixar("constructor")).status).toBe(404);
    logar(permissoesTotais(), "e2", "ADMIN");
    expect(await csv("manutencoes", "&mes=12&ano=2026")).not.toContain("Hotel Exemplo");
    expect(await csv("posicao-estoque")).not.toContain("Filtro");
    await prisma.empresaModulo.create({ data: { empresaId: "e2", modulo: "estoque", ativo: false } });
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    esquecerModulos("e2");
    expect((await baixar("posicao-estoque")).status).toBe(403);
    sessao.atual = null;
    expect((await baixar("manutencoes")).status).toBe(401);
  });

  it("a sugestão: módulo, chave, permissão e tipo conferidos antes de chamar a IA; a resposta abre a edição", async () => {
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    logar(montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }));
    const pedido = { modelo: "livre-vendas", descricao: "Vendas por vendedor em cada mês" };
    expect((await pedir({ ...pedido, descricao: "x" })).status).toBe(400);
    expect((await pedir({ ...pedido, modelo: "vendas-mes" })).status).toBe(404);
    expect((await pedir({ ...pedido, modelo: "livre-caixa" })).status).toBe(403);
    expect((await pedir(pedido)).corpo.modulo).toBe("frivoIa");
    await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "frivoIa", ativo: true } });
    esquecerModulos("e1");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect((await pedir(pedido)).status).toBe(503);
    expect(ia.pedidos).toHaveLength(0);
    vi.stubEnv("ANTHROPIC_API_KEY", "chave-de-teste");
    ia.texto = '{"linhas":["vendedor","senha"],"colunas":["liquido"],"colunaPor":"mes"}';
    const r = await pedir(pedido);
    expect([r.status, Object.fromEntries(new URLSearchParams(r.corpo.href.split("?")[1]))]).toEqual([200, { modelo: "livre-vendas", linhas: "vendedor", colunas: "liquido", coluna: "mes", editar: "1" }]);
    expect(ia.pedidos).toHaveLength(1);
    expect(JSON.stringify(ia.pedidos[0])).not.toContain("Hotel Exemplo");
    ia.texto = "não sei";
    expect((await pedir(pedido)).status).toBeGreaterThanOrEqual(400);
    expect(await prisma.relatorioPersonalizado.count()).toBe(0);
    vi.unstubAllEnvs();
  });
});
