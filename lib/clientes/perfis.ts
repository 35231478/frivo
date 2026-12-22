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

/**
 * SÓ FORNECEDOR (decisão do Edione, 22/12): na base real, a importação trouxe quase todos os fornecedores também como
 * cliente. "Só fornecedor" é o cadastro LIGADO a um fornecedor e SEM nenhum movimento de cliente: OS (chamado do portal
 * vira OS), orçamento (como cliente ou contratante), contrato, PMOC, ocorrência, medição ou fatura, conta a receber ou
 * recorrência. É calculado na hora, sem gravar nada: quem ganha movimento volta sozinho, e o cliente novo (sem fornecedor
 * ligado) aparece sempre.
 */
export const WHERE_SO_FORNECEDOR = {
  fornecedor: { isNot: null },
  ordensServico: { none: {} },
  orcamentos: { none: {} },
  orcamentosContratados: { none: {} },
  contratos: { none: {} },
  pmocs: { none: {} },
  ocorrencias: { none: {} },
  medicoes: { none: {} },
  contasReceber: { none: {} },
  recorrenciasReceber: { none: {} },
} as const;

/** Filtro "Perfil" da lista de clientes (?perfil=): sem nada, Clientes (todos, menos quem é só fornecedor) */
export const FILTROS_PERFIL = { clientes: "Clientes", "so-fornecedor": "Só fornecedores", todos: "Todos" } as const;
export type FiltroPerfil = keyof typeof FILTROS_PERFIL;
export const PERFIL_PADRAO: FiltroPerfil = "clientes";
export const filtroPerfil = (v: string | null | undefined): FiltroPerfil =>
  v === "so-fornecedor" || v === "todos" ? v : PERFIL_PADRAO;

/**
 * O recorte da lista pelo perfil. Com busca, o padrão (Clientes) não esconde ninguém: a busca encontra qualquer um, e
 * quem é fornecedor aparece com a etiqueta Fornecedor.
 */
export function wherePerfil(v: string | null | undefined, comBusca = false): Record<string, unknown> {
  const f = filtroPerfil(v);
  if (f === "so-fornecedor") return { ...WHERE_SO_FORNECEDOR };
  if (f === "todos" || comBusca) return {};
  return { NOT: { ...WHERE_SO_FORNECEDOR } };
}

/** Campos de escolher cliente: quem é só fornecedor vem no fim (a ordem do resto não muda) */
export function soFornecedorNoFim<T extends object & { soFornecedor?: boolean }>(lista: readonly T[]): T[] {
  return [...lista.filter((c) => !c.soFornecedor), ...lista.filter((c) => c.soFornecedor)];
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
