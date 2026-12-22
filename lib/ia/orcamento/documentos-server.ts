/**
 * FRIVO IA, FASE 3 (Entrega A) — os documentos do "Elaborar com a IA" no servidor: receber em partes, conferir,
 * guardar e enviar UMA vez à área de arquivos da Anthropic (o `file_id` fica no documento e é reaproveitado em toda
 * pergunta, com cache). Tudo filtrado pela empresa E pelo orçamento: um documento de outro orçamento (ou de outra
 * empresa) não existe para quem pergunta.
 *
 *  1. iniciar: a tela anuncia nome e tamanho; o documento nasce "ENVIANDO" (nada ainda vai para a IA);
 *  2. parte: cada parte (até 3 MB, abaixo do limite de corpo da hospedagem) vai para orcamento_ia_documento_partes;
 *  3. concluir: junta as partes, decide o tipo pelos bytes (DWG recusado), conta as páginas do PDF, confere os
 *     limites (600 por PDF, 300 somadas no orçamento), guarda no armazenamento e envia o PDF à Anthropic. A planilha
 *     não vai à área de arquivos: vira texto a cada pergunta.
 *
 * O arquivo NÃO fica no banco (um projeto de 30 MB por orçamento enche o banco rápido):
 *  - armazenamento ligado (produção): guardado lá e as partes saem na hora; se a gravação falhar, o documento fica
 *    com erro, as partes saem e a pessoa envia de novo (o banco nunca vira reserva com o armazenamento ligado);
 *  - armazenamento desligado (reserva): as partes ficam só até a cópia na Anthropic existir; aí o PDF sai do banco.
 *    Continua respondendo enquanto a cópia vale (90 dias); depois disso, a pessoa envia de novo. A planilha (até 2 MB)
 *    não vai à Anthropic e fica;
 *  - envio abandonado (parado em "ENVIANDO" há 24 h) ou com erro: as partes saem.
 */
import Anthropic, { toFile } from "@anthropic-ai/sdk";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { sha256Hex } from "@/lib/arquivos/chave";
import { apagarNuncaReferenciado, guardar, lerBytes } from "@/lib/arquivos/servidor";
import { ErroPlanilha, lerPlanilhaAbas } from "@/lib/folha/planilha";
import {
  DOCUMENTOS_MAX, MIME_PDF, MSG_LIMITE_DOCUMENTOS, MSG_PAGINAS, MSG_PAGINAS_ORCAMENTO, PAGINAS_MAX_DOCUMENTO,
  PAGINAS_MAX_ORCAMENTO, PARTE_MAX_BYTES, PLANILHA_MAX_BYTES, abasComoTexto, conferirAnuncio, limparNome, partesDe,
  msgArquivoNaoGuardado, tipoDocumento, type DocumentoIA, type StatusDocumento,
} from "@/lib/ia/orcamento/documentos";

/** O arquivo fica na Anthropic por 90 dias (o máximo); passado o prazo (ou sumido), é enviado de novo */
const VALIDADE_ARQUIVO_IA_S = 90 * 24 * 3600;
const REENVIAR_DEPOIS_MS = 80 * 24 * 3600 * 1000;

export class ErroDocumentoIA extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** Cliente da área de arquivos da Anthropic (injetável nos testes) */
export type ClienteArquivosIA = Pick<Anthropic, "files">;

export const MSG_DOC_NAO_ENCONTRADO = "Documento não encontrado.";

const SELECT_DOC = {
  id: true, nome: true, mime: true, tamanho: true, paginas: true, status: true, erro: true, criadoEm: true, chaveArquivo: true,
  _count: { select: { partes: true } },
} as const;

type LinhaDoc = {
  id: string; nome: string; mime: string; tamanho: number; paginas: number | null; status: string; erro: string | null; criadoEm: Date;
  chaveArquivo: string | null;
};

/** `temPartes`: o arquivo ainda está no banco (só sem o armazenamento ligado, até a cópia na Anthropic existir) */
function paraTela(d: LinhaDoc, temPartes: boolean): DocumentoIA {
  return {
    id: d.id, nome: d.nome, mime: d.mime, tamanho: d.tamanho, paginas: d.paginas, erro: d.erro,
    status: d.status as StatusDocumento, criadoEm: d.criadoEm.toISOString(),
    guardado: d.status === "PRONTO" && (!!d.chaveArquivo || temPartes),
  };
}

