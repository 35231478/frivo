import { pode, type Acao, type Permissoes } from "@/lib/permissoes";

/** Quem abre Produtos, Categorias, Marcas e Unidades de medida: as Configurações ou "Estoque › Cadastrar produtos". */
export const PERMISSOES_VER_PRODUTOS: [string, Acao][] = [["configuracoes", "visualizar"], ["estoque", "cadastrarProdutos"]];
/** Quem grava esses cadastros. O reajuste em massa e as tabelas de preço seguem só em Configurações › Gerenciar. */
export const PERMISSOES_GRAVAR_PRODUTOS: [string, Acao][] = [["configuracoes", "gerenciar"], ["estoque", "cadastrarProdutos"]];

const alguma = (lista: [string, Acao][]) => (permissoes: Permissoes | null | undefined, role?: string) => lista.some(([m, a]) => pode(permissoes, m, a, role));
export const podeVerProdutos = alguma(PERMISSOES_VER_PRODUTOS);
export const podeGravarProdutos = alguma(PERMISSOES_GRAVAR_PRODUTOS);
