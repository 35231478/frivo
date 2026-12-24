/**
 * Uma fatura, uma retenção. A fatura guarda uma alíquota de cada imposto para tudo o que ela cobra, e a retenção só vale
 * quando todos os serviços a marcam (retencoesDosServicos). O contrato com ISS retido junto do contrato sem retenção
 * perdia a retenção: a nota de cada um saía certa e a conta a receber cobrava o valor cheio, a mais que o devido.
 * Aqui, as origens (contrato, OS, orçamento) são separadas pelo que os serviços delas retêm: cada grupo é uma fatura.
 * A regra automática pelo regime do cliente não separa: ela olha a nota inteira. Puro.
 */
import { retencoesDosServicos, type RetencoesDoServico } from "@/lib/financeiro/retencoes";

export interface LinhaDaOrigem { grupo?: string | null; tipo: string; valorTotal: number; servico: RetencoesDoServico | null }

/** Os grupos de origens ("contrato:id", "os:id", "orcamento:id"), na ordem da fatura. Só com um grupo, nada se separa */
export function gruposPorRetencao(linhas: readonly LinhaDaOrigem[], issPadrao: number | null): string[][] {
  const origens = new Map<string, LinhaDaOrigem[]>();
  for (const l of linhas) if (l.grupo) origens.set(l.grupo, [...(origens.get(l.grupo) ?? []), l]);
  const porPerfil = new Map<string, string[]>();
  const soProduto: string[] = [];
  for (const [chave, doGrupo] of origens) {
    // Só produto (ou sem valor): não entra na NFS-e nem na retenção, acompanha a primeira fatura
    if (!doGrupo.some((l) => l.tipo === "SERVICO" && l.valorTotal > 0)) { soProduto.push(chave); continue; }
    const { retencoes } = retencoesDosServicos([...doGrupo], issPadrao);
    const perfil = JSON.stringify(retencoes);
    porPerfil.set(perfil, [...(porPerfil.get(perfil) ?? []), chave]);
  }
  const grupos = [...porPerfil.values()];
  if (!grupos.length) return soProduto.length ? [soProduto] : [];
  grupos[0].push(...soProduto);
  return grupos;
}
