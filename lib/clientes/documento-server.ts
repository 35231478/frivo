/**
 * O CPF/CNPJ do cadastro do cliente (POST /api/clientes e PUT /api/clientes/[id]):
 *  - não é obrigatório (22/12, como no Conta Azul): sem ele, a coluna fica nula; a nota fiscal e o boleto é que pedem;
 *  - novo ou trocado, precisa ser válido de verdade (dígitos verificadores, lib/documento);
 *  - o mesmo documento escrito de outro jeito ("11.222.333/0001-81" da importação, "11222333000181" da tela) é o
 *    MESMO cliente: a busca do repetido compara só os dígitos, dentro da empresa. O que está gravado não muda.
 */
import { prisma } from "@/lib/prisma";
import { cnpjValido, cpfValido, digitos } from "@/lib/documento";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

/** A mensagem do documento inválido para o tipo de pessoa; null = válido */
export function erroDocumentoCliente(tipoPessoa: string | null | undefined, doc: string | null | undefined): string | null {
  if (!doc?.trim()) return null; // cliente sem documento (22/12): vazio passa; o informado é conferido
  // Frente F, item 5: cadastro estrangeiro (passaporte ou identificação fiscal do país): só o tamanho
  if (tipoPessoa === "ESTRANGEIRA") return doc.trim().length >= 3 ? null : "Informe o documento do cadastro estrangeiro.";
  if (tipoPessoa === "FISICA") return cpfValido(doc) ? null : "CPF inválido: confira os 11 dígitos.";
  return cnpjValido(doc) ? null : "CNPJ inválido: confira os 14 dígitos.";
}

/** O mesmo documento? (só os dígitos) */
export const mesmoDocumento = (a: string | null | undefined, b: string | null | undefined) => digitos(a ?? "") === digitos(b ?? "");

/** Outro cliente da empresa com o mesmo documento, gravado com ou sem pontuação (`excetoId`: o próprio, na edição) */
export async function clienteComMesmoDocumento(empresaId: string, doc: string | null | undefined, excetoId?: string) {
  const d = digitos(doc ?? "");
  // Só CPF (11) e CNPJ (14) se repetem por dígitos; o documento estrangeiro não entra nessa conta
  if (d.length !== 11 && d.length !== 14) return null;
  // Os dois últimos dígitos ficam juntos em qualquer formato ("…-81" ou "…81"): estreita a busca; o resto compara aqui
  const candidatos = await prisma.cliente.findMany({
    where: { empresaId, tipoPessoa: { not: "ESTRANGEIRA" }, cpfCnpj: { contains: d.slice(-2) }, ...(excetoId ? { id: { not: excetoId } } : {}) },
    select: { id: true, cpfCnpj: true, nome: true, nomeFantasia: true, ativo: true },
  });
  return candidatos.find((c) => digitos(c.cpfCnpj ?? "") === d) ?? null;
}

/** O aviso do repetido: diz QUEM já usa o documento, para escolher na lista em vez de cadastrar de novo */
export const msgDocumentoRepetido = (c: { nome: string; nomeFantasia: string | null; ativo: boolean }) =>
  `CPF/CNPJ já cadastrado: ${nomeExibido(c)}${c.ativo ? "" : " (inativo)"}.`;
