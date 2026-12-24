/**
 * Preço de venda, custo e valor de pedido não saem na resposta para quem não abre tela que os mostre (PostgreSQL real).
 * O registro continua chegando (os seletores usam o nome); só os valores ficam de fora.
 *   PG_TESTE_URL=... npx vitest run tests/unit/valores-por-perfil-pg
 */
import { pedidoSemValores, type PedidoTela } from "@/lib/compras/pedido";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_valores_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const entrar = (permissoes: Permissoes, role = "OPERADOR", id = "uO") => { sessao.atual = { user: { id, name: "Pessoa", email: `${id}@x.com`, empresaId: "e1", role, permissoes, tecnicoId: role === "TECNICO" ? "t1" : null } }; };
const comoAdmin = () => entrar(permissoesTotais(), "ADMIN", "uA");
const soVeOs = montarPermissoes({ ordens: ["visualizar"], veiculos: ["visualizar"] });

async function ler(rota: string, params: Record<string, string> = {}, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod.GET(new NextRequest(`http://localhost/api/x${query}`), { params: Promise.resolve(params) });
  const texto = await res.text();
  return { status: res.status, texto, json: JSON.parse(texto) };
}

describe.skipIf(!URL_PG)("valores conforme quem vê (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "uA@x.com", senha: "x", role: "ADMIN" },
      { id: "uO", empresaId: "e1", nome: "Otávio", email: "uO@x.com", senha: "x" },
    ] });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Gás R410A", valorPadrao: 8882.17 } });
    await prisma.servico.create({ data: { id: "s1", empresaId: "e1", nome: "Instalação", valorPadrao: 8882.17 } });
    await prisma.tabelaPreco.create({ data: { id: "tp1", empresaId: "e1", nome: "Atacado", itens: { create: { servicoId: "s1", valorFixo: 8882.17, valorFinal: 8882.17 } } } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Instituto Horizonte", cpfCnpj: "2" } });
    await prisma.ordemServico.create({ data: { id: "o1", empresaId: "e1", numero: "OS-1", clienteId: "c1", criadoPorId: "uA", descricao: "Manutenção" } });
    await prisma.pedidoCompraInterno.create({ data: {
      id: "pc1", empresaId: "e1", numero: "PC-1", solicitanteId: "uA", ordemServicoId: "o1", frete: 7771.13, itens: { create: { id: "i1", descricao: "Compressor", quantidade: 1, unidade: "un", valorEstimado: 7771.13 } },
      eventos: { create: { empresaId: "e1", tipo: "COTACAO_ESCOLHIDA", detalhe: "Fornecedor · R$ 7.771,13" } },
    } });
    await prisma.pedidoCliente.create({ data: { id: "pd1", empresaId: "e1", clienteId: "c1", numero: "4500", data: new Date("2026-12-01"), valor: 8882.17, ordens: { connect: { id: "o1" } } } });
    await prisma.veiculo.create({ data: {
      id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Fiorino", marca: "Fiat",
      manutencoes: { create: { descricao: "Troca de óleo", dataRealizacao: new Date("2026-11-01"), custo: 7771.13 } },
    } });
  }, 120_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  const CATALOGO: [string, Record<string, string>][] = [
    ["produtos", {}], ["servicos", {}], ["tabelas-preco", {}],
    ["cadastros/[entidade]", { entidade: "produtos" }], ["cadastros/[entidade]/[id]", { entidade: "produtos", id: "p1" }],
    ["cadastros/[entidade]/[id]", { entidade: "servicos", id: "s1" }], ["cadastros/[entidade]/[id]", { entidade: "tabelas-preco", id: "tp1" }],
  ];

  it("catálogo: o nome chega a todos; o preço, só a quem abre tela que o mostra", async () => {
    for (const [rota, params] of CATALOGO) {
      for (const [permissoes, role] of [[soVeOs, "OPERADOR"], [PRESETS.AUXILIAR, "OPERADOR"], [PRESETS.TECNICO, "TECNICO"], [montarPermissoes({}), "OPERADOR"]] as const) {
        entrar(permissoes, role);
        const r = await ler(rota, params);
        expect(r.status, rota).toBe(200);
        expect(r.texto, `${rota} ${JSON.stringify(params)}`).not.toContain("8882.17");
        expect(r.texto).toMatch(/Gás R410A|Instalação|Atacado/);
      }
      for (const permissoes of [montarPermissoes({ orcamentos: ["visualizar"] }), montarPermissoes({ ordens: ["visualizar", "editar"], clientes: ["visualizar"] }), PRESETS.FINANCEIRO]) {
        entrar(permissoes);
        const r = await ler(rota, params);
        if (rota !== "tabelas-preco" && params.entidade !== "tabelas-preco") expect(r.texto, rota).toContain("8882.17");
      }
      comoAdmin();
      if (rota !== "tabelas-preco") expect((await ler(rota, params)).texto, rota).toContain("8882.17");
    }
  });

  it("pedido de compra: quem só vê a OS acompanha o andamento, sem valor; Compras e custo veem tudo", async () => {
    entrar(soVeOs);
    const r = await ler("pedidos-compra/[id]", { id: "pc1" });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ numero: "PC-1", veValores: false, itens: [{ descricao: "Compressor", quantidade: 1, valorEstimado: null }], compra: { total: 0, parcelas: [] } });
    expect(r.texto).not.toMatch(/7771\.13|7\.771,13/);
    const lista = await ler("pedidos-compra", {}, "?ordemServicoId=o1");
    expect(lista.json).toHaveLength(1);
    expect(lista.texto).not.toContain("7771.13");
    expect((await ler("pedidos-compra/[id]/cotacoes", { id: "pc1" })).status).toBe(403);
    for (const permissoes of [montarPermissoes({ compras: ["visualizar"] }), montarPermissoes({ ordens: ["visualizar", "editar"] }), montarPermissoes({ ordens: ["visualizar"], estoque: ["visualizar"] })]) {
      entrar(permissoes);
      const v = await ler("pedidos-compra/[id]", { id: "pc1" });
      expect(v.json.itens[0].valorEstimado).toBe(7771.13);
      expect(v.json.veValores).not.toBe(false);
      expect((await ler("pedidos-compra/[id]/cotacoes", { id: "pc1" })).status).toBe(200);
    }
  });

  it("pedido recebido em parte: preço pago, total da compra, custos e parcelas do restante também não chegam a quem só vê a OS", () => {
    const custos = { frete: 8882.17, seguro: 0, impostos: 0, outrasDespesas: 0, desconto: 0 }, parcelas = [{ vencimento: "2026-12-30", valor: 8882.17 }];
    const tela = {
      itens: [{ id: "i1", descricao: "Compressor", quantidade: 2, recebido: 1, valorEstimado: 8882.17, valorReal: 8882.17, valorCompra: 8882.17, valorPago: 8882.17 }], recebimentos: [], eventos: [],
      compra: { custos, parcelas, totalItens: 8882.17, total: 8882.17, resumo: { totalItens: 8882.17, custos, total: 8882.17 }, faltaCustos: custos, previstas: parcelas },
    } as unknown as PedidoTela;
    const sem = pedidoSemValores(tela);
    expect(JSON.stringify(sem)).not.toContain("8882.17");
    expect(sem.itens[0]).toMatchObject({ quantidade: 2, recebido: 1 });
  });

  it("pedido do cliente: sem Orçamentos nem Financeiro, o número sem o valor", async () => {
    entrar(soVeOs);
    const r = await ler("pedidos-cliente/[id]", { id: "pd1" });
    expect(r.json).toMatchObject({ numero: "4500", valor: null, total: null, alerta: null, veValor: false });
    const alvos = await ler("pedidos-cliente/alvos", {}, "?os=o1");
    expect(alvos.json).toMatchObject({ total: null, itens: [{ id: "o1", valor: null }] });
    entrar(montarPermissoes({ financeiro: ["visualizar"] }));
    expect((await ler("pedidos-cliente/[id]", { id: "pd1" })).json.valor).toBe(8882.17);
  });

  it("veículo: o perfil técnico não recebe o custo da manutenção; o escritório recebe", async () => {
    entrar(PRESETS.TECNICO, "TECNICO");
    const r = await ler("veiculos/[id]", { id: "v1" });
    expect(r.status).toBe(200);
    expect(r.texto).not.toContain("7771.13");
    expect(r.json.manutencoes[0]).toMatchObject({ descricao: "Troca de óleo", custo: null });
    comoAdmin();
    expect((await ler("veiculos/[id]", { id: "v1" })).texto).toContain("7771.13");
  });
});
