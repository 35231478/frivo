/**
 * IMPORTAÇÕES — ligar o documento da fila a um lançamento:
 *  - `anexarALancamento`: o arquivo vai para uma conta que já existe (Encontramos e Pesquisar lançamento), sem criar outra. O
 *    boleto lido vai junto (linha digitável e código de barras), se a conta em aberto ainda não tem um;
 *  - `comDocumento`: o formulário inteiro de Nova despesa ou Nova receita salvo a partir de um documento
 *    (`documentoImportadoId` no corpo): a linha é pega antes, para dois cliques não criarem duas contas; com a conta
 *    criada, o arquivo vira anexo dela. Se a conta não nasceu, a linha volta para Pendentes.
 */
import { NextRequest, NextResponse } from "next/server";
import type { ContaPagar } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import type { LeituraDocumento } from "@/lib/financeiro/documento-despesa";
import { executarLotePagar } from "@/lib/financeiro/lote-server";
import { boletoLido } from "@/lib/importacoes/boleto-lido";
import { ErroFila, anexarArquivo } from "@/lib/importacoes/servidor";
import type { TipoLancamentoFila } from "@/lib/importacoes/lancamentos";

export const MSG_JA_RESOLVIDO = "Este documento já foi lançado ou descartado. Atualize a página.";

/** `valor`: a conta ficou com o valor do boleto; `motivoValor`: por que ela ficou como estava */
export interface Anexado { id: string; contaId: string; numero: string; boleto: boolean; valor?: number; motivoValor?: string }

export async function anexarALancamento(empresaId: string, usuarioId: string | null, id: string, conta: { id: string; tipo: TipoLancamentoFila }, usarValor = false): Promise<Anexado> {
  let valor: number | null = null;
  const feito = await prisma.$transaction(async (tx) => {
    const alvo = conta.tipo === "RECEITA"
      ? await tx.contaReceber.findFirst({ where: { id: conta.id, empresaId, excluidaEm: null, status: { not: "CANCELADO" } }, select: { id: true, numero: true } })
      : await tx.contaPagar.findFirst({ where: { id: conta.id, empresaId, status: { not: "CANCELADO" } }, select: { id: true, numero: true, status: true, linhaDigitavel: true, formaPagamento: true } });
    if (!alvo) throw new ErroFila("Lançamento não encontrado. Atualize a página.", 404);
    const documento = await tx.documentoImportado.findFirst({ where: { id, empresaId }, select: { leitura: true } });
    valor = (documento?.leitura as unknown as LeituraDocumento | null)?.valor ?? null;
    if (!documento) throw new ErroFila("Documento não encontrado. Atualize a página.", 404);
    const pegou = await tx.documentoImportado.updateMany({
      where: { id, empresaId, situacao: "PENDENTE" },
      data: {
        situacao: "LANCADO", anexado: true, tipoLancamento: conta.tipo, resolvidoEm: new Date(), resolvidoPorId: usuarioId,
        ...(conta.tipo === "RECEITA" ? { contaReceberId: alvo.id } : { contaPagarId: alvo.id }),
      },
    });
    if (pegou.count !== 1) throw new ErroFila(MSG_JA_RESOLVIDO, 409);
    await anexarArquivo(tx, { empresaId, usuarioId, documentoId: id, conta: { id: alvo.id, tipo: conta.tipo } });
    // O boleto da nota que já virou conta: a linha digitável vai para ela. A que já tem boleto, ou já está paga, não muda
    const despesa = conta.tipo === "RECEITA" ? null : (alvo as Pick<ContaPagar, "id" | "numero" | "status" | "linhaDigitavel" | "formaPagamento">);
    const boleto = despesa && !despesa.linhaDigitavel && despesa.status !== "PAGO_TOTAL" ? boletoLido(documento.leitura as unknown as LeituraDocumento | null) : null;
    if (boleto && despesa) {
      await tx.contaPagar.update({ where: { id: alvo.id }, data: { ...boleto, ...(!despesa.formaPagamento && { formaPagamento: "BOLETO" }) } });
      await registrarEventoCP({ empresaId, contaPagarId: alvo.id, tipo: "EDITADA", detalhe: "Boleto adicionado pelo documento de Importações", usuarioId }, tx);
    }
    return { id, contaId: alvo.id, numero: alvo.numero, boleto: !!boleto };
  }, { timeout: 20_000 });
  if (!usarValor || conta.tipo !== "DESPESA" || valor == null) return feito;
  // O valor do boleto na conta: a mesma regra do Alterar valor (em aberto, sem pagamento, mês aberto, rateio na proporção)
  const r = await executarLotePagar({ empresaId, usuarioId: usuarioId ?? "", acao: "valor", ids: [feito.contaId], valor });
  return { ...feito, ...(r.ignoradas[0] ? { motivoValor: r.ignoradas[0].motivo } : { valor }) };
}

/** O id da conta na resposta da criação: a 1ª parcela ou a 1ª repetição, ou a conta única */
function contaDaResposta(corpo: unknown): string | null {
  const r = corpo as { id?: unknown; contas?: { id?: unknown }[] } | null;
  const id = r?.contas?.[0]?.id ?? r?.id;
  return typeof id === "string" ? id : null;
}

export async function comDocumento(
  req: NextRequest, tipo: TipoLancamentoFila, quem: { empresaId: string; id?: string | null }, criar: () => Promise<Response>,
): Promise<Response> {
  const corpo = (await req.clone().json().catch(() => null)) as { documentoImportadoId?: unknown } | null;
  const id = typeof corpo?.documentoImportadoId === "string" ? corpo.documentoImportadoId.slice(0, 50) : "";
  if (!id) return criar();
  const { empresaId } = quem, usuarioId = quem.id ?? null;
  const pegou = await prisma.documentoImportado.updateMany({
    where: { id, empresaId, situacao: "PENDENTE" }, data: { situacao: "LANCADO", tipoLancamento: tipo, resolvidoEm: new Date(), resolvidoPorId: usuarioId },
  });
  if (!pegou.count) return NextResponse.json({ erro: MSG_JA_RESOLVIDO }, { status: 409 });
  const soltar = () => prisma.documentoImportado.updateMany({
    where: { id, empresaId, contaPagarId: null, contaReceberId: null }, data: { situacao: "PENDENTE", resolvidoEm: null, resolvidoPorId: null },
  });
  let resposta: Response;
  try { resposta = await criar(); } catch (e) { await soltar(); throw e; }
  if (!resposta.ok) { await soltar(); return resposta; }
  const contaId = contaDaResposta(await resposta.clone().json().catch(() => null));
  if (!contaId) return resposta;
  // A conta já existe: uma falha aqui não pode virar "não salvou" (a pessoa salvaria outra vez). O vínculo antes do anexo
  try {
    await prisma.documentoImportado.update({ where: { id }, data: tipo === "RECEITA" ? { contaReceberId: contaId } : { contaPagarId: contaId } });
    await prisma.$transaction((tx) => anexarArquivo(tx, { empresaId, usuarioId, documentoId: id, conta: { id: contaId, tipo } }));
  } catch (e) {
    console.error("[importacoes] anexar o documento da conta nova:", id, e instanceof Error ? e.message : e);
  }
  return resposta;
}
