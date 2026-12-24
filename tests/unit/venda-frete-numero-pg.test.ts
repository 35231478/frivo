/**
 * LOTE DE VENDAS 2 (23/12) — rotas reais, Prisma real, PostgreSQL real (schema descartável via `prisma db push`):
 *  - o frete entra no total, na cobrança (linha de produto) e na proposta da NF-e; editar troca, zero tira, ausente mantém;
 *  - o número pode ser trocado enquanto o registro é rascunho; repetido é recusado, e a sequência continua dele;
 *  - orçamento aprovado depois do primeiro vencimento escolhido: a cobrança não nasce vencida;
 *  - excluir em lote: o aprovado fica, e pede a permissão; imprimir em lote: só os da empresa, sem os cancelados;
 *  - o SQL de produção roda duas vezes no banco sem erro.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/venda-frete-numero-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_venda_frete_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/navigation", () => ({ redirect: (u: string) => { throw new Error(`REDIRECT ${u}`); }, notFound: () => { throw new Error("404"); }, useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

const logar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "uA", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const BASE = {
  nome: "Venda de filtros", clienteId: "c1", tipo: "COMUM", ordensServicoIds: [], produtos: [], issAliquota: 0,
  servicos: [{ servicoId: "s1", descricao: "Instalação", quantidade: 1, valorUnitario: 1000, valorTotal: 1000, unidade: "UN" }],
};
const criar = (d: object = {}) => chamar("orcamentos", "POST", {}, { ...BASE, ...d });
const aprovar = (id: string) => chamar("orcamentos/[id]/aprovacao-equipe", "POST", { id }, { nome: "Hospital", canal: "OUTRO" });
const dia = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Frete, número, imprimir e excluir em lote (PostgreSQL real)", () => {
  let prisma: any;
  const orc = (id: string) => prisma.orcamento.findUniqueOrThrow({ where: { id } });
  const contas = (orcamentoId: string) => prisma.contaReceber.findMany({
    where: { excluidaEm: null, status: { notIn: ["CANCELADO", "PARCELADO"] }, OR: [{ medicao: { itens: { some: { orcamentoId } } } }, { orcamentoId }, { lancamento: { medicao: { itens: { some: { orcamentoId } } } } }] },
    orderBy: { dataVencimento: "asc" },
  });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (let i = 0; i < 2; i++) {
      execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-f", path.join(RAIZ, "prisma/sql/2027-07-08_orcamento_frete.sql")], {
        env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, stdio: "pipe",
      });
    }
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.configuracao.create({ data: { empresaId: "e1", issAliquota: 0, faturarEsperaConferencia: false } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" }, { id: "uV", empresaId: "e1", nome: "Vera", email: "v@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Instalação", codigo: "INST01" } });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Filtro", codigo: 1 } });
    for (const e of ["e1", "e2"]) {
      await prisma.categoriaFinanceira.create({ data: { id: `cat-${e}`, empresaId: e, nome: "Vendas", tipo: "RECEITA" } });
      await prisma.centroCusto.create({ data: { id: `cc-${e}`, empresaId: e, nome: "Loja" } });
      await prisma.contaBancaria.create({ data: { id: `cb-${e}`, empresaId: e, nome: "Banco" } });
    }
    logar();
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const PRODUTO = { produtoId: "p1", descricao: "Filtro", quantidade: 2, valorUnitario: 100, valorTotal: 200, unidade: "UN" };
  const fretes = (orcamentoId: string) => prisma.orcamentoDespesa.findMany({ where: { orcamentoId }, orderBy: { ordem: "asc" }, select: { descricao: true, frete: true, valorTotal: true } })
    .then((l: any[]) => l.map((d) => [d.descricao, d.frete, Number(d.valorTotal)]));
  const editar = (id: string, d: object) => chamar("orcamentos/[id]", "PUT", { id }, { ...BASE, produtos: [PRODUTO], ...d });

  it("frete: soma no total, vira linha de produto na cobrança e vem na proposta da NF-e", async () => {
    const r = await criar({ produtos: [PRODUTO], frete: 80, dataVenda: "2026-12-20", parcelasPlano: [{ vencimento: "2027-01-05", valor: 1280 }] });
    expect(r.status).toBe(201);
    const id = r.json.id;
    expect(Number((await orc(id)).totalGeral)).toBe(1280);
    expect(await fretes(id)).toEqual([["Frete", true, 80]]);
    expect((await aprovar(id)).status).toBe(200);
    expect((await contas(id)).map((c: any) => Number(c.valor))).toEqual([1280]);
    const itens = await prisma.medicaoItem.findMany({ where: { orcamentoId: id }, select: { tipo: true, descricao: true, valorTotal: true } });
    expect(itens.map((i: any) => [i.tipo, i.descricao, Number(i.valorTotal)])).toContainEqual(["PRODUTO", "Frete", 80]);
    const { propostaNfe } = await import("@/lib/nfe/emissao-nfe-server");
    const origem = { tipo: "ORCAMENTO" as const, id };
    expect(Number((await propostaNfe("e1", { origem } as any)).valores.valorFrete)).toBe(80);
    expect(Number((await propostaNfe("e1", { origem, valorFrete: 0 } as any)).valores.valorFrete)).toBe(0);
  });

  it("editar: ausente mantém o frete e as outras despesas; outro valor troca; zero tira", async () => {
    const id = (await criar({ produtos: [PRODUTO], frete: 80 })).json.id;
    await prisma.orcamentoDespesa.create({ data: { orcamentoId: id, descricao: "Pedágio", quantidade: 1, valorUnitario: 15, valorTotal: 15 } });
    expect((await editar(id, {})).status).toBe(200);
    expect(Number((await orc(id)).totalGeral)).toBe(1295);
    expect((await editar(id, { frete: 50 })).status).toBe(200);
    expect(Number((await orc(id)).totalGeral)).toBe(1265);
    expect(await prisma.orcamentoDespesa.count({ where: { orcamentoId: id, frete: true } })).toBe(1);
    expect((await editar(id, { frete: null })).status).toBe(200);
    expect(await fretes(id)).toEqual([["Pedágio", false, 15]]);
    expect(Number((await orc(id)).totalGeral)).toBe(1215);
    expect((await criar({ frete: -1 })).status).toBe(400);
  });

  it("número: automático em branco, só o número ganha o prefixo, repetido e absurdo são recusados, e a sequência continua do trocado", async () => {
    const auto = (await criar()).json;
    const n = Number(/(\d+)$/.exec(auto.codigo)![1]);
    const outro = (await criar({ codigo: String(n + 50) })).json;
    expect(outro.codigo).toBe(`ORC-${n + 50}`);
    const total = await prisma.orcamento.count();
    for (const codigo of [auto.codigo, auto.codigo.toLowerCase(), String(n + 50)]) {
      const r = await criar({ codigo });
      expect([r.status, r.json.campos?.codigo]).toEqual([409, expect.stringContaining("já está em uso")]);
    }
    expect((await criar({ codigo: "99999999" })).status).toBe(409);
    expect(await prisma.orcamento.count()).toBe(total);
    expect(Number(/(\d+)$/.exec((await criar()).json.codigo)![1])).toBe(n + 51);
    // Editar o rascunho: troca, recusa o de outro e mantém o próprio
    expect((await editar(auto.id, { codigo: "VENDA-A1" })).status).toBe(200);
    expect((await orc(auto.id)).codigo).toBe("VENDA-A1");
    expect((await editar(auto.id, { codigo: outro.codigo })).status).toBe(409);
    expect((await editar(auto.id, {})).status).toBe(200);
    expect((await orc(auto.id)).codigo).toBe("VENDA-A1");
  });

  it("dois ao mesmo tempo com o mesmo número: só um grava", async () => {
    const rs = await Promise.all([criar({ codigo: "UNICO-1" }), criar({ codigo: "UNICO-1" })]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.orcamento.count({ where: { codigo: "UNICO-1" } })).toBe(1);
  });

  it("orçamento com o vencimento escolhido: vale se ainda não passou; se passou, a cobrança conta da aprovação", async () => {
    const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const futuro = (await criar({ parcelasPlano: [{ vencimento: "2099-01-05", valor: 1000 }] })).json.id;
    await aprovar(futuro);
    expect((await contas(futuro)).map((c: any) => dia(c.dataVencimento))).toEqual(["2099-01-05"]);
    const passado = (await criar({ parcelasPlano: [{ vencimento: "2020-01-05", valor: 1000 }] })).json.id;
    await aprovar(passado);
    const [c] = await contas(passado);
    expect(dia(c.dataVencimento)! >= hoje).toBe(true);
  });

  it("excluir em lote: o enviado sai e o aprovado fica; sem a permissão, 403 e nada sai", async () => {
    const [a, b] = [(await criar()).json.id, (await criar()).json.id];
    await prisma.orcamento.update({ where: { id: b }, data: { status: "APROVADO", enviadoEm: new Date(), assinadoEm: new Date() } });
    await prisma.orcamento.update({ where: { id: a }, data: { status: "ENVIADO", enviadoEm: new Date() } });
    const lote = (ids: string[]) => chamar("acoes-massa", "POST", {}, { entidade: "orcamentos", acao: "excluir", ids });
    const p = permissoesTotais() as any; p.orcamentos.excluir = false; logar(p);
    expect((await lote([a])).status).toBe(403);
    logar();
    expect(await prisma.orcamento.count({ where: { id: a } })).toBe(1);
    const r = await lote([a, b]);
    expect(r.status).toBe(200);
    expect(await prisma.orcamento.findMany({ where: { id: { in: [a, b] } }, select: { id: true } })).toEqual([{ id: b }]);
    expect(JSON.stringify(r.json)).toContain(b);
  });

  it("imprimir em lote: na ordem marcada, sem o cancelado e sem o de outra empresa", async () => {
    const [a, b, c] = [(await criar()).json, (await criar({ produtos: [PRODUTO], frete: 33 })).json, (await criar()).json];
    await prisma.orcamento.update({ where: { id: c.id }, data: { status: "CANCELADO" } });
    await prisma.cliente.create({ data: { id: "c2", empresaId: "e2", nome: "De fora", cpfCnpj: "22333444000181" } });
    await prisma.orcamento.create({ data: { id: "fora", empresaId: "e2", codigo: "ORC-FORA", nome: "De fora", clienteId: "c2", criadoPorId: "uB", tokenPublico: "tok-fora" } });
    const { default: Pagina } = await import("@/app/(dashboard)/orcamentos/imprimir/page");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const h = renderToStaticMarkup(await Pagina({ searchParams: Promise.resolve({ ids: [b.id, a.id, c.id, "fora"].join(",") }) }));
    expect([...h.matchAll(/data-documento="([^"]+)"/g)].map((m) => m[1])).toEqual([b.codigo, a.codigo]);
    expect(h).toContain("Frete");
    expect(h).toContain(`Fora da impressão, por estarem cancelados: ${c.codigo}`);
    expect(h).not.toContain("ORC-FORA");
  });
});
