/**
 * Cancelar a NFS-e autorizada pelo PlugNotas (as regras: lib/nfse/cancelamento). Empresa SEMPRE a da sessão (quem
 * chama passa); a nota de outra empresa = não encontrada.
 *
 *  - pedirCancelamento: dentro do prazo e na cidade que cancela pelo emissor. Marca PENDENTE ANTES de enviar (dois
 *    cliques não pedem duas vezes); recusa do emissor = REJEITADO com a resposta (a nota segue autorizada); sem
 *    resposta = segue PENDENTE e a consulta decide.
 *  - atualizarCancelamento: pergunta a situação do pedido (pelo protocolo; sem ele, a situação da própria nota).
 *    Homologado = nota CANCELADA e os efeitos que a pessoa confirmou; sem resposta por 10 min = EM_ANALISE.
 *  - registrarNaPrefeitura: fora do prazo ou na cidade sem cancelamento pelo emissor, o cancelamento é feito no portal
 *    da prefeitura e registrado aqui (com o protocolo dela, se houver).
 *  - iniciarSubstituicao / desistirDaSubstituicao / concluirSubstituicao: na cidade que aceita substituição, a nota
 *    nova é emitida pela fatura (lib/nfse/emissao-server leva o id da antiga) e, autorizada, cancela a antiga.
 *  - Efeitos (aplicarEfeitos): só os marcados, só depois da prefeitura cancelar, uma vez só (cancelamentoEfeitosEm).
 *
 * Nenhuma chamada à Produção do PlugNotas nesta fase: a nota de Produção só é cancelada com a emissão em Produção
 * liberada (NFSE_EMISSAO_PRODUCAO=liberada), a mesma chave da emissão.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { comMesAberto, ErroMesFechado } from "@/lib/financeiro/mes-fechado-server";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { cidadeDoEmissor } from "@/lib/nfse/cidade-server";
import type { ContextoItem } from "@/lib/acoes-massa/regras";
import { cancelarFatura } from "@/lib/faturamento/cancelar-fatura-server";
import { orcamentoJaFaturado } from "@/lib/faturamento-os";
import { cobrancasQueTravamMedicao } from "@/lib/financeiro/parcelas-server";
import { impactoOrcamento } from "@/lib/inativacao-server";
import { lerConsulta } from "@/lib/nfse/nota";
import { cancelarNfse, consultarEmpresa, consultarNfse, emiteNoPadraoNacional, ErroPlugNotas, mensagemLimpa, situacaoCancelamentoNfse, type SituacaoCancelamentoNfse } from "@/lib/nfse/plugnotas";
import type { Ambiente } from "@/lib/nfse/regras";
import {
  bloqueioDaConta, ESPERA_EM_ANALISE_MS, INTERVALO_CONSULTA_CANCELAMENTO_MS, lerEfeitos, MOTIVOS_CANCELAMENTO, MSG_CANCELAR, opcoesDeEfeito,
  pedidoEmAndamento, rotuloMotivo, situacaoDoCancelamento, validarMotivo, validarRegraPrazo,
  type CidadeCancelamento, type EfeitoCancelamento, type RegraPrazo, type TipoPrazo,
} from "@/lib/nfse/cancelamento";

export class ErroCancelamento extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

interface Ator { id: string | null; empresaId: string; /** Orçamentos › Excluir: pode cancelar a venda junto */ cancelaVenda?: boolean }

const producaoLiberada = () => process.env.NFSE_EMISSAO_PRODUCAO === "liberada";
/** Nota de Produção com a Produção fechada: nenhuma chamada sai daqui, nem de leitura */
const producaoFechada = (n: { ambiente: string }) => n.ambiente === "PRODUCAO" && !producaoLiberada();
const MAX_PROTOCOLO = 60;

const SELECT_NOTA = {
  id: true, empresaId: true, status: true, numero: true, ambiente: true, plugnotasId: true, autorizadaEm: true, valorServicos: true,
  tomadorNome: true, medicaoId: true, ordemServicoId: true, contaReceberId: true,
  cancelamentoStatus: true, cancelamentoCodigo: true, cancelamentoMotivo: true, cancelamentoResposta: true, cancelamentoProtocolo: true,
  cancelamentoVia: true, cancelamentoPedidoEm: true, cancelamentoPedidoPor: true, canceladaEm: true, cancelamentoEfeitos: true,
  cancelamentoEfeitosEm: true, ultimaConsultaEm: true, substituiNotaId: true,
  medicao: { select: { id: true, numero: true, avulsa: true, status: true } },
  contaReceber: { select: { id: true, numero: true, status: true, valorRecebido: true, boletoStatus: true } },
  itens: { select: { medicaoItemId: true, medicaoItem: { select: { ordemServicoId: true } } } },
} as const;

