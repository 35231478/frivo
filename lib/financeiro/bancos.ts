/**
 * Lista de bancos (código COMPE de 3 dígitos e nome, do Banco Central) para o cadastro de conta bancária: o banco é
 * escolhido na lista, não digitado. Dado fixo de referência, vive no código (bancos-bcb.json, gerado por
 * scripts/financeiro/gerar-bancos.cjs). Os dez mais usados vêm primeiro; o resto, pela busca.
 */
import LISTA_BRUTA from "@/lib/financeiro/bancos-bcb.json";

export interface Banco { codigo: string; nome: string }

/** Os mais usados, nesta ordem, no topo da lista */
export const BANCOS_PRINCIPAIS = ["077", "341", "237", "033", "001", "104", "756", "748", "260", "336"] as const;

const TODOS: Banco[] = (LISTA_BRUTA as [string, string][]).map(([codigo, nome]) => ({ codigo, nome }));
const POR_CODIGO = new Map(TODOS.map((b) => [b.codigo, b]));

/** Os principais primeiro (na ordem acima), depois o resto por código */
export const BANCOS: Banco[] = [
  ...BANCOS_PRINCIPAIS.map((c) => POR_CODIGO.get(c)!),
  ...TODOS.filter((b) => !(BANCOS_PRINCIPAIS as readonly string[]).includes(b.codigo)),
];

/** Código do Banco Inter (o único com emissão de boleto integrada, por ora) */
export const CODIGO_INTER = "077";

export function bancoDoCodigo(codigo: string | null | undefined): Banco | null {
  return codigo ? POR_CODIGO.get(codigo) ?? null : null;
}

/** "077 · Banco Inter" */
export function rotuloBanco(b: Banco | null | undefined): string {
  return b ? `${b.codigo} · ${b.nome}` : "";
}

/**
 * O que a tela mostra como banco de uma conta: pelo código (o nome da lista); conta antiga sem código mostra o que
 * foi digitado no cadastro.
 */
export function bancoDaConta(c: { codigoBanco?: string | null; banco?: string | null }): string {
  const b = bancoDoCodigo(c.codigoBanco);
  return b ? rotuloBanco(b) : (c.banco ?? "").trim();
}
