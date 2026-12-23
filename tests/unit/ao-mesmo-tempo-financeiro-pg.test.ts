/**
 * Ao mesmo tempo, Financeiro (PostgreSQL real e rotas reais): 2, 5 e 20 pedidos juntos em cada ação que mexe em
 * dinheiro. O resultado é um só, e quem chega depois recebe uma frase, nunca erro interno.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/ao-mesmo-tempo-financeiro-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";
import { chamar, juntos, JUNTOS, prepararBanco, soUmValeu } from "./helpers/ao-mesmo-tempo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_amt_fin_${process.pid}`;
vi.setConfig({ testTimeout: 90_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}), enviarBoleto: vi.fn(async () => {}) }));

describe.skipIf(!URL_PG)("Ao mesmo tempo: Financeiro (PostgreSQL real)", () => {
  let prisma: any;
  let n = 0;
  const HOJE = chaveHojeBR();
  const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
  const receber = (valor = 1000, extra: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
    empresaId: "e1", clienteId: "c1", numero: `TR-${++n}`, descricao: "Manutenção", valor, status: "A_RECEBER", dataVencimento: dia(HOJE), contaBancariaId: "cb1", ...extra,
  } });
  const pagar = (valorTotal = 1000) => prisma.contaPagar.create({ data: {
    empresaId: "e1", numero: `TP-${++n}`, fornecedorId: "f1", fornecedor: "Peças Sul", descricao: "Compressor", valorTotal, valorPago: 0, saldoRestante: valorTotal, status: "PENDENTE", dataVencimento: dia(HOJE), contaBancariaId: "cb1",
  } });
  const linha = (valor: number) => prisma.extratoItem.create({ data: { empresaId: "e1", contaBancariaId: "cb1", data: dia(HOJE), valor, descricao: "PIX", idBanco: `k${++n}`, importacaoId: "imp", situacao: "PENDENTE" } });

  beforeAll(async () => {
    prisma = await prepararBanco(URL_PG!, SCHEMA, ["2027-05-21_conciliacao_bancaria.sql"]);
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x", role: "ADMIN" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Mercado", cpfCnpj: "1" } });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Peças Sul" } });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "catR", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" }, { id: "catD", empresaId: "e1", nome: "Material", tipo: "DESPESA" }] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cb1", empresaId: "e1", nome: "Banco", tipo: "CORRENTE", padrao: true, saldoInicial: 0, saldoInicialEm: dia("2020-01-01") },
      { id: "cb2", empresaId: "e1", nome: "Caixa", tipo: "CAIXINHA", saldoInicial: 0, saldoInicialEm: dia("2020-01-01") },
    ] });
    await prisma.extratoImportacao.create({ data: { id: "imp", empresaId: "e1", contaBancariaId: "cb1", arquivoNome: "extrato.ofx" } });
    sessao.atual = { user: { id: "u1", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(async () => { await prisma.transferenciaConta.updateMany({ data: { excluidaEm: new Date() } }); });

  describe.each(JUNTOS)("%i pedidos juntos", (N) => {
    it("informar recebimento do total: uma baixa", async () => {
      const c = await receber();
      soUmValeu(await juntos(N, () => chamar("contas-receber/[id]/recebimentos", "POST", { id: c.id }, { data: HOJE, contaBancariaId: "cb1" })));
      expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: c.id } })).toBe(1);
    });
    it("informar recebimento de uma parte: uma baixa, e o resto continua em aberto", async () => {
      const c = await receber(10_000);
      soUmValeu(await juntos(N, () => chamar("contas-receber/[id]/recebimentos", "POST", { id: c.id }, { valor: 300, data: HOJE, contaBancariaId: "cb1" })));
      expect(Number((await prisma.contaReceber.findUnique({ where: { id: c.id } })).valorRecebido)).toBe(300);
    });
    it("informar pagamento do total: uma baixa", async () => {
      const c = await pagar();
      soUmValeu(await juntos(N, () => chamar("contas-pagar/[id]/pagamentos", "POST", { id: c.id }, { valor: 1000, dataPagamento: HOJE, contaBancariaId: "cb1" })));
      expect(await prisma.pagamentoContaPagar.count({ where: { contaPagarId: c.id } })).toBe(1);
    });
    it("informar pagamento de uma parte: uma baixa", async () => {
      const c = await pagar(10_000);
      soUmValeu(await juntos(N, () => chamar("contas-pagar/[id]/pagamentos", "POST", { id: c.id }, { valor: 300, dataPagamento: HOJE, contaBancariaId: "cb1" })));
      expect(Number((await prisma.contaPagar.findUnique({ where: { id: c.id } })).valorPago)).toBe(300);
    });
    it("estornar recebimento e pagamento: um estorno", async () => {
      const c = await receber(); const p = await pagar();
      const r = await chamar("contas-receber/[id]/recebimentos", "POST", { id: c.id }, { data: HOJE, contaBancariaId: "cb1" });
      await chamar("contas-pagar/[id]/pagamentos", "POST", { id: p.id }, { valor: 1000, dataPagamento: HOJE, contaBancariaId: "cb1" });
      const pg = await prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: p.id } });
      soUmValeu(await juntos(N, () => chamar("contas-receber/[id]/recebimentos/estornar", "POST", { id: c.id }, { recebimentoId: r.json.recebimentoId, motivo: "Lançado errado" })));
      soUmValeu(await juntos(N, () => chamar("contas-pagar/[id]/pagamentos/estornar", "POST", { id: p.id }, { pagamentoId: pg.id, motivo: "Lançado errado" })));
      expect(Number((await prisma.contaPagar.findUnique({ where: { id: p.id } })).saldoRestante)).toBe(1000);
    });
    it("transferência entre contas: uma só", async () => {
      soUmValeu(await juntos(N, () => chamar("financeiro/transferencias", "POST", {}, { contaOrigemId: "cb1", contaDestinoId: "cb2", descricao: "Troco", data: HOJE, valor: 500 })));
      expect(await prisma.transferenciaConta.count({ where: { excluidaEm: null } })).toBe(1);
    });
    it("renegociar: uma conta nova", async () => {
      const [a, b] = [await receber(600), await receber(400)];
      soUmValeu(await juntos(N, () => chamar("contas-receber/renegociar", "POST", {}, { contaIds: [a.id, b.id], parcelas: [{ vencimento: "2027-12-10", valor: 1000 }] })));
      expect((await prisma.contaReceber.findUnique({ where: { id: a.id } })).status).toBe("RENEGOCIADO");
    });
    it("parcelar: um parcelamento", async () => {
      const a = await receber(1000);
      soUmValeu(await juntos(N, () => chamar("contas-receber/[id]/parcelar", "POST", { id: a.id }, { parcelas: [{ vencimento: "2027-11-10", valor: 500 }, { vencimento: "2027-12-10", valor: 500 }] })));
      expect(await prisma.contaReceber.count({ where: { lancamentoId: a.id } })).toBe(2);
    });
    it("marcar como perda: uma vez", async () => {
      const a = await receber(1000);
      soUmValeu(await juntos(N, () => chamar("contas-receber/[id]/perda", "POST", { id: a.id }, {})));
    });
    it("conciliar a mesma linha: uma ligação e uma baixa", async () => {
      const a = await receber(700); const l = await linha(700);
      soUmValeu(await juntos(N, () => chamar("financeiro/conciliacao/[itemId]/conciliar", "POST", { itemId: l.id }, { chave: `cr:${a.id}` })));
      expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: a.id } })).toBe(1);
    });
    it("duas linhas do banco para a mesma conta: uma ganha a conta, a outra recebe a frase", async () => {
      const a = await receber(700);
      const ls: any[] = []; for (let i = 0; i < N; i++) ls.push(await linha(700));
      const rs = await juntos(N, (i) => chamar("financeiro/conciliacao/[itemId]/conciliar", "POST", { itemId: ls[i].id }, { chave: `cr:${a.id}` }));
      expect(rs.filter((r) => r.status >= 500).map((r) => r.json)).toEqual([]);
      expect(rs.filter((r) => r.status < 300)).toHaveLength(1);
      expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: a.id } })).toBe(1);
    });
    it("conciliar em lote os mesmos pares: cada par uma vez", async () => {
      const pares: { itemId: string; chave: string }[] = [];
      for (let i = 0; i < 3; i++) pares.push({ itemId: (await linha(100 + i)).id, chave: `cr:${(await receber(100 + i)).id}` });
      const rs = await juntos(N, () => chamar("financeiro/conciliacao/lote", "POST", {}, { pares }));
      expect(rs.filter((r) => r.status !== 200).map((r) => r.json)).toEqual([]);
      expect(await prisma.conciliacao.count({ where: { extratoItemId: { in: pares.map((p) => p.itemId) }, desfeitaEm: null } })).toBe(3);
      expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: { in: pares.map((p) => p.chave.slice(3)) } } })).toBe(3);
    });
    it("novo lançamento pela linha do banco: uma conta", async () => {
      const l = await linha(-80); const antes = await prisma.contaPagar.count();
      soUmValeu(await juntos(N, () => chamar("financeiro/conciliacao/[itemId]/novo-lancamento", "POST", { itemId: l.id }, { descricao: "Combustível", categoriaId: "catD" })));
      expect(await prisma.contaPagar.count()).toBe(antes + 1);
    });
    it("transferência pela linha do banco: uma só", async () => {
      const l = await linha(-90);
      soUmValeu(await juntos(N, () => chamar("financeiro/conciliacao/[itemId]/transferencia", "POST", { itemId: l.id }, { outraContaId: "cb2", descricao: "Caixa" })));
      expect(await prisma.transferenciaConta.count({ where: { excluidaEm: null } })).toBe(1);
    });
    it("quitar em lote no extrato: uma baixa em cada conta", async () => {
      const a = await receber(700), p = await pagar(200);
      const rs = await juntos(N, () => chamar("financeiro/extrato/lote", "POST", {}, { acao: "quitar", linhas: [`ar-${a.id}`, `ap-${p.id}`], data: HOJE, contaBancariaId: "cb1" }));
      expect(rs.filter((r) => r.status >= 500).map((r) => r.json)).toEqual([]);
      expect(await prisma.contaReceberRecebimento.count({ where: { contaReceberId: a.id } })).toBe(1);
      expect(await prisma.pagamentoContaPagar.count({ where: { contaPagarId: p.id } })).toBe(1);
    });
    it("tornar recorrente: uma regra", async () => {
      const p = await pagar(200);
      soUmValeu(await juntos(N, () => chamar("contas-pagar/[id]/tornar-recorrente", "POST", { id: p.id }, { ocorrencias: 3 })));
    });
  });

  it("quem chega depois vê quem registrou e a hora, e pode registrar outro igual de propósito", async () => {
    const c = await receber(10_000), p = await pagar(10_000);
    const casos: [string, Record<string, string>, Record<string, unknown>, RegExp][] = [
      ["contas-receber/[id]/recebimentos", { id: c.id }, { valor: 300, data: HOJE, contaBancariaId: "cb1" }, /^Recebimento de R\$\s300,00 já registrado por Ana Souza às \d\d:\d\d\.$/],
      ["contas-pagar/[id]/pagamentos", { id: p.id }, { valor: 300, dataPagamento: HOJE, contaBancariaId: "cb1" }, /^Pagamento de R\$\s300,00 já registrado por Ana Souza às \d\d:\d\d\.$/],
      ["financeiro/transferencias", {}, { contaOrigemId: "cb1", contaDestinoId: "cb2", descricao: "Troco", data: HOJE, valor: 500 }, /^Transferência de R\$\s500,00 já registrada por Ana Souza às \d\d:\d\d\.$/],
    ];
    for (const [rota, params, corpo, frase] of casos) {
      expect((await chamar(rota, "POST", params, corpo)).status, rota).toBe(201);
      const repetida = await chamar(rota, "POST", params, corpo);
      expect(repetida, rota).toMatchObject({ status: 409, json: { repetida: true, erro: expect.stringMatching(frase) } });
      expect((await chamar(rota, "POST", params, { ...corpo, confirmarRepetida: true })).status, rota).toBe(201);
    }
    // Valor diferente não é repetição: entra sem pergunta
    expect((await chamar("contas-receber/[id]/recebimentos", "POST", { id: c.id }, { valor: 301, data: HOJE, contaBancariaId: "cb1" })).status).toBe(201);
    expect(Number((await prisma.contaReceber.findUnique({ where: { id: c.id } })).valorRecebido)).toBe(901);
  });
});