async function carregarNota(empresaId: string, notaId: string) {
  const n = await prisma.notaFiscal.findFirst({ where: { id: notaId, empresaId }, select: SELECT_NOTA });
  if (!n) throw new ErroCancelamento("Nota não encontrada. Atualize a página.", 404);
  return n;
}
type NotaCarregada = Awaited<ReturnType<typeof carregarNota>>;

async function evento(notaId: string, usuarioId: string | null, status: string | null, mensagem: string, tipo = "CANCELAMENTO") {
  await prisma.notaFiscalEvento.create({ data: { notaId, usuarioId, tipo, status, mensagem: mensagem.slice(0, 1000) } });
}

async function historicoOs(n: Pick<NotaCarregada, "ordemServicoId" | "itens">, usuarioId: string | null, acao: string, detalhes: string) {
  const ids = [...new Set([n.ordemServicoId, ...n.itens.map((i) => i.medicaoItem?.ordemServicoId)].filter(Boolean))] as string[];
  if (!usuarioId || !ids.length) return;
  await prisma.osHistorico.createMany({ data: ids.map((ordemServicoId) => ({ ordemServicoId, usuarioId, acao, detalhes: detalhes.slice(0, 1000) })) });
}

const nomeNota = (n: { numero: string | null }) => (n.numero ? `NFS-e nº ${n.numero}` : "NFS-e");

/* ───────── Prazo da prefeitura (Dados fiscais) ───────── */

export async function regraDePrazo(empresaId: string): Promise<RegraPrazo> {
  const f = await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { cancelamentoPrazoTipo: true, cancelamentoPrazoValor: true } });
  return { tipo: (f?.cancelamentoPrazoTipo as TipoPrazo | null) ?? null, valor: f?.cancelamentoPrazoValor ?? null };
}

export async function salvarRegraDePrazo(empresaId: string, tipo: unknown, valor: unknown): Promise<RegraPrazo> {
  const v = validarRegraPrazo(tipo, valor);
  if (!v.ok) throw new ErroCancelamento(v.erro, 400);
  const existe = await prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { id: true } });
  if (!existe) throw new ErroCancelamento("Configure os dados fiscais da empresa antes.", 409);
  await prisma.empresaFiscal.update({ where: { empresaId }, data: { cancelamentoPrazoTipo: v.regra.tipo, cancelamentoPrazoValor: v.regra.valor } });
  return v.regra;
}

/* ───────── O que a tela de cancelar mostra ───────── */

async function regrasDaNota(n: NotaCarregada) {
  const fiscal = await prisma.empresaFiscal.findUnique({
    where: { empresaId: n.empresaId }, select: { codigoMunicipio: true, emitenteCnpj: true, cancelamentoPrazoTipo: true, cancelamentoPrazoValor: true },
  });
  const ambiente = n.ambiente as Ambiente;
  const fechada = producaoFechada(n);
  const regra: RegraPrazo = { tipo: (fiscal?.cancelamentoPrazoTipo as TipoPrazo | null) ?? null, valor: fiscal?.cancelamentoPrazoValor ?? null };
  // O emissor fora do ar não impede o pedido: sem a regra da cidade, quem decide é a prefeitura (a resposta volta aqui)
  const cidade = !fechada && fiscal?.codigoMunicipio
    ? ((await cidadeDoEmissor(ambiente, fiscal.codigoMunicipio).catch(() => null)) as CidadeCancelamento | null)
    : null;
  const padraoNacional = !fechada && fiscal?.emitenteCnpj ? await consultarEmpresa(ambiente, fiscal.emitenteCnpj).then(emiteNoPadraoNacional, () => false) : false;
  return { regra, cidade, padraoNacional };
}

/** A venda da fatura e o que impede cancelar junto. Fatura de mais de uma venda (ou sem venda): null */
async function vendaDaNota(n: NotaCarregada) {
  if (!n.medicaoId) return null;
  const itens = await prisma.medicaoItem.findMany({ where: { medicaoId: n.medicaoId, orcamentoId: { not: null } }, distinct: ["orcamentoId"], select: { orcamento: { select: { id: true, codigo: true, status: true } } } });
  const o = itens.length === 1 ? itens[0].orcamento : null;
  if (!o || o.status === "CANCELADO") return null;
  const travam = await cobrancasQueTravamMedicao(n.medicaoId);
  const outraNota = await prisma.notaFiscal.count({ where: { medicaoId: n.medicaoId, id: { not: n.id }, status: { in: ["ENVIANDO", "PROCESSANDO", "CONCLUIDO"] } } });
  const outraFatura = await orcamentoJaFaturado(o.id, prisma, n.medicaoId);
  const bloqueio = travam.length ? `Há recebimento ou boleto emitido em ${travam.map((t) => t.numero).join(", ")}. Resolva no Contas a Receber antes.`
    : outraNota ? "A fatura tem outra nota: cancele a outra antes."
    : outraFatura ? "A venda tem outra fatura: cancele a outra antes."
    : (await impactoOrcamento(o.id, n.empresaId, { semFinanceiro: true }))?.bloqueio ?? null;
  return { id: o.id, codigo: o.codigo, bloqueio };
}

