/**
 * A LISTA DE COMPRAS (padrão do Conta Azul) com PostgreSQL real: a faixa por tipo de movimento bate com a pílula de cada
 * linha, o período pela data da compra, os recorrentes na mesma lista, a busca por valor e por nota, o Tipo, a empresa da
 * sessão, e a exclusão da compra recebida, que devolve o estoque e cancela as contas.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";
import { somarDias } from "@/lib/financeiro/parcelas";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_lista_compras_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const HOJE = chaveHojeBR(), VENC = somarDias(HOJE, 10);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const usuario = (permissoes: Permissoes = permissoesTotais(), id = "uAdm", empresaId = "e1") => ({ id, name: id, email: `${id}@x.com`, empresaId, empresaNome: "Clima", role: "OPERADOR", permissoes });
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Lista de compras (PostgreSQL real)", () => {
  let prisma: any;
  const lista = async (sp: Record<string, string> = {}, u: any = usuario()) => (await import("@/lib/compras/lista-server")).carregarCompras(u, sp);
  const numeros = async (sp: Record<string, string> = {}) => (await lista(sp)).linhas.map((l) => l.numero).sort();
  let seq = 0;
  const pedido = (d: Record<string, unknown> = {}) => {
    const { itens, ...resto } = d as any; const n = ++seq;
    return prisma.pedidoCompraInterno.create({ data: {
      empresaId: "e1", numero: `PCI-${n}`, solicitanteId: "uAdm", fornecedorId: "f1", dataCompra: diaCivilDeChave(HOJE), ...resto,
      itens: { create: itens ?? [{ descricao: "Filtro", quantidade: 2, unidade: "un", valorEstimado: 10 }] },
    } });
  };
  const compra = async (extra: Record<string, unknown> = {}) => {
    sessao.atual = { user: usuario() };
    const r = await chamar("pedidos-compra", "POST", {
      tipoCompra: "PRODUTO", movimento: "COMPRA", fornecedorId: "f1", dataCompra: HOJE, dataRecebimento: HOJE, horaRecebimento: "08:00", categoriaId: "catD",
      itens: [{ produtoId: "p1", descricao: "Filtro", quantidade: 10, unidade: "un", valorEstimado: 10 }], frete: 20, parcelas: [{ vencimento: VENC, valor: 120 }], ...extra,
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json as { id: string; numero: string };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "a@ct.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" }, { id: "uTec", empresaId: "e1", nome: "Téo", email: "t@x.com", senha: "x", role: "OPERADOR" },
      { id: "uOutra", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x", role: "ADMIN" }] });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Frigelar" } });
    await prisma.categoriaFinanceira.create({ data: { id: "catD", empresaId: "e1", nome: "Materiais", tipo: "DESPESA" } });
  }, 120_000);
  afterAll(async () => { await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma?.$disconnect(); });
  beforeEach(async () => {
    seq = 0;
    await prisma.contaPagar.deleteMany({}); await prisma.movimentacaoEstoque.deleteMany({});
    await prisma.pedidoCompraInterno.deleteMany({}); await prisma.pedidoCompraRecorrencia.deleteMany({});
    await prisma.produto.deleteMany({});
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", nome: "Filtro", unidade: "un" } });
  });

  it("cada faixa conta e traz as mesmas linhas da pílula, com o pedido antigo (sem movimento) também", async () => {
    const casos = [
      ["SOLICITADO", null], ["SOLICITADO", "PEDIDO"], ["SOLICITADO", "COMPRA"], ["SOLICITADO", "COTACAO"], ["COTANDO", null], ["COTANDO", "COMPRA"], ["COTANDO", "PEDIDO"],
      ["COMPRADO", null], ["PARCIAL", null], ["PARCIAL", "COTACAO"], ["CONCLUIDO", null], ["ENTREGUE", "PEDIDO"], ["CANCELADO", null], ["CANCELADO", "COTACAO"],
    ];
    for (const [status, movimento] of casos) await pedido({ status, movimento });
    const tudo = await lista();
    expect(tudo.total).toBe(casos.length);
    const soma: Record<string, string[]> = {};
    for (const l of tudo.linhas) (soma[l.movimento] ??= []).push(l.numero);
    for (const [mov, faixa] of [["cotacao", "COTACAO"], ["pedido", "PEDIDO"], ["compra", "COMPRA"], ["cancelada", "CANCELADA"]] as const) {
      const r = await lista({ mov });
      expect(r.linhas.map((l) => l.numero).sort(), mov).toEqual(soma[faixa].sort());
      expect(r.total, mov).toBe(tudo.faixas[faixa]);
    }
  });

  it("período pela data da compra; o antigo, pelo dia da criação; Todo o período traz tudo", async () => {
    await pedido({ dataCompra: diaCivilDeChave("2026-03-31") });
    await pedido({ dataCompra: diaCivilDeChave("2026-04-01") });
    await pedido({ dataCompra: null, criadoEm: new Date("2026-04-30T23:30:00-03:00") });
    expect(await numeros({ mes: "2026-04" })).toEqual(["PCI-2", "PCI-3"]);
    expect(await numeros({ mes: "2026-03" })).toEqual(["PCI-1"]);
    expect(await numeros({ periodo: "todos" })).toHaveLength(3);
    // O aviso do sino e o filtro de situação procuram em todo o período
    expect(await numeros({ abertos: "1" })).toHaveLength(3);
    expect(await numeros({ status: "SOLICITADO" })).toHaveLength(3);
  });

  it("busca por valor total, número da nota, código de referência e Tipo", async () => {
    await pedido({ frete: 5, codigoReferencia: "REF-9" }); // 25,00
    await pedido({ tipoCompra: "SERVICO", itens: [{ descricao: "Frete", quantidade: 1, unidade: "un", valorEstimado: 99.9 }] });
    const c = await pedido({});
    await prisma.notaCompra.create({ data: { empresaId: "e1", fornecedorId: "f1", numero: "4571", serie: "1", chaveAcesso: "3".repeat(44), emitenteNome: "Frigelar", emitenteCnpj: "11222333000181", dataEmissao: new Date(), valorTotal: 20, xml: "<x/>", pedidoCompraId: c.id } });
    expect(await numeros({ q: "25,00" })).toEqual(["PCI-1"]);
    expect(await numeros({ q: "99,90" })).toEqual(["PCI-2"]);
    expect(await numeros({ q: "4571" })).toEqual(["PCI-3"]);
    expect(await numeros({ q: "REF-9" })).toEqual(["PCI-1"]);
    expect(await numeros({ tipo: "SERVICO" })).toEqual(["PCI-2"]);
    const l = (await lista({ q: "4571" })).linhas[0];
    expect(l).toMatchObject({ valor: 20, tipoCompra: "PRODUTO", data: HOJE, notas: [{ numero: "4571", serie: "1" }] });
    // A NFS-e ligada à conta da compra de serviço também aparece e se acha pelo número; a da conta cancelada, não
    const s = await prisma.pedidoCompraInterno.findFirstOrThrow({ where: { empresaId: "e1", numero: "PCI-2" } });
    const conta = await prisma.contaPagar.create({ data: { empresaId: "e1", numero: "CP-S", fornecedor: "Host", descricao: "x", valorTotal: 99.9, saldoRestante: 99.9, pedidoCompraId: s.id } });
    await prisma.notaRecebida.create({ data: { empresaId: "e1", tipo: "NFSE", chave: "7".repeat(50), ambiente: "PRODUCAO", emitenteCnpj: "11222333000181", emitenteNome: "Host", numero: "6622519", serie: "5", dataEmissao: new Date(), valor: 99.9, contaPagarId: conta.id } });
    expect((await lista({ q: "6622519" })).linhas.map((x) => [x.numero, x.notas])).toEqual([["PCI-2", [{ id: expect.any(String), numero: "6622519", serie: "5", servico: true }]]]);
    await prisma.contaPagar.update({ where: { id: conta.id }, data: { status: "CANCELADO" } });
    expect(await numeros({ q: "6622519" })).toEqual([]);
  });

  it("os recorrentes vêm antes das compras, e a página corta as duas como uma lista só", async () => {
    for (let i = 0; i < 25; i++) await pedido();
    const lista25 = (sp: Record<string, string> = {}) => lista({ por: "25", ...sp });
    for (const nome of ["Filtros do mês", "Gás R410"]) await prisma.pedidoCompraRecorrencia.create({ data: {
      empresaId: "e1", nome, frequencia: "MENSAL", proximaEm: diaCivilDeChave(VENC), solicitanteId: "uAdm",
      itens: { create: [{ empresaId: "e1", ordem: 0, descricao: "Filtro", quantidade: 1, unidade: "un" }] },
    } });
    const um = await lista25(); const dois = await lista25({ pagina: "2" });
    expect(um.total).toBe(27);
    expect(um.regras).toHaveLength(2);
    expect(um.regras.length + um.linhas.length).toBe(um.porPagina);
    expect(dois.regras).toHaveLength(0);
    const ids = [...um.linhas, ...dois.linhas].map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(25);
    const so = await lista({ mov: "recorrente" });
    expect([so.regras.length, so.linhas.length, so.total]).toEqual([2, 0, 2]);
    expect((await lista({}, usuario(permissoesTotais(), "uOutra", "e2"))).total).toBe(0);
    // Antes de a regra existir, ela não aparece
    expect((await lista({ mes: "2025-01" })).faixas.RECORRENTE).toBe(0);
    expect((await lista({ periodo: "todos" })).faixas.RECORRENTE).toBe(2);
  });

  it("excluir a compra recebida: o estoque volta, as contas saem canceladas e a pergunta avisa antes", async () => {
    const c = await compra();
    expect(Number((await prisma.produto.findUnique({ where: { id: "p1" } })).saldo)).toBe(10);
    const previa = await chamar("exclusao/[tipo]/[id]", "GET", undefined, { tipo: "pedido-compra", id: c.id });
    expect(previa.json).toMatchObject({ podeExcluir: true, leva: "a entrada no estoque e as contas a pagar" });
    const r = await chamar("exclusao/[tipo]/[id]", "DELETE", undefined, { tipo: "pedido-compra", id: c.id });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(await prisma.pedidoCompraInterno.count()).toBe(0);
    expect(Number((await prisma.produto.findUnique({ where: { id: "p1" } })).saldo)).toBe(0);
    const contas = await prisma.contaPagar.findMany({});
    expect(contas.map((x: any) => x.status)).toEqual(["CANCELADO"]);
    expect(contas[0].motivoCancelamento).toBe(`Compra ${c.numero} excluída`);
  });

  it("com conta paga não exclui; quem só pediu e outra empresa também não", async () => {
    const c = await compra();
    const alvo = { tipo: "pedido-compra", id: c.id };
    const tenta = () => chamar("exclusao/[tipo]/[id]", "DELETE", undefined, alvo);
    sessao.atual = { user: usuario(permissoesTotais(), "uOutra", "e2") };
    expect((await tenta()).status).toBe(404);
    await prisma.pedidoCompraInterno.update({ where: { id: c.id }, data: { solicitanteId: "uTec" } });
    sessao.atual = { user: usuario(montarPermissoes({ compras: ["visualizar"] }), "uTec") };
    const pediu = await tenta();
    expect([pediu.status, pediu.json.erro]).toEqual([409, "Compra já recebida: a exclusão pede a permissão Compras › Gerenciar."]);
    expect((await lista({}, usuario(montarPermissoes({ compras: ["visualizar"] }), "uTec"))).linhas[0].podeExcluir).toBe(false);
    sessao.atual = { user: usuario() };
    await prisma.contaPagar.updateMany({ data: { valorPago: 120, saldoRestante: 0, status: "PAGO_TOTAL" } });
    const paga = await tenta();
    expect(paga.status).toBe(409);
    expect(paga.json.erro).toContain("Estorne o pagamento");
    expect(Number((await prisma.produto.findUnique({ where: { id: "p1" } })).saldo)).toBe(10);
  });

  describe("a nota do fornecedor", () => {
    let n = 0;
    const nota = (d: Record<string, unknown> = {}) => prisma.notaCompra.create({ data: {
      empresaId: "e1", fornecedorId: "f1", chaveAcesso: String(++n).padStart(44, "7"), numero: String(8800 + n), serie: "1", dataEmissao: new Date(`${HOJE}T13:00:00Z`), valorTotal: 710.77,
      status: "LANCADA", xml: "<x/>", emitenteNome: "FRIGELAR SA", emitenteCnpj: "1", ...d,
      itens: { create: [{ numeroItem: 1, codigoFornecedor: "C1", descricaoFornecedor: "SUPORTE REFORÇADO", unidade: "UN", quantidade: 2, valorUnitario: 300, valorTotal: 600 }] },
    }, include: { itens: true } });
    beforeEach(async () => { await prisma.notaCompra.deleteMany({}); });

    it("lançada sem pedido é uma compra: entra na faixa, na busca e na ordem da data; o filtro do pedido a tira", async () => {
      const ontem = new Date(diaCivilDeChave(HOJE)!.getTime() - 86_400_000);
      const velho = await pedido({ dataCompra: ontem }), novo = await pedido();
      const avulsa = await nota();
      await nota({ status: "IMPORTADA" }); await nota({ pedidoCompraId: velho.id });
      const r = await lista({ periodo: "todos" });
      expect(r.linhas.map((l) => l.id)).toEqual([novo.id, avulsa.id, velho.id]);
      expect([r.total, r.faixas.TODOS, r.faixas.COMPRA]).toEqual([3, 3, 1]);
      expect(r.linhas[1]).toMatchObject({ avulsa: true, numero: "", movimento: "COMPRA", data: HOJE, valor: 710.77, fornecedor: { nome: "Frigelar" }, podeAlterar: true, podeDuplicar: true, podeExcluir: true });
      expect((await lista({ mov: "compra", periodo: "todos" })).linhas.map((l) => l.id)).toEqual([avulsa.id]);
      expect((await lista({ mov: "pedido", periodo: "todos" })).linhas).toHaveLength(2);
      for (const q of ["710,77", "reforcado", avulsa.numero]) expect((await lista({ q, periodo: "todos" })).linhas.map((l) => l.id), q).toEqual([avulsa.id]);
      for (const sp of [{ tipo: "SERVICO" }, { status: "CONCLUIDO" }, { origem: "OS" }, { abertos: "1" }, { mes: "2025-01" }] as Record<string, string>[]) expect((await lista(sp)).linhas.some((l) => l.avulsa), JSON.stringify(sp)).toBe(false);
      // Sem Estoque nem Fiscal não vê a nota; outra empresa também não
      expect((await lista({ periodo: "todos" }, usuario(montarPermissoes({ compras: ["visualizar", "gerenciar"] }), "uTec"))).total).toBe(2);
      expect((await lista({ periodo: "todos" }, usuario(permissoesTotais(), "uOutra", "e2"))).total).toBe(0);
    });

    it("a página corta recorrentes, pedidos e notas como uma lista só, sem repetir nem pular", async () => {
      for (let i = 0; i < 20; i++) { await pedido(); if (i % 2) await nota(); }
      const paginas = [await lista({ por: "25" }), await lista({ por: "25", pagina: "2" })];
      expect(paginas.map((p) => p.linhas.length)).toEqual([25, 5]);
      expect(new Set(paginas.flatMap((p) => p.linhas.map((l) => l.id))).size).toBe(30);
    });

    it("a compra com nota mostra o valor da nota (frete, IPI, ST, desconto e item a mais), e acha por ele", async () => {
      const p = await pedido({ status: "CONCLUIDO", frete: 40, itens: [{ descricao: "Suporte", quantidade: 2, unidade: "un", valorEstimado: 290 }] });
      const item = (await prisma.pedidoCompraItem.findFirst({ where: { pedidoId: p.id } })).id;
      const x = await nota();
      const ligar = (pedidoId: string, pedidoItemId: string, quantidade: number) => prisma.pedidoCompraVinculo.create({ data: { empresaId: "e1", pedidoId, pedidoItemId, notaId: x.id, notaItemId: x.itens[0].id, quantidade, valorUnitario: 300 } });
      const v = await ligar(p.id, item, 2);
      const [l] = (await lista()).linhas;
      expect([l.id, l.valor]).toEqual([p.id, 710.77]);
      expect(await numeros({ q: "710,77" })).toEqual([p.numero]);
      const { carregarPedido, compraDoPedido } = await import("@/lib/compras/pedido-server");
      expect(compraDoPedido((await carregarPedido(p.id, "e1"))!, usuario() as any).resumo).toMatchObject({ totalItens: 600, daNota: 110.77, total: 710.77, custos: { frete: 0 } });
      // A nota dividida com outra compra: cada uma com a sua parte, e a soma fecha
      const q = await pedido({ status: "CONCLUIDO", itens: [{ descricao: "Suporte", quantidade: 1, unidade: "un", valorEstimado: 300 }] });
      await prisma.pedidoCompraVinculo.update({ where: { id: v.id }, data: { quantidade: 1 } });
      await prisma.pedidoCompraItem.update({ where: { id: item }, data: { quantidade: 1 } });
      await ligar(q.id, (await prisma.pedidoCompraItem.findFirst({ where: { pedidoId: q.id } })).id, 1);
      expect((await lista()).linhas.map((y) => y.valor)).toEqual([355.39, 355.39]);
    });
  });
});
