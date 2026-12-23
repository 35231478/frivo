/**
 * CADASTRO ÚNICO, FASE 2 (22/12, decisão do Edione): todo campo de escolher cliente ou fornecedor busca em TODOS os
 * cadastros da empresa, mostra o tipo ao lado do nome e, ao salvar, marca o tipo que falta (com o mesmo aviso).
 * Um componente só na tela (components/cadastros/campo-cadastro.tsx); a gravação em escolha-server.ts.
 *
 * O valor do campo diz quem foi escolhido:
 *  - papel "cliente": o id do cliente; quem ainda não é Cliente vem com prefixo:
 *      `cadastro:<clienteId>` (o cadastro existe em `clientes`, sem a etiqueta Cliente) ou
 *      `fornecedor:<fornecedorId>` (existe só como fornecedor);
 *  - papel "fornecedor": o id do fornecedor; quem ainda não é Fornecedor vem como `cadastro:<clienteId>`.
 * Valor sem prefixo segue o caminho de sempre (a rota confere a empresa como antes).
 */
import { PREFIXO_CADASTRO_CLIENTE } from "@/lib/financeiro/lancamento";

export type PapelEscolha = "cliente" | "fornecedor";
export const PREFIXO_SO_FORNECEDOR = "fornecedor:";
export { PREFIXO_CADASTRO_CLIENTE };

/** Uma opção do campo: o que a pessoa vê (nome, documento, tipo) e o valor que vai para a rota */
export interface OpcaoEscolha {
  valor: string;
  nome: string;
  nomeFantasia?: string | null;
  cpfCnpj?: string | null;
  /** "Cliente", "Fornecedor" ou "Cliente e fornecedor": o tipo de hoje, ao lado do nome */
  tipo: string;
  /** O cadastro ainda não tem o tipo do campo: ao salvar, ganha */
  falta: boolean;
  /** Papel cliente: celular e telefone, para achar pelo número. Só vem para o escritório (app/api/escolha-cadastro) */
  telefones?: string[];
}

/** Celular e telefone do cadastro, sem vazio e sem repetir */
export const telefonesDoCadastro = (c: { celular?: string | null; telefone?: string | null }): string[] =>
  [...new Set([c.celular, c.telefone].map((f) => f?.trim()).filter((f): f is string => !!f))];

export type EscolhaLida =
  | { tipo: "direto"; id: string }
  | { tipo: "cadastro"; clienteId: string }
  | { tipo: "so-fornecedor"; fornecedorId: string }
  | { tipo: "vazio" };

/** Lê o valor do campo (com ou sem prefixo). O prefixo `fornecedor:` só vale no papel cliente. */
export function lerEscolha(papel: PapelEscolha, valor: string | null | undefined): EscolhaLida {
  const v = (valor ?? "").trim();
  if (!v) return { tipo: "vazio" };
  if (v.startsWith(PREFIXO_CADASTRO_CLIENTE)) {
    const id = v.slice(PREFIXO_CADASTRO_CLIENTE.length).trim();
    return id ? { tipo: "cadastro", clienteId: id } : { tipo: "vazio" };
  }
  if (papel === "cliente" && v.startsWith(PREFIXO_SO_FORNECEDOR)) {
    const id = v.slice(PREFIXO_SO_FORNECEDOR.length).trim();
    return id ? { tipo: "so-fornecedor", fornecedorId: id } : { tipo: "vazio" };
  }
  return { tipo: "direto", id: v };
}

/** O valor vem de quem ainda não tem o tipo do campo (a rota marca ao salvar) */
export const escolhaMarcaTipo = (papel: PapelEscolha, valor: string | null | undefined) => {
  const l = lerEscolha(papel, valor);
  return l.tipo === "cadastro" || l.tipo === "so-fornecedor";
};

const rotuloPapel = (papel: PapelEscolha) => (papel === "cliente" ? "Cliente" : "Fornecedor");
const rotuloOutro = (papel: PapelEscolha) => (papel === "cliente" ? "Fornecedor" : "Cliente");

/**
 * O aviso ao escolher quem não tem o tipo do campo (o mesmo da Nova despesa): "Clínica Vitta é só Cliente" /
 * "Ao salvar, Clínica Vitta ganha também a etiqueta Fornecedor (fica no Histórico)."
 */
export function avisoMarcarTipo(nome: string, papel: PapelEscolha) {
  return {
    titulo: `${nome} é só ${rotuloOutro(papel)}`,
    mensagem: `Ao salvar, ${nome} ganha também a etiqueta ${rotuloPapel(papel)} (fica no Histórico).`,
    confirmarTexto: `Escolher e marcar ${rotuloPapel(papel)}`,
  };
}

/** A linha discreta abaixo do campo, depois de escolher quem ganha o tipo ao salvar */
export const lembreteMarcarTipo = (papel: PapelEscolha) => `Ao salvar, ganha também a etiqueta ${rotuloPapel(papel)}.`;

/**
 * O cliente que já existe por trás do valor (para buscar locais, contatos, tabela de preço): o id direto ou o do
 * `cadastro:`; quem é só Fornecedor ainda não tem cliente (vazio até salvar).
 */
export function clienteDaEscolha(valor: string | null | undefined): string {
  const l = lerEscolha("cliente", valor);
  return l.tipo === "direto" ? l.id : l.tipo === "cadastro" ? l.clienteId : "";
}
