/**
 * Limpeza da digitação do Frivo — a função compartilhada, uma só.
 *
 * O servidor limpa antes de gravar (criar/editar, importação em massa, lead do site) e o cliente
 * no `onBlur`. A MESMA função roda nos dois lados, para o resultado ser sempre igual (idempotente).
 *
 * Regras:
 * - nome, cidade, endereço → só aparam espaços. Maiúsculas e minúsculas ficam como foram digitadas
 *                   (anotação 07/12: a correção automática saiu; "joão DA silva" é gravado assim).
 * - email         → minúsculo + trim.
 * - livre         → só apara espaços, preservando as quebras de linha (observações, descrições).
 * Todo campo apara espaços (começo/fim e duplicados no meio). NÃO use em senha, token, documentos
 * mascarados (CNPJ/CPF/placa) nem em campos fiscais — a origem escolhe quais campos passam por aqui.
 */

export type TipoTexto = "nome" | "email" | "cidade" | "endereco" | "livre";

/** Apara espaços de uma linha única: tira das pontas e reduz repetidos no meio a um só. */
export function apararLinha(valor: string): string {
  return valor.replace(/\s+/g, " ").trim();
}

/**
 * Apara espaços de texto livre: reduz espaços/tabs repetidos, tira espaço em volta das quebras e
 * das pontas, mas PRESERVA as quebras de linha (não junta parágrafos).
 */
export function apararTextoLivre(valor: string): string {
  return valor.replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").trim();
}

/** Nome (cliente, colaborador, fornecedor, contato, equipe, produto): só apara espaços, sem mudar maiúsculas e minúsculas. */
export function padronizarNome(valor: string | null | undefined): string {
  return apararLinha(valor ?? "");
}

/** Endereço e cidade (logradouro, complemento, bairro, cidade): só apara espaços, sem mudar maiúsculas e minúsculas. */
export function padronizarEndereco(valor: string | null | undefined): string {
  return apararLinha(valor ?? "");
}

/** E-mail: minúsculo + trim (sem espaços internos). */
export function padronizarEmail(valor: string | null | undefined): string {
  return (valor ?? "").replace(/\s+/g, "").toLocaleLowerCase("pt-BR");
}

/** Despacha pela natureza do campo. `livre` só apara (não muda o casing). */
export function normalizarTexto(valor: string | null | undefined, tipo: TipoTexto): string {
  const v = valor ?? "";
  switch (tipo) {
    case "email": return padronizarEmail(v);
    case "nome": return padronizarNome(v);
    case "cidade":
    case "endereco": return padronizarEndereco(v);
    case "livre": return apararTextoLivre(v);
  }
}

/**
 * Versão que preserva nulo/indefinido e devolve `null` quando sobra vazio — conveniente para os
 * campos opcionais dos schemas e da limpeza (não grava "" onde havia null).
 */
export function normalizarOpcional(valor: string | null | undefined, tipo: TipoTexto): string | null {
  if (valor === null || valor === undefined) return valor ?? null;
  const r = normalizarTexto(valor, tipo);
  return r === "" ? null : r;
}
