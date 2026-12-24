/**
 * O código do produto na tela: o Código (SKU) que a empresa digitou ou, sem ele, o número sequencial do sistema
 * (Produto.codigo, que continua sendo a chave da planilha). Regra pura; a conferência de repetido fica em codigo-server.
 */
export const SKU_MAX = 60;

export type CodigoVisto = string | number | null;
export const codigoDoProduto = (p: { sku?: string | null; codigo?: number | null } | null | undefined): CodigoVisto =>
  p?.sku?.trim() || (p?.codigo ?? null);

/** Espaços das pontas e repetidos saem; vazio = null */
export const limparSku = (v: unknown): string | null => {
  const t = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  return t || null;
};

/** A observação da entrada lançada pelo cadastro do produto */
export const OBS_QUANTIDADE_INICIAL = "Quantidade informada no cadastro do produto";
