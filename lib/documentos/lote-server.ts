/** DOCUMENTOS EM LOTE no servidor: a lista dos envios, quem falta em cada um e o e-mail com o link. Sempre a empresa da sessão. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { formatarData } from "@/lib/utils";
import { caminhoDoDocumento, linkVale } from "@/lib/assinatura-reforcada/regras";
import { ErroDocumento, enviarParaAssinar } from "@/lib/documentos/documentos-server";
import { EMAILS_POR_VEZ, MSG_LOTE_NAO_ENCONTRADO, SITUACOES_NO_LOTE, motivoForaDoLote, situacaoNoLote, type SituacaoNoLote } from "@/lib/documentos/lote";

export const TEMPLATE_DOCUMENTO = "DOCUMENTO_ASSINAR";
const REFERENCIA = "DocumentoEmitido";
/** Duas telas mandando ao mesmo tempo: quem recebeu há pouco não recebe de novo */
const INTERVALO_EMAIL_MS = 2 * 60_000;

export interface LoteDaLista { id: string; titulo: string; criadoEm: string; criadoPor: string | null; total: number; assinados: number }

export async function listarLotes(empresaId: string, { busca = "", pagina, porPagina }: { busca?: string; pagina: number; porPagina: number }): Promise<{ total: number; lotes: LoteDaLista[] }> {
  const where: Prisma.DocumentoLoteWhereInput = { empresaId, ...(busca && { titulo: { contains: busca, mode: "insensitive" } }) };
  const [total, linhas] = await Promise.all([
    prisma.documentoLote.count({ where }),
    prisma.documentoLote.findMany({ where, orderBy: [{ criadoEm: "desc" }, { id: "asc" }], skip: (pagina - 1) * porPagina, take: porPagina, select: { id: true, titulo: true, criadoEm: true, criadoPor: { select: { nome: true } } } }),
  ]);
  const contar = async (extra: Prisma.DocumentoEmitidoWhereInput) => new Map((await prisma.documentoEmitido.groupBy({
    by: ["loteId"], where: { empresaId, loteId: { in: linhas.map((l) => l.id) }, canceladoEm: null, ...extra }, _count: { _all: true },
  })).map((g) => [g.loteId, g._count._all]));
  const [todos, assinados] = await Promise.all([contar({}), contar({ assinaturaEm: { not: null } })]);
  return { total, lotes: linhas.map((l) => ({ id: l.id, titulo: l.titulo, criadoEm: l.criadoEm.toISOString(), criadoPor: l.criadoPor?.nome ?? null, total: todos.get(l.id) ?? 0, assinados: assinados.get(l.id) ?? 0 })) };
}

export interface DocumentoDoLote {
  id: string; titulo: string; colaboradorId: string; nome: string; cargo: string | null; temEmail: boolean;
  situacao: SituacaoNoLote;
  /** Quando assinou ou foi cancelado */
  em: string | null;
  linkExpiraEm: string | null; linkVale: boolean;
  /** O último e-mail com o link */
  emailEm: string | null; emailErro: string | null;
}
export interface DetalheDoLote { id: string; titulo: string; criadoEm: string; criadoPor: string | null; total: number; assinados: number; documentos: DocumentoDoLote[] }

export async function detalheDoLote(id: string, empresaId: string, agora: Date = new Date()): Promise<DetalheDoLote | null> {
  const lote = await prisma.documentoLote.findFirst({
    where: { id, empresaId },
    select: { id: true, titulo: true, criadoEm: true, criadoPor: { select: { nome: true } }, documentos: {
      where: { empresaId }, select: { id: true, titulo: true, assinaturaEm: true, canceladoEm: true, linkToken: true, linkExpiraEm: true, colaborador: { select: { id: true, nome: true, email: true, cargo: { select: { nome: true } } } } },
    } },
  });
  if (!lote) return null;
  const registros = await prisma.emailLog.findMany({
    where: { empresaId, referenciaTipo: REFERENCIA, referenciaId: { in: lote.documentos.map((d) => d.id) } }, orderBy: { enviadoEm: "asc" }, select: { referenciaId: true, status: true, enviadoEm: true, erro: true, devolvidoEm: true },
  });
  const ultimo = new Map(registros.map((r) => [r.referenciaId, r]));
  const documentos = lote.documentos.map((d): DocumentoDoLote => {
    const situacao = situacaoNoLote(d), r = ultimo.get(d.id), saiu = r?.status === "ENVIADO" && !r.devolvidoEm;
    return {
      id: d.id, titulo: d.titulo, colaboradorId: d.colaborador.id, nome: d.colaborador.nome, cargo: d.colaborador.cargo?.nome ?? null, temEmail: !!d.colaborador.email?.trim(),
      situacao, em: (d.canceladoEm ?? d.assinaturaEm)?.toISOString() ?? null,
      linkExpiraEm: d.linkToken ? d.linkExpiraEm?.toISOString() ?? null : null, linkVale: !!d.linkToken && linkVale(d.linkExpiraEm, agora),
      emailEm: saiu ? r.enviadoEm.toISOString() : null, emailErro: r && !saiu ? (r.devolvidoEm ? "E-mail devolvido" : "Falha no envio") : null,
    };
  });
  // Quem falta primeiro; dentro de cada situação, pelo nome
  documentos.sort((a, b) => SITUACOES_NO_LOTE.indexOf(a.situacao) - SITUACOES_NO_LOTE.indexOf(b.situacao) || a.nome.localeCompare(b.nome, "pt-BR"));
  const valem = documentos.filter((d) => d.situacao !== "CANCELADO");
  return { id: lote.id, titulo: lote.titulo, criadoEm: lote.criadoEm.toISOString(), criadoPor: lote.criadoPor?.nome ?? null, total: valem.length, assinados: valem.filter((d) => d.situacao === "ASSINADO").length, documentos };
}

