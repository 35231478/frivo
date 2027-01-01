/**
 * NOTAS RECEBIDAS, PR3 — servidor da NF-e recebida (Distribuição DF-e pelo PlugNotas). Empresa SEMPRE a da sessão (quem
 * chama passa); nada de token, segredo ou endereço do PlugNotas sai daqui.
 *
 *  - A busca: as NF-e destinadas que chegaram no PlugNotas no período, página a página. Nota nova entra pela chave
 *    (única por empresa); a que já está tem a situação fiscal e a manifestação conferidas. Nota em que a empresa é só
 *    a transportadora não entra (o destinatário precisa ser a empresa).
 *  - O XML completo chega depois da ciência da operação (o PlugNotas manifesta sozinho): a cada busca, as notas ainda
 *    só com o resumo tentam baixar o XML (poucas por vez).
 *  - A manifestação conclusiva (Confirmação, Desconhecimento, Operação não realizada) é assíncrona na SEFAZ: fica
 *    "PROCESSANDO" e a busca seguinte confere a resposta.
 */
import { agendarPush, notificarNotaCancelada } from "@/lib/push/eventos";
import { prisma } from "@/lib/prisma";
import { lerNfe, mesmaRaizCnpj, ErroNfe } from "@/lib/compras/nfe";
import type { Ambiente } from "@/lib/nfse/regras";
import {
  baixarNfeRecebida, consultarManifestacaoNfe, ErroPlugNotas, listarNfeDestinadas, manifestarNfe,
} from "@/lib/nfse/plugnotas";
import {
  erroJustificativa, lerEventoManifestacao, lerNfeDestinada, motivoNaoManifestar, OPERACAO_PLUGNOTAS,
  type EventoManifestacao, type ManifestacaoConclusiva, type NfeDestinada,
} from "@/lib/notas-recebidas/nfe";
import { ErroRecebidas } from "@/lib/notas-recebidas/servidor";

/** Páginas de 25 por período, no máximo (proteção contra resposta sem fim) */
const MAX_PAGINAS = 80;
/** Por busca: notas que tentam baixar o XML completo e manifestações conferidas (o resto vem na próxima) */
export const MAX_PENDENTES_POR_BUSCA = 20;

export interface Contagem { novas: number; atualizadas: number; ignoradas: number; incompleta: boolean }

const ambienteDaNota = (a: string): Ambiente => (a === "PRODUCAO" ? "PRODUCAO" : "HOMOLOGACAO");

/** Os campos da manifestação para gravar (do evento da busca ou da consulta) */
const camposManifestacao = (e: EventoManifestacao) => ({
  manifestacao: e.manifestacao, manifestacaoSituacao: e.situacao, manifestacaoEm: e.em ?? new Date(), manifestacaoResposta: e.resposta,
});

/** O XML completo é desta empresa (destinatária)? Lê a chave e o destinatário; XML ilegível = null */
function conferirXml(xml: string, chave: string, cnpj: string): "ok" | "outro_destinatario" | null {
  try {
    const n = lerNfe(xml);
    if (n.chave !== chave) return null;
    return n.destinatario.documento && !mesmaRaizCnpj(n.destinatario.documento, cnpj) ? "outro_destinatario" : "ok";
  } catch (e) {
    if (e instanceof ErroNfe) return null;
    throw e;
  }
}

/** Baixa o XML completo da nota; null = ainda não está disponível no PlugNotas (a próxima busca tenta de novo) */
async function xmlCompleto(ambiente: Ambiente, chave: string): Promise<string | null> {
  try {
    const { bytes } = await baixarNfeRecebida(ambiente, "xml", chave);
    return new TextDecoder("utf-8").decode(bytes);
  } catch (e) {
    // 4xx = ainda sem o XML (só o resumo); rede, 5xx e token seguem para quem chama gravar o erro
    if (e instanceof ErroPlugNotas && e.status === 422) return null;
    throw e;
  }
}

/** Cancelada pelo emitente já com a compra daqui: quem lançou é avisado (a que não foi lançada não avisa) */
const avisarCancelada = (empresaId: string, notaCompraId: string | null | undefined) => {
  if (notaCompraId) agendarPush(() => notificarNotaCancelada(empresaId, notaCompraId));
};

