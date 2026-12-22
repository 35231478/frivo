/**
 * Cobrança C6 — as faturas do cartão no servidor: os movimentos SÓ do cartão (a regra única de
 * lib/financeiro/movimentos, com o filtro da conta) passam pelas regras puras de lib/financeiro/fatura-cartao.
 * Tudo da empresa de quem chama: cartão de outra empresa = não encontrado.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo } from "@/lib/periodo";
import { movimentosRealizados } from "@/lib/financeiro/movimentos";
import { fontesDoRealizado, type Db } from "@/lib/financeiro/movimentos-server";
import { cartaoComDias, faturasDoCartao, MSG_FATURA, type Fatura } from "@/lib/financeiro/fatura-cartao";

export type FaturasDaConta =
  | { ok: true; faturas: Fatura[]; hoje: string; dias: { diaFechamento: number; diaVencimento: number } }
  | { ok: false; motivo: "NAO_ENCONTRADA" | "NAO_E_CARTAO" | "SEM_DIAS"; erro: string };

export async function faturasDaConta(empresaId: string, contaId: string, agora = new Date(), db: Db = prisma): Promise<FaturasDaConta> {
  const c = await db.contaBancaria.findFirst({ where: { id: contaId, empresaId }, select: { tipo: true, diaFechamento: true, diaVencimento: true } });
  if (!c) return { ok: false, motivo: "NAO_ENCONTRADA", erro: "Conta não encontrada." };
  if (c.tipo !== "CARTAO_CREDITO") return { ok: false, motivo: "NAO_E_CARTAO", erro: MSG_FATURA.naoECartao };
  if (!cartaoComDias(c)) return { ok: false, motivo: "SEM_DIAS", erro: MSG_FATURA.semDias };
  const hoje = hojeBR(agora);
  // Todos os movimentos do cartão (inclusive os lançados com data à frente, que caem na fatura deles)
  const periodo = lerPeriodo({ periodo: "todos" }, agora, { permitirTodos: true });
  const fontes = await fontesDoRealizado(empresaId, periodo, db, { contaBancariaId: contaId });
  const movimentos = movimentosRealizados(fontes, null).filter((m) => m.contaBancariaId === contaId);
  const dias = { diaFechamento: c.diaFechamento, diaVencimento: c.diaVencimento };
  return { ok: true, faturas: faturasDoCartao(movimentos, dias, hoje), hoje, dias };
}
