/**
 * NF-e de produto (PR4): cancelamento com justificativa e carta de correção (CC-e), só o sandbox do PlugNotas.
 * Empresa SEMPRE a da sessão (quem chama passa).
 *
 *  - cancelarNfeProduto: só a nota emitida, dentro de 24 h da autorização. Marca o pedido como PENDENTE ANTES de enviar
 *    (dois cliques não pedem duas vezes); recusa do PlugNotas = REJEITADO com o motivo (a nota segue emitida); sem
 *    resposta = segue PENDENTE e a consulta decide. Com a venda junto, a escolha fica gravada e só é aplicada quando a
 *    SEFAZ confirma (lib/nfe/venda-da-nota-server).
 *  - corrigirNfeProduto: só a nota emitida, dentro de 30 dias, até 20 cartas, uma de cada vez (a nova substitui a
 *    anterior na SEFAZ, então leva todas as correções).
 *  - atualizarEventosPendentes: na consulta da nota, pergunta a situação do cancelamento e da carta pendentes.
 */
import { prisma } from "@/lib/prisma";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { ErroPlugNotas, mensagemLimpa } from "@/lib/nfse/plugnotas";
import { aplicarCancelamentoDaVenda, EFEITO_VENDA, vendaParaCancelar, type PodeCancelar } from "@/lib/nfe/venda-da-nota-server";
import { reabrirFaturaDaNfe } from "@/lib/nfe/fatura-da-nfe-server";
import { cancelarNfe, corrigirNfe, situacaoCancelamentoNfe, situacaoCorrecaoNfe } from "@/lib/nfe/plugnotas-nfe";
import {
  CORRECAO_MAX, CORRECAO_MIN, dataDoResumo, JUSTIFICATIVA_MAX, JUSTIFICATIVA_MIN, podeCancelarNfe, podeCorrigirNfe, rotuloSerieNf, textoDoEvento,
} from "@/lib/nfe/nota-nfe";

/** Sem resposta do PlugNotas sobre o pedido por mais que isto: não chegou (o sandbox responde em segundos) */
const ESPERA_NAO_CHEGOU_MS = 2 * 60_000;

const SELECT_EVENTO = {
  id: true, status: true, autorizadaEm: true, plugnotasId: true, cancelamentoStatus: true, cancelamentoPedidoEm: true,
  contaReceberId: true, orcamentoId: true, cancelamentoEfeitos: true, cancelamentoEfeitosEm: true,
  correcoes: { select: { id: true, sequencia: true, correcao: true, status: true, criadoEm: true }, orderBy: { sequencia: "desc" } },
} as const;

type NotaEvento = {
  id: string; status?: string; cancelamentoEfeitos?: string[]; cancelamentoEfeitosEm?: Date | null; plugnotasId: string | null; cancelamentoStatus: string | null; cancelamentoPedidoEm?: Date | null;
  correcoes: { id: string; sequencia: number; correcao: string; status: string; criadoEm: Date }[];
};

async function carregar(empresaId: string, notaId: string) {
  const n = await prisma.notaFiscalProduto.findFirst({ where: { id: notaId, empresaId }, select: SELECT_EVENTO });
  if (!n) throw new ErroNfe("Nota não encontrada. Atualize a página.", 404);
  return n;
}

const semIdPlugNotas = () => new ErroNfe("A nota ainda não tem o identificador do PlugNotas. Atualize a situação e tente de novo.", 409);

/* ───────── Cancelar ───────── */

/** O que a pergunta do cancelar mostra: o que sai junto se a pessoa escolher a nota e a venda; null = nota sem venda */
export async function opcoesDoCancelamento(empresaId: string, notaId: string, pode: PodeCancelar) {
  return { venda: await vendaParaCancelar(empresaId, await carregar(empresaId, notaId), pode) };
}