async function contextoDosEfeitos(n: NotaCarregada, cancelaVenda: boolean) {
  return {
    venda: cancelaVenda ? await vendaDaNota(n) : null,
    medicao: n.medicao ? { numero: n.medicao.numero, rotulo: rotuloMedicao(n.medicao) } : null,
    contaReceber: n.contaReceber
      ? { numero: n.contaReceber.numero, status: n.contaReceber.status, valorRecebido: Number(n.contaReceber.valorRecebido), boletoStatus: n.contaReceber.boletoStatus }
      : null,
  };
}

/** `cancelaVenda`: quem pede tem a permissão de cancelar a venda (Orçamentos › Excluir); sem ela, a opção não aparece */
export async function contextoCancelamento(empresaId: string, notaId: string, agora = new Date(), cancelaVenda = false) {
  const n = await carregarNota(empresaId, notaId);
  const { regra, cidade, padraoNacional } = await regrasDaNota(n);
  const situacao = situacaoDoCancelamento(n, cidade, regra, { padraoNacional, agora });
  return {
    nota: {
      id: n.id, numero: n.numero, status: n.status, tomadorNome: n.tomadorNome, valor: Number(n.valorServicos),
      autorizadaEm: n.autorizadaEm?.toISOString() ?? null, ambiente: n.ambiente,
      cancelamento: {
        status: n.cancelamentoStatus, codigo: n.cancelamentoCodigo, motivo: n.cancelamentoMotivo, resposta: n.cancelamentoResposta,
        pedidoEm: n.cancelamentoPedidoEm?.toISOString() ?? null, efeitos: n.cancelamentoEfeitos,
      },
    },
    situacao: { ...situacao, prazoAte: situacao.prazoAte?.toISOString() ?? null },
    efeitos: opcoesDeEfeito(await contextoDosEfeitos(n, cancelaVenda)),
    motivos: MOTIVOS_CANCELAMENTO,
    producaoFechada: producaoFechada(n),
  };
}
export type ContextoCancelamento = Awaited<ReturnType<typeof contextoCancelamento>>;

/** Os efeitos pedidos têm de estar disponíveis agora (a conta com boleto ativo, por exemplo, não) */
async function conferirEfeitos(n: NotaCarregada, efeitos: EfeitoCancelamento[], cancelaVenda: boolean) {
  const opcoes = opcoesDeEfeito(await contextoDosEfeitos(n, cancelaVenda));
  for (const e of efeitos) {
    const o = opcoes.find((x) => x.id === e);
    if (!o?.disponivel) throw new ErroCancelamento(o?.motivo ?? "Esta opção não está disponível.", 409);
  }
}

function textoEfeitos(efeitos: string[]) {
  if (!efeitos.length) return "";
  const partes = efeitos.map((e) => (e === "FATURA" ? "tirar o nº da fatura" : e === "VENDA" ? "cancelar a venda, com a fatura e a conta a receber" : "cancelar a conta a receber"));
  return ` Ao cancelar: ${partes.join(" e ")}.`;
}

/* ───────── Pedir pelo emissor ───────── */