const temPartes = async (documentoId: string) => (await prisma.orcamentoIaDocumentoParte.count({ where: { documentoId } })) > 0;

/** Os documentos do orçamento, do mais antigo para o mais novo (a ordem em que a IA os recebe) */
export async function listarDocumentos(empresaId: string, orcamentoId: string): Promise<DocumentoIA[]> {
  const docs = await prisma.orcamentoIaDocumento.findMany({
    where: { empresaId, orcamentoId }, orderBy: { criadoEm: "asc" }, select: SELECT_DOC,
  });
  return docs.map((d) => paraTela(d, d._count.partes > 0));
}

/** Envio parado em "ENVIANDO" por mais que isto: abandonado (a pessoa fechou a tela no meio) */
export const ENVIO_ABANDONADO_MS = 24 * 3600 * 1000;
export const MSG_ENVIO_INTERROMPIDO = "O envio foi interrompido. Exclua e envie de novo.";

/**
 * Tira do banco as partes dos envios abandonados (de qualquer empresa: é só limpeza, nada é lido nem mostrado) e marca
 * o documento com erro, para a pessoa ver o que houve. Roda a cada envio novo; nunca segura o envio.
 */
export async function limparEnviosAbandonados(agora = Date.now()): Promise<number> {
  try {
    const parados = await prisma.orcamentoIaDocumento.findMany({
      where: { status: "ENVIANDO", criadoEm: { lt: new Date(agora - ENVIO_ABANDONADO_MS) } }, select: { id: true }, take: 200,
    });
    if (!parados.length) return 0;
    const ids = parados.map((d) => d.id);
    await prisma.$transaction([
      prisma.orcamentoIaDocumentoParte.deleteMany({ where: { documentoId: { in: ids } } }),
      prisma.orcamentoIaDocumento.updateMany({ where: { id: { in: ids }, status: "ENVIANDO" }, data: { status: "ERRO", erro: MSG_ENVIO_INTERROMPIDO } }),
    ]);
    return ids.length;
  } catch (e) {
    console.error("[ia-orcamento] limpeza dos envios abandonados falhou:", e instanceof Error ? e.message : e);
    return 0;
  }
}

async function documentoDoOrcamento(empresaId: string, orcamentoId: string, documentoId: string) {
  const d = await prisma.orcamentoIaDocumento.findFirst({ where: { id: documentoId, empresaId, orcamentoId } });
  if (!d) throw new ErroDocumentoIA(MSG_DOC_NAO_ENCONTRADO, 404);
  return d;
}

export async function iniciarDocumento(op: {
  empresaId: string; orcamentoId: string; usuarioId: string; nome: string; tamanho: number;
}): Promise<{ documento: DocumentoIA; partes: number; parteMaxBytes: number }> {
  const nome = limparNome(op.nome);
  const erro = conferirAnuncio(nome, op.tamanho);
  if (erro) throw new ErroDocumentoIA(erro);
  await limparEnviosAbandonados();
  const ativos =await prisma.orcamentoIaDocumento.count({ where: { empresaId: op.empresaId, orcamentoId: op.orcamentoId, status: { not: "ERRO" } } });
  if (ativos >= DOCUMENTOS_MAX) throw new ErroDocumentoIA(MSG_LIMITE_DOCUMENTOS);
  const d = await prisma.orcamentoIaDocumento.create({
    data: {
      empresaId: op.empresaId, orcamentoId: op.orcamentoId, nome, tamanho: op.tamanho, criadoPorId: op.usuarioId,
      // o tipo de verdade é decidido pelos bytes na conclusão
      mime: /\.pdf$/i.test(nome) ? MIME_PDF : "application/octet-stream",
    },
    select: SELECT_DOC,
  });
  return { documento: paraTela(d, false), partes: partesDe(op.tamanho), parteMaxBytes: PARTE_MAX_BYTES };
}

