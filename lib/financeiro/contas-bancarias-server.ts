/**
 * Contas bancárias no servidor: o saldo de cada conta, a situação do boleto (a integração ligada à conta), a conta
 * padrão e o movimento que trava a exclusão. Tudo da empresa de quem chama.
 *
 * Saldo de hoje: a regra única de lib/financeiro/movimentos (saldo inicial na data informada mais o que entrou e saiu
 * da conta desde então), pela mesma busca do Realizado do fluxo (lib/financeiro/movimentos-server).
 */
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import type { TomStatus } from "@/components/ui/status-pill";
import { saldosDaEmpresa, type Db } from "@/lib/financeiro/movimentos-server";

export interface SituacaoBoletoConta { tom: TomStatus; texto: string; codigo: "LIGADA" | "VENCENDO" | "VENCIDO" | "ERRO" | "DESLIGADA"; causa?: string }

/**
 * A situação do boleto de uma conta pela integração ligada a ela (null = a conta não emite boleto). Ordem: desligada,
 * certificado vencido, com erro (a última conversa com o banco falhou, com a causa), certificado vencendo, ligada.
 */
export function situacaoBoletoDaIntegracao(
  integ: { ativo: boolean; certificado: string | null; ultimoErro?: string | null } | null, agora: Date = new Date(),
): SituacaoBoletoConta | null {
  if (!integ) return null;
  if (!integ.ativo) return { codigo: "DESLIGADA", tom: "previsto", texto: "Desligada" };
  let cert: ReturnType<typeof situacaoDoCertificadoPem> = null;
  try { cert = situacaoDoCertificadoPem(descriptografar(integ.certificado), agora); } catch { cert = null; }
  if (cert?.vencido) return { codigo: "VENCIDO", tom: "atrasado", texto: "Certificado vencido" };
  if (integ.ultimoErro) return { codigo: "ERRO", tom: "atrasado", texto: "Com erro", causa: integ.ultimoErro };
  if (cert?.vencendo) return { codigo: "VENCENDO", tom: "atencao", texto: cert.dias === 0 ? "Certificado vence hoje" : `Certificado vence em ${cert.dias} ${cert.dias === 1 ? "dia" : "dias"}` };
  return { codigo: "LIGADA", tom: "ok", texto: "Ligada" };
}

export interface DadosDaConta {
  /** Saldo de hoje (lib/financeiro/movimentos) */
  saldo: number;
  /** Cobranças, recebimentos, despesas e pagamentos que usam a conta: com movimento, a conta não é excluída (inativa) */
  movimentos: number;
  boleto: SituacaoBoletoConta | null;
}

