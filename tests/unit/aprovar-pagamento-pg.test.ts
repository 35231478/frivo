/**
 * Aprovar pagamento, com as rotas reais num PostgreSQL real: desligada nada muda; ligada, a baixa só sai da aprovada (na
 * linha, no lote, na conciliação e ao lançar já paga); quem lançou não decide a própria; mudar valor, fornecedor ou
 * dados de pagamento volta a aguardar; tudo no histórico; a outra empresa não é tocada.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/aprovar-pagamento-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { MSG_APROVACAO } from "@/lib/financeiro/aprovacao-pagamento";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_aprovar_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (id = "ana", permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (...acoes: string[]) => { const p = permissoesVazias() as any; for (const a of ["visualizar", ...acoes]) p.financeiro[a] = true; return p as Permissoes; };
const pedir = async (mod: any, metodo: "POST" | "PUT", corpo: unknown, id?: string) => {
  const r = await mod[metodo](new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
  return { status: r.status, json: await r.json() };
};
const dia = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe.skipIf(!URL_PG)("Aprovar pagamento (PostgreSQL real)", () => {
  let prisma: any, n = 0;
  const cp = (d: Record<string, unknown> = {}) => {
    const valor = Number(d.valorTotal ?? 100);
    return prisma.contaPagar.create({ data: {
      id: `cp${++n}`, empresaId: "e1", numero: `CP-${n}`, fornecedorId: "f1", fornecedor: "Refrigeração Polar", descricao: "Peças", valorTotal: valor, saldoRestante: valor,
      status: "PENDENTE", dataVencimento: dia("2027-01-20"), contaBancariaId: "cb1", formaPagamento: "PIX", criadoPorId: "bia", ...d,
    } });
  };
  const ler = (id: string) => prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: true } });
  const eventos = async (id: string) => (await prisma.contaPagarEvento.findMany({ where: { contaPagarId: id }, orderBy: { criadoEm: "asc" } })).map((e: any) => [e.tipo, e.detalhe, e.usuarioId]);
  const lote = async (corpo: unknown) => pedir(await import("@/app/api/contas-pagar/lote/route"), "POST", corpo);
  const pagar = async (id: string, valor = 100) => pedir(await import("@/app/api/contas-pagar/[id]/pagamentos/route"), "POST", { valor, dataPagamento: "2026-12-01", formaPagamento: "PIX", contaBancariaId: "cb1" }, id);
  const editar = async (id: string, corpo: unknown) => pedir(await import("@/app/api/contas-pagar/[id]/route"), "PUT", corpo, id);
  const exigir = (v: boolean, empresaId = "e1") => prisma.configuracao.upsert({ where: { empresaId }, create: { empresaId, pagarExigeAprovacao: v }, update: { pagarExigeAprovacao: v } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all([import("@/app/api/contas-pagar/lote/route"), import("@/app/api/contas-pagar/route"), import("@/app/api/contas-pagar/[id]/route"), import("@/app/api/contas-pagar/[id]/pagamentos/route")]);
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [["ana", "e1"], ["bia", "e1"], ["caio", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: id, email: `${id}@x.com`, senha: "x" })) });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Refrigeração Polar" }, { id: "f2", empresaId: "e1", nome: "Outro Fornecedor" }] });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Inter PJ" } });
    await prisma.categoriaFinanceira.create({ data: { id: "cat", empresaId: "e1", nome: "Peças", tipo: "DESPESA" } });
  }, 180_000);
  beforeEach(async () => { logar(); await exigir(true); });
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("desligada, nada muda: paga na linha e no lote; aprovar não faz nada", async () => {
    await exigir(false);
    const [a, b, c] = [await cp(), await cp(), await cp()];
    expect((await pagar(a.id)).status).toBeLessThan(300);
    expect((await lote({ acao: "baixar", ids: [b.id], data: "2026-12-01", contaBancariaId: "cb1", formaPagamento: "PIX" })).json.feitas).toHaveLength(1);
    expect((await lote({ acao: "aprovar", ids: [c.id] })).json.ignoradas[0].motivo).toBe(MSG_APROVACAO.semExigencia);
    expect((await ler(c.id)).aprovacao).toBeNull();
  });

  it("ligada, a baixa só sai da aprovada: linha, lote e lançar já paga", async () => {
    const [a, b] = [await cp(), await cp()];
    const r = await pagar(a.id);
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain("aguardando aprovação");
    const baixar = () => lote({ acao: "baixar", ids: [a.id, b.id], data: "2026-12-01", contaBancariaId: "cb1", formaPagamento: "PIX" });
    expect((await baixar()).json).toMatchObject({ feitas: [], ignoradas: [{ motivo: "Aguardando aprovação." }, { motivo: "Aguardando aprovação." }] });
    expect((await ler(a.id)).pagamentos).toHaveLength(0);
    expect((await lote({ acao: "aprovar", ids: [a.id] })).json.feitas).toHaveLength(1);
    expect(await ler(a.id)).toMatchObject({ aprovacao: "APROVADA", aprovacaoPorId: "ana" });
    const depois = await baixar();
    expect(depois.json.feitas.map((f: any) => f.id)).toEqual([a.id]);
    expect((await ler(a.id)).status).toBe("PAGO_TOTAL");
    const nova = await pedir(await import("@/app/api/contas-pagar/route"), "POST", { fornecedorId: "f1", descricao: "Compra", categoriaId: "cat", valorTotal: 50, dataVencimento: "2026-12-01", contaBancariaId: "cb1", formaPagamento: "PIX", baixaEm: "2026-12-01" });
    expect([nova.status, nova.json.erro]).toEqual([409, MSG_APROVACAO.criarPaga]);
  });

  it("aprovada, paga em partes sem pedir de novo", async () => {
    const a = await cp();
    await lote({ acao: "aprovar", ids: [a.id] });
    expect((await pagar(a.id, 40)).status).toBeLessThan(300);
    expect((await pagar(a.id, 60)).status).toBeLessThan(300);
    expect(await ler(a.id)).toMatchObject({ status: "PAGO_TOTAL", aprovacao: "APROVADA" });
  });

  it("várias de uma vez: a própria fica de fora; recusar pede o motivo e ele fica no histórico", async () => {
    const [a, b, minha] = [await cp(), await cp(), await cp({ criadoPorId: "ana" })];
    const r = await lote({ acao: "aprovar", ids: [a.id, b.id, minha.id] });
    expect(r.json.feitas).toHaveLength(2);
    expect(r.json.ignoradas).toMatchObject([{ motivo: MSG_APROVACAO.propria }]);
    expect((await lote({ acao: "recusar", ids: [a.id] })).status).toBe(400);
    expect((await lote({ acao: "recusar", ids: [a.id], motivo: "Valor diferente do pedido" })).json.feitas).toHaveLength(1);
    expect(await ler(a.id)).toMatchObject({ aprovacao: "RECUSADA", aprovacaoMotivo: "Valor diferente do pedido" });
    expect((await pagar(a.id)).status).toBe(409);
    const ev = await eventos(a.id);
    expect(ev.map((e: any) => e[0])).toEqual(["APROVADA", "RECUSADA"]);
    expect(ev[1]).toEqual(["RECUSADA", "Valor diferente do pedido", "ana"]);
  });

  it("mudar valor, fornecedor ou dados de pagamento volta a aguardar; mudar a descrição, não", async () => {
    const [v, f, d, desc, l] = [await cp(), await cp(), await cp(), await cp(), await cp()];
    await lote({ acao: "aprovar", ids: [v.id, f.id, d.id, desc.id, l.id] });
    for (const [id, corpo] of [[v.id, { valorTotal: 120 }], [f.id, { fornecedorId: "f2" }], [d.id, { formaPagamento: "BOLETO" }], [desc.id, { descricao: "Peças do mês" }]] as const) {
      const r = await editar(id, corpo);
      expect([corpo, r.status]).toEqual([corpo, 200]);
    }
    expect((await lote({ acao: "valor", ids: [l.id], valor: 130 })).json.feitas).toHaveLength(1);
    for (const x of [v, f, d, l]) {
      expect((await ler(x.id)).aprovacao).toBeNull();
      expect((await eventos(x.id)).filter((e: any) => e[0] === "VOLTOU_APROVACAO")).toHaveLength(1);
      expect((await pagar(x.id)).status).toBe(409);
    }
    expect((await ler(desc.id)).aprovacao).toBe("APROVADA");
  });

  it("mudou por fora das telas: a baixa já não sai, mesmo antes de alguém abrir a lista", async () => {
    const a = await cp();
    await lote({ acao: "aprovar", ids: [a.id] });
    await prisma.contaPagar.update({ where: { id: a.id }, data: { valorTotal: 900, saldoRestante: 900 } });
    expect((await pagar(a.id)).status).toBe(409);
  });

  it("a conciliação também: a conta sem aprovação e o lançamento novo são recusados", async () => {
    const srv = await import("@/lib/financeiro/conciliacao-server");
    const a = await cp();
    await prisma.extratoImportacao.create({ data: { id: "imp", empresaId: "e1", contaBancariaId: "cb1", arquivoNome: "e.ofx", formato: "OFX" } });
    for (const id of ["L1", "L2"]) await prisma.extratoItem.create({ data: { id, empresaId: "e1", contaBancariaId: "cb1", importacaoId: "imp", idBanco: id, data: dia("2026-12-01"), valor: -100, descricao: "PIX ENVIADO" } });
    const conciliar = () => srv.conciliar({ empresaId: "e1", usuarioId: "ana", itemId: "L1", chave: `cp:${a.id}` });
    expect(await conciliar()).toMatchObject({ ok: false, status: 409 });
    expect(await srv.novoLancamento({ empresaId: "e1", usuarioId: "ana", itemId: "L2", dados: { descricao: "Tarifa", categoriaId: "cat" } })).toMatchObject({ ok: false, erro: MSG_APROVACAO.criarPaga });
    await lote({ acao: "aprovar", ids: [a.id] });
    expect((await conciliar()).ok).toBe(true);
    expect((await ler(a.id)).status).toBe("PAGO_TOTAL");
  });

  it("a permissão é própria: quem só paga não aprova; quem só aprova não paga", async () => {
    const a = await cp();
    logar("ana", so("fluxoCaixa"));
    expect((await lote({ acao: "aprovar", ids: [a.id] })).status).toBe(403);
    logar("ana", so("aprovarPagamento"));
    expect((await lote({ acao: "aprovar", ids: [a.id] })).json.feitas).toHaveLength(1);
    expect((await lote({ acao: "baixar", ids: [a.id], data: "2026-12-01", contaBancariaId: "cb1", formaPagamento: "PIX" })).status).toBe(403);
    expect((await pagar(a.id)).status).toBe(403);
  });

  it("outra empresa: não decide a conta desta e a exigência não vaza", async () => {
    const a = await cp();
    await exigir(true, "e2");
    logar("caio", permissoesTotais(), "e2");
    expect((await lote({ acao: "aprovar", ids: [a.id] })).json.feitas ?? []).toHaveLength(0);
    expect((await ler(a.id)).aprovacao).toBeNull();
    await exigir(false);
    logar();
    expect((await pagar(a.id)).status).toBeLessThan(300);
  });

  it("o filtro da aba acha as que esperam, sem as pagas e canceladas; desligada, o endereço abre a lista inteira", async () => {
    const { filtroListaPagar } = await import("@/lib/financeiro/lista-pagar-server");
    await cp({ status: "CANCELADO" });
    const espera = await cp();
    const achar = async (aprovacao: string) => (await prisma.contaPagar.findMany({ where: (await filtroListaPagar("e1", { periodo: "todos", aprovacao })).where })).map((c: any) => c);
    const lista = await achar("AGUARDANDO");
    expect(lista.map((c: any) => c.id)).toContain(espera.id);
    expect(lista.every((c: any) => !c.aprovacao && ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"].includes(c.status))).toBe(true);
    expect((await achar("APROVADA")).every((c: any) => c.aprovacao === "APROVADA")).toBe(true);
    await exigir(false);
    expect((await achar("AGUARDANDO")).length).toBeGreaterThan(lista.length);
  });

  it("Configurações: liga e desliga pela rota própria, só com Gerenciar; a tela geral não mexe", async () => {
    const rota = await import("@/app/api/configuracoes/aprovar-pagamento/route");
    const le = async () => (await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).pagarExigeAprovacao;
    expect((await pedir(rota, "PUT", { exigir: false })).status).toBe(200);
    expect(await le()).toBe(false);
    logar("ana", so("fluxoCaixa", "aprovarPagamento"));
    expect((await pedir(rota, "PUT", { exigir: true })).status).toBe(403);
    expect(await le()).toBe(false);
  });
});
