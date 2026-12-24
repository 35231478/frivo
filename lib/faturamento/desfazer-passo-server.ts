import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cobrancasDaMedicao, travarMedicaoComCobrancas } from "@/lib/financeiro/parcelas-server";
import { comMesAberto, ErroMesFechado } from "@/lib/financeiro/mes-fechado-server";
import { URL_NFE_NA_FATURA } from "@/lib/nfe/fatura-da-nfe-server";
import { MSG_VOLTOU_RASCUNHO, motivoNaoDesfazer, passoADesfazer, type AcaoDesfazer } from "@/lib/faturamento/desfazer-passo";

type Db = Prisma.TransactionClient | typeof prisma;

/** O que segura o desfazer: a nota do sistema, o boleto do banco e o dinheiro que já entrou */
async function fatos(db: Db, id: string) {
  const cobrancas = { ...cobrancasDaMedicao(id), excluidaEm: null };
  const [notas, notasProduto, boletos, recebidas] = await Promise.all([
    db.notaFiscal.count({ where: { medicaoId: id, status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } } }),
    // sem-empresa: desfazerPasso e a página leem a fatura com a empresa
    db.medicaoNf.count({ where: { medicaoId: id, url: { startsWith: URL_NFE_NA_FATURA } } }),
    db.contaReceber.count({ where: { ...cobrancas, boletoStatus: "EMITIDO" } }),
    db.contaReceber.count({ where: { AND: [cobrancas, { OR: [{ valorRecebido: { gt: 0 } }, { status: { in: ["RECEBIDO", "PERDA", "RENEGOCIADO"] } }] }] } }),
  ]);
  return { notaDoSistema: notas > 0, nfeDoSistema: notasProduto > 0, boletoDoBanco: boletos > 0, comRecebimento: recebidas > 0 };
}

/** Para a tela: o passo a desfazer e por que não dá */
export async function desfazerDaFatura(m: { id: string; status: string }): Promise<{ acao: AcaoDesfazer; motivo: string | null } | null> {
  const acao = passoADesfazer(m.status);
  if (!acao) return null;
  return { acao, motivo: motivoNaoDesfazer(acao, { status: m.status, ...(acao === "VOLTAR_RASCUNHO" ? {} : await fatos(prisma, m.id)) }) };
}

/** Desfaz o passo. Devolve o motivo quando não dá (nada muda) */
export async function desfazerPasso(empresaId: string, id: string, acao: AcaoDesfazer): Promise<{ erro: string } | { status: string }> {
  return prisma.$transaction((tx) => comMesAberto(tx, empresaId, { receber: cobrancasDaMedicao(id) }, async () => {
    await travarMedicaoComCobrancas(tx, id);
    const m = await tx.medicao.findFirst({ where: { id, empresaId }, select: { status: true, avulsa: true } });
    if (!m) return { erro: "Fatura não encontrada. Atualize a página." };
    const erro = motivoNaoDesfazer(acao, { status: m.status, ...(await fatos(tx, id)) });
    if (erro) return { erro };
    if (acao === "VOLTAR_RASCUNHO") {
      await tx.medicao.update({ where: { id }, data: { status: "RASCUNHO" } });
      // A rotina do contrato não reenvia sozinha o que alguém voltou para corrigir
      await tx.faturamentoContratoExecucao.updateMany({
        where: { medicaoId: id, etapa: "APROVACAO", situacao: { notIn: ["CONCLUIDA", "CANCELADA"] } },
        data: { situacao: "PENDENCIA", erro: MSG_VOLTOU_RASCUNHO, proximaTentativa: null },
      });
      return { status: "RASCUNHO" };
    }
    if (acao === "DESFAZER_BOLETO") {
      await tx.medicao.update({ where: { id }, data: { status: "NF_EMITIDA", boletoUrl: null, boletoCodigoBarras: null } });
      return { status: "NF_EMITIDA" };
    }
    await tx.medicaoNf.deleteMany({ where: { medicaoId: id } });
    await tx.medicao.update({ where: { id }, data: { status: "PC_RECEBIDO", nfNumero: null, nfUrl: null } });
    // A cobrança liberada pela nota volta a prevista
    await tx.contaReceber.updateMany({ where: { ...cobrancasDaMedicao(id), excluidaEm: null, status: { in: ["A_RECEBER", "ATRASADO"] } }, data: { status: "PREVISTO" } });
    return { status: "PC_RECEBIDO" };
  }), { timeout: 20_000 }).catch((e) => {
    if (e instanceof ErroMesFechado) return { erro: e.message };
    throw e;
  });
}
