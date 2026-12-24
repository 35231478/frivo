/**
 * Documentos da empresa (Licitações, fase 1) — o cofre no servidor. Tudo filtrado pela empresa da sessão.
 *
 *  - Renovar = cadastrar o documento novo apontando o anterior (`renovaId`): o anterior sai da lista (situação
 *    ANTERIOR) e fica no histórico com o arquivo dele. Excluir o novo devolve o anterior à lista.
 *  - O responsável é uma pessoa ATIVA da própria empresa.
 *  - O arquivo vai para o armazenamento (como o da ART); se ele falhar, fica no banco e pendente.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, type ArquivoValidado } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar, type LinhaArquivo } from "@/lib/arquivos/servidor";
import { diaCivilDeChave } from "@/lib/fuso";
import {
  AVISO_DIAS_PADRAO, nomeDoDocumento, situacaoDocumento, sitesDoBanco,
  type ConfigDocumentosInput, type DocumentoInput, type SituacaoDocumento,
} from "@/lib/documentos-empresa/regras";
import { GRUPOS_DOCUMENTO, siteDeEmissao, tipoDocumento, type GrupoDocumento } from "@/lib/documentos-empresa/tipos";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

export class ErroDocumento extends Error {
  constructor(message: string, public status = 400, public campos?: Record<string, string>) { super(message); }
}

type Tx = Prisma.TransactionClient | typeof prisma;
const data = (v: string | null | undefined) => (v ? diaCivilDeChave(v) : null);
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

// ---------------------------------------------------------------------------------------------------------------
// Configuração

export interface ConfigDocumentos { avisoDias: number; sites: Record<string, string> }

export async function configDocumentos(empresaId: string, tx: Tx = prisma): Promise<ConfigDocumentos> {
  const c = await tx.documentoEmpresaConfig.findUnique({ where: { empresaId }, select: { avisoDias: true, sites: true } });
  return { avisoDias: c?.avisoDias ?? AVISO_DIAS_PADRAO, sites: sitesDoBanco(c?.sites) };
}

export async function salvarConfigDocumentos(empresaId: string, c: ConfigDocumentosInput): Promise<ConfigDocumentos> {
  const d = { avisoDias: c.avisoDias, sites: c.sites };
  await prisma.documentoEmpresaConfig.upsert({ where: { empresaId }, update: d, create: { empresaId, ...d } });
  return configDocumentos(empresaId);
}

// ---------------------------------------------------------------------------------------------------------------
// Leitura

export interface DocumentoLinha {
  id: string;
  tipo: string;
  nome: string;
  grupo: GrupoDocumento;
  numero: string | null;
  emitidoEm: string | null;
  validoAte: string | null;
  responsavelId: string | null;
  responsavelNome: string | null;
  observacao: string | null;
  arquivo: { nome: string; tamanho: number } | null;
  situacao: SituacaoDocumento;
  dias: number | null;
  /** O site do Emitir (o da empresa ou o padrão do tipo); null: não há */
  site: string | null;
  substituidoEm: string | null;
  criadoEm: string;
}

const SELECT_LINHA = {
  id: true, tipo: true, nome: true, numero: true, emitidoEm: true, validoAte: true, responsavelId: true, observacao: true,
  arquivoNome: true, arquivoTamanho: true, substituidoPorId: true, substituidoEm: true, criadoEm: true,
  responsavel: { select: { nome: true } },
} as const;

const ORDEM_GRUPO = new Map(GRUPOS_DOCUMENTO.map((g, i) => [g, i]));

