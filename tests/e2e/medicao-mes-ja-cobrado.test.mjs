// QA-32 (docs/varredura/qa.md): "Gerar medições do mês" não pode cobrar de novo a mensalidade de um contrato
// cuja conta daquela competência já existe sem medição. Dois casos, como no reteste da rodada 4:
//   1. a previsão foi recebida direto (conta RECEBIDA, sem medição);
//   2. a conta foi lançada à mão e ainda está a receber (A_RECEBER, sem medição).
// QA-49: medição ADICIONAL ligada ao contrato, numa competência que já tem conta, precisa ganhar a sua conta
// a receber ao ser aprovada (corrigido no #531).
// QA-50: a medição Mensal fixo de um mês do contrato já cobrado é recusada pelo servidor (409); a Adicional do
// mesmo mês continua permitida (corrigido no #531).
//
// Grava no banco local de demonstração e desfaz no fim: contas de apoio em competências distantes
// (03, 04, 05 e 06/2029) e as medições e contas que as rotas criarem nesses meses.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { abrir, motivoParaPular, prisma, BASE, ADMIN_DEMO } from "./ambiente.mjs";

const ANO = 2029;
let pular = null;
before(async () => { pular = await motivoParaPular(); });

/** Contrato mensal ativo da demonstração e a empresa do admin; null = a demonstração não tem */
async function contratoMensal(db) {
  const usuario = await db.usuario.findFirst({ where: { email: ADMIN_DEMO }, select: { empresaId: true } });
  const ct = await db.contrato.findFirst({
    where: { empresaId: usuario.empresaId, status: "ATIVO", periodicidade: "MENSAL", faturamentoAutomatico: false, valorMensal: { gt: 0 }, dataFim: null },
    select: { id: true, numero: true, clienteId: true, valorMensal: true },
  });
  return ct ? { empresaId: usuario.empresaId, ct } : null;
}

/** A conta da competência, sem medição, como se tivesse sido lançada ou recebida fora da medição */
function contaDeApoio(db, { empresaId, ct }, mes, status, rotulo) {
  return db.contaReceber.create({ data: {
    empresaId, clienteId: ct.clienteId, contratoId: ct.id, refAno: ANO, refMes: mes,
    numero: `E2E-${rotulo}-${Date.now()}`, descricao: `Contrato ${ct.numero} — Ref. ${String(mes).padStart(2, "0")}/${ANO} (E2E)`,
    valor: ct.valorMensal, valorRecebido: status === "RECEBIDO" ? ct.valorMensal : 0, status,
    dataVencimento: new Date(Date.UTC(ANO, mes - 1, 5, 15)),
  }, select: { id: true } });
}

/** Desfaz: as medições do mês criadas depois de `inicio`, as contas que as rotas criaram e a conta de apoio */
async function desfazer(db, mes, inicio, contaId) {
  const criadas = await db.medicao.findMany({ where: { mes, ano: ANO, criadoEm: { gte: inicio } }, select: { id: true } });
  const ids = criadas.map((m) => m.id);
  if (ids.length) {
    await db.contaReceber.deleteMany({ where: { medicaoId: { in: ids }, criadoEm: { gte: inicio }, id: { not: contaId ?? "" } } });
    await db.contaReceber.updateMany({ where: { medicaoId: { in: ids } }, data: { medicaoId: null } });
    await db.medicaoItem.deleteMany({ where: { medicaoId: { in: ids } } });
    await db.medicao.deleteMany({ where: { id: { in: ids } } });
  }
  if (contaId) await db.contaReceber.delete({ where: { id: contaId } }).catch(() => {});
}

for (const [mes, status, caso] of [[3, "RECEBIDO", "recebida direto da previsão"], [4, "A_RECEBER", "lançada à mão, ainda a receber"]]) {
  test(`QA-32: mês do contrato já cobrado sem medição (${caso}) não entra na medição gerada`, async (t) => {
    if (pular) return t.skip(pular);
    const db = await prisma();
    const inicio = new Date();
    let contaId = null;
    try {
      const alvo = await contratoMensal(db);
      if (!alvo) return t.skip("a demonstração não tem contrato mensal ativo sem fim de vigência");
      const { empresaId, ct } = alvo;
      if (await db.medicao.count({ where: { empresaId, mes, ano: ANO } })) return t.skip(`já existem medições de ${mes}/${ANO} neste banco`);
      contaId = (await contaDeApoio(db, alvo, mes, status, "QA32")).id;

      const { page, fechar } = await abrir({ email: ADMIN_DEMO });
      try {
        const r = await page.request.post(BASE + "/api/medicoes/gerar-mes", { data: { mes, ano: ANO } });
        assert.ok(r.ok(), `gerar-mes respondeu ${r.status()}`);
      } finally { await fechar(); }

      const itens = await db.medicaoItem.findMany({
        where: { medicao: { empresaId, mes, ano: ANO, clienteId: ct.clienteId } },
        select: { descricao: true, medicao: { select: { numero: true } } },
      });
      const cobrado = itens.filter((i) => i.descricao.startsWith(`Contrato ${ct.numero} `));
      assert.deepEqual(cobrado.map((i) => i.medicao.numero), [], `o ${ct.numero} de ${mes}/${ANO} já cobrado entrou de novo na medição`);
    } finally {
      await desfazer(db, mes, inicio, contaId);
      await db.$disconnect();
    }
  });
}