/** `comVenda`: cancelar também a venda com o financeiro, com o que o perfil de quem pede pode cancelar. Sem isto, só a nota */
export async function cancelarNfeProduto(empresaId: string, notaId: string, usuarioId: string | null, justificativa: string, comVenda?: PodeCancelar) {
  const texto = textoDoEvento(justificativa);
  if (texto.length < JUSTIFICATIVA_MIN) throw new ErroNfe(`Escreva a justificativa com pelo menos ${JUSTIFICATIVA_MIN} caracteres.`, 400);
  if (texto.length > JUSTIFICATIVA_MAX) throw new ErroNfe(`Justificativa: até ${JUSTIFICATIVA_MAX} caracteres.`, 400);
  const n = await carregar(empresaId, notaId);
  const pode = podeCancelarNfe(n);
  if (!pode.ok) throw new ErroNfe(pode.motivo, 409);
  if (!n.plugnotasId) throw semIdPlugNotas();
  const devolucao = await prisma.notaFiscalProduto.findFirst({
    where: { notaReferenciadaId: n.id, status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } }, select: { serie: true, numero: true },
  });
  if (devolucao) throw new ErroNfe(`Esta nota já tem devolução (${rotuloSerieNf(devolucao.serie, devolucao.numero)}). Cancele a devolução antes.`, 409);
  if (comVenda) {
    const venda = await vendaParaCancelar(empresaId, n, comVenda);
    if (!venda) throw new ErroNfe("Esta nota não tem uma venda para cancelar.", 409);
    if (venda.bloqueio) throw new ErroNfe(venda.bloqueio, 409);
  }

  // Marca o pedido ANTES de enviar, só se ninguém pediu no meio tempo (dois cliques, duas abas)
  const marcado = await prisma.notaFiscalProduto.updateMany({
    where: { id: n.id, empresaId, status: "CONCLUIDO", OR: [{ cancelamentoStatus: null }, { cancelamentoStatus: { not: "PENDENTE" } }] },
    data: {
      cancelamentoStatus: "PENDENTE", cancelamentoJustificativa: texto, cancelamentoPedidoEm: new Date(), cancelamentoMotivo: null,
      cancelamentoProtocolo: null, canceladaPorId: usuarioId, cancelamentoEfeitos: comVenda ? [EFEITO_VENDA] : [], cancelamentoEfeitosEm: null,
    },
  });
  if (!marcado.count) throw new ErroNfe("O cancelamento já foi pedido. Aguarde a SEFAZ.", 409);

  try {
    await cancelarNfe(n.plugnotasId, texto);
    await prisma.notaFiscalProdutoEvento.create({ data: { notaId: n.id, usuarioId, tipo: "CANCELAMENTO", status: "PENDENTE", mensagem: texto } });
  } catch (err) {
    if (!(err instanceof ErroPlugNotas)) throw err;
    const motivo = mensagemLimpa(err.message);
    // Sem resposta: pode ter chegado. Segue pendente; a consulta decide
    if (err.incerto) {
      await prisma.notaFiscalProdutoEvento.create({ data: { notaId: n.id, usuarioId, tipo: "CANCELAMENTO", status: "PENDENTE", mensagem: motivo } });
    } else {
      await prisma.notaFiscalProduto.update({
        where: { id: n.id },
        data: { cancelamentoStatus: "REJEITADO", cancelamentoMotivo: motivo, eventos: { create: { usuarioId, tipo: "CANCELAMENTO", status: "REJEITADO", mensagem: motivo } } },
      });
      return;
    }
  }
  // O sandbox costuma responder na hora: já pergunta (a falha aqui não desfaz o pedido; a tela consulta de novo)
  await atualizarEventosPendentes(await carregar(empresaId, notaId), usuarioId).catch(() => false);
}

/* ───────── Carta de correção ───────── */

export async function corrigirNfeProduto(empresaId: string, notaId: string, usuarioId: string | null, correcao: string) {
  const texto = textoDoEvento(correcao);
  if (texto.length < CORRECAO_MIN) throw new ErroNfe(`Escreva a correção com pelo menos ${CORRECAO_MIN} caracteres.`, 400);
  if (texto.length > CORRECAO_MAX) throw new ErroNfe(`Correção: até ${CORRECAO_MAX.toLocaleString("pt-BR")} caracteres.`, 400);
  const n = await carregar(empresaId, notaId);
  const pode = podeCorrigirNfe(n);
  if (!pode.ok) throw new ErroNfe(pode.motivo, 409);
  if (!n.plugnotasId) throw semIdPlugNotas();

  const sequencia = (n.correcoes[0]?.sequencia ?? 0) + 1;
  let cceId: string;
  try {
    cceId = (await prisma.notaFiscalProdutoCce.create({ data: { empresaId, notaId: n.id, sequencia, correcao: texto, usuarioId }, select: { id: true } })).id;
  } catch {
    // a mesma sequência criada no meio tempo (dois cliques): uma carta de cada vez
    throw new ErroNfe("A carta anterior ainda está com a SEFAZ. Aguarde a resposta.", 409);
  }

  try {
    const r = await corrigirNfe(n.plugnotasId, texto);
    await prisma.notaFiscalProdutoCce.update({ where: { id: cceId }, data: { protocolo: r.protocolo } });
    await prisma.notaFiscalProdutoEvento.create({ data: { notaId: n.id, usuarioId, tipo: "CCE", status: "PENDENTE", mensagem: `Carta ${sequencia}` } });
  } catch (err) {
    if (!(err instanceof ErroPlugNotas)) throw err;
    const motivo = mensagemLimpa(err.message);
    if (!err.incerto) {
      await prisma.notaFiscalProdutoCce.update({ where: { id: cceId }, data: { status: "REJEITADO", motivo } });
      await prisma.notaFiscalProdutoEvento.create({ data: { notaId: n.id, usuarioId, tipo: "CCE", status: "REJEITADO", mensagem: motivo } });
      return;
    }
  }
  await atualizarEventosPendentes(await carregar(empresaId, notaId), usuarioId).catch(() => false);
}

