/**
 * Guarda da conciliação bancária (como no Conta Azul): o que está conciliado com uma linha do extrato do banco não
 * se estorna, cancela, exclui, renegocia, marca como perda nem muda de valor, data ou conta pelo Frivo sem antes
 * desfazer a conciliação. Sem esta guarda, a linha do banco ficaria "conciliada" com uma baixa que já não vale e o
 * saldo do banco e o do Frivo divergiriam sem aviso.
 *
 * Todo caminho que invalida uma baixa chama esta guarda DENTRO da sua transação (a linha do banco fica travada com
 * FOR UPDATE quando a ligação é desfeita aqui). O teste tests/unit/conciliacao-guarda-cobertura.test.ts confere que
 * os arquivos que gravam estorno, cancelamento ou exclusão passam por ela (ou dizem por que não precisam).
 *
 * "Desfazer conciliação e estornar": quem chama com `desfazer: true` desfaz, na mesma transação, a conciliação das
 * linhas do banco ligadas (a linha inteira volta para as pendentes, como o "Desfazer conciliação" da tela) e segue.
 */
import type { Prisma } from "@prisma/client";
import type { prisma } from "@/lib/prisma";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { retirarTarifas } from "@/lib/financeiro/conciliacao-tarifa-server";
import { formatarData, formatarMoeda } from "@/lib/utils";

type Tx = Prisma.TransactionClient | typeof prisma;

/** O que a operação vai invalidar: baixas, contas (com as baixas e as parcelas delas) e transferências */
export interface AlvoConciliacao {
  recebimentos?: string[];
  pagamentos?: string[];
  contasReceber?: string[];
  contasPagar?: string[];
  transferencias?: string[];
}

/** A linha do banco ligada, como a tela mostra no aviso */
export interface LinhaConciliada { itemId: string; dia: string; valor: number; descricao: string; conta: string; contaId: string }

/** O que a operação faz, para a mensagem ("Para estornar, …") */
export type AcaoBloqueada = "estornar" | "cancelar" | "excluir" | "marcar como perda" | "renegociar" | "alterar" | "desfazer";

export const CODIGO_CONCILIADO = "CONCILIADO";

/** O motivo da conta que o lote deixa de fora por estar conciliada */
export const MSG_LOTE_CONCILIADA = "Conciliada com o extrato do banco: desfaça a conciliação antes.";
/** As ações em lote que a conta conciliada não aceita: ela sai do lote como ignorada, com o motivo (o lote não cai) */
export const ACOES_LOTE_TRAVADAS = new Set(["emAberto", "vencimento", "valor", "conta", "cancelar", "excluir"]);

const vazio = (a: AlvoConciliacao) =>
  !a.recebimentos?.length && !a.pagamentos?.length && !a.contasReceber?.length && !a.contasPagar?.length && !a.transferencias?.length;

/**
 * As ligações que valem para o alvo: não desfeitas e com a baixa ainda não estornada. A conta conta pelas suas
 * baixas e pelas das suas parcelas (o lançamento parcelado).
 */
function filtro(empresaId: string, a: AlvoConciliacao): Prisma.ConciliacaoWhereInput {
  const ou: Prisma.ConciliacaoWhereInput[] = [];
  if (a.recebimentos?.length) ou.push({ recebimentoId: { in: a.recebimentos }, recebimento: { estornadoEm: null } });
  if (a.pagamentos?.length) ou.push({ pagamentoId: { in: a.pagamentos }, pagamento: { estornadoEm: null } });
  if (a.contasReceber?.length) {
    ou.push({ recebimento: { estornadoEm: null, contaReceber: { OR: [{ id: { in: a.contasReceber } }, { lancamentoId: { in: a.contasReceber } }] } } });
  }
  if (a.contasPagar?.length) ou.push({ pagamento: { estornadoEm: null, contaPagarId: { in: a.contasPagar } } });
  if (a.transferencias?.length) ou.push({ transferenciaId: { in: a.transferencias } });
  return { empresaId, desfeitaEm: null, OR: ou };
}

/** As ligações que valem, com a linha do banco */
export async function ligacoesDoAlvo(tx: Tx, empresaId: string, a: AlvoConciliacao) {
  if (vazio(a)) return [];
  return tx.conciliacao.findMany({
    where: filtro(empresaId, a),
    select: {
      id: true, recebimentoId: true, pagamentoId: true, transferenciaId: true,
      recebimento: { select: { contaReceberId: true, contaReceber: { select: { lancamentoId: true } } } },
      pagamento: { select: { contaPagarId: true } },
      extratoItem: { select: { id: true, data: true, valor: true, descricao: true, contaBancariaId: true, contaBancaria: { select: { nome: true } } } },
    },
    orderBy: { criadoEm: "asc" },
  });
}

/** As contas (a receber ou a pagar) do conjunto que têm baixa conciliada: para os lotes marcarem conta a conta */
export async function contasConciliadas(tx: Tx, empresaId: string, lado: "receber" | "pagar", ids: string[]): Promise<Set<string>> {
  const ligs = await ligacoesDoAlvo(tx, empresaId, lado === "receber" ? { contasReceber: ids } : { contasPagar: ids });
  const r = new Set<string>();
  for (const l of ligs) {
    if (lado === "pagar" && l.pagamento) r.add(l.pagamento.contaPagarId);
    if (lado === "receber" && l.recebimento) {
      r.add(l.recebimento.contaReceberId);
      if (l.recebimento.contaReceber.lancamentoId) r.add(l.recebimento.contaReceber.lancamentoId);
    }
  }
  return new Set([...r].filter((id) => ids.includes(id)));
}

