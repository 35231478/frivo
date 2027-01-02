import { formatarCpfCnpj } from "@/lib/utils";

/**
 * Decisão de 01/01/2027: no link público e no PDF do cliente, o CPF de quem assinou sai mascarado ("***.982.247-**"),
 * como já saía no PMOC. O CPF inteiro fica no registro e dentro do sistema (a ficha e os documentos abertos por lá).
 * O documento do próprio cliente continua inteiro: é ele que identifica o documento.
 *
 * Quem mascara é a porta pública, antes de entregar os dados ao documento: o CPF inteiro não chega nem ao HTML.
 */
export function cpfMascarado(cpf: string | null | undefined): string {
  const n = (cpf ?? "").replace(/\D/g, "");
  return n.length === 11 ? `***.${n.slice(3, 6)}.${n.slice(6, 9)}-**` : "";
}

const CPF_NO_TEXTO = /(?<!\d)\d{3}[.\s-]*\d{3}[.\s-]*\d{3}[.\s-]*\d{2}(?!\d)/g;

/** Nos documentos da obra o campo é "CPF ou cargo": só o CPF é mascarado, o cargo fica */
export const mascararCpfNoTexto = (texto: string | null | undefined) => (texto ? texto.replace(CPF_NO_TEXTO, (cpf) => cpfMascarado(cpf)) : texto ?? null);

/** Orçamento, fatura e relatório: o documento para quem abre pelo link */
export const comCpfMascarado = <T extends { assinadoCpf: string | null }>(doc: T): T => ({ ...doc, assinadoCpf: cpfMascarado(doc.assinadoCpf) || null });

/** Medição, aditivo e termo da obra: o mesmo, no quadro de quem aprovou ou assinou */
export const quemAssinouMascarado = <T extends { documento: string | null }>(quem: T | null): T | null => quem && { ...quem, documento: mascararCpfNoTexto(quem.documento) };

/** O CPF no documento: inteiro, com a pontuação; já mascarado, como veio */
export const textoCpfDeQuemAssinou = (cpf: string) => (cpf.includes("*") ? cpf : formatarCpfCnpj(cpf));