/** Os documentos ATUAIS da empresa (com `anteriores`, também os já renovados), na ordem do edital: grupo, nome */
export async function listarDocumentos(empresaId: string, op: { anteriores?: boolean; agora?: Date } = {}): Promise<{ documentos: DocumentoLinha[]; config: ConfigDocumentos }> {
  const config = await configDocumentos(empresaId);
  const linhas = await prisma.documentoEmpresa.findMany({
    where: { empresaId, ...(op.anteriores ? {} : { substituidoPorId: null }) },
    select: SELECT_LINHA,
    orderBy: [{ validoAte: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }],
  });
  const documentos = linhas.map((l): DocumentoLinha => {
    const s = situacaoDocumento(l.validoAte, !!l.substituidoPorId, config.avisoDias, op.agora);
    return {
      id: l.id, tipo: l.tipo, nome: l.nome, grupo: tipoDocumento(l.tipo)?.grupo ?? "OUTROS", numero: l.numero,
      emitidoEm: iso(l.emitidoEm), validoAte: iso(l.validoAte), responsavelId: l.responsavelId, responsavelNome: l.responsavel?.nome ?? null,
      observacao: l.observacao, arquivo: l.arquivoNome ? { nome: l.arquivoNome, tamanho: l.arquivoTamanho ?? 0 } : null,
      situacao: s.situacao, dias: s.dias, site: siteDeEmissao(l.tipo, config.sites),
      substituidoEm: l.substituidoEm ? l.substituidoEm.toISOString() : null, criadoEm: l.criadoEm.toISOString(),
    };
  });
  // Estável: dentro do grupo, por nome; o atual antes do anterior
  documentos.sort((a, b) => (ORDEM_GRUPO.get(a.grupo)! - ORDEM_GRUPO.get(b.grupo)!) || a.nome.localeCompare(b.nome, "pt-BR") || Number(a.situacao === "ANTERIOR") - Number(b.situacao === "ANTERIOR"));
  return { documentos, config };
}

/** As pessoas que podem ser responsáveis: ativas, da empresa */
export async function pessoasDaEmpresa(empresaId: string): Promise<{ id: string; nome: string }[]> {
  return prisma.usuario.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } });
}

// ---------------------------------------------------------------------------------------------------------------
// Gravação

async function conferirResponsavel(tx: Tx, empresaId: string, responsavelId: string | null) {
  if (responsavelId && !(await tx.usuario.findFirst({ where: { id: responsavelId, empresaId, ativo: true }, select: { id: true } }))) {
    throw new ErroDocumento("Responsável não encontrado. Atualize a página.", 404, { responsavelId: "Escolha uma pessoa da empresa." });
  }
}

async function camposArquivo(empresaId: string, arquivo: ArquivoValidado | null | undefined) {
  if (!arquivo) return { g: null, campos: {} };
  const g = await guardar(empresaId, "documento-empresa", decodificarDataUrl(arquivo.conteudo) ?? new Uint8Array(), arquivo.tipo);
  return { g: g.ok ? g : null, campos: { arquivoNome: arquivo.nome.slice(0, 200), arquivoTipo: arquivo.tipo, arquivoTamanho: arquivo.tamanho, ...camposDoArquivo(g, arquivo.conteudo) } };
}

const dadosDocumento = (d: DocumentoInput) => ({
  tipo: d.tipo, nome: nomeDoDocumento(d.tipo, d.nome), numero: d.numero, emitidoEm: data(d.emitidoEm), validoAte: data(d.validoAte),
  responsavelId: d.responsavelId, observacao: d.observacao,
});

export async function criarDocumento(empresaId: string, usuarioId: string | null, d: DocumentoInput, arquivo?: ArquivoValidado | null): Promise<{ id: string }> {
  await conferirResponsavel(prisma, empresaId, d.responsavelId);
  if (d.renovaId) {
    const anterior = await prisma.documentoEmpresa.findFirst({ where: { id: d.renovaId, empresaId }, select: { substituidoPorId: true } });
    if (!anterior) throw new ErroDocumento("Documento a renovar não encontrado. Atualize a página.", 404);
    if (anterior.substituidoPorId) throw new ErroDocumento("Este documento já foi renovado. Atualize a página.", 409);
  }
  const { g, campos } = await camposArquivo(empresaId, arquivo);
  return criarComArquivo([g], () => prisma.$transaction(async (tx) => {
    const novo = await tx.documentoEmpresa.create({ data: { empresaId, criadoPorId: usuarioId, ...dadosDocumento(d), ...campos }, select: { id: true } });
    if (d.renovaId) {
      // Só o que ainda não foi renovado (duas renovações ao mesmo tempo: a segunda desfaz tudo)
      const r = await tx.documentoEmpresa.updateMany({ where: { id: d.renovaId, empresaId, substituidoPorId: null }, data: { substituidoPorId: novo.id, substituidoEm: new Date() } });
      if (!r.count) throw new ErroDocumento("Este documento já foi renovado. Atualize a página.", 409);
    }
    return novo;
  }));
}