export async function pedirCancelamento(ator: Ator, notaId: string, corpo: { codigo?: unknown; motivo?: unknown; efeitos?: unknown }, agora = new Date()) {
  const v = validarMotivo(corpo.codigo, corpo.motivo);
  if (!v.ok) throw new ErroCancelamento(v.erro, 400);
  const efeitos = lerEfeitos(corpo.efeitos);
  const n = await carregarNota(ator.empresaId, notaId);
  const { regra, cidade, padraoNacional } = await regrasDaNota(n);
  const s = situacaoDoCancelamento(n, cidade, regra, { padraoNacional, agora });
  if (!s.pode) throw new ErroCancelamento(s.motivo ?? "Esta nota não pode ser cancelada.", 409);
  if (s.via !== "EMISSOR") throw new ErroCancelamento(s.motivo ?? "O cancelamento desta nota é feito na prefeitura.", 409);
  if (producaoFechada(n)) {
    throw new ErroCancelamento("O cancelamento em Produção ainda não está liberado: nesta fase, só notas de Homologação.", 409);
  }
  await conferirEfeitos(n, efeitos, !!ator.cancelaVenda);

  // Marca o pedido ANTES de enviar, só se ninguém pediu no meio tempo (dois cliques, duas abas)
  const marcado = await prisma.notaFiscal.updateMany({
    where: { id: n.id, empresaId: ator.empresaId, status: "CONCLUIDO", OR: [{ cancelamentoStatus: null }, { cancelamentoStatus: "REJEITADO" }] },
    data: {
      cancelamentoStatus: "PENDENTE", cancelamentoCodigo: v.codigo, cancelamentoMotivo: v.motivo, cancelamentoEfeitos: efeitos,
      cancelamentoPedidoEm: agora, cancelamentoPedidoPor: ator.id, cancelamentoResposta: null, cancelamentoProtocolo: null,
      cancelamentoVia: "EMISSOR", cancelamentoEfeitosEm: null, ultimaConsultaEm: null,
    },
  });
  if (!marcado.count) throw new ErroCancelamento("O cancelamento já foi pedido. Aguarde a prefeitura.", 409);
  await evento(n.id, ator.id, "PENDENTE", `${MSG_CANCELAR.historicoPedido} (${rotuloMotivo(v.codigo)}): ${v.motivo}.${textoEfeitos(efeitos)}`);

  // O "Outros" (9) é código do Padrão Nacional; no sistema da prefeitura vai só o texto
  const codigo = v.codigo === "9" && !padraoNacional ? null : v.codigo;
  try {
    const r = await cancelarNfse(n.ambiente as Ambiente, n.plugnotasId!, { codigo, motivo: v.motivo });
    await prisma.notaFiscal.update({ where: { id: n.id }, data: { cancelamentoProtocolo: r.protocolo } });
  } catch (e) {
    if (!(e instanceof ErroPlugNotas)) throw e;
    const resposta = mensagemLimpa(e.message);
    if (e.incerto) {
      // Sem resposta: pode ter chegado. Segue pendente; a consulta da nota decide
      await evento(n.id, ator.id, "PENDENTE", `O emissor não respondeu ao pedido (${resposta}). O Frivo consulta a situação.`);
      return { status: "PENDENTE" as const, resposta: null };
    }
    await prisma.notaFiscal.updateMany({ where: { id: n.id, cancelamentoStatus: "PENDENTE" }, data: { cancelamentoStatus: "REJEITADO", cancelamentoResposta: resposta } });
    await evento(n.id, ator.id, "REJEITADO", `${MSG_CANCELAR.historicoRecusado}: ${resposta}`);
    return { status: "REJEITADO" as const, resposta };
  }
  // O sandbox costuma responder na hora: já pergunta (a falha aqui não desfaz o pedido; a consulta segue sozinha)
  const st = await atualizarCancelamento(n.id, ator.id, agora, { forcar: true }).catch(() => null);
  const depois = await prisma.notaFiscal.findUnique({ where: { id: n.id }, select: { cancelamentoStatus: true, cancelamentoResposta: true } });
  return { status: (st ?? depois?.cancelamentoStatus ?? "PENDENTE") as string, resposta: depois?.cancelamentoResposta ?? null };
}

/* ───────── Consultar o pedido ───────── */

/**
 * Pergunta ao emissor a situação do pedido e grava. Devolve o status do pedido depois da consulta. Sem `forcar`, no
 * máximo uma consulta por minuto por nota (o aviso automático e a rotina chamam). Falha de rede aqui não muda nada.
 */
