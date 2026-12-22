import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { rodarFaturamentoContratos } from "@/lib/faturamento/rotina-contratos-server";
import { rolarHorizonteDePrevisoes } from "@/lib/financeiro-server";
import { rolarHorizonteDeRecorrentes } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { enviarDetalhesDoDia } from "@/lib/contratos/envio-detalhes-server";
import { rodarFaturarMesAutomatico } from "@/lib/faturamento/faturar-mes-auto-server";

/**
 * Rotina diária do faturamento automático dos contratos (vercel.json, 1×/dia de manhã em Brasília).
 * SÓ autoriza por `Authorization: Bearer <CRON_SECRET>` (sem segredo configurado, fica desligada).
 * Liberada no middleware (rota de cron). Dois passos:
 *  1. horizonte rolante (PR4): contrato ativo sem data de fim ganha as previsões que faltam para ~12 meses à frente;
 *  2. horizonte das DESPESAS RECORRENTES (contas a pagar): cada regra ativa ganha os meses que faltam;
 *  3. faturamento automático: só contrato com "Faturamento automático" ligado;
 *  4. Contratos PR2b: o e-mail com os detalhes da cobrança em aberto, no dia escolhido no contrato;
 *  5. Faturar o mês (PR4): a empresa que ligou "Faturar o mês sozinho" gera as faturas do mês que acabou, no dia escolhido.
 * As OS recorrentes do CONTRATO não são mais geradas aqui (anotação do dono, 30/11): a OS periódica vem do plano de
 * manutenção (PMOC), num lugar só — dois lugares gerando davam OS duplicada.
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  // FX-27: um passo que falha não derruba os seguintes; a rodada responde 500 no fim, com o nome do que falhou
  const falharam: string[] = [];
  const passo = async <T>(nome: string, fazer: () => Promise<T>): Promise<T | null> => {
    try { return await fazer(); } catch (e) { console.error(`[cron faturar-contratos] ${nome}`, e); falharam.push(nome); return null; }
  };
  const horizonte = await passo("horizonte", () => rolarHorizonteDePrevisoes());
  const recorrentes = await passo("recorrentes", () => rolarHorizonteDeRecorrentes());
  const faturamento = await passo("faturamento", () => rodarFaturamentoContratos());
  const detalhes = await passo("detalhes", () => enviarDetalhesDoDia());
  const faturarMes = await passo("faturarMes", () => rodarFaturarMesAutomatico());
  const corpo = { ok: !falharam.length, horizonte, recorrentes, ...faturamento, detalhes, ...faturarMes };
  return NextResponse.json(falharam.length ? { ...corpo, falharam } : corpo, { status: falharam.length ? 500 : 200 });
}