export async function receberParte(op: {
  empresaId: string; orcamentoId: string; documentoId: string; ordem: number; bytes: Uint8Array;
}): Promise<{ recebidas: number }> {
  const d = await documentoDoOrcamento(op.empresaId, op.orcamentoId, op.documentoId);
  if (d.status !== "ENVIANDO") throw new ErroDocumentoIA("Este documento já foi concluído.", 409);
  const total = partesDe(d.tamanho);
  if (!Number.isInteger(op.ordem) || op.ordem < 0 || op.ordem >= total) throw new ErroDocumentoIA("Parte fora da ordem.");
  if (op.bytes.length === 0 || op.bytes.length > PARTE_MAX_BYTES) throw new ErroDocumentoIA("Parte com tamanho inválido.");
  await prisma.orcamentoIaDocumentoParte.upsert({
    where: { documentoId_ordem: { documentoId: d.id, ordem: op.ordem } },
    create: { documentoId: d.id, ordem: op.ordem, bytes: Buffer.from(op.bytes) },
    update: { bytes: Buffer.from(op.bytes) },
  });
  return { recebidas: await prisma.orcamentoIaDocumentoParte.count({ where: { documentoId: d.id } }) };
}

/** Páginas do PDF (null: danificado ou protegido por senha) */
export async function contarPaginas(bytes: Uint8Array): Promise<number | null> {
  try {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
    return pdf.getPageCount();
  } catch {
    return null;
  }
}

async function falhar(documentoId: string, erro: string, status = 400): Promise<never> {
  await prisma.$transaction([
    prisma.orcamentoIaDocumentoParte.deleteMany({ where: { documentoId } }),
    prisma.orcamentoIaDocumento.update({ where: { id: documentoId }, data: { status: "ERRO", erro } }),
  ]);
  throw new ErroDocumentoIA(erro, status);
}

export async function concluirDocumento(op: {
  empresaId: string; orcamentoId: string; documentoId: string; cliente?: ClienteArquivosIA;
}): Promise<DocumentoIA> {
  const d = await documentoDoOrcamento(op.empresaId, op.orcamentoId, op.documentoId);
  if (d.status === "PRONTO") return paraTela(d, await temPartes(d.id));
  if (d.status !== "ENVIANDO") throw new ErroDocumentoIA(d.erro ?? "Documento com erro. Exclua e envie de novo.", 409);

  const partes = await prisma.orcamentoIaDocumentoParte.findMany({ where: { documentoId: d.id }, orderBy: { ordem: "asc" }, select: { ordem: true, bytes: true } });
  const total = partesDe(d.tamanho);
  if (partes.length !== total || partes.some((p, i) => p.ordem !== i)) throw new ErroDocumentoIA("Faltam partes do arquivo. Envie de novo.", 409);
  const bytes = new Uint8Array(Buffer.concat(partes.map((p) => Buffer.from(p.bytes))));
  if (bytes.length !== d.tamanho) return falhar(d.id, "O arquivo chegou incompleto. Envie de novo.");

  const tipo = tipoDocumento(bytes, d.nome);
  if (!tipo.ok) return falhar(d.id, tipo.erro);

  let paginas: number | null = null;
  if (tipo.mime === MIME_PDF) {
    paginas = await contarPaginas(bytes);
    if (paginas == null) return falhar(d.id, "PDF danificado ou protegido por senha. Envie uma cópia sem senha.");
    if (paginas > PAGINAS_MAX_DOCUMENTO) return falhar(d.id, MSG_PAGINAS);
    const somadas = await prisma.orcamentoIaDocumento.aggregate({
      where: { empresaId: op.empresaId, orcamentoId: op.orcamentoId, status: "PRONTO", id: { not: d.id } }, _sum: { paginas: true },
    });
    if ((somadas._sum.paginas ?? 0) + paginas > PAGINAS_MAX_ORCAMENTO) return falhar(d.id, MSG_PAGINAS_ORCAMENTO);
  } else {
    try {
      // Todas as abas: a planilha do cliente costuma ter capa numa aba e os quantitativos em outra
      const abas = lerPlanilhaAbas(Buffer.from(bytes), d.nome, PLANILHA_MAX_BYTES);
      if (!abasComoTexto(abas).texto) return falhar(d.id, "A planilha está vazia.");
    } catch (e) {
      return falhar(d.id, e instanceof ErroPlanilha ? e.message : "Não foi possível ler a planilha.");
    }
  }

  // Guarda fora do banco. Armazenamento ligado e a gravação falhou: erro e as partes saem (o banco não vira reserva).
  // Desligado: as partes ficam até a cópia na Anthropic existir (abaixo)
  const g = await guardar(op.empresaId, "orcamento-anexo", bytes, tipo.mime);
  if (!g.ok && g.motivo === "falhou") return falhar(d.id, MSG_FALHA_GUARDAR, 503);
  const pronto = await prisma.$transaction(async (tx) => {
    if (g.ok) await tx.orcamentoIaDocumentoParte.deleteMany({ where: { documentoId: d.id } });
    return tx.orcamentoIaDocumento.update({
      where: { id: d.id },
      data: { status: "PRONTO", erro: null, mime: tipo.mime, paginas, sha256: sha256Hex(bytes), chaveArquivo: g.ok ? g.chave : null },
    });
  }).catch(async (e) => {
    if (g.ok) await apagarNuncaReferenciado(g.chave);
    throw e;
  });

  // Envia o PDF à Anthropic já aqui (a primeira pergunta não espera o envio). Falhou: tenta de novo na pergunta
  if (tipo.mime === MIME_PDF && (op.cliente || process.env.ANTHROPIC_API_KEY)) {
    await garantirArquivoIa(pronto, bytes, op.cliente).catch((e) => {
      console.error("[ia-orcamento] envio do PDF à Anthropic falhou (tenta na pergunta):", e instanceof Error ? e.message : e);
    });
  }
  return paraTela(pronto, !g.ok && (await temPartes(pronto.id)));
}