export async function atualizarCancelamento(notaId: string, usuarioId: string | null, agora = new Date(), o: { forcar?: boolean } = {}) {
  const n = await prisma.notaFiscal.findUnique({ where: { id: notaId }, select: SELECT_NOTA });
  if (!n || !pedidoEmAndamento(n.cancelamentoStatus)) return n?.cancelamentoStatus ?? null;
  if (producaoFechada(n)) return n.cancelamentoStatus;
  if (!o.forcar && n.ultimaConsultaEm && agora.getTime() - n.ultimaConsultaEm.getTime() < INTERVALO_CONSULTA_CANCELAMENTO_MS) return n.cancelamentoStatus;
  await prisma.notaFiscal.update({ where: { id: n.id }, data: { consultas: { increment: 1 }, ultimaConsultaEm: agora } });
  const ambiente = n.ambiente as Ambiente;

  let s: SituacaoCancelamentoNfse | null | undefined;
  if (n.cancelamentoProtocolo) {
    s = await situacaoCancelamentoNfse(ambiente, n.cancelamentoProtocolo).catch((e) => { if (e instanceof ErroPlugNotas) return undefined; throw e; });
  }
  // Sem protocolo (o pedido ficou sem resposta) ou ainda processando: a situação da própria nota diz se cancelou
  if (!s || s.status === "PROCESSANDO") {
    const fiscal = await prisma.empresaFiscal.findUnique({ where: { empresaId: n.empresaId }, select: { emitenteCnpj: true } });
    const corpo = await consultarNfse(ambiente, { id: n.plugnotasId, idIntegracao: n.id, cnpj: fiscal?.emitenteCnpj ?? "" }).catch(() => null);
    const r = corpo == null ? null : lerConsulta(corpo, { id: n.plugnotasId, idIntegracao: n.id });
    if (r?.status === "CANCELADO") s = { status: "CONCLUIDO", resposta: s?.resposta ?? "Nota cancelada na prefeitura.", data: null };
  }

  if (s?.status === "CONCLUIDO") {
    await concluir(n, { via: n.cancelamentoVia ?? "EMISSOR", resposta: s.resposta ?? "Cancelamento homologado.", usuarioId, quando: s.data ? new Date(s.data) : agora });
    return "CONCLUIDO";
  }
  if (s?.status === "REJEITADO") {
    const resposta = s.resposta ?? "A prefeitura recusou o cancelamento (sem motivo informado).";
    const { count } = await prisma.notaFiscal.updateMany({ where: { id: n.id, cancelamentoStatus: { in: ["PENDENTE", "EM_ANALISE"] } }, data: { cancelamentoStatus: "REJEITADO", cancelamentoResposta: resposta } });
    if (count) await evento(n.id, usuarioId, "REJEITADO", `${MSG_CANCELAR.historicoRecusado}: ${resposta}`);
    return "REJEITADO";
  }
  if (n.cancelamentoStatus === "PENDENTE" && n.cancelamentoPedidoEm && agora.getTime() - n.cancelamentoPedidoEm.getTime() > ESPERA_EM_ANALISE_MS) {
    const { count } = await prisma.notaFiscal.updateMany({ where: { id: n.id, cancelamentoStatus: "PENDENTE" }, data: { cancelamentoStatus: "EM_ANALISE" } });
    if (count) await evento(n.id, usuarioId, "EM_ANALISE", MSG_CANCELAR.historicoAnalise);
    return "EM_ANALISE";
  }
  return n.cancelamentoStatus;
}

/** A nota vira CANCELADA (só se ninguém mudou no meio) e os efeitos confirmados são aplicados */
async function concluir(n: NotaCarregada, o: { via: string; resposta: string; usuarioId: string | null; quando: Date; protocolo?: string | null }) {
  const valida = Number.isNaN(o.quando.getTime()) ? new Date() : o.quando;
  const { count } = await prisma.notaFiscal.updateMany({
    where: { id: n.id, status: "CONCLUIDO" },
    data: {
      status: "CANCELADO", cancelamentoStatus: "CONCLUIDO", cancelamentoResposta: o.resposta.slice(0, 1000), cancelamentoVia: o.via, canceladaEm: valida,
      ...(o.protocolo !== undefined ? { cancelamentoProtocolo: o.protocolo } : {}),
    },
  });
  if (!count) return false;
  const quem = o.usuarioId ?? n.cancelamentoPedidoPor;
  await evento(n.id, o.usuarioId, "CANCELADO", o.via === "PREFEITURA" ? MSG_CANCELAR.historicoPrefeitura : `${MSG_CANCELAR.historicoConcluido}: ${o.resposta}`, "STATUS");
  await historicoOs(n, quem, "NFS-e cancelada", `${nomeNota(n)} cancelada (${rotuloMotivo(n.cancelamentoCodigo)}): ${n.cancelamentoMotivo ?? ""}`);
  await aplicarEfeitos(n.id, quem);
  return true;
}

/* ───────── Efeitos confirmados (uma vez só) ───────── */

