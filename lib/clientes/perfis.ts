/**
 * CADASTRO ÚNICO COM PERFIS (Frente F, item 5; plano A aprovado): o cadastro do cliente tem os perfis Cliente,
 * Fornecedor e Transportadora, como no Conta Azul. As tabelas continuam separadas:
 *  - Cliente: todo cadastro da tela de Clientes (as OS, os orçamentos e os contratos escolhem por ela);
 *  - Fornecedor: o fornecedor LIGADO ao cliente (fornecedores.cliente_id). Ligar acha o fornecedor de mesmo CPF/CNPJ
 *    na empresa e liga a ele (sem criar repetido); sem nenhum, cria um com o nome, o documento, o telefone e o e-mail;
 *    desmarcar só desliga (as contas a pagar dele continuam);
 *  - Transportadora: clientes.perfil_transportadora.
 * Regras puras aqui; o banco em perfis-server.ts.
 */
import type { Acao } from "@/lib/permissoes";

export type IdPerfil = "cliente" | "fornecedor" | "transportadora";
export const PERFIS: readonly { id: IdPerfil; rotulo: string }[] = [
  { id: "cliente", rotulo: "Cliente" },
  { id: "fornecedor", rotulo: "Fornecedor" },
  { id: "transportadora", rotulo: "Transportadora" },
];

/** Os perfis de um cadastro (Cliente sempre: é o cadastro da tela de Clientes) */
export function perfisDoCadastro(c: { perfilTransportadora?: boolean | null; fornecedor?: { id: string } | null }): IdPerfil[] {
  return ["cliente", ...(c.fornecedor ? ["fornecedor" as const] : []), ...(c.perfilTransportadora ? ["transportadora" as const] : [])];
}

/** Os selos da lista: só os perfis além de Cliente (todo cadastro da lista é cliente) */
export const selosDePerfil = (c: Parameters<typeof perfisDoCadastro>[0]) =>
  perfisDoCadastro(c).filter((p) => p !== "cliente").map((p) => PERFIS.find((x) => x.id === p)!.rotulo);

/**
 * Quem liga ou desliga o perfil Fornecedor: quem grava fornecedores (Financeiro › Fluxo de caixa ou Configurações ›
 * gerenciar), como no cadastro de Fornecedores. Sem isso, o perfil aparece e não muda.
 */
export const podePerfilFornecedor = (pode: (modulo: string, acao: Acao) => boolean) =>
  pode("financeiro", "fluxoCaixa") || pode("configuracoes", "gerenciar");

/** Filtro "Perfil" da lista de clientes (?perfil=) */
export const FILTROS_PERFIL = { fornecedor: "Fornecedores", transportadora: "Transportadoras" } as const;
export type FiltroPerfil = keyof typeof FILTROS_PERFIL;
export const filtroPerfil = (v: string | null | undefined): FiltroPerfil | null => (v === "fornecedor" || v === "transportadora" ? v : null);
export function wherePerfil(v: string | null | undefined): Record<string, unknown> {
  const f = filtroPerfil(v);
  if (f === "fornecedor") return { fornecedor: { isNot: null } };
  if (f === "transportadora") return { perfilTransportadora: true };
  return {};
}

/** O que a tela mostra depois de salvar o perfil Fornecedor */
export type ResultadoPerfil =
  | { acao: "nada" }
  | { acao: "ligado-existente"; fornecedorId: string; nome: string }
  | { acao: "criado"; fornecedorId: string }
  | { acao: "desligado"; fornecedorId: string }
  | { acao: "recusado"; motivo: string };

export function avisoDoPerfil(r: ResultadoPerfil): string | null {
  switch (r.acao) {
    case "ligado-existente": return `Já havia o fornecedor ${r.nome} com este CPF/CNPJ: o cadastro foi ligado a ele, sem criar outro.`;
    case "criado": return "Perfil Fornecedor ligado: o fornecedor foi criado com os dados deste cadastro.";
    case "desligado": return "Perfil Fornecedor desligado. O fornecedor e as contas a pagar dele continuam em Fornecedores.";
    case "recusado": return r.motivo;
    default: return null;
  }
}