export const MSG_FALHA_GUARDAR = "Não foi possível guardar o arquivo. Envie de novo.";

/** Os bytes do documento pronto: do armazenamento (com chave) ou das partes */
export async function bytesDoDocumento(d: { id: string; chaveArquivo: string | null }): Promise<Uint8Array | null> {
  if (d.chaveArquivo) return lerBytes({ conteudo: "", chaveArquivo: d.chaveArquivo });
  const partes = await prisma.orcamentoIaDocumentoParte.findMany({ where: { documentoId: d.id }, orderBy: { ordem: "asc" }, select: { bytes: true } });
  return partes.length ? new Uint8Array(Buffer.concat(partes.map((p) => Buffer.from(p.bytes)))) : null;
}

/** O arquivo de um documento pronto, para abrir no navegador (o link da citação vai com #page=N) */
export async function arquivoDoDocumento(empresaId: string, orcamentoId: string, documentoId: string) {
  const d = await documentoDoOrcamento(empresaId, orcamentoId, documentoId);
  const bytes = d.status === "PRONTO" ? await bytesDoDocumento(d) : null;
  if (!bytes) throw new ErroDocumentoIA(MSG_DOC_NAO_ENCONTRADO, 404);
  return { nome: d.nome, mime: d.mime, bytes };
}

type DocParaIa = { id: string; nome: string; mime: string; chaveArquivo: string | null; iaArquivoId: string | null; iaArquivoEm: Date | null };

/**
 * O `file_id` do PDF na Anthropic: o guardado, enquanto estiver no prazo; senão envia (de novo) e guarda.
 * `bytes` opcional (na conclusão já estão na memória).
 * Sem o armazenamento ligado, o PDF sai do banco assim que a cópia existe; depois disso a cópia é usada até o último
 * dia de validade, e vencida pede um envio novo.
 */