/** O que a tela de novo envio precisa: os modelos (com o motivo de quem não vai) e os colaboradores contratados */
export async function opcoesDoLote(empresaId: string, podeDisciplinar: boolean) {
  const [modelos, pessoas] = await Promise.all([
    prisma.documentoModelo.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, tipo: true, texto: true, temItens: true, exigeAssinatura: true, ativo: true } }),
    prisma.tecnico.findMany({ where: { empresaId, ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, cpf: true, email: true, cargo: { select: { id: true, nome: true } } } }),
  ]);
  return {
    modelos: modelos.map((m) => ({ id: m.id, nome: m.nome, tipo: m.tipo, texto: m.texto, motivo: motivoForaDoLote(m) })).filter((m) => podeDisciplinar || m.motivo !== "Documento disciplinar"),
    colaboradores: pessoas.map((p) => ({ id: p.id, nome: p.nome, cargoId: p.cargo?.id ?? null, cargo: p.cargo?.nome ?? null, temCpf: !!p.cpf?.trim(), temEmail: !!p.email?.trim() })),
  };
}

export interface EmailDoLote { id: string; ok: boolean; erro: string | null }

/**
 * Manda o link por e-mail a quem falta assinar, uns poucos por chamada. O link vencido é renovado; quem já assinou, foi
 * cancelado ou acabou de receber é pulado.
 */
export async function enviarEmailsDoLote(id: string, ator: { empresaId: string; usuarioId: string; podeDisciplinar: boolean }, ids: readonly string[], origem: string, agora: Date = new Date()): Promise<EmailDoLote[]> {
  const { empresaId } = ator;
  if (!(await prisma.documentoLote.findFirst({ where: { id, empresaId }, select: { id: true } }))) throw new ErroDocumento(MSG_LOTE_NAO_ENCONTRADO, 404);
  if (!(await emailConfigAtiva(empresaId))) throw new ErroDocumento("E-mail da empresa não configurado. Copie o link de cada colaborador.", 409);
  const docs = await prisma.documentoEmitido.findMany({
    where: { id: { in: ids.slice(0, EMAILS_POR_VEZ) }, loteId: id, empresaId, assinaturaEm: null, canceladoEm: null, recusadoEm: null },
    select: { id: true, colaborador: { select: { nome: true, email: true } } },
  });
  const recentes = new Set((await prisma.emailLog.findMany({
    where: { empresaId, referenciaTipo: REFERENCIA, referenciaId: { in: docs.map((d) => d.id) }, status: "ENVIADO", enviadoEm: { gt: new Date(agora.getTime() - INTERVALO_EMAIL_MS) } }, select: { referenciaId: true },
  })).map((r) => r.referenciaId));

  const saida: EmailDoLote[] = [];
  // Um por vez: o provedor limita os envios por segundo
  for (const d of docs) {
    const para = d.colaborador.email?.trim();
    if (recentes.has(d.id)) { saida.push({ id: d.id, ok: true, erro: null }); continue; }
    if (!para) { saida.push({ id: d.id, ok: false, erro: "Colaborador sem e-mail no cadastro" }); continue; }
    try {
      const envio = await enviarParaAssinar(d.id, empresaId, ator, agora);
      const r = await enviarEmail(empresaId, {
        tipo: TEMPLATE_DOCUMENTO, para, referenciaId: d.id, referenciaTipo: REFERENCIA,
        variaveis: { colaborador_nome: d.colaborador.nome, link_documento: `${origem}${caminhoDoDocumento(envio.token)}`, validade_link: formatarData(envio.documento.linkExpiraEm) },
      });
      saida.push({ id: d.id, ok: r.ok, erro: r.ok ? null : r.erro ?? "Falha no envio" });
    } catch (e) {
      // A pessoa assinou no meio do envio, ou o provedor falhou: os outros seguem
      if (!(e instanceof ErroDocumento)) console.error("[documentos em lote] e-mail", (e as Error)?.message);
      saida.push({ id: d.id, ok: false, erro: e instanceof ErroDocumento ? e.message : "Falha no envio" });
    }
  }
  return saida;
}

export async function faltamComEmail(id: string, empresaId: string): Promise<string[]> {
  const lote = await detalheDoLote(id, empresaId);
  if (!lote) throw new ErroDocumento(MSG_LOTE_NAO_ENCONTRADO, 404);
  return lote.documentos.filter((d) => d.situacao === "FALTA" && d.temEmail).map((d) => d.id);
}
