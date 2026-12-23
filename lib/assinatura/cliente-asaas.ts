import { digitos } from "@/lib/documento";
import type { DadosCliente } from "@/lib/assinatura/asaas";

/** O que identifica quem é cobrado: vem do cadastro da empresa (Configurações › Dados da empresa). */
export const CAMPOS_DE_FATURAMENTO = {
  nome: true, cnpj: true, email: true, cep: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true,
} as const;

type Cadastro = {
  nome: string; cnpj: string; email: string;
  cep: string | null; endereco: string | null; numero: string | null; complemento: string | null; bairro: string | null;
};

/** O cadastro do cliente no Asaas. O e-mail de cobrança, quando informado, vai no lugar do e-mail da empresa. */
export const clienteDoAsaas = (empresaId: string, e: Cadastro, emailCobranca: string | null | undefined): DadosCliente => ({
  empresaId, nome: e.nome, cpfCnpj: digitos(e.cnpj), email: emailCobranca || e.email,
  cep: e.cep, endereco: e.endereco, numero: e.numero, complemento: e.complemento, bairro: e.bairro,
});
