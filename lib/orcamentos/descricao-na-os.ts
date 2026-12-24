/**
 * O item do orçamento na OS: o nome e, junto, a observação da linha ("Evaporadora cassete — Subsolo · Garagem"). Sem
 * ela, a proposta de um prédio virava uma OS com dezenas de linhas iguais, sem dizer onde vai cada uma.
 */
import { juntarPartesDoItem } from "@/lib/orcamentos/proposta";

const MAX = 500;

export function descricaoNaOs(i: { descricao: string; observacao?: string | null }): string {
  const nome = i.descricao.trim();
  const observacao = i.observacao?.replace(/\s+/g, " ").trim();
  return juntarPartesDoItem(nome, observacao || null).slice(0, MAX);
}
