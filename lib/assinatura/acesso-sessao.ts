/**
 * Assinatura do Frivo na sessão: o pedaço da consulta da empresa que a sessão já faz a cada leitura (lib/sessao-ativa) e
 * a conta de "em somente leitura por falta de pagamento". Sem consulta nova: vem junto com a empresa.
 */
import type { Prisma } from "@prisma/client";
import { acessoBloqueado, estadoDoAcesso } from "@/lib/assinatura/regras";
import { cobrancaLigada } from "@/lib/assinatura/ligada";

/** Só a fatura em aberto mais antiga importa: se ela não está atrasada, nenhuma está. */
export const ASSINATURA_DA_SESSAO = {
  select: {
    situacao: true, testeAte: true, primeiroPagamentoEm: true, acessoAte: true,
    cobrancas: { where: { situacao: { in: ["PENDENTE", "VENCIDA"] } }, orderBy: { vencimento: "asc" }, take: 1, select: { vencimento: true } },
  },
} satisfies Prisma.Empresa$assinaturaFrivoArgs;

export interface AssinaturaDaSessao {
  situacao: string;
  testeAte: Date | null;
  primeiroPagamentoEm: Date | null;
  /** Cancelada: o último dia de uso normal. */
  acessoAte?: Date | null;
  cobrancas: { vencimento: Date }[];
}

export function estadoDaSessao(a: AssinaturaDaSessao | null | undefined, agora: Date = new Date()) {
  if (!a) return estadoDoAcesso(null, [], agora);
  return estadoDoAcesso({ situacao: a.situacao, testeAte: a.testeAte, pagou: !!a.primeiroPagamentoEm, acessoAte: a.acessoAte ?? null }, a.cobrancas.map((c) => c.vencimento), agora);
}

/** Sem a cobrança ligada (sem a chave do Asaas em produção) ninguém fica em somente leitura: não há onde pagar. */
export const assinaturaBloqueadaDe = (a: AssinaturaDaSessao | null | undefined, agora: Date = new Date()) =>
  cobrancaLigada() && acessoBloqueado(estadoDaSessao(a, agora));

/** Bloqueada porque cancelou (a recusa diz "cancelada", não "pendente"). */
export const assinaturaCanceladaDe = (a: AssinaturaDaSessao | null | undefined, agora: Date = new Date()) =>
  assinaturaBloqueadaDe(a, agora) && estadoDaSessao(a, agora).cancelada === true;
