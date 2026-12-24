import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { ContextoIA } from "@/lib/ia/base";
import type { FeitoIA } from "@/lib/ia/proposta";
import { quandoVisita, rotuloStatusOs } from "@/lib/ia/achar-visita-server";
import { LABELS_PRIORIDADE } from "@/lib/utils";
import { PUT as salvarOs } from "@/app/api/ordens/[id]/route";
import { POST as criarAtividade } from "@/app/api/ordens/[id]/atividades/route";
import { PUT as salvarAtividade } from "@/app/api/ordens/[id]/atividades/[atividadeId]/route";
import { POST as comentar } from "@/app/api/ordens/[id]/comentarios/route";

/**
 * Frivo IA, tarefas pelo chat (grupo 2): o Confirmar do que muda numa OS. Cada tipo chama a rota da tela (permissão,
 * escopo, regras, histórico e avisos são os dela); aqui só se monta o pedido e a frase do que foi feito.
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };
interface Ajuda {
  pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest;
  erroDa: (r: Response) => Promise<string>;
  nota: string;
}

const TIPOS = ["trocar_tecnico", "nova_visita", "cancelar_visita", "ajustar_os", "comentar_os"];
const MUDOU = "A visita mudou depois que o cartão foi preparado. Peça de novo no chat.";

export async function executarOs(c: ConteudoProposta, ctx: ContextoIA, a: Ajuda): Promise<Execucao | null> {
  if (!TIPOS.includes(c.tipo)) return null;
  const d = c.dados as Record<string, any>;
  const os = await prisma.ordemServico.findFirst({ where: { id: String(d.ordemServicoId), empresaId: ctx.empresaId }, select: { id: true, numero: true, status: true } });
  if (!os) return { ok: false, erro: "OS não encontrada. Atualize a página.", status: 404 };
  const base = `/api/ordens/${os.id}`, href = `/ordens/${os.id}`;
  const daOs = { params: Promise.resolve({ id: os.id }) };
  const feito = async (texto: string, registro: string, detalhe = ""): Promise<Execucao> => {
    await prisma.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: ctx.usuarioId, acao: "Frivo IA", detalhes: `${texto}${detalhe} ${a.nota}` } });
    return { ok: true, feito: { texto, href }, registro };
  };
  const falhou = async (r: Response): Promise<Execucao> => ({ ok: false, erro: await a.erroDa(r), status: r.status });

  if (c.tipo === "trocar_tecnico" || c.tipo === "cancelar_visita") {
    const visita = await prisma.atividadeOs.findFirst({
      where: { id: String(d.atividadeId), ordemServicoId: os.id, empresaId: ctx.empresaId }, select: { id: true, status: true, dataAgendada: true, semHorario: true },
    });
    // Começou, terminou ou saiu entre o cartão e o Confirmar: a pessoa confere outra vez
    if (visita?.status !== "AGENDADA") return { ok: false, erro: MUDOU, status: 409 };
    if (d.quando && quandoVisita(visita) !== d.quando) return { ok: false, erro: MUDOU, status: 409 };
    const troca = c.tipo === "trocar_tecnico";
    const r = await salvarAtividade(a.pedido(`${base}/atividades/${visita.id}`, "PUT", troca ? d.corpo : { status: "CANCELADA" }), {
      params: Promise.resolve({ id: os.id, atividadeId: visita.id }),
    });
    if (!r.ok) return falhou(r);
    if (troca) return feito(`Visita da ${os.numero} de ${quandoVisita(visita)} com ${d.nome}.`, visita.id);
    const depois = await prisma.ordemServico.findUnique({ where: { id: os.id }, select: { status: true } });
    const mudou = depois && depois.status !== os.status ? ` A OS passou para ${rotuloStatusOs(depois.status)}.` : "";
    return feito(`Visita da ${os.numero} de ${quandoVisita(visita)} cancelada.${mudou}`, visita.id, d.motivo ? ` Motivo: ${d.motivo}.` : "");
  }
  if (c.tipo === "nova_visita") {
    if (os.status === "CANCELADA") return { ok: false, erro: `A ${os.numero} está cancelada.`, status: 409 };
    const r = await criarAtividade(a.pedido(`${base}/atividades`, "POST", d.corpo), daOs);
    if (!r.ok) return falhou(r);
    const nova = await r.json() as { id: string };
    return feito(`Visita da ${os.numero} marcada para ${quandoVisita({ dataAgendada: new Date(String(d.corpo.dataAgendada)), semHorario: false })}, com ${d.nome}.`, nova.id);
  }
  if (c.tipo === "ajustar_os") {
    const r = await salvarOs(a.pedido(base, "PUT", d.corpo), daOs);
    if (!r.ok) return falhou(r);
    const partes = [
      d.corpo.prioridade && `prioridade ${LABELS_PRIORIDADE[d.corpo.prioridade] ?? d.corpo.prioridade}`,
      d.corpo.prazoExecucao && `prazo ${String(d.corpo.prazoExecucao).split("-").reverse().join("/")}`,
    ].filter(Boolean);
    return feito(`${os.numero} com ${partes.join(" e ")}.`, os.id);
  }
  const r = await comentar(a.pedido(`${base}/comentarios`, "POST", d.corpo), daOs);
  if (!r.ok) return falhou(r);
  const j = await r.json() as { comentario: { id: string } };
  return feito(`Comentário gravado na ${os.numero}.`, j.comentario.id);
}
