/**
 * "Definir categoria" em massa nos produtos: o formulário vazio. Fora do componente para a barra de ações em massa (em
 * todas as listas) não carregar o formulário antes de alguém escolher a ação.
 */
export interface FormDefinirCategoria { categoriaProdutoId: string | null | undefined }
export const FORM_CATEGORIA_VAZIO: FormDefinirCategoria = { categoriaProdutoId: undefined };
