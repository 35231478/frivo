import { prisma } from "@/lib/prisma";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import { quandoVisita } from "@/lib/ia/achar-visita-server";
import { avisoDeAtraso, mensagemDoAtraso } from "@/lib/ia/avisar-atraso-server";
import { destinatarioDoAviso } from "@/lib/ia/aviso-cliente-server";
import type { ContextoIA } from "@/lib/ia/base";
import { notaNoHistorico } from "@/lib/ia/nota-historico-server";
import type { FeitoIA } from "@/lib/ia/proposta";
import { avisarClienteRemarcacao } from "@/lib/despacho/aviso-cliente-server";
import { horaBR } from "@/lib/fuso";

/**
 * Frivo IA: o Confirmar do aviso de atraso. Envia o que o cartão mostrou, para quem ele mostrou: se a visita, o contato ou
 * o modelo do e-mail mudou no meio do caminho, nada sai e a pessoa confere outro cartão. A agenda não muda.
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };
const PECA_DE_NOVO = "Peça de novo no chat.";

export async function executarAvisoDeAtraso(c: ConteudoProposta, ctx: ContextoIA, nota: string): Promise<Execucao> {
  const d = c.dados as { ordemServicoId: string; atividadeId: string; quando: string; previsao: string; para: string; marca: string; motivo?: string };
  const visita = await prisma.atividadeOs.findFirst({
    where: { id: d.atividadeId, ordemServicoId: d.ordemServicoId, empresaId: ctx.empresaId, ordemServico: { empresaId: ctx.empresaId } },
    select: { id: true, status: true, dataAgendada: true, semHorario: true, ordemServico: { select: { id: true, numero: true } } },
  });
  if (!visita) return { ok: false, erro: "OS não encontrada. Atualize a página.", status: 404 };
  const os = visita.ordemServico, previsao = new Date(d.previsao);
  if (visita.status !== "AGENDADA" || quandoVisita(visita) !== d.quando) return { ok: false, erro: `A visita mudou depois que o cartão foi preparado. ${PECA_DE_NOVO}`, status: 409 };
  if (previsao < (ctx.agora ?? new Date())) return { ok: false, erro: `A previsão de ${horaBR(previsao)} já passou. ${PECA_DE_NOVO}`, status: 409 };
  const [dest, mensagem] = await Promise.all([destinatarioDoAviso(os.id, ctx), mensagemDoAtraso(ctx.empresaId, os.id, previsao, d.motivo)]);
  if (!("para" in dest) || dest.para !== d.para) return { ok: false, erro: `O destinatário mudou no cadastro. ${PECA_DE_NOVO}`, status: 409 };
  if (mensagem?.marca !== d.marca) return { ok: false, erro: `O modelo do e-mail mudou. ${PECA_DE_NOVO}`, status: 409 };

  const r = await avisarClienteRemarcacao(ctx.empresaId, ctx.usuarioId, avisoDeAtraso(os.id, previsao, d.motivo));
  if (!r.ok) return { ok: false, erro: `O e-mail não foi enviado: ${r.motivo}.`, status: 502 };
  const texto = `Aviso de atraso da ${os.numero} enviado para ${d.para}: previsão de chegada às ${horaBR(previsao)}.`;
  await notaNoHistorico(os.id, ctx, `${texto} ${nota}`);
  return { ok: true, feito: { texto, href: `/ordens/${os.id}` }, registro: visita.id };
}