export async function aplicarEfeitos(notaId: string, usuarioId: string | null) {
  // Marca antes: dois avisos ao mesmo tempo não aplicam duas vezes
  const marcou = await prisma.notaFiscal.updateMany({ where: { id: notaId, status: "CANCELADO", cancelamentoEfeitosEm: null }, data: { cancelamentoEfeitosEm: new Date() } });
  if (!marcou.count) return;
  const n = await prisma.notaFiscal.findUnique({ where: { id: notaId }, select: SELECT_NOTA });
  if (!n) return;
  const efeitos = lerEfeitos(n.cancelamentoEfeitos);
  const nome = nomeNota(n);

  if (efeitos.includes("VENDA")) {
    // Tudo é conferido de novo: entre o pedido e a resposta da prefeitura a conta pode ter sido recebida
    const venda = await vendaDaNota(n);
    const motivo = !venda ? "Ela mudou desde o pedido." : venda.bloqueio ?? (await cancelarFatura({ empresaId: n.empresaId, id: n.medicaoId!, usuarioId }).catch((e) => {
      if (e instanceof ErroMesFechado) return { erro: e.message };
      throw e;
    }))?.erro ?? null;
    if (!venda || motivo) {
      await evento(n.id, usuarioId, null, `A venda${venda ? ` ${venda.codigo}` : ""} não foi cancelada: ${motivo}`);
      return;
    }
    const { cancelarOrcamento } = await import("@/lib/acoes-massa/regras");
    const r = await cancelarOrcamento(venda.id, { empresaId: n.empresaId, usuarioId } as ContextoItem);
    await evento(n.id, usuarioId, null, r.ok ? `Venda ${venda.codigo} cancelada, com a fatura e a conta a receber.` : `A fatura foi cancelada, mas a venda ${venda.codigo} não: ${r.motivo}`);
    return;
  }

  if (efeitos.includes("FATURA") && n.medicaoId) {
    const medicaoId = n.medicaoId;
    const restantes = await prisma.notaFiscal.findMany({
      where: { medicaoId, status: "CONCLUIDO", id: { not: n.id } }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, numero: true },
    });
    const numeros = restantes.map((x) => x.numero ?? x.id).join(", ") || null;
    await prisma.$transaction([
      prisma.medicaoNf.deleteMany({ where: { medicaoId, numero: n.numero ?? n.id } }),
      prisma.medicao.update({
        where: { id: medicaoId },
        data: { nfNumero: numeros, ...(!numeros && n.medicao?.status === "NF_EMITIDA" ? { status: "PC_RECEBIDO" as const } : {}) },
      }),
    ]);
    await evento(n.id, usuarioId, null, `O nº da nota saiu da ${n.medicao ? rotuloMedicao(n.medicao).replace(/^\S/, (l) => l.toLowerCase()) : "fatura"}: ela volta a esperar a nota.`);
  }

  if (efeitos.includes("CONTA_RECEBER") && n.contaReceber) {
    const cr = n.contaReceber;
    const motivo = `${nome} cancelada (${rotuloMotivo(n.cancelamentoCodigo)}): ${n.cancelamentoMotivo ?? ""}`.slice(0, 500);
    // Conta de mês fechado não muda: a nota sai (a prefeitura já respondeu), a conta fica e o histórico diz por quê
    let mesFechado: string | null = null;
    const virou = await prisma.$transaction((tx) => comMesAberto(tx, n.empresaId, { receber: { id: cr.id } }, () => tx.contaReceber.updateMany({
      where: {
        id: cr.id, empresaId: n.empresaId, excluidaEm: null, valorRecebido: 0,
        status: { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] },
        OR: [{ boletoStatus: null }, { boletoStatus: { in: ["CANCELADO"] } }],
      },
      data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: motivo },
    }))).catch((e) => {
      if (!(e instanceof ErroMesFechado)) throw e;
      mesFechado = e.message;
      return { count: 0 };
    });
    if (virou.count) {
      await registrarEventoCR({ empresaId: n.empresaId, contaReceberId: cr.id, tipo: "CANCELADA", detalhe: motivo, usuarioId });
      await evento(n.id, usuarioId, null, `Conta a receber ${cr.numero} cancelada.`);
    } else {
      // Mudou entre o pedido e a resposta da prefeitura (recebida, boleto emitido): fica como está e o histórico diz
      const atual = await prisma.contaReceber.findUnique({ where: { id: cr.id }, select: { numero: true, status: true, valorRecebido: true, boletoStatus: true } });
      const porque = mesFechado ?? bloqueioDaConta(atual ? { ...atual, valorRecebido: Number(atual.valorRecebido) } : null) ?? "Ela mudou desde o pedido.";
      await evento(n.id, usuarioId, null, `A conta a receber ${cr.numero} não foi cancelada: ${porque}`);
    }
  }
}

/* ───────── Feito no portal da prefeitura ───────── */

