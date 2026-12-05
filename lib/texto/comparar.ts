/**
 * Correção T3 (campo 05/12): UMA regra só para comparar o que o técnico lê na etiqueta com o que está cadastrado —
 * marca, modelo, nº de série, setor e ambiente. A mesma no aparelho (sem sinal, com o que ele tem) e no servidor.
 * Não diferencia maiúsculas, acentos, espaços, hífens, pontos, barras e sublinhados:
 * "Elgin" = "ELGIN", "HEFI-18B2FB" = "hefi18b2fb", "Bloco Administrativo" = "bloco  administrativo".
 */
export function chaveComparacao(v: string | null | undefined): string {
  return (v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[\s\-_.\/\\]+/g, "");
}

/** Os dois preenchidos e iguais pela regra acima (vazio nunca é igual a nada) */
export function mesmaChave(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = chaveComparacao(a);
  return !!x && x === chaveComparacao(b);
}

/** O texto com espaços simples e sem as pontas */
const aparado = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

/**
 * Ao gravar: se já existe na localização um valor igual pela regra acima (ex.: o setor "Bloco administrativo"), usa a
 * grafia que JÁ existe — não nasce um segundo setor só por maiúscula, acento ou espaço. Sem igual, o que veio (aparado).
 * Vazio = null.
 */
export function grafiaExistente(valor: string | null | undefined, existentes: readonly (string | null | undefined)[]): string | null {
  const v = aparado(valor);
  if (!v) return null;
  const chave = chaveComparacao(v);
  const igual = existentes.map(aparado).find((e) => e && chaveComparacao(e) === chave);
  return igual || v;
}
