import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import { quandoVisita } from "@/lib/ia/achar-visita-server";
import { destinatarioDoAviso } from "@/lib/ia/aviso-cliente-server";
import type { ContextoIA } from "@/lib/ia/base";
import { notaNoHistorico } from "@/lib/ia/nota-historico-server";
import type { FeitoIA } from "@/lib/ia/proposta";
import { avisarClienteRemarcacao } from "@/lib/despacho/aviso-cliente-server";
import { ACAO_HISTORICO_AVISO_VISITA, ACAO_HISTORICO_SEM_AVISO_VISITA, TEMPLATE_OUTRO_TECNICO, TEMPLATE_VISITA_AGENDADA } from "@/lib/despacho/regras";
import { PUT as salvarAtividade } from "@/app/api/ordens/[id]/atividades/[atividadeId]/route";

/**
 * Frivo IA: o Confirmar de remarcar a visita e de trocar quem vai. Uma gravação só, pela rota da tela (permissão, escopo,
 * conflito, histórico e aviso ao técnico são os dela). A visita que mudou entre o cartão e o Confirmar não grava.
 * O e-mail ao cliente só sai com a caixa marcada, depois da visita gravada e para quem o cartão mostrou. Se ele falhar, a
 * visita continua gravada e a resposta diz o motivo.
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string; avisado?: boolean } | { ok: false; erro: string; status: number };
interface Ajuda { pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest; erroDa: (r: Response) => Promise<string>; nota: string }

const MUDOU = "A visita mudou depois que o cartão foi preparado. Peça de novo no chat.";

export async function executarMudancaDeVisita(c: ConteudoProposta, ctx: ContextoIA, avisarCliente: boolean, a: Ajuda): Promise<Execucao | null> {
  if (c.tipo !== "agendar_visita" && c.tipo !== "trocar_tecnico") return null;
  const d = c.dados as Record<string, any>;
  const os = await prisma.ordemServico.findFirst({ where: { id: String(d.ordemServicoId), empresaId: ctx.empresaId }, select: { id: true, numero: true } });
  if (!os) return { ok: false, erro: "OS não encontrada. Atualize a página.", status: 404 };
  const visita = await prisma.atividadeOs.findFirst({
    where: { id: String(d.atividadeId), ordemServicoId: os.id, empresaId: ctx.empresaId },
    select: { id: true, status: true, dataAgendada: true, semHorario: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } } },
  });
  // Começou, terminou, saiu, mudou de dia ou de gente entre o cartão e o Confirmar: a pessoa confere outra vez
  if (visita?.status !== "AGENDADA" || (d.quando && quandoVisita(visita) !== d.quando)) return { ok: false, erro: MUDOU, status: 409 };
  const quem = [...new Set([visita.tecnicoId, ...visita.tecnicosEquipe.map((x) => x.tecnicoId)].filter(Boolean))].sort().join();
  if (typeof d.quem === "string" && d.quem !== quem) return { ok: false, erro: MUDOU, status: 409 };

  // Sua semana manda a data e o técnico soltos; o chat, o corpo da tela
  const corpo: Record<string, unknown> = d.corpo ?? { dataAgendada: d.dataAgendada, ...(d.tecnicoId && { tecnicoId: d.tecnicoId }) };
  const r = await salvarAtividade(a.pedido(`/api/ordens/${os.id}/atividades/${visita.id}`, "PUT", corpo), { params: Promise.resolve({ id: os.id, atividadeId: visita.id }) });
  if (!r.ok) return { ok: false, erro: await a.erroDa(r), status: r.status };

  const novo = corpo.dataAgendada ? new Date(String(corpo.dataAgendada)) : null;
  const dia = novo && chaveDiaBR(novo).split("-").slice(1).reverse().join("/");
  const texto = novo
    ? `Visita da ${os.numero} agendada para ${dia} às ${horaBR(novo)}${d.nome ? `, com ${d.nome}` : ""}.`
    : `Visita da ${os.numero} de ${quandoVisita(visita)} com ${d.nome}.`;
  await notaNoHistorico(os.id, ctx, `${texto} ${a.nota}`);

  const quando = novo ?? visita.dataAgendada, mudouQuando = !!novo && (visita.semHorario || novo.getTime() !== visita.dataAgendada?.getTime());
  const aviso = avisarCliente && d.avisar && quando ? await avisar(os.id, String(d.avisar), quando, {
    semHora: !novo && visita.semHorario,
    ...(!mudouQuando ? { modelo: TEMPLATE_OUTRO_TECNICO } : !visita.dataAgendada && { modelo: TEMPLATE_VISITA_AGENDADA, historico: [ACAO_HISTORICO_AVISO_VISITA, ACAO_HISTORICO_SEM_AVISO_VISITA] as [string, string] }),
  }, ctx) : null;
  const frase = !aviso ? "" : aviso.ok ? ` E-mail enviado ao cliente: ${d.avisar}.` : ` O e-mail ao cliente não foi enviado: ${aviso.motivo}.`;
  return { ok: true, feito: { texto: `${texto}${frase}`, href: `/ordens/${os.id}` }, registro: visita.id, avisado: !!aviso?.ok };
}

/** Só para quem o cartão mostrou: o contato que mudou no cadastro depois do cartão não recebe sem a pessoa ver */
async function avisar(osId: string, mostrado: string, quando: Date, como: { semHora: boolean; modelo?: string; historico?: [string, string] }, ctx: ContextoIA) {
  try {
    const agora = await destinatarioDoAviso(osId, ctx);
    if (!("para" in agora)) return { ok: false as const, motivo: agora.motivo };
    if (agora.para !== mostrado) return { ok: false as const, motivo: "o destinatário mudou no cadastro" };
    return await avisarClienteRemarcacao(ctx.empresaId, ctx.usuarioId, { osId, quando, ...como });
  } catch (e) {
    console.error("[frivo-ia] aviso da visita ao cliente falhou:", e);
    return { ok: false as const, motivo: "falha no envio" };
  }
}