/** As baixas (recebimentos, pagamentos) e transferências do conjunto que estão conciliadas */
export async function baixasConciliadas(tx: Tx, empresaId: string, a: Pick<AlvoConciliacao, "recebimentos" | "pagamentos" | "transferencias">): Promise<Set<string>> {
  const ligs = await ligacoesDoAlvo(tx, empresaId, a);
  return new Set(ligs.flatMap((l) => [l.recebimentoId, l.pagamentoId, l.transferenciaId].filter((x): x is string => !!x)));
}

/** A baixa conciliada de UMA conta (null = nenhuma): com ela, o Editar da conta abre só com a descrição e os anexos */
export async function baixaConciliadaDaConta(tx: Tx, empresaId: string, lado: "receber" | "pagar", contaId: string): Promise<string | null> {
  if (lado === "pagar") return (await ligacoesDoAlvo(tx, empresaId, { contasPagar: [contaId] }))[0]?.pagamentoId ?? null;
  return (await ligacoesDoAlvo(tx, empresaId, { contasReceber: [contaId] })).find((l) => l.recebimento?.contaReceberId === contaId)?.recebimentoId ?? null;
}

/** A linha do banco de uma ligação, como o aviso mostra */
export const linhaDoAviso = (l: Awaited<ReturnType<typeof ligacoesDoAlvo>>[number]): LinhaConciliada => ({
  itemId: l.extratoItem.id,
  dia: l.extratoItem.data.toISOString().slice(0, 10),
  valor: Math.round(Number(l.extratoItem.valor) * 100) / 100,
  descricao: l.extratoItem.descricao,
  conta: l.extratoItem.contaBancaria.nome,
  contaId: l.extratoItem.contaBancariaId,
});

/** A mensagem do bloqueio: o que está conciliado, com qual linha do banco, e o que fazer */
export function mensagemConciliado(acao: AcaoBloqueada, linhas: LinhaConciliada[], oferecerDesfazer: boolean): string {
  const l = linhas[0];
  const onde = l ? ` (${l.conta}, ${formatarData(new Date(`${l.dia}T12:00:00Z`))}, ${formatarMoeda(Math.abs(l.valor))}${linhas.length > 1 ? ` e mais ${linhas.length - 1}` : ""})` : "";
  const saida = oferecerDesfazer ? `desfaça a conciliação antes ou use “Desfazer conciliação e ${acao}”.` : "desfaça a conciliação antes, na Conciliação bancária.";
  return `Conciliado com o extrato do banco${onde}. Para ${acao}, ${saida}`;
}

/**
 * Recusa (409, `codigo: "CONCILIADO"`) quando o alvo tem conciliação que vale. Com `desfazer`, desfaz a conciliação
 * das linhas do banco ligadas (todas as ligações delas; a linha volta para PENDENTE) e deixa seguir. Devolve as
 * linhas do banco cuja conciliação foi desfeita.
 */
export async function exigirSemConciliacao(
  tx: Tx,
  p: { empresaId: string; usuarioId?: string | null; alvo: AlvoConciliacao; acao: AcaoBloqueada; desfazer?: boolean; oferecerDesfazer?: boolean },
  agora = new Date(),
): Promise<LinhaConciliada[]> {
  const ligs = await ligacoesDoAlvo(tx, p.empresaId, p.alvo);
  if (!ligs.length) return [];
  const linhas = [...new Map(ligs.map((l) => [l.extratoItem.id, linhaDoAviso(l)])).values()];
  if (!p.desfazer) {
    throw new ErroConta(409, mensagemConciliado(p.acao, linhas, !!p.oferecerDesfazer), { codigo: CODIGO_CONCILIADO, linhasBanco: linhas, podeDesfazer: !!p.oferecerDesfazer });
  }
  for (const l of linhas) await desfazerLinha(tx, p.empresaId, l.itemId, p.usuarioId ?? null, agora);
  return linhas;
}

/** Desfaz a conciliação de uma linha do banco inteira (trava a linha): as ligações ficam guardadas como desfeitas, e a tarifa que ela lançou sai */
export async function desfazerLinha(tx: Tx, empresaId: string, itemId: string, usuarioId: string | null, agora = new Date()) {
  await tx.$queryRaw`SELECT id FROM extrato_itens WHERE id = ${itemId} AND empresa_id = ${empresaId} FOR UPDATE`;
  await retirarTarifas(tx, empresaId, itemId, usuarioId);
  const r = await tx.conciliacao.updateMany({ where: { extratoItemId: itemId, empresaId, desfeitaEm: null }, data: { desfeitaEm: agora, desfeitaPorId: usuarioId } });
  await tx.extratoItem.updateMany({ where: { id: itemId, empresaId, situacao: "CONCILIADO" }, data: { situacao: "PENDENTE" } });
  return r.count;
}
