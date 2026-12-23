/**
 * O cabeçalho dos documentos da obra (relatório, boletim de medição, aditivo e termo de entrega), página e PDF: o CNPJ, o
 * CPF e o telefone com a pontuação e o endereço inteiro (com número, bairro e CEP), como no timbre dos outros documentos.
 */
import { enderecoEmLinha } from "@/lib/orcamentos/proposta";
import { SELECT_EMPRESA_TIMBRE, type EmpresaDoTimbre } from "@/lib/pdf/timbre";
import { formatarCpfCnpj, formatarTelefone } from "@/lib/utils";

export const SELECT_EMPRESA_OBRA = SELECT_EMPRESA_TIMBRE;

type Texto = string | null;
export interface EmpresaDoCadastro {
  nome: string; nomeFantasia: Texto; cnpj: string; inscricaoEstadual?: Texto; inscricaoMunicipal?: Texto; site?: Texto; telefone: Texto; celular: Texto; email: Texto;
  endereco: Texto; numero: Texto; complemento: Texto; bairro: Texto; cidade: Texto; estado: Texto; cep: Texto; logo: Texto;
}

export function empresaDaObra(e: EmpresaDoCadastro) {
  const fone = e.telefone?.trim() || e.celular?.trim() || null;
  // O cadastro inteiro vai para o timbre do PDF; a logo, que é grande, segue uma vez só
  const { logo, ...cadastro } = e;
  return {
    nome: e.nomeFantasia || e.nome, cnpj: formatarCpfCnpj(e.cnpj ?? ""), telefone: fone && formatarTelefone(fone), email: e.email,
    endereco: enderecoEmLinha(e), logo, cadastro,
  };
}

/** A empresa como o timbre do PDF precisa dela */
export const empresaDoPdf = (e: ReturnType<typeof empresaDaObra>): EmpresaDoTimbre => ({ ...e.cadastro, logo: e.logo });

export const documentoDoCliente = (cpfCnpj: Texto) => (cpfCnpj?.trim() ? formatarCpfCnpj(cpfCnpj) : "");