export async function registrarNaPrefeitura(ator: Ator, notaId: string, corpo: { codigo?: unknown; motivo?: unknown; efeitos?: unknown; protocolo?: unknown }, agora = new Date()) {
  const v = validarMotivo(corpo.codigo, corpo.motivo);
  if (!v.ok) throw new ErroCancelamento(v.erro, 400);
  const protocolo = String(corpo.protocolo ?? "").trim();
  if (protocolo.length > MAX_PROTOCOLO) throw new ErroCancelamento(`Protocolo: até ${MAX_PROTOCOLO} caracteres.`, 400);
  const efeitos = lerEfeitos(corpo.efeitos);
  const n = await carregarNota(ator.empresaId, notaId);
  if (n.status !== "CONCLUIDO") throw new ErroCancelamento(n.status === "CANCELADO" ? "A nota já está cancelada." : "Só a nota autorizada pode ser cancelada.", 409);
  if (pedidoEmAndamento(n.cancelamentoStatus) || n.cancelamentoStatus === "SUBSTITUINDO") {
    throw new ErroCancelamento("Há um pedido em andamento para esta nota. Aguarde a resposta antes de registrar.", 409);
  }
  await conferirEfeitos(n, efeitos, !!ator.cancelaVenda);
  const { count } = await prisma.notaFiscal.updateMany({
    where: { id: n.id, empresaId: ator.empresaId, status: "CONCLUIDO", OR: [{ cancelamentoStatus: null }, { cancelamentoStatus: "REJEITADO" }] },
    data: {
      cancelamentoCodigo: v.codigo, cancelamentoMotivo: v.motivo, cancelamentoEfeitos: efeitos, cancelamentoPedidoEm: agora,
      cancelamentoPedidoPor: ator.id, cancelamentoEfeitosEm: null,
    },
  });
  if (!count) throw new ErroCancelamento("A nota mudou. Atualize a tela.", 409);
  await evento(n.id, ator.id, null, `Registro do cancelamento feito na prefeitura (${rotuloMotivo(v.codigo)}): ${v.motivo}.${protocolo ? ` Protocolo ${protocolo}.` : ""}${textoEfeitos(efeitos)}`);
  const atual = await carregarNota(ator.empresaId, notaId);
  await concluir(atual, { via: "PREFEITURA", resposta: protocolo ? `Protocolo da prefeitura: ${protocolo}` : "Cancelada no portal da prefeitura.", usuarioId: ator.id, quando: agora, protocolo: protocolo || null });
  return { status: "CONCLUIDO" as const };
}

/* ───────── Substituição ───────── */

export async function iniciarSubstituicao(ator: Ator, notaId: string, corpo: { codigo?: unknown; motivo?: unknown }, agora = new Date()) {
  const v = validarMotivo(corpo.codigo, corpo.motivo);
  if (!v.ok) throw new ErroCancelamento(v.erro, 400);
  const n = await carregarNota(ator.empresaId, notaId);
  const { regra, cidade, padraoNacional } = await regrasDaNota(n);
  const s = situacaoDoCancelamento(n, cidade, regra, { padraoNacional, agora });
  if (!s.pode) throw new ErroCancelamento(s.motivo ?? "Esta nota não pode ser substituída.", 409);
  if (s.via !== "EMISSOR" || !s.substituir) throw new ErroCancelamento("Esta prefeitura não aceita nota substituta (ou o prazo terminou): use o cancelamento.", 409);
  if (producaoFechada(n)) throw new ErroCancelamento("A substituição em Produção ainda não está liberada: nesta fase, só notas de Homologação.", 409);
  const { count } = await prisma.notaFiscal.updateMany({
    where: { id: n.id, empresaId: ator.empresaId, status: "CONCLUIDO", OR: [{ cancelamentoStatus: null }, { cancelamentoStatus: "REJEITADO" }] },
    data: {
      cancelamentoStatus: "SUBSTITUINDO", cancelamentoCodigo: v.codigo, cancelamentoMotivo: v.motivo, cancelamentoPedidoEm: agora,
      cancelamentoPedidoPor: ator.id, cancelamentoVia: "SUBSTITUICAO", cancelamentoResposta: null, cancelamentoEfeitos: [], cancelamentoEfeitosEm: null,
    },
  });
  if (!count) throw new ErroCancelamento("A nota mudou. Atualize a tela.", 409);
  await evento(n.id, ator.id, "SUBSTITUINDO", `Substituição iniciada (${rotuloMotivo(v.codigo)}): ${v.motivo}. A nota nova sai pela fatura.`);
  return { status: "SUBSTITUINDO" as const, href: `/financeiro/faturas/${n.medicaoId}?nfse=emitir#nfse` };
}

