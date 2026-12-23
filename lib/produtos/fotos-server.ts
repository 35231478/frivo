/**
 * FOTOS DO PRODUTO: o mesmo desenho dos anexos do fornecedor. A empresa vem sempre da sessão, o produto e a foto são
 * conferidos por ela (outra empresa = 404) e o arquivo segue lib/arquivos (fora do banco; sem armazenamento, no banco e
 * pendente). Quem vê e quem grava: as mesmas permissões do cadastro do produto.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CADASTROS } from "@/lib/cadastros/registro";
import { exigirCadastro } from "@/lib/cadastros/rotas";

export const exigirFotosProduto = (acao: "ver" | "gravar") => exigirCadastro(CADASTROS.produtos, acao === "ver" ? "listar" : "editar");
export const SELECT_FOTO_PRODUTO = { id: true, nome: true, descricao: true } satisfies Prisma.ProdutoFotoSelect;
export const produtoDaEmpresa = (empresaId: string, id: string) => prisma.produto.findFirst({ where: { id, empresaId }, select: { id: true, nome: true } });
export const fotosDoProduto = (empresaId: string, produtoId: string) =>
  prisma.produtoFoto.findMany({ where: { empresaId, produtoId }, select: SELECT_FOTO_PRODUTO, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] });
