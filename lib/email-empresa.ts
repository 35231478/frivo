/**
 * A empresa no cabeçalho e no rodapé dos e-mails, igual em todos (ao cliente e internos): o nome fantasia, o telefone
 * com a pontuação e o endereço inteiro (rua, número, bairro, cidade e CEP).
 */
import type { DadosEmpresaEmail } from "@/lib/email-templates";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { enderecoEmLinha, type EnderecoPartes } from "@/lib/orcamentos/proposta";
import { formatarTelefone } from "@/lib/utils";

export const SELECT_EMPRESA_EMAIL = {
  nome: true, nomeFantasia: true, telefone: true, celular: true, email: true, site: true, logo: true,
  endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true,
} as const;

type EmpresaLida = EnderecoPartes & {
  nome: string; nomeFantasia?: string | null; telefone?: string | null; celular?: string | null;
  email?: string | null; site?: string | null; logo?: string | null;
};

export function empresaDoEmail(e: EmpresaLida): DadosEmpresaEmail {
  const t = e.telefone?.trim() || e.celular?.trim();
  return {
    nome: nomeExibido(e), telefone: t ? formatarTelefone(t) : null, email: e.email, site: e.site,
    endereco: enderecoEmLinha(e)?.replaceAll(" — ", " · "), logo: e.logo,
  };
}
