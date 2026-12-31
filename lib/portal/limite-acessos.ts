/**
 * Acessos por local (#607, item b e Parte 3; PC2-16): o limite de acessos ao portal por cliente e a troca de papel,
 * regras puras (o servidor está em limite-acessos-server.ts).
 *
 * - Padrão: um acesso por Local ativo, mais o Administrador. A empresa troca o número na ficha (vazio volta ao padrão).
 * - Conta só quem tem acesso ativo (contato ativo, com senha). Revogar devolve a vaga.
 * - Nada muda para os clientes de hoje: o limite só vale quando a empresa troca o número ou quando algum contato do
 *   cliente tem papel. Quem já passou do limite não perde acesso; só não entra ninguém novo.
 */
import type { PapelPortal } from "@/lib/portal/escopo-local";

export const limitePadrao = (locaisAtivos: number) => locaisAtivos + 1;

export interface SituacaoDoLimite {
  /** O número que vale (o da ficha ou o padrão) */
  limite: number;
  /** O número gravado na ficha (vazio = padrão) */
  limiteDaFicha: number | null;
  limitePadrao: number;
  usados: number;
  /** O limite está valendo para este cliente (número na ficha ou alguém com papel) */
  valendo: boolean;
}

export function situacaoDoLimite(c: { limiteDaFicha: number | null; locaisAtivos: number; usados: number; algumComPapel: boolean }): SituacaoDoLimite {
  const padrao = limitePadrao(c.locaisAtivos);
  return {
    limite: c.limiteDaFicha ?? padrao,
    limiteDaFicha: c.limiteDaFicha,
    limitePadrao: padrao,
    usados: c.usados,
    valendo: c.limiteDaFicha != null || c.algumComPapel,
  };
}

/** Liberar mais um acesso cabe? Só quem ainda não tem acesso ocupa vaga nova */
export function cabeMaisUm(s: SituacaoDoLimite): boolean {
  return !s.valendo || s.usados < s.limite;
}

export const msgLimiteAtingido = (limite: number) =>
  `Limite de ${limite} ${limite === 1 ? "acesso" : "acessos"} atingido. Revogue um acesso ou aumente o limite nesta aba.`;
/** O mesmo aviso no portal: quem lê é o Administrador do cliente, que não aumenta o limite (é da empresa) */
export const MSG_LIMITE_NO_PORTAL = "Todos os acessos estão em uso. Inative alguém ou peça à empresa para aumentar o limite.";

/** A linha do contato na aba Portal: "Administrador · todos os locais", "Usuário de local · Unidade Sul" */
export function textoDoPapel(papel: PapelPortal | null | undefined, locais: { nome: string; padrao?: boolean }[]): string {
  if (papel === "LOCAL") {
    if (!locais.length) return "Usuário de local · nenhum local";
    const ordem = [...locais].sort((a, b) => Number(!!b.padrao) - Number(!!a.padrao));
    return `Usuário de local · ${ordem.map((l) => l.nome).join(", ")}`;
  }
  if (papel === "ADMINISTRADOR") return "Administrador · todos os locais";
  return "Todos os locais";
}

/**
 * Os locais escolhidos para o Usuário de local: só os do cliente, sem repetir, com o padrão entre eles (o primeiro
 * quando o padrão não veio ou não está na lista). Devolve null quando não sobrou nenhum local válido.
 */
export function locaisEscolhidos(pedidos: string[], doCliente: string[], padrao?: string | null): { locais: string[]; padrao: string } | null {
  const validos = [...new Set(pedidos)].filter((id) => doCliente.includes(id));
  if (!validos.length) return null;
  return { locais: validos, padrao: padrao && validos.includes(padrao) ? padrao : validos[0] };
}
