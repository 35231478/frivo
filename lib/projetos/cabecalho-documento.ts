/**
 * O cabeçalho dos documentos da obra (relatório, boletim de medição, aditivo e termo de entrega), página e PDF: o CNPJ, o
 * CPF e o telefone com a pontuação e o endereço inteiro (com número, bairro e CEP), como no timbre dos outros documentos.
 */
import type { Desenho } from "@/lib/pdf/desenho";
import { enderecoEmLinha } from "@/lib/orcamentos/proposta";
import { formatarCpfCnpj, formatarTelefone } from "@/lib/utils";

export const SELECT_EMPRESA_OBRA = {
  nome: true, nomeFantasia: true, cnpj: true, telefone: true, celular: true, email: true,
  endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, logo: true,
} as const;

type Texto = string | null;
export interface EmpresaDoCadastro {
  nome: string; nomeFantasia: Texto; cnpj: string; telefone: Texto; celular: Texto; email: Texto;
  endereco: Texto; numero: Texto; complemento: Texto; bairro: Texto; cidade: Texto; estado: Texto; cep: Texto; logo: Texto;
}

export function empresaDaObra(e: EmpresaDoCadastro) {
  const fone = e.telefone?.trim() || e.celular?.trim() || null;
  return {
    nome: e.nomeFantasia || e.nome, cnpj: formatarCpfCnpj(e.cnpj ?? ""), telefone: fone && formatarTelefone(fone), email: e.email,
    endereco: enderecoEmLinha(e), logo: e.logo,
  };
}

export const documentoDoCliente = (cpfCnpj: Texto) => (cpfCnpj?.trim() ? formatarCpfCnpj(cpfCnpj) : "");

/** As linhas debaixo do nome da empresa, quebradas na largura (o endereço comprido não termina em reticências) */
export function linhasDaEmpresa(
  d: Pick<Desenho, "linhas">, e: { cnpj: Texto; telefone: Texto; email: Texto; endereco: Texto }, largura: number, tamanho: number, maximo = 5,
): string[] {
  return [e.cnpj ? `CNPJ ${e.cnpj}` : "", [e.telefone, e.email].filter(Boolean).join(" · "), e.endereco ?? ""]
    .filter(Boolean).flatMap((l) => d.linhas(l, largura, tamanho)).slice(0, maximo);
}
