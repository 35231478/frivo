/** A prova das tarefas pelo chat: o que o financeiro precisa além de semente.ts (contas bancárias, fornecedores, categorias, baixas) */
const dia = (k: string) => new Date(`${k}T00:00:00.000Z`);

export async function semearFinanceiro(prisma: any) {
  await prisma.contaBancaria.createMany({ data: [
    { id: "b1", empresaId: "e1", nome: "Inter PJ", banco: "Banco Inter", padrao: true, tipo: "CORRENTE" },
    { id: "b2", empresaId: "e1", nome: "Itaú movimento", banco: "Itaú", tipo: "CORRENTE" },
    { id: "bx", empresaId: "e2", nome: "Conta SIGILOSO", padrao: true, tipo: "CORRENTE" },
  ] });
  await prisma.categoriaFinanceira.createMany({ data: [
    { id: "k-comb", empresaId: "e1", nome: "Combustível", tipo: "DESPESA" },
    { id: "k-pecas", empresaId: "e1", nome: "Peças e materiais", tipo: "DESPESA" },
    { id: "k-energia", empresaId: "e1", nome: "Energia elétrica", tipo: "DESPESA" },
    { id: "k-aluguel", empresaId: "e1", nome: "Aluguel", tipo: "DESPESA" },
    { id: "k-sal", empresaId: "e1", nome: "Salários", tipo: "DESPESA" },
    { id: "k-rec", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" },
  ] });
  await prisma.fornecedor.createMany({ data: [
    { id: "f1", empresaId: "e1", nome: "Refrigeração Polar Peças", categoriaPadraoId: "k-pecas" },
    { id: "f2", empresaId: "e1", nome: "Posto Shell" },
    { id: "f3", empresaId: "e1", nome: "Enel Energia" },
    { id: "f4", empresaId: "e1", nome: "Frigelar" },
    { id: "fx", empresaId: "e2", nome: "Posto Shell SIGILOSO" },
  ] });
  for (const [id, fornecedorId, categoriaId] of [["p1", "f1", "k-pecas"], ["p2", "f3", "k-energia"], ["p4", "f4", "k-pecas"], ["p5", "f2", "k-comb"]]) {
    await prisma.contaPagar.update({ where: { id }, data: { fornecedorId, categoriaId, contaBancariaId: "b1" } });
  }
  await prisma.pagamentoContaPagar.createMany({ data: [
    { id: "pg4", contaPagarId: "p4", valor: 1000, dataPagamento: dia("2026-12-08"), formaPagamento: "PIX", contaBancariaId: "b1" },
    { id: "pg5", contaPagarId: "p5", valor: 380, dataPagamento: dia("2026-12-05"), formaPagamento: "PIX", contaBancariaId: "b1" },
  ] });
  await prisma.contaReceberRecebimento.createMany({ data: [
    { id: "rc2", empresaId: "e1", contaReceberId: "r2", valor: 800, data: dia("2026-12-06"), formaPagamento: "PIX", contaBancariaId: "b1", origem: "MANUAL" },
    { id: "rc9", empresaId: "e1", contaReceberId: "r9", valor: 450, data: dia("2026-11-06"), formaPagamento: "PIX", contaBancariaId: "b1", origem: "MANUAL" },
  ] });
}
