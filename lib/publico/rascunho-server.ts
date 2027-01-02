import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { metadataDaEmpresa } from "@/lib/publico/previa-server";
import { textoEmRevisao, type DocumentoDoLink } from "@/lib/publico/textos-do-link";
import { escritorioLogado } from "@/lib/publico/validade-server";

/**
 * Decisão de 01/01/2027: o link de um documento em RASCUNHO (ainda não enviado, reaberto pela empresa ou devolvido pelo
 * cliente) mostra só o aviso a quem não é da empresa. Quem está logado nela continua vendo a prévia. Enviado, o mesmo
 * link abre o documento.
 */
export async function rascunhoParaQuemAbre(doc: { status: string; empresaId: string }): Promise<boolean> {
  return doc.status === "RASCUNHO" && !(await escritorioLogado(doc.empresaId));
}

const DA_OBRA = { situacao: true, empresaId: true, projeto: { select: { ativo: true } } } as const;
const daObra = (d: { situacao: string; empresaId: string; projeto: { ativo: boolean } } | null) => (d?.projeto.ativo ? { status: d.situacao, empresaId: d.empresaId } : null);
const PELO_TOKEN: Record<DocumentoDoLink, (tokenPublico: string) => Promise<{ status: string; empresaId: string } | null>> = {
  orcamento: (tokenPublico) => prisma.orcamento.findUnique({ where: { tokenPublico }, select: { status: true, empresaId: true } }),
  fatura: (tokenPublico) => prisma.medicao.findUnique({ where: { tokenPublico }, select: { status: true, empresaId: true } }),
  medicao: async (tokenPublico) => daObra(await prisma.projetoMedicao.findUnique({ where: { tokenPublico }, select: DA_OBRA })),
  aditivo: async (tokenPublico) => daObra(await prisma.projetoAditivo.findUnique({ where: { tokenPublico }, select: DA_OBRA })),
};

/** O título da aba e a prévia do link dizem o mesmo que a página. null = não é o caso, vale o título de sempre */
export async function metadataDoRascunho(tipo: DocumentoDoLink, token: string): Promise<Metadata | null> {
  const d = token && token.length <= 200 ? await PELO_TOKEN[tipo](token) : null;
  return d && (await rascunhoParaQuemAbre(d)) ? metadataDaEmpresa(d.empresaId, { titulo: textoEmRevisao(null, tipo).titulo }) : null;
}