export async function desistirDaSubstituicao(ator: Ator, notaId: string) {
  const n = await carregarNota(ator.empresaId, notaId);
  if (n.cancelamentoStatus !== "SUBSTITUINDO") throw new ErroCancelamento("A nota não está sendo substituída.", 409);
  const emAndamento = await prisma.notaFiscal.count({ where: { substituiNotaId: n.id, status: { in: ["ENVIANDO", "PROCESSANDO"] } } });
  if (emAndamento) throw new ErroCancelamento("A nota substituta está com a prefeitura. Aguarde a resposta.", 409);
  const { count } = await prisma.notaFiscal.updateMany({
    where: { id: n.id, cancelamentoStatus: "SUBSTITUINDO" },
    data: { cancelamentoStatus: null, cancelamentoVia: null },
  });
  if (count) await evento(n.id, ator.id, null, MSG_CANCELAR.desistiu);
  return { status: null };
}

/**
 * A emissão pela fatura pergunta: estes serviços estão numa nota que vai ser substituída? Devolve a nota antiga (o id
 * do PlugNotas vai na nota nova como `idNotaSubstituida`). `db` é a transação da emissão: outra conexão, com a medição
 * travada e muitos pedidos ao mesmo tempo, esperaria por uma vaga que não vem.
 */
export async function notaASubstituir(db: Prisma.TransactionClient, medicaoId: string, medicaoItemIds: string[]) {
  if (!medicaoItemIds.length) return null;
  return db.notaFiscal.findFirst({
    where: { medicaoId, status: "CONCLUIDO", cancelamentoStatus: "SUBSTITUINDO", itens: { some: { medicaoItemId: { in: medicaoItemIds } } } },
    select: { id: true, plugnotasId: true, numero: true, cancelamentoCodigo: true, cancelamentoMotivo: true },
  });
}

/**
 * A nota substituta foi autorizada: a antiga fica CANCELADA (a prefeitura já cancelou ao autorizar a nova) e o nº dela
 * sai da fatura (o da nova entra pelos efeitos da autorização). A conta a receber é a mesma.
 */
export async function concluirSubstituicao(notaNovaId: string, usuarioId: string | null) {
  const nova = await prisma.notaFiscal.findUnique({ where: { id: notaNovaId }, select: { id: true, numero: true, substituiNotaId: true, status: true } });
  if (!nova?.substituiNotaId || nova.status !== "CONCLUIDO") return;
  const antiga = await prisma.notaFiscal.findUnique({ where: { id: nova.substituiNotaId }, select: SELECT_NOTA });
  if (!antiga || antiga.status !== "CONCLUIDO") return;
  const resposta = `Substituída pela ${nomeNota(nova)}.`;
  const { count } = await prisma.notaFiscal.updateMany({
    where: { id: antiga.id, status: "CONCLUIDO" },
    data: { status: "CANCELADO", cancelamentoStatus: "CONCLUIDO", cancelamentoVia: "SUBSTITUICAO", cancelamentoResposta: resposta, canceladaEm: new Date(), cancelamentoEfeitosEm: new Date() },
  });
  if (!count) return;
  if (antiga.medicaoId) await prisma.medicaoNf.deleteMany({ where: { medicaoId: antiga.medicaoId, numero: antiga.numero ?? antiga.id } });
  await evento(antiga.id, usuarioId, "CANCELADO", resposta, "STATUS");
  await evento(nova.id, usuarioId, null, `Substitui a ${nomeNota(antiga)}.`);
  await historicoOs(antiga, usuarioId ?? antiga.cancelamentoPedidoPor, "NFS-e substituída", `${nomeNota(antiga)} substituída pela ${nomeNota(nova)}`);
}

/* ───────── Rotina: os pedidos sem resposta ───────── */

export const LOTE_CANCELAMENTOS = 10;
export async function reconciliarCancelamentos(filtro: { empresaId?: string } = {}, agora = new Date(), limite = LOTE_CANCELAMENTOS) {
  const pendentes = await prisma.notaFiscal.findMany({
    where: {
      ...(filtro.empresaId ? { empresaId: filtro.empresaId } : {}), status: "CONCLUIDO", cancelamentoStatus: { in: ["PENDENTE", "EM_ANALISE"] },
      OR: [{ ultimaConsultaEm: null }, { ultimaConsultaEm: { lt: new Date(agora.getTime() - INTERVALO_CONSULTA_CANCELAMENTO_MS) } }],
    },
    orderBy: [{ ultimaConsultaEm: { sort: "asc", nulls: "first" } }], select: { id: true }, take: limite,
  });
  let consultados = 0;
  for (const p of pendentes) {
    try {
      await atualizarCancelamento(p.id, null, agora);
      consultados++;
    } catch (e) {
      console.error("[nfse] cancelamento", p.id, (e as Error)?.message);
    }
  }
  return consultados;
}