/** Saldo, movimento e situação do boleto de cada conta (as linhas da lista e a gaveta) */
export async function dadosDasContas(empresaId: string, contas: { id: string }[], saldosProntos?: Awaited<ReturnType<typeof saldosDaEmpresa>>): Promise<Map<string, DadosDaConta>> {
  const ids = contas.map((c) => c.id);
  if (!ids.length) return new Map();
  const [saldos, cobrancas, recebimentos, despesas, pagamentos, integracoes, bancarias] = await Promise.all([
    saldosProntos ?? saldosDaEmpresa(empresaId),
    prisma.contaReceber.groupBy({ by: ["contaBancariaId"], where: { empresaId, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.contaReceberRecebimento.groupBy({ by: ["contaBancariaId"], where: { empresaId, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.contaPagar.groupBy({ by: ["contaBancariaId"], where: { empresaId, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.pagamentoContaPagar.groupBy({ by: ["contaBancariaId"], where: { contaPagar: { empresaId }, contaBancariaId: { in: ids } }, _count: { _all: true } }),
    prisma.integracaoInter.findMany({ where: { empresaId, contaBancariaId: { in: ids } }, select: { contaBancariaId: true, ativo: true, certificado: true, ultimoErro: true } }),
    // O Itaú com esta conta de recebimento: a coluna Boleto também mostra a situação dele
    prisma.integracaoBancaria.findMany({ where: { empresaId, contaBancariaId: { in: ids } }, select: { contaBancariaId: true, ativo: true, certificado: true, ultimoErro: true } }),
  ]);
  const contar = (gs: { contaBancariaId: string | null; _count: { _all: number } }[]) => new Map(gs.map((g) => [g.contaBancariaId!, g._count._all]));
  const usos = [contar(cobrancas), contar(recebimentos), contar(despesas), contar(pagamentos)];
  const integ = new Map(integracoes.map((i) => [i.contaBancariaId!, i]));
  // O Inter da conta continua valendo como antes; o Itaú entra onde não há Inter, ou onde o Inter está desligado e o Itaú ligado
  for (const b of bancarias) {
    const atual = integ.get(b.contaBancariaId!);
    if (!atual || (!atual.ativo && b.ativo)) integ.set(b.contaBancariaId!, b);
  }
  return new Map(contas.map((c) => [c.id, {
    saldo: saldos.porConta.get(c.id) ?? 0,
    movimentos: usos.reduce((s, m) => s + (m.get(c.id) ?? 0), 0),
    boleto: situacaoBoletoDaIntegracao(integ.get(c.id) ?? null),
  }]));
}

/** A conta que vem marcada nas cobranças e nas despesas novas (ativa); null = nenhuma escolhida */
export { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";

/** Onde a conta já foi usada, com a contagem de cada lugar (vazio = nunca foi usada: pode sair de vez) */
export async function usosDaConta(empresaId: string, id: string, db: Db = prisma): Promise<string[]> {
  const [cobrancas, recebimentos, despesas, pagamentos, transferencias, cartoes, extratos, contratos, recReceber, recPagar, despesasCampo, orcamentos, compras] = await Promise.all([
    db.contaReceber.count({ where: { empresaId, contaBancariaId: id } }),
    db.contaReceberRecebimento.count({ where: { empresaId, contaBancariaId: id } }),
    db.contaPagar.count({ where: { empresaId, contaBancariaId: id } }),
    db.pagamentoContaPagar.count({ where: { contaPagar: { empresaId }, contaBancariaId: id } }),
    // Também a excluída: ela fica no histórico, presa à conta
    db.transferenciaConta.count({ where: { empresaId, OR: [{ contaOrigemId: id }, { contaDestinoId: id }] } }),
    // Cartão de crédito (Parte 6): a conta de onde a fatura é paga
    db.contaBancaria.count({ where: { empresaId, contaPagamentoId: id } }),
    // Conciliação bancária (Parte 7): as importações de extrato nela (uma por arquivo importado)
    db.extratoImportacao.count({ where: { empresaId, contaBancariaId: id } }),
    // Caçada FI4-5: contrato, recorrência e despesa de campo guardam a conta (no banco, excluir a deixa em branco neles)
    db.contrato.count({ where: { empresaId, contaBancariaId: id } }),
    db.contaReceberRecorrencia.count({ where: { empresaId, contaBancariaId: id } }),
    db.contaPagarRecorrencia.count({ where: { empresaId, contaBancariaId: id } }),
    db.despesaCampo.count({ where: { empresaId, contaBancariaId: id } }),
    // A venda e a compra guardam a conta até faturar e receber
    db.orcamento.count({ where: { empresaId, contaBancariaId: id } }),
    db.pedidoCompraInterno.count({ where: { empresaId, contaBancariaId: id } }),
  ]);
  const recorrencias = recReceber + recPagar;
  return [
    cobrancas && `${cobrancas} ${cobrancas === 1 ? "cobrança usa" : "cobranças usam"} esta conta`,
    recebimentos && `${recebimentos} ${recebimentos === 1 ? "recebimento caiu" : "recebimentos caíram"} nela`,
    despesas && `${despesas} ${despesas === 1 ? "despesa sai" : "despesas saem"} dela`,
    pagamentos && `${pagamentos} ${pagamentos === 1 ? "pagamento saiu" : "pagamentos saíram"} dela`,
    transferencias && `${transferencias} ${transferencias === 1 ? "transferência passa" : "transferências passam"} por ela`,
    cartoes && `${cartoes} ${cartoes === 1 ? "cartão tem a fatura paga" : "cartões têm a fatura paga"} por ela`,
    extratos && `${extratos} ${extratos === 1 ? "arquivo de extrato foi importado" : "arquivos de extrato foram importados"} nela`,
    contratos && `${contratos} ${contratos === 1 ? "contrato recebe" : "contratos recebem"} nela`,
    recorrencias && `${recorrencias} ${recorrencias === 1 ? "recorrência usa" : "recorrências usam"} esta conta`,
    despesasCampo && `${despesasCampo} ${despesasCampo === 1 ? "despesa de campo foi paga" : "despesas de campo foram pagas"} por ela`,
    orcamentos && `${orcamentos} ${orcamentos === 1 ? "orçamento recebe" : "orçamentos recebem"} nela`,
    compras && `${compras} ${compras === 1 ? "compra será paga" : "compras serão pagas"} por ela`,
  ].filter((x): x is string => !!x);
}

/** O boleto ligado a esta conta (Inter ou Itaú) impede excluir: o dinheiro cairia numa conta que não existe */
export async function bloqueioBoletoDaConta(empresaId: string, id: string, db: Db = prisma): Promise<string | null> {
  if (await db.integracaoInter.count({ where: { empresaId, contaBancariaId: id } })) return "Excluir bloqueado: o boleto cai nesta conta. Desligue “Emite boleto” antes.";
  // O Itaú ligado com esta conta de recebimento (a conta do Inter segue a regra de cima, sem mudar)
  if (await db.integracaoBancaria.count({ where: { empresaId, contaBancariaId: id, ativo: true } })) {
    return "Excluir bloqueado: o boleto do Itaú cai nesta conta. Desligue o Itaú ou troque a conta de recebimento em Integrações bancárias antes.";
  }
  return null;
}

/** O motivo que impede apagar a conta de vez (null = pode): movimento ou boleto ligado */
export async function motivoNaoExcluirConta(empresaId: string, id: string, db: Db = prisma): Promise<string | null> {
  const partes = await usosDaConta(empresaId, id, db);
  if (partes.length) {
    const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : partes[0];
    return `Excluir bloqueado: ${lista}. Inative para tirá-la dos lançamentos novos.`;
  }
  return bloqueioBoletoDaConta(empresaId, id, db);
}
