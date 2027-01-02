import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { aceiteDoConfirmar } from "@/lib/ia/aceitar-chamado-server";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import { destinatarioDoAviso } from "@/lib/ia/aviso-cliente-server";
import type { ContextoIA } from "@/lib/ia/base";
import { passou, quando as dataEHora } from "@/lib/ia/ferramentas-acoes";
import { notaNoHistorico } from "@/lib/ia/nota-historico-server";
import type { FeitoIA } from "@/lib/ia/proposta";
import { avisarClienteRemarcacao } from "@/lib/despacho/aviso-cliente-server";
import { ACAO_HISTORICO_AVISO_VISITA, ACAO_HISTORICO_SEM_AVISO_VISITA, TEMPLATE_VISITA_AGENDADA } from "@/lib/despacho/regras";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { MSG_SOLICITACAO_TRATADA } from "@/lib/solicitacoes";
import { POST as aceitar } from "@/app/api/solicitacoes/[id]/aceitar/route";

/**
 * Frivo IA: o Confirmar do aceite da solicitação. Grava pela rota da tela (permissão, escopo, conflito, prazo, histórico e
 * aviso ao técnico são os dela). Se o pedido, o horário ou, com a caixa marcada, o contato do cliente não forem mais os do
 * cartão, nada é gravado. O e-mail só sai com a caixa marcada e depois do aceite; se falhar, o aceite fica e a resposta diz.
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string; avisado?: boolean } | { ok: false; erro: string; status: number };
interface Ajuda { pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest; erroDa: (r: Response) => Promise<string>; nota: string }

const recusa = (erro: string): Execucao => ({ ok: false, erro, status: 409 });
const PECA_DE_NOVO = "Peça de novo no chat.";

export async function executarAceite(c: ConteudoProposta, ctx: ContextoIA, avisarCliente: boolean, a: Ajuda): Promise<Execucao> {
  const d = c.dados as {
    ordemServicoId: string; numero: string; marca: string; quando: string; contratoId: string | null; tecnicoIds: string[]; responsavelId: string; equipeId: string | null;
    conflitosVistos: string[]; quem: string; avisar?: string;
  };
  const agora = await aceiteDoConfirmar(d.ordemServicoId, ctx), quando = new Date(d.quando);
  if (!agora) return recusa(MSG_SOLICITACAO_TRATADA);
  if (agora.marca !== d.marca) return recusa(`A solicitação mudou depois que o cartão foi preparado. ${PECA_DE_NOVO}`);
  if (passou(quando, ctx)) return recusa(`O horário de ${dataEHora(quando)} já passou. ${PECA_DE_NOVO}`);
  if (avisarCliente) {
    const dest = await destinatarioDoAviso(d.ordemServicoId, ctx);
    if (!("para" in dest) || dest.para !== d.avisar) return recusa(`O contato do cliente mudou no cadastro. ${PECA_DE_NOVO}`);
  }

  const { s, tipo } = agora, id = s.id;
  const r = await aceitar(a.pedido(`/api/solicitacoes/${id}/aceitar`, "POST", {
    dataHora: `${chaveDiaBR(quando)}T${horaBR(quando)}`, descricao: s.descricao, prioridade: s.prioridade, observacoes: s.observacoes, unidadeId: s.unidadeId, contratoId: d.contratoId,
    equipamentoId: s.equipamentoId, tipoOsId: tipo?.id ?? null, tecnicoIds: d.tecnicoIds, responsavelId: d.responsavelId, equipeId: d.equipeId, conflitosVistos: d.conflitosVistos,
  }), { params: Promise.resolve({ id }) });
  if (!r.ok) {
    const erro = await a.erroDa(r);
    return { ok: false, erro: erro.startsWith("Conflito de horário") ? `${erro} O horário foi ocupado depois do cartão. ${PECA_DE_NOVO}` : erro, status: r.status };
  }
  const visita = await prisma.atividadeOs.findFirst({ where: { empresaId: ctx.empresaId, ordemServicoId: id, status: "AGENDADA" }, orderBy: { criadoEm: "desc" }, select: { id: true } });

  const texto = `Solicitação ${d.numero} aceita: visita em ${dataEHora(quando)}, com ${d.quem}.`;
  await notaNoHistorico(id, ctx, `${texto} ${a.nota}`);
  const aviso = avisarCliente ? await avisar(id, quando, ctx) : null;
  const frase = !aviso ? "" : aviso.ok ? ` E-mail enviado ao cliente: ${d.avisar}.` : ` O e-mail ao cliente não foi enviado: ${aviso.motivo}.`;
  return { ok: true, feito: { texto: `${texto}${frase}`, href: `/ordens/${id}` }, registro: visita?.id ?? id, avisado: !!aviso?.ok };
}

async function avisar(osId: string, quando: Date, ctx: ContextoIA) {
  try {
    return await avisarClienteRemarcacao(ctx.empresaId, ctx.usuarioId, { osId, quando, modelo: TEMPLATE_VISITA_AGENDADA, historico: [ACAO_HISTORICO_AVISO_VISITA, ACAO_HISTORICO_SEM_AVISO_VISITA] });
  } catch (e) {
    console.error("[frivo-ia] aviso do aceite ao cliente falhou:", e);
    return { ok: false as const, motivo: "falha no envio" };
  }
}
