/**
 * Financeiro › Histórico: PostgreSQL real, rotas de verdade.
 *  - A despesa criada pela rota grava quem adicionou; o pagamento informado, quem informou; o Editar grava o que mudou
 *    (sem mudança, nada); o Excluir grava o motivo. O lote (valor, cancelar) também.
 *  - A página lê os registros que já existem: a receita criada (com quem, pelo evento CRIADA), o evento editado, a
 *    baixa (com o desconto do boleto), o estorno, a transferência; sem duplicar a baixa que também tem evento.
 *  - Só a empresa de quem chama; o período corta pelo instante da ação; sem usuário = o Frivo.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/historico-financeiro-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_historico_fin_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana Souza", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const ROTAS = ["contas-pagar", "contas-pagar/[id]", "contas-pagar/[id]/pagamentos", "contas-pagar/lote"];

describe.skipIf(!URL_PG)("Financeiro › Histórico (PostgreSQL real)", () => {
  let prisma: any;
  let historicoDaEmpresa: typeof import("@/lib/financeiro/historico-server").historicoDaEmpresa;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ historicoDaEmpresa } = await import("@/lib/financeiro/historico-server"));
    for (const r of ROTAS) await import(/* @vite-ignore */ `@/app/api/${r}/route`);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.fornecedor.createMany({ data: [{ id: "f1", empresaId: "e1", nome: "Imobiliária Centro" }] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", padrao: true },
      { id: "caixa", empresaId: "e1", nome: "Caixa da loja" },
      { id: "daOutra", empresaId: "e2", nome: "Conta da outra", padrao: true },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Vitta", cpfCnpj: "11.111.111/0001-11" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "22.222.222/0001-22" },
    ] });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(() => como());

  const tudo = () => historicoDaEmpresa("e1", {});
  const nova = (corpo: Record<string, unknown> = {}) =>
    chamar("contas-pagar", "POST", { fornecedorId: "f1", descricao: "Aluguel", valorTotal: 500, dataVencimento: "2099-12-10", ...corpo });

  it("a despesa pela rota: quem adicionou, quem pagou, o que mudou no Editar e o motivo do Excluir", async () => {
    const a = await nova();
    expect(a.status).toBe(201);
    expect((await prisma.contaPagar.findUnique({ where: { id: a.json.id } })).criadoPorId).toBe("uA");

    // Editar sem mudar nada não grava; mudando, grava o que mudou
    expect((await chamar("contas-pagar/[id]", "PUT", { descricao: "Aluguel" }, { id: a.json.id })).status).toBe(200);
    expect(await prisma.contaPagarEvento.count({ where: { contaPagarId: a.json.id } })).toBe(0);
    expect((await chamar("contas-pagar/[id]", "PUT", { valorTotal: 550, contaBancariaId: "caixa" }, { id: a.json.id })).status).toBe(200);
    const ed = await prisma.contaPagarEvento.findMany({ where: { contaPagarId: a.json.id } });
    expect(ed).toHaveLength(1);
    expect(ed[0]).toMatchObject({ empresaId: "e1", tipo: "EDITADA", usuarioId: "uA" });
    expect(ed[0].detalhe).toMatch(/Valor: R\$\s500,00 → R\$\s550,00/);
    expect(ed[0].detalhe).toContain("Conta de pagamento alterada");

    const pg = await chamar("contas-pagar/[id]/pagamentos", "POST", { valor: 100, dataPagamento: "2026-12-10" }, { id: a.json.id });
    expect(pg.status).toBe(201);
    expect((await prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: a.json.id } })).usuarioId).toBe("uA");

    const b = await nova({ descricao: "Internet" });
    expect((await chamar("contas-pagar/[id]", "DELETE", { motivo: "Lançada em dobro" }, { id: b.json.id })).status).toBe(200);

    const h = await tudo();
    const de = (id: string) => h.filter((l) => l.href === `/financeiro/contas-pagar/${id}`).map((l) => [l.fonte, l.usuario, l.acao]);
    expect(de(a.json.id)).toEqual(expect.arrayContaining([
      ["despesa-criada", "Ana Souza", "Adicionou a despesa “Aluguel”"],
      ["despesa-evento", "Ana Souza", "Editou a despesa “Aluguel”"],
      ["pagamento", "Ana Souza", "Informou o pagamento da despesa “Aluguel”"],
    ]));
    expect(h.find((l) => l.fonte === "despesa-evento" && l.acao.includes("Internet"))).toMatchObject({ acao: "Excluiu a despesa “Internet”", detalhe: "Lançada em dobro", valor: 500, sentido: "SAIDA" });
  });

  it("o lote também fica no histórico: alterar valor (o que mudou) e cancelar (o motivo)", async () => {
    const a = await nova({ descricao: "Energia" });
    const r = await chamar("contas-pagar/lote", "POST", { acao: "valor", ids: [a.json.id], valor: 321.5 });
    expect(r.status).toBe(200);
    expect((await chamar("contas-pagar/lote", "POST", { acao: "cancelar", ids: [a.json.id], motivo: "Contrato encerrado" })).status).toBe(200);
    const ev = await prisma.contaPagarEvento.findMany({ where: { contaPagarId: a.json.id }, orderBy: { criadoEm: "asc" } });
    expect(ev.map((e: any) => [e.tipo, e.usuarioId])).toEqual([["EDITADA", "uA"], ["CANCELADA", "uA"]]);
    expect(ev[0].detalhe).toMatch(/Valor: R\$\s500,00 → R\$\s321,50/);
    expect(ev[1].detalhe).toBe("Contrato encerrado");
  });

  it("a receita, a baixa (sem duplicar o evento dela), o estorno e a transferência; o Frivo quando não há quem", async () => {
    const cr = await prisma.contaReceber.create({ data: { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "CR-1", descricao: "Venda 236075", valor: 7500 } });
    await prisma.contaReceberEvento.createMany({ data: [
      { empresaId: "e1", contaReceberId: cr.id, tipo: "CRIADA", usuarioId: "uA" },
      { empresaId: "e1", contaReceberId: cr.id, tipo: "EDITADA", detalhe: "Vencimento: 10/12/2026 → 15/12/2026", usuarioId: "uA" },
      // A baixa grava evento E recebimento: só o recebimento vira linha
      { empresaId: "e1", contaReceberId: cr.id, tipo: "RECEBIDA", usuarioId: null },
    ] });
    await prisma.contaReceberRecebimento.create({ data: {
      id: "rb1", empresaId: "e1", contaReceberId: cr.id, valor: 7500, desconto: 2.19, data: new Date("2026-12-10T00:00:00Z"), origem: "BOLETO",
    } });
    await prisma.contaReceberRecebimento.create({ data: {
      id: "rb2", empresaId: "e1", contaReceberId: cr.id, valor: 10, data: new Date("2026-12-10T00:00:00Z"), usuarioId: "uA",
      estornadoEm: new Date(), estornadoPorId: "uA", motivoEstorno: "Valor errado",
    } });
    await prisma.transferenciaConta.create({ data: { empresaId: "e1", contaOrigemId: "inter", contaDestinoId: "caixa", data: new Date("2026-12-10"), valor: 200, descricao: "Troco do caixa", criadoPorId: "uA" } });

    const h = await tudo();
    const daReceita = h.filter((l) => l.lado === "receber");
    expect(daReceita.map((l) => l.fonte).sort()).toEqual(["recebimento", "recebimento", "recebimento-estorno", "receita-criada", "receita-evento"]);
    expect(daReceita.find((l) => l.fonte === "receita-criada")).toMatchObject({ usuario: "Ana Souza", acao: "Adicionou a receita “Venda 236075”", valor: 7500, href: "/financeiro/contas-receber?conta=cr1" });
    expect(daReceita.find((l) => l.id === "recebimento:rb1")).toMatchObject({ usuario: null, valor: 7497.81, detalhe: "Boleto pago, baixa automática pelo banco" });
    expect(daReceita.find((l) => l.fonte === "recebimento-estorno")).toMatchObject({ usuario: "Ana Souza", detalhe: "Valor errado" });
    expect(h.find((l) => l.fonte === "transferencia")).toMatchObject({ acao: "Adicionou a transferência “Troco do caixa”", detalhe: "De Inter PJ para Caixa da loja", valor: 200, sentido: null, href: null });
    // A mais recente primeiro
    expect(h.map((l) => l.quando)).toEqual([...h.map((l) => l.quando)].sort().reverse());
  });

  it("só a empresa de quem chama, e o período corta pelo instante da ação", async () => {
    await prisma.contaReceber.create({ data: { empresaId: "e2", clienteId: "c2", numero: "CR-9", descricao: "Da outra empresa", valor: 1 } });
    como("e2");
    expect((await chamar("contas-pagar", "POST", { descricao: "Só da outra", valorTotal: 9 })).status).toBe(201);
    const h1 = await tudo();
    expect(h1.some((l) => /outra/.test(l.acao))).toBe(false);
    const h2 = await historicoDaEmpresa("e2", {});
    expect(h2.map((l) => l.acao).sort()).toEqual(["Adicionou a despesa “Só da outra”", "Adicionou a receita “Da outra empresa”"]);
    expect(h2.find((l) => l.fonte === "despesa-criada")!.usuario).toBe("Beto");

    const futuro = new Date(Date.now() + 86_400_000);
    expect(await historicoDaEmpresa("e1", { gte: futuro })).toEqual([]);
    expect((await historicoDaEmpresa("e1", { lt: futuro })).length).toBe(h1.length);
  });
});