/** Grava uma nota nova (ou confere a que já está). "ignorada" = de outro destinatário ou XML ilegível */
async function gravarNfe(empresaId: string, cnpj: string, ambiente: Ambiente, d: NfeDestinada, c: Contagem, limite: number) {
  const existente = await prisma.notaRecebida.findFirst({
    where: { empresaId, chave: d.chave },
    select: { id: true, notaCompraId: true, situacaoFiscal: true, manifestacao: true, manifestacaoSituacao: true, manifestacaoEm: true },
  });
  if (existente) {
    const data: Record<string, unknown> = {};
    if (d.cancelada && existente.situacaoFiscal !== "CANCELADA") data.situacaoFiscal = "CANCELADA";
    // A manifestação da busca só vale se for mais nova que a gravada (a enviada aqui fica PROCESSANDO até a resposta)
    const m = d.manifestacao;
    if (m && (m.manifestacao !== existente.manifestacao || m.situacao !== existente.manifestacaoSituacao)
      && (!existente.manifestacaoEm || !m.em || m.em.getTime() >= existente.manifestacaoEm.getTime())) {
      Object.assign(data, camposManifestacao(m));
    }
    if (Object.keys(data).length) {
      await prisma.notaRecebida.update({ where: { id: existente.id }, data });
      c.atualizadas++;
      if (data.situacaoFiscal) avisarCancelada(empresaId, existente.notaCompraId);
    }
    return;
  }
  if (d.destinatarioDocumento && !mesmaRaizCnpj(d.destinatarioDocumento, cnpj)) { c.ignoradas++; return; }
  if (c.novas >= limite) { c.incompleta = true; return; }
  let xml: string | null = null;
  if (d.xmlCompleto) {
    xml = await xmlCompleto(ambiente, d.chave);
    const conferido = xml ? conferirXml(xml, d.chave, cnpj) : "ok";
    if (conferido !== "ok") { c.ignoradas++; return; }
  }
  // PR4: a NF-e que já foi importada à mão em Notas de compra chega ligada a ela
  const compra = await prisma.notaCompra.findFirst({ where: { empresaId, chaveAcesso: d.chave }, select: { id: true, fornecedorId: true } });
  try {
    await prisma.notaRecebida.create({
      data: {
        ...(compra ? { notaCompraId: compra.id, fornecedorId: compra.fornecedorId, situacao: "IMPORTADA" as const } : {}),
        empresaId, tipo: "NFE", chave: d.chave, ambiente,
        emitenteCnpj: d.emitenteCnpj, emitenteNome: d.emitenteNome, numero: d.numero, serie: d.serie,
        dataEmissao: d.dataEmissao, valor: d.valor, descricao: d.descricao,
        situacaoFiscal: d.cancelada ? "CANCELADA" : "AUTORIZADA", xml, xmlCompleto: !!xml,
        ...(d.manifestacao ? camposManifestacao(d.manifestacao) : {}),
      },
    });
    c.novas++;
    if (d.cancelada) avisarCancelada(empresaId, compra?.id);
  } catch (e) {
    // Outra busca ao mesmo tempo gravou a mesma chave
    if ((e as { code?: string })?.code === "P2002") return;
    throw e;
  }
}

/** As NF-e destinadas dos períodos (até 31 dias cada), página a página */
export async function buscarNfeDestinadas(
  empresaId: string, cnpj: string, ambiente: Ambiente, janelas: { dataInicial: string; dataFinal: string }[], c: Contagem, limite: number,
) {
  for (const janela of janelas) {
    let hash: string | null = null;
    for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
      const { notas, proxima } = await listarNfeDestinadas(ambiente, cnpj, { ...janela, hashProximaPagina: hash });
      for (const bruta of notas) {
        const d = lerNfeDestinada(bruta);
        if (!d) { c.ignoradas++; continue; }
        await gravarNfe(empresaId, cnpj, ambiente, d, c, limite);
      }
      if (!proxima) break;
      hash = proxima;
    }
  }
}

/** De onde a fila das pendentes começa hoje: um bloco por dia, dando a volta */
export const inicioDaFila = (total: number, agora: Date) =>
  (Math.floor(agora.getTime() / 86_400_000) % Math.max(1, Math.ceil(total / MAX_PENDENTES_POR_BUSCA))) * MAX_PENDENTES_POR_BUSCA;

/**
 * As pendências das NF-e já gravadas: o XML completo que ainda não chegou e a resposta da SEFAZ às manifestações
 * enviadas. Poucas por busca (as mais antigas primeiro).
 */
