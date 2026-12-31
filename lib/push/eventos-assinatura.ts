/**
 * O aviso ao RH: o colaborador assinou ou recusou à distância (link da admissão, link do documento ou app). Um por
 * acontecimento, para quem tem a permissão. O documento disciplinar avisa só quem pode ver esse documento.
 */
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { ehSensivel } from "@/lib/documentos/modelos";
import { obrigatoriosPendentes, situacaoDoDocumento } from "@/lib/admissao/fila";
import { plural } from "@/lib/texto/plural";
import { enviarPush, quemSao, usuariosDaEmpresa } from "@/lib/push/servidor";
import { msgAssinatura, type QuemRecebe } from "@/lib/push/tipos";

const tem = (q: QuemRecebe, modulo: string, acao: Parameters<typeof pode>[2]) => pode(q.permissoes, modulo, acao, q.role ?? undefined);
const comAcesso = async (empresaId: string, vale: (q: QuemRecebe) => boolean) => [...(await quemSao(empresaId, await usuariosDaEmpresa(empresaId)))].filter(([, q]) => vale(q)).map(([id]) => id);
const naAdmissao = (q: QuemRecebe) => tem(q, "admissao", "gerenciar");
const urlDaAdmissao = (nome: string) => `/admissoes?q=${encodeURIComponent(nome)}`;

/** Os documentos da admissão que ainda valem, para dizer o que falta */
async function pendencias(empresaId: string, admissaoId: string) {
  const docs = await prisma.documentoEmitido.findMany({ where: { empresaId, admissaoId, canceladoEm: null }, select: { id: true, titulo: true, obrigatorio: true, assinaturaEm: true, recusadoEm: true } });
  const itens = docs.map((d) => ({ id: d.id, titulo: d.titulo, obrigatorio: d.obrigatorio, situacao: situacaoDoDocumento(d), em: null, motivo: null }));
  return { obrigatorios: itens.filter((i) => i.obrigatorio).length, faltam: obrigatoriosPendentes(itens).length };
}

/** O contrato assinado pelo link. Só com a assinatura reforçada: sem ela, os avisos são os de sempre. */
export async function notificarContrato(empresaId: string, admissaoId: string) {
  const a = await prisma.admissao.findFirst({ where: { id: admissaoId, empresaId, assinaturaEm: { not: null }, prova: { assinadaEm: { not: null } } }, select: { id: true, empresaId: true, colaborador: { select: { nome: true } } } });
  if (!a) return null;
  const { faltam } = await pendencias(empresaId, a.id);
  return enviarPush({
    empresaId: a.empresaId, tipo: "ASSINATURA", alcance: "escritorio", usuarios: await comAcesso(a.empresaId, naAdmissao), chave: `admissao-contrato:${a.id}`,
    mensagem: msgAssinatura({ titulo: "Contrato assinado", nome: a.colaborador.nome, detalhe: faltam ? `falta assinar ${plural(faltam, "documento", "documentos")}` : null, url: urlDaAdmissao(a.colaborador.nome), tag: `admissao-${a.id}` }),
  });
}

/**
 * Um documento assinado ou recusado. Na admissão, os obrigatórios viram um aviso só, quando o último é assinado; a recusa e o
 * voluntário avisam cada um.
 */
export async function notificarDocumento(empresaId: string, documentoId: string) {
  const d = await prisma.documentoEmitido.findFirst({
    where: { id: documentoId, empresaId, canceladoEm: null },
    select: { id: true, tipo: true, titulo: true, obrigatorio: true, assinaturaEm: true, recusadoEm: true, admissaoId: true, loteId: true, colaborador: { select: { id: true, nome: true } } },
  });
  if (!d || (!d.assinaturaEm && !d.recusadoEm)) return null;
  const nome = d.colaborador.nome, doc = (q: QuemRecebe) => tem(q, "documentos", "criar") && (!ehSensivel(d.tipo) || tem(q, "documentos", "disciplinar"));
  if (d.admissaoId && d.obrigatorio) {
    const { obrigatorios, faltam } = await pendencias(empresaId, d.admissaoId);
    if (faltam) return null;
    return enviarPush({
      empresaId, tipo: "ASSINATURA", alcance: "escritorio", usuarios: await comAcesso(empresaId, naAdmissao), chave: `admissao-documentos:${d.admissaoId}`,
      mensagem: msgAssinatura({ titulo: "Documentos da admissão assinados", nome, detalhe: `contrato e ${plural(obrigatorios, "obrigatório", "obrigatórios")}`, url: urlDaAdmissao(nome), tag: `admissao-${d.admissaoId}` }),
    });
  }
  return enviarPush({
    empresaId, tipo: "ASSINATURA", alcance: "escritorio", usuarios: await comAcesso(empresaId, d.admissaoId ? naAdmissao : doc), chave: `documento-${d.recusadoEm ? "recusado" : "assinado"}:${d.id}`,
    mensagem: msgAssinatura({
      titulo: `Documento ${d.recusadoEm ? "recusado" : "assinado"}: ${d.titulo}`, nome, detalhe: null, tag: `documento-${d.id}`,
      url: d.admissaoId ? urlDaAdmissao(nome) : d.loteId ? `/documentos-em-lote/${encodeURIComponent(d.loteId)}` : `/colaboradores/${encodeURIComponent(d.colaborador.id)}/editar?aba=documentos`,
    }),
  });
}