test("QA-49: medição adicional do contrato, aprovada num mês que já tem conta, ganha a sua conta a receber", async (t) => {
  if (pular) return t.skip(pular);
  const db = await prisma();
  const inicio = new Date();
  const mes = 5;
  let contaId = null;
  try {
    const alvo = await contratoMensal(db);
    if (!alvo) return t.skip("a demonstração não tem contrato mensal ativo sem fim de vigência");
    const { empresaId, ct } = alvo;
    if (await db.medicao.count({ where: { empresaId, mes, ano: ANO } })) return t.skip(`já existem medições de ${mes}/${ANO} neste banco`);
    // A mensalidade de 05/2029 já foi cobrada; o técnico fez um serviço extra no mesmo contrato
    contaId = (await contaDeApoio(db, alvo, mes, "RECEBIDO", "QA49")).id;

    const { page, fechar } = await abrir({ email: ADMIN_DEMO });
    let medicaoId;
    try {
      const r = await page.request.post(BASE + "/api/medicoes", { data: {
        clienteId: ct.clienteId, contratoId: ct.id, tipo: "ADICIONAL", mes, ano: ANO, descricao: "Serviço extra (E2E QA-49)",
        itens: [{ tipo: "SERVICO", descricao: "Troca de capacitor (E2E)", quantidade: 1, valorUnitario: 380 }],
      } });
      assert.equal(r.status(), 201, `criar medição respondeu ${r.status()}: ${(await r.text()).slice(0, 200)}`);
      medicaoId = (await r.json()).id;
      for (const acao of ["ENVIAR", "APROVAR_MANUAL"]) {
        const a = await page.request.post(`${BASE}/api/medicoes/${medicaoId}/acao`, { data: { acao, canal: "copiar" } });
        assert.ok(a.ok(), `${acao} respondeu ${a.status()}: ${(await a.text()).slice(0, 200)}`);
      }
    } finally { await fechar(); }

    const contas = await db.contaReceber.findMany({ where: { medicaoId, excluidaEm: null }, select: { numero: true, valor: true } });
    assert.equal(contas.length, 1, "a medição adicional aprovada ficou sem conta a receber: os R$ 380 não entram no caixa");
    assert.equal(Number(contas[0].valor), 380);
  } finally {
    await desfazer(db, mes, inicio, contaId);
    await db.$disconnect();
  }
});

test("QA-50: Mensal fixo de um mês do contrato já cobrado é recusado; a Adicional do mesmo mês passa", async (t) => {
  if (pular) return t.skip(pular);
  const db = await prisma();
  const inicio = new Date();
  const mes = 6;
  let contaId = null;
  try {
    const alvo = await contratoMensal(db);
    if (!alvo) return t.skip("a demonstração não tem contrato mensal ativo sem fim de vigência");
    const { empresaId, ct } = alvo;
    if (await db.medicao.count({ where: { empresaId, mes, ano: ANO } })) return t.skip(`já existem medições de ${mes}/${ANO} neste banco`);
    // A mensalidade de 06/2029 já foi recebida fora de medição
    contaId = (await contaDeApoio(db, alvo, mes, "RECEBIDO", "QA50")).id;

    const { page, fechar } = await abrir({ email: ADMIN_DEMO });
    try {
      const base = { clienteId: ct.clienteId, contratoId: ct.id, mes, ano: ANO };
      const mensal = await page.request.post(BASE + "/api/medicoes", { data: { ...base, tipo: "MENSAL_FIXO",
        itens: [{ tipo: "SERVICO", descricao: `Contrato ${ct.numero} — mensalidade (E2E)`, quantidade: 1, valorUnitario: Number(ct.valorMensal) }] } });
      assert.equal(mensal.status(), 409, `Mensal fixo do mês já cobrado respondeu ${mensal.status()}: ${(await mensal.text()).slice(0, 200)}`);
      assert.match((await mensal.json()).erro ?? "", /já foi cobrad/i, "a recusa diz que a competência já foi cobrada");
      const adicional = await page.request.post(BASE + "/api/medicoes", { data: { ...base, tipo: "ADICIONAL",
        itens: [{ tipo: "SERVICO", descricao: "Serviço extra (E2E QA-50)", quantidade: 1, valorUnitario: 120 }] } });
      assert.equal(adicional.status(), 201, `Adicional do mesmo mês respondeu ${adicional.status()}: ${(await adicional.text()).slice(0, 200)}`);
    } finally { await fechar(); }
    assert.equal(await db.medicao.count({ where: { empresaId, mes, ano: ANO, tipo: "MENSAL_FIXO" } }), 0, "nenhuma medição Mensal fixo nasceu no mês já cobrado");
  } finally {
    await desfazer(db, mes, inicio, contaId);
    await db.$disconnect();
  }
});
