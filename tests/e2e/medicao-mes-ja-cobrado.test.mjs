// QA-32 (docs/varredura/qa.md): "Gerar medições do mês" não pode cobrar de novo a mensalidade de um contrato
// cuja conta daquela competência já existe sem medição (recebida direto da previsão ou lançada à mão).
// Marcado como `todo` enquanto o defeito está aberto: roda, mostra o resultado, mas não derruba a suíte.
// Quando a correção entrar, tire o `todo`.
//
// Grava no banco local de demonstração e desfaz no fim: uma conta RECEBIDA numa competência distante
// (03/2029) e as medições que a rota criar nesse mês.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { abrir, motivoParaPular, prisma, BASE, ADMIN_DEMO } from "./ambiente.mjs";

const MES = 3, ANO = 2029;
let pular = null;
before(async () => { pular = await motivoParaPular(); });

test("QA-32: mês do contrato já recebido sem medição não entra na medição gerada", { todo: "QA-32 aberto (Financeiro)" }, async (t) => {
  if (pular) return t.skip(pular);
  const db = await prisma();
  const inicio = new Date();
  let contaId = null;
  try {
    const usuario = await db.usuario.findFirst({ where: { email: ADMIN_DEMO }, select: { empresaId: true } });
    const ct = await db.contrato.findFirst({
      where: { empresaId: usuario.empresaId, status: "ATIVO", periodicidade: "MENSAL", faturamentoAutomatico: false, valorMensal: { gt: 0 }, dataFim: null },
      select: { id: true, numero: true, clienteId: true, valorMensal: true },
    });
    if (!ct) return t.skip("a demonstração não tem contrato mensal ativo sem fim de vigência");
    const ja = await db.medicao.count({ where: { empresaId: usuario.empresaId, mes: MES, ano: ANO } });
    if (ja) return t.skip(`já existem medições de ${MES}/${ANO} neste banco`);

    // O cliente pagou a mensalidade de 03/2029 direto na previsão: a conta existe, RECEBIDA, sem medição
    const conta = await db.contaReceber.create({ data: {
      empresaId: usuario.empresaId, clienteId: ct.clienteId, contratoId: ct.id, refAno: ANO, refMes: MES,
      numero: `E2E-QA32-${Date.now()}`, descricao: `Contrato ${ct.numero} — Ref. ${String(MES).padStart(2, "0")}/${ANO} (E2E)`,
      valor: ct.valorMensal, valorRecebido: ct.valorMensal, status: "RECEBIDO", dataVencimento: new Date(Date.UTC(ANO, MES - 1, 5, 15)),
    }, select: { id: true } });
    contaId = conta.id;

    const { page, fechar } = await abrir({ email: ADMIN_DEMO });
    try {
      const r = await page.request.post(BASE + "/api/medicoes/gerar-mes", { data: { mes: MES, ano: ANO } });
      assert.ok(r.ok(), `gerar-mes respondeu ${r.status()}`);
    } finally { await fechar(); }

    const itens = await db.medicaoItem.findMany({
      where: { medicao: { empresaId: usuario.empresaId, mes: MES, ano: ANO, clienteId: ct.clienteId } },
      select: { descricao: true, medicao: { select: { numero: true } } },
    });
    const cobrado = itens.filter((i) => i.descricao.startsWith(`Contrato ${ct.numero} `));
    assert.deepEqual(cobrado.map((i) => i.medicao.numero), [], `o ${ct.numero} de ${MES}/${ANO} já recebido entrou de novo na medição`);
  } finally {
    // Desfaz: as medições deste mês criadas pelo teste e a conta de apoio
    const criadas = await db.medicao.findMany({ where: { mes: MES, ano: ANO, criadoEm: { gte: inicio } }, select: { id: true } });
    const ids = criadas.map((m) => m.id);
    if (ids.length) {
      // A conta que a própria rota criou some; a previsão que já existia só perde o vínculo
      await db.contaReceber.deleteMany({ where: { medicaoId: { in: ids }, criadoEm: { gte: inicio }, id: { not: contaId ?? "" } } });
      await db.contaReceber.updateMany({ where: { medicaoId: { in: ids } }, data: { medicaoId: null } });
      await db.medicao.deleteMany({ where: { id: { in: ids } } });
    }
    if (contaId) await db.contaReceber.delete({ where: { id: contaId } }).catch(() => {});
    await db.$disconnect();
  }
});