export async function garantirArquivoIa(d: DocParaIa, bytes?: Uint8Array, cliente?: ClienteArquivosIA, agora = Date.now()): Promise<string> {
  const idade = d.iaArquivoId && d.iaArquivoEm ? agora - d.iaArquivoEm.getTime() : null;
  if (d.iaArquivoId && idade != null && idade < REENVIAR_DEPOIS_MS) return d.iaArquivoId;
  const conteudo = bytes ?? (await bytesDoDocumento(d));
  if (!conteudo) {
    // Sem o arquivo no Frivo (reserva): a cópia ainda vale? Usa até o fim (1 dia de folga antes de vencer)
    if (d.iaArquivoId && idade != null && idade < VALIDADE_ARQUIVO_IA_S * 1000 - 24 * 3600 * 1000) return d.iaArquivoId;
    throw new ErroDocumentoIA(msgArquivoNaoGuardado(d.nome), 409);
  }
  const c = cliente ?? new Anthropic({ timeout: 120_000, maxRetries: 1 });
  const enviado = await c.files.upload({
    file: await toFile(Buffer.from(conteudo), d.nome, { type: d.mime }),
    expires_in_seconds: VALIDADE_ARQUIVO_IA_S,
  });
  await prisma.$transaction([
    prisma.orcamentoIaDocumento.update({ where: { id: d.id }, data: { iaArquivoId: enviado.id, iaArquivoEm: new Date(agora) } }),
    // Reserva (sem armazenamento): a cópia existe, o PDF sai do banco
    ...(d.chaveArquivo ? [] : [prisma.orcamentoIaDocumentoParte.deleteMany({ where: { documentoId: d.id } })]),
  ]);
  // o anterior (vencido) sai da Anthropic
  if (d.iaArquivoId && d.iaArquivoId !== enviado.id) await c.files.delete(d.iaArquivoId).catch(() => {});
  return enviado.id;
}

/** O documento como texto (planilha): "Linha N: ...", com "Aba X:" antes de cada aba quando há mais de uma */
export async function textoDaPlanilha(d: { id: string; nome: string; chaveArquivo: string | null }): Promise<{ texto: string; cortada: boolean } | null> {
  const bytes = await bytesDoDocumento(d);
  if (!bytes) return null;
  try {
    return abasComoTexto(lerPlanilhaAbas(Buffer.from(bytes), d.nome, PLANILHA_MAX_BYTES));
  } catch {
    return null;
  }
}

/**
 * O orçamento foi excluído (cancelado): apaga as cópias dos documentos na Anthropic. Os documentos e a conversa ficam no
 * Frivo, como os anexos (reaberto, o PDF volta a subir na próxima pergunta). Nunca lança: não segura o cancelamento.
 */
export async function apagarCopiasIaDoOrcamento(empresaId: string, orcamentoId: string, cliente?: ClienteArquivosIA): Promise<number> {
  try {
    const docs = await prisma.orcamentoIaDocumento.findMany({
      where: { empresaId, orcamentoId, iaArquivoId: { not: null } }, select: { id: true, iaArquivoId: true },
    });
    if (!docs.length) return 0;
    // Esquece o file_id antes: mesmo se a Anthropic falhar agora, o arquivo de lá vence sozinho (90 dias) e nunca é reusado
    await prisma.orcamentoIaDocumento.updateMany({ where: { id: { in: docs.map((d) => d.id) } }, data: { iaArquivoId: null, iaArquivoEm: null } });
    if (!cliente && !process.env.ANTHROPIC_API_KEY) return 0;
    const c = cliente ?? new Anthropic({ timeout: 20_000, maxRetries: 1 });
    const r = await Promise.allSettled(docs.map((d) => c.files.delete(d.iaArquivoId!)));
    return r.filter((x) => x.status === "fulfilled").length;
  } catch (e) {
    console.error("[ia-orcamento] não foi possível apagar as cópias na Anthropic:", e instanceof Error ? e.message : e);
    return 0;
  }
}

/**
 * Exclui o documento: a linha (com as partes) e a cópia na Anthropic. O arquivo guardado fica no armazenamento,
 * como em todo o Frivo (o que já foi referenciado nunca se apaga; apagarNuncaReferenciado só desfaz envio falho).
 */
export async function excluirDocumento(op: {
  empresaId: string; orcamentoId: string; documentoId: string; cliente?: ClienteArquivosIA;
}): Promise<void> {
  const d = await documentoDoOrcamento(op.empresaId, op.orcamentoId, op.documentoId);
  await prisma.orcamentoIaDocumento.delete({ where: { id: d.id } });
  if (d.iaArquivoId && (op.cliente || process.env.ANTHROPIC_API_KEY)) {
    const c = op.cliente ?? new Anthropic({ timeout: 20_000, maxRetries: 1 });
    await c.files.delete(d.iaArquivoId).catch(() => {});
  }
}
