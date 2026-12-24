import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { rodarFaturamentoContratos } from "@/lib/faturamento/rotina-contratos-server";
import { rolarHorizonteDePrevisoes } from "@/lib/financeiro-server";
import { rolarHorizonteDeRecorrentes } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { enviarDetalhesDoDia } from "@/lib/contratos/envio-detalhes-server";
import { rodarFaturarMesAutomatico } from "@/lib/faturamento/faturar-mes-auto-server";
import { diaDeMensagem } from "@/lib/mensagens/horario";
import { mensagemDoErro } from "@/lib/rotinas/servidor";
import { responderEmPartes } from "@/lib/rotinas/partes";

/**
 * Rotina diária do faturamento automático dos contratos (vercel.json, 1×/dia de manhã em Brasília).
 * SÓ autoriza por `Authorization: Bearer <CRON_SECRET>` (sem segredo configurado, fica desligada).
 * Liberada no middleware (rota de cron). Dois passos:
 *  1. horizonte rolante (PR4): contrato ativo sem data de fim ganha as previsões que faltam para ~12 meses à frente;
 *  2. horizonte das DESPESAS RECORRENTES (contas a pagar): cada regra ativa ganha os meses que faltam;
 *  3. faturamento automático: só contrato com "Faturamento automático" ligado;
 *  4. Contratos PR2b: o e-mail com os detalhes da cobrança em aberto, no dia escolhido no contrato (domingo: na segunda);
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
  return responderEmPartes(req, "faturar-contratos", async (prazo, _ctx, desde) => {
    // Cada passo roda mesmo que o anterior falhe (antes, um erro parava os seguintes); a falha de um passo
    // derruba só ele, fica no resumo e faz a rodada sair como FALHOU no registro
    const passos: string[] = [];
    const passo = async <T,>(nome: string, fn: () => Promise<T>): Promise<T | { erro: string }> => {
      try { return await fn(); } catch (e) { console.error(`[faturar-contratos] ${nome}`, mensagemDoErro(e)); passos.push(nome); return { erro: mensagemDoErro(e) }; }
    };
    const horizonte = await passo("horizonte", () => rolarHorizonteDePrevisoes());
    const recorrentes = await passo("recorrentes", () => rolarHorizonteDeRecorrentes());
    const faturamento = await passo("faturamento", () => rodarFaturamentoContratos({ semMensagem: !diaDeMensagem(), prazo, desde }));
    // Sobrou contrato: os passos seguintes ficam para a parte que terminar o faturamento (o e-mail leva a cobrança dele)
    if ("faltam" in faturamento && faturamento.faltam) return { horizonte, recorrentes, ...faturamento };
    const detalhes = await passo("detalhes", async () => (diaDeMensagem() ? enviarDetalhesDoDia({ prazo }) : { domingo: "sai na segunda" }));
    if ("faltam" in detalhes && detalhes.faltam) return { horizonte, recorrentes, ...(faturamento as object), detalhes, faltam: detalhes.faltam };
    const faturarMes = await passo("faturarMes", () => rodarFaturarMesAutomatico());
    if (passos.length) throw new Error(`Passos com erro: ${passos.join(", ")}. ${JSON.stringify({ horizonte, recorrentes, faturamento, detalhes, faturarMes }).slice(0, 1500)}`);
    return { horizonte, recorrentes, ...(faturamento as object), detalhes, ...(faturarMes as object), faltam: 0 };
  });
}