export async function editarDocumento(empresaId: string, id: string, d: DocumentoInput, arquivo?: ArquivoValidado | null): Promise<void> {
  const atual = await prisma.documentoEmpresa.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!atual) throw new ErroDocumento("Documento não encontrado. Atualize a página.", 404);
  await conferirResponsavel(prisma, empresaId, d.responsavelId);
  const { g, campos } = await camposArquivo(empresaId, arquivo);
  await criarComArquivo([g], () => prisma.documentoEmpresa.update({ where: { id }, data: { ...dadosDocumento(d), ...campos } }));
}

/** Exclui de vez. O anterior que este tinha renovado volta a ser o atual. */
export async function excluirDocumento(empresaId: string, id: string, usuarioId?: string | null): Promise<void> {
  const atual = await prisma.documentoEmpresa.findFirst({ where: { id, empresaId }, select: { id: true, nome: true } });
  if (!atual) throw new ErroDocumento("Documento não encontrado. Atualize a página.", 404);
  await prisma.$transaction([
    prisma.documentoEmpresa.updateMany({ where: { empresaId, substituidoPorId: id }, data: { substituidoPorId: null, substituidoEm: null } }),
    prisma.documentoEmpresa.delete({ where: { id } }),
  ]);
  await registrarTrilha({ empresaId, usuarioId, grupo: "DOCUMENTO", acao: "Excluiu o documento da empresa", nome: atual.nome });
}

/** O arquivo do documento (só desta empresa) */
export async function arquivoDoDocumento(empresaId: string, id: string): Promise<(LinhaArquivo & { nome: string; tamanho: number }) | null> {
  const l = await prisma.documentoEmpresa.findFirst({ where: { id, empresaId }, select: { conteudo: true, chaveArquivo: true, arquivoTipo: true, arquivoNome: true, arquivoTamanho: true } });
  if (!l?.arquivoNome) return null;
  return { conteudo: l.conteudo, chaveArquivo: l.chaveArquivo, tipo: l.arquivoTipo, nome: l.arquivoNome, tamanho: l.arquivoTamanho ?? 0 };
}

// ---------------------------------------------------------------------------------------------------------------
// Avisos (Pendências e o sino)

export interface AvisoDocumento { id: string; nome: string; dias: number }
export interface ContagemDocumentos { documentosVencidos: number; documentosVencendo: number; documentoVencido: AvisoDocumento | null; documentoVencendo: AvisoDocumento | null }
export const SEM_DOCUMENTOS: ContagemDocumentos = { documentosVencidos: 0, documentosVencendo: 0, documentoVencido: null, documentoVencendo: null };

/** Os documentos atuais vencidos e vencendo (o mais urgente de cada para o detalhe) */
export async function contarAvisosDocumentos(empresaId: string, agora = new Date()): Promise<ContagemDocumentos> {
  const { avisoDias } = await configDocumentos(empresaId);
  const linhas = await prisma.documentoEmpresa.findMany({ where: { empresaId, substituidoPorId: null, validoAte: { not: null } }, select: { id: true, nome: true, validoAte: true } });
  const r: ContagemDocumentos = { ...SEM_DOCUMENTOS };
  for (const l of linhas) {
    const s = situacaoDocumento(l.validoAte, false, avisoDias, agora);
    const aviso = { id: l.id, nome: l.nome, dias: s.dias ?? 0 };
    if (s.situacao === "VENCENDO") { r.documentosVencendo++; if (!r.documentoVencendo || aviso.dias < r.documentoVencendo.dias) r.documentoVencendo = aviso; }
    if (s.situacao === "VENCIDO") { r.documentosVencidos++; if (!r.documentoVencido || aviso.dias > r.documentoVencido.dias) r.documentoVencido = aviso; }
  }
  return r;
}
