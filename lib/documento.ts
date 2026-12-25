/**
 * CPF/CNPJ: dígitos verificadores de verdade (não só o tamanho). Puro: telas, servidor e testes.
 */
export const digitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

export function cpfValido(s: string): boolean {
  const d = digitos(s);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export function cnpjValido(s: string): boolean {
  const d = digitos(s);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((s, p, i) => s + Number(d[i]) * p, 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

/** "cpf" | "cnpj" quando válido; null quando inválido. */
export function tipoDocumento(s: string): "cpf" | "cnpj" | null {
  const d = digitos(s);
  if (d.length === 11) return cpfValido(d) ? "cpf" : null;
  if (d.length === 14) return cnpjValido(d) ? "cnpj" : null;
  return null;
}

/**
 * O rótulo do documento conforme o caso: 11 dígitos "CPF", 14 "CNPJ" (o que está gravado manda); sem dar para saber
 * pelos dígitos, o tipo de pessoa do cadastro; sem nada, "CPF/CNPJ".
 */
export function rotuloDocumento(s: string | null | undefined, tipoPessoa?: string | null): "CPF" | "CNPJ" | "CPF/CNPJ" {
  const d = digitos(s ?? "");
  if (d.length === 11) return "CPF";
  if (d.length === 14) return "CNPJ";
  if (tipoPessoa === "FISICA") return "CPF";
  if (tipoPessoa === "JURIDICA") return "CNPJ";
  return "CPF/CNPJ";
}

/**
 * O documento do cliente para mostrar no relatório (tela e PDF): rótulo e número formatado, só quando há um CPF (11
 * dígitos) ou um CNPJ (14). Sem documento, ou com um valor que não é documento (um "0" da importação, por exemplo), null:
 * o campo some, em vez de sair "CNPJ 0" ou um "CPF/CNPJ" sem número (anotação do Edione, 17/12).
 */
export function documentoParaMostrar(s: string | null | undefined, tipoPessoa?: string | null): { rotulo: "CPF" | "CNPJ"; valor: string } | null {
  const d = digitos(s ?? "");
  if (d.length !== 11 && d.length !== 14) return null;
  return { rotulo: d.length === 11 ? "CPF" : "CNPJ", valor: formatarDocumento(d) };
}

/**
 * O documento com letras não é CPF nem CNPJ só de números: o CNPJ alfanumérico (12 letras ou números e 2 dígitos) ganha a
 * pontuação do CNPJ; o do cadastro estrangeiro fica como foi digitado. Sem letras, null: vale a máscara de sempre.
 */
export function documentoComLetras(s: string | null | undefined): string | null {
  const t = (s ?? "").trim();
  if (!/\p{L}/u.test(t)) return null;
  const c = t.toUpperCase();
  return /^[A-Z0-9]{12}\d{2}$/.test(c) ? c.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5") : t;
}

/** 000.000.000-00 / 00.000.000/0000-00 (como o cadastro de clientes guarda). */
export function formatarDocumento(s: string): string {
  const comLetras = documentoComLetras(s);
  if (comLetras) return comLetras;
  const d = digitos(s);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return s;
}

/** O mesmo CPF como pode estar gravado: como veio, só os números e com a máscara (a coluna guarda o que foi digitado) */
export function grafiasDoCpf(cpf: string): string[] {
  const d = digitos(cpf);
  return [...new Set([cpf, d, d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf])];
}
