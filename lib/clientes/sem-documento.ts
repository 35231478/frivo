/**
 * CLIENTE SEM DOCUMENTO (decisão do Edione, 22/12, como no Conta Azul): o CPF/CNPJ não é obrigatório no cadastro. Ele só é
 * exigido na hora da nota fiscal e do boleto, que oferecem completar ali mesmo (components/clientes/completar-cliente).
 *  - Sem documento, a coluna fica NULA, nunca "": o único por empresa aceita vários nulos.
 *  - Nas planilhas, a coluna cnpj_cpf liga a linha ao cliente. Quem não tem documento é ligado pelo NOME, na ida e na volta.
 */
import { digitos, formatarDocumento } from "@/lib/documento";
import { chaveNome } from "@/lib/importacao/motor";

type ClienteDaChave = { id: string; nome: string; cpfCnpj: string | null };

/** O que a planilha exportada escreve em cnpj_cpf para achar o cliente na volta: o documento (com a pontuação: só com os
 * dígitos, o Excel lê um número e corta) ou, sem ele, o nome */
export const chaveDoClienteNaPlanilha = (c: { nome?: string | null; cpfCnpj?: string | null } | null | undefined): string => (c?.cpfCnpj ? formatarDocumento(c.cpfCnpj) : c?.nome) || "";

/** documento (só dígitos) → id; sem documento, `nome:…` → id (nome repetido entre eles não identifica ninguém) */
export function mapaDeClientes(clientes: readonly ClienteDaChave[]): Map<string, string> {
  const mapa = new Map<string, string>();
  const repetidos = new Set<string>();
  for (const c of clientes) {
    const doc = digitos(c.cpfCnpj ?? "");
    if (doc) { mapa.set(doc, c.id); continue; }
    const k = `nome:${chaveNome(c.nome)}`;
    if (mapa.has(k)) repetidos.add(k); else mapa.set(k, c.id);
  }
  for (const k of repetidos) mapa.delete(k);
  return mapa;
}

/** O cliente SEM documento escrito pelo nome na coluna cnpj_cpf */
export const clienteSemDocumentoPeloNome = (texto: string | undefined, mapa: Map<string, string> | undefined): string | undefined =>
  texto ? mapa?.get(`nome:${chaveNome(texto)}`) : undefined;
