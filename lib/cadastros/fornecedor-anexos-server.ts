/**
 * ANEXOS DO FORNECEDOR (paridade com o Conta Azul): contrato, tabela de preços, certidões no cadastro do fornecedor. O
 * mesmo desenho dos anexos da conta a pagar: a empresa vem sempre da sessão, o fornecedor e o anexo são conferidos por
 * ela (outra empresa = 404) e o arquivo segue lib/arquivos (fora do banco; sem armazenamento, no banco e pendente).
 * Quem vê e quem grava: as mesmas permissões do cadastro (lib/cadastros/registro › fornecedores).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CADASTROS } from "@/lib/cadastros/registro";
import { exigirCadastro } from "@/lib/cadastros/rotas";

/**
 * Ver os anexos = ver a lista de fornecedores ("listar"); enviar e tirar = editar o fornecedor. A mesma checagem da
 * rota genérica dos cadastros (permissão e módulo desligado); o perfil somente leitura nem chega a gravar (middleware).
 */
export const exigirAnexosFornecedor = (acao: "ver" | "gravar") => exigirCadastro(CADASTROS.fornecedores, acao === "ver" ? "listar" : "editar");

export const SELECT_ANEXO_FORNECEDOR = { id: true, nome: true, tipo: true, tamanho: true, criadoEm: true } satisfies Prisma.FornecedorAnexoSelect;
export const SELECT_ARQUIVO_ANEXO_FORNECEDOR = { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true } satisfies Prisma.FornecedorAnexoSelect;

export function fornecedorDaEmpresa(empresaId: string, id: string) {
  return prisma.fornecedor.findFirst({ where: { id, empresaId }, select: { id: true } });
}

/** Os anexos do fornecedor, o mais novo primeiro (como os do cliente) */
export function anexosDoFornecedor(empresaId: string, fornecedorId: string) {
  return prisma.fornecedorAnexo.findMany({ where: { fornecedorId, empresaId }, select: SELECT_ANEXO_FORNECEDOR, orderBy: [{ criadoEm: "desc" }, { id: "desc" }] });
}