/* ───────── Consultar o que está pendente ───────── */

const parecido = (a: string | null, b: string) => !!a && textoDoEvento(a).toLowerCase() === textoDoEvento(b).toLowerCase();
const velho = (d: Date | null | undefined) => !!d && Date.now() - d.getTime() > ESPERA_NAO_CHEGOU_MS;

/** O nº da nota cancelada sai da fatura dela (lib/nfe/fatura-da-nfe-server). Falha aqui não derruba o cancelamento */
const soltarFatura = (id: string) => reabrirFaturaDaNfe(id).catch((e) => console.error("[nfe] tirar a nota da fatura", id, e));

/**
 * Pergunta ao PlugNotas a situação do cancelamento e da carta de correção pendentes e grava. Devolve se mudou algo.
 * A falha de rede aqui não muda nada (a próxima consulta tenta de novo).
 */
export async function atualizarEventosPendentes(n: NotaEvento, usuarioId: string | null): Promise<boolean> {
  if (!n.plugnotasId) return false;
  let mudou = false;

  // A nota já saiu e a venda ficou para trás (o servidor caiu no meio): aplica agora
  if (n.status === "CANCELADO" && n.cancelamentoEfeitos?.length && !n.cancelamentoEfeitosEm) {
    await aplicarCancelamentoDaVenda(n.id, usuarioId);
    await soltarFatura(n.id);
    mudou = true;
  }

  if (n.cancelamentoStatus === "PENDENTE") {
    const s = await situacaoCancelamentoNfe(n.plugnotasId).catch((e) => { if (e instanceof ErroPlugNotas) return undefined; throw e; });
    if (s?.status === "CONCLUIDO") {
      await prisma.notaFiscalProduto.update({
        where: { id: n.id },
        data: {
          status: "CANCELADO", cancelamentoStatus: "CONCLUIDO", cancelamentoProtocolo: s.protocolo, cancelamentoMotivo: null,
          canceladaEm: dataDoResumo(s.data) ?? new Date(),
          eventos: { create: { usuarioId, tipo: "STATUS", status: "CANCELADO", mensagem: "Cancelamento homologado pela SEFAZ" } },
        },
      });
      await aplicarCancelamentoDaVenda(n.id, usuarioId);
      await soltarFatura(n.id);
      mudou = true;
    } else if (s?.status === "REJEITADO" || (s === null && velho(n.cancelamentoPedidoEm))) {
      const motivo = s ? mensagemLimpa(s.motivo ?? "") || "A SEFAZ recusou o cancelamento, sem dizer o motivo." : "O PlugNotas não recebeu o pedido. Peça o cancelamento de novo.";
      await prisma.notaFiscalProduto.update({
        where: { id: n.id },
        data: { cancelamentoStatus: "REJEITADO", cancelamentoMotivo: motivo, eventos: { create: { usuarioId, tipo: "CANCELAMENTO", status: "REJEITADO", mensagem: motivo } } },
      });
      mudou = true;
    }
  }

  const pendente = n.correcoes.find((c) => c.status === "PENDENTE");
  if (pendente) {
    const s = await situacaoCorrecaoNfe(n.plugnotasId).catch((e) => { if (e instanceof ErroPlugNotas) return undefined; throw e; });
    // A consulta devolve a ÚLTIMA carta que o PlugNotas tem: só vale se for a nossa (o mesmo texto)
    const daNossa = !!s && (!s.texto || parecido(s.texto, pendente.correcao));
    if (s && daNossa && s.status === "CONCLUIDO") {
      await prisma.notaFiscalProdutoCce.update({ where: { id: pendente.id }, data: { status: "CONCLUIDO", protocolo: s.protocolo ?? undefined, motivo: null, registradaEm: dataDoResumo(s.data) ?? new Date() } });
      await prisma.notaFiscalProdutoEvento.create({ data: { notaId: n.id, usuarioId, tipo: "CCE", status: "CONCLUIDO", mensagem: `Carta ${pendente.sequencia} registrada` } });
      mudou = true;
    } else if ((s && daNossa && s.status === "REJEITADO") || ((s === null || (s && !daNossa)) && velho(pendente.criadoEm))) {
      const motivo = s && daNossa ? mensagemLimpa(s.motivo ?? "") || "A SEFAZ recusou a carta, sem dizer o motivo." : "O PlugNotas não recebeu a carta. Envie de novo.";
      await prisma.notaFiscalProdutoCce.update({ where: { id: pendente.id }, data: { status: "REJEITADO", motivo } });
      await prisma.notaFiscalProdutoEvento.create({ data: { notaId: n.id, usuarioId, tipo: "CCE", status: "REJEITADO", mensagem: motivo } });
      mudou = true;
    }
  }
  return mudou;
}