export async function completarPendentesNfe(empresaId: string, cnpj: string, c: Contagem, agora = new Date()) {
  // A fila anda a cada dia: as antigas cujo XML nunca chega não podem segurar as novas
  const ondeSemXml = { empresaId, tipo: "NFE", xmlCompleto: false, situacaoFiscal: "AUTORIZADA" };
  const semXml = await prisma.notaRecebida.findMany({
    where: ondeSemXml, orderBy: [{ recebidaEm: "asc" }, { id: "asc" }],
    skip: inicioDaFila(await prisma.notaRecebida.count({ where: ondeSemXml }), agora), take: MAX_PENDENTES_POR_BUSCA,
    select: { id: true, chave: true, ambiente: true, contaPagarId: true, notaCompraId: true },
  });
  for (const n of semXml) {
    const xml = await xmlCompleto(ambienteDaNota(n.ambiente), n.chave);
    if (!xml) continue;
    const conferido = conferirXml(xml, n.chave, cnpj);
    if (conferido === "outro_destinatario" && !n.contaPagarId && !n.notaCompraId) {
      // A empresa era só a transportadora: a nota sai da lista
      await prisma.notaRecebida.delete({ where: { id: n.id } });
      c.atualizadas++;
      continue;
    }
    if (conferido !== "ok") continue;
    await prisma.notaRecebida.update({ where: { id: n.id }, data: { xml, xmlCompleto: true } });
    c.atualizadas++;
  }

  const processando = await prisma.notaRecebida.findMany({
    where: { empresaId, tipo: "NFE", manifestacaoSituacao: "PROCESSANDO", manifestacao: { not: "CIENCIA" } },
    orderBy: { manifestacaoEm: "asc" }, take: MAX_PENDENTES_POR_BUSCA,
    select: { id: true, chave: true, ambiente: true, manifestacao: true },
  });
  for (const n of processando) {
    const e = lerEventoManifestacao(await consultarManifestacaoNfe(ambienteDaNota(n.ambiente), n.chave));
    if (!e || e.manifestacao !== n.manifestacao || e.situacao === "PROCESSANDO") continue;
    await prisma.notaRecebida.update({
      where: { id: n.id },
      data: { manifestacaoSituacao: e.situacao, manifestacaoResposta: e.resposta, ...(e.em ? { manifestacaoEm: e.em } : {}) },
    });
    c.atualizadas++;
  }
}

/**
 * A manifestação conclusiva da empresa. Só a NF-e da empresa, autorizada, sem outra conclusiva registrada ou em
 * andamento e dentro do prazo. Fica "PROCESSANDO" até a busca seguinte conferir a resposta da SEFAZ.
 */
export async function manifestar(empresaId: string, notaId: string, operacao: ManifestacaoConclusiva, justificativa?: string | null) {
  const n = await prisma.notaRecebida.findFirst({
    where: { id: notaId, empresaId },
    select: { id: true, tipo: true, chave: true, ambiente: true, situacaoFiscal: true, dataEmissao: true, manifestacao: true, manifestacaoSituacao: true },
  });
  if (!n) throw new ErroRecebidas("Nota não encontrada. Atualize a página.", 404);
  const motivo = motivoNaoManifestar({ ...n, cancelada: n.situacaoFiscal === "CANCELADA" });
  if (motivo) throw new ErroRecebidas(motivo, 409);
  const just = operacao === "NAO_REALIZADA" ? (justificativa ?? "").trim() : null;
  if (operacao === "NAO_REALIZADA") {
    const erro = erroJustificativa(just);
    if (erro) throw new ErroRecebidas(erro, 400);
  }
  // Marca antes de chamar: dois cliques ao mesmo tempo não mandam duas manifestações
  const marcou = await prisma.notaRecebida.updateMany({
    where: { id: n.id, empresaId, OR: [{ manifestacaoSituacao: null }, { manifestacaoSituacao: { not: "PROCESSANDO" } }, { manifestacao: "CIENCIA" }] },
    data: { manifestacao: operacao, manifestacaoSituacao: "PROCESSANDO", manifestacaoEm: new Date(), manifestacaoResposta: null, manifestacaoJustificativa: just },
  });
  if (marcou.count !== 1) throw new ErroRecebidas("A manifestação enviada ainda está com a SEFAZ.", 409);
  try {
    await manifestarNfe(ambienteDaNota(n.ambiente), n.chave, OPERACAO_PLUGNOTAS[operacao], just);
  } catch (e) {
    if (e instanceof ErroPlugNotas) {
      // Não chegou à SEFAZ: volta ao que era, com o motivo à vista
      await prisma.notaRecebida.update({
        where: { id: n.id },
        data: {
          manifestacao: n.manifestacao, manifestacaoSituacao: n.manifestacaoSituacao,
          manifestacaoResposta: e.message.slice(0, 500), manifestacaoJustificativa: null,
        },
      });
      throw new ErroRecebidas(e.message, e.status >= 500 ? 502 : 422);
    }
    throw e;
  }
  return { ok: true };
}
