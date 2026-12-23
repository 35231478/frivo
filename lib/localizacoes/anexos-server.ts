/**
 * Os anexos do local, com o mesmo desenho dos anexos do fornecedor: a empresa vem sempre da sessão e o arquivo segue
 * lib/arquivos. Ver = ver clientes; enviar e excluir = editar clientes (as permissões do próprio local).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";

export const SELECT_ANEXO_LOCAL = { id: true, nome: true, tipo: true, tamanho: true, criadoEm: true } satisfies Prisma.UnidadeAnexoSelect;
export const SELECT_ARQUIVO_ANEXO_LOCAL = { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true } satisfies Prisma.UnidadeAnexoSelect;

/** A sessão que pode ver ou gravar os dados do local, ou a resposta de recusa */
export async function exigirLocal(acao: "visualizar" | "editar") {
  const guard = await exigirPermissao("clientes", acao);
  if (guard.erro) return { resposta: guard.resposta };
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return { resposta: bloqueio };
  return { usuario: guard.session.user! };
}

export const localDaEmpresa = (empresaId: string, id: string) =>
  prisma.unidade.findFirst({ where: { id, empresaId }, select: { id: true, nome: true, criadoEm: true } });

/** A tabela ainda não existe no banco (o SQL do lote não foi rodado) */
export const semTabela = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2021" || e.code === "P2022");

/** Os anexos do local, o mais novo primeiro. null = o banco ainda não tem a tabela */
export async function anexosDoLocal(empresaId: string, unidadeId: string) {
  try {
    return await prisma.unidadeAnexo.findMany({ where: { unidadeId, empresaId }, select: SELECT_ANEXO_LOCAL, orderBy: [{ criadoEm: "desc" }, { id: "desc" }] });
  } catch (e) { if (semTabela(e)) return null; throw e; }
}
