/**
 * QUEM SAIU DA VISITA recebe UM aviso, juntando as visitas da mesma ação ("5 visitas de hoje passaram para outro
 * técnico"), para não ir ao cliente à toa. Sai da troca em lote da lista de Atividades (uma vez, no fim) e de toda outra
 * troca de técnico (lib/atividade-tecnicos › gravarTecnicos).
 *  - relê as visitas: transação desfeita, técnico que voltou, visita encerrada ou de dia passado não avisam;
 *  - o toque abre o Meu dia, que se atualiza ao abrir e mostra o que saiu (lib/tecnico/saiu-do-dia);
 *  - sem internet, o serviço de push guarda o aviso até o fim do dia da última visita e entrega quando o sinal volta.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, ehDiaCivil } from "@/lib/fuso";
import { enviarPush, usuariosDosTecnicos } from "@/lib/push/servidor";
import { clienteNoAviso, quandoBR, type MensagemPush, type QuemRecebe } from "@/lib/push/tipos";

export interface VisitaQueSaiu { osNumero: string; cliente: string | null; quando: Date | null; semHorario: boolean }

const DIA_MS = 24 * 60 * 60_000;
/** O mínimo que o serviço de push guarda (o mesmo dos outros avisos) e o máximo aceito por ele (4 semanas) */
const VALIDADE_MIN_S = 12 * 60 * 60;
const VALIDADE_MAX_S = 28 * 24 * 60 * 60;

/** O texto do aviso (puro). `trocou`: outro técnico entrou no lugar; sem isso, a visita só saiu dele */
export function msgSaiuDaVisita(visitas: VisitaQueSaiu[], trocou: boolean, agora: Date, grupo = "visitas"): MensagemPush {
  // O endereço muda a cada aviso: com o Meu dia já aberto na tela, o toque recarrega a lista (worker › notificationclick)
  // `grupo`: o aviso novo da MESMA ação ("Mover mesmo assim") substitui o anterior; o de outra ação fica ao lado
  const comum = { url: `/tecnico?ver=dia&aviso=${agora.getTime()}`, tag: `saiu-${grupo}`, acao: "Ver o dia" };
  if (visitas.length === 1) {
    const v = visitas[0];
    return {
      ...comum,
      titulo: trocou ? `Visita passou para outro técnico: ${v.osNumero}` : `Visita retirada: ${v.osNumero}`,
      corpo: [v.cliente, v.quando ? quandoBR(v.quando, !v.semHorario) : null, "Não precisa mais ir."].filter(Boolean).join(" · "),
    };
  }
  const dias = new Set(visitas.map((v) => (v.quando ? chaveDiaCivil(v.quando) : "")));
  const unico = dias.size === 1 && visitas[0].quando ? visitas[0].quando : null;
  // "de hoje" no título; o dia por extenso vai no corpo (quem lê amanhã, sem sinal hoje, não se confunde)
  const deQuando = !unico ? "" : chaveDiaCivil(unico) === chaveDiaBR(agora) ? " de hoje" : ` de ${quandoBR(unico, false)}`;
  const numeros = visitas.slice(0, 3).map((v) => v.osNumero).join(", ") + (visitas.length > 3 ? ` e mais ${visitas.length - 3}` : "");
  return {
    ...comum,
    titulo: `${visitas.length} visitas${deQuando} ${trocou ? "passaram para outro técnico" : "foram retiradas"}`,
    corpo: [unico ? quandoBR(unico, false) : null, numeros, "Não precisa mais ir."].filter(Boolean).join(" · "),
  };
}

/** Por quantos segundos o aviso ainda serve: até o fim do dia da última visita */
export function validadeDoAviso(visitas: Pick<VisitaQueSaiu, "quando">[], agora: Date): number {
  const fimDoDia = Math.max(0, ...visitas.map((v) => (v.quando ? new Date(`${chaveDiaCivil(v.quando)}T00:00:00-03:00`).getTime() + DIA_MS : 0)));
  return Math.min(VALIDADE_MAX_S, Math.max(VALIDADE_MIN_S, Math.ceil((fimDoDia - agora.getTime()) / 1000)));
}

export async function notificarSaidaDaVisita(p: { empresaId: string; tecnicoId: string; atividadeIds: string[]; trocou: boolean }, agora = new Date()) {
  if (!p.atividadeIds.length) return null;
  const lidas = await prisma.atividadeOs.findMany({
    where: {
      id: { in: p.atividadeIds }, empresaId: p.empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] },
      ordemServico: { status: { notIn: ["CONCLUIDA", "CANCELADA"] } },
      tecnicosEquipe: { none: { tecnicoId: p.tecnicoId } },
    },
    select: { tecnicoId: true, dataAgendada: true, semHorario: true, ordemServico: { select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } } },
    orderBy: { dataAgendada: "asc" },
  });
  const visitas = lidas.filter((a) => a.tecnicoId !== p.tecnicoId && (!a.dataAgendada || chaveDiaCivil(a.dataAgendada) >= chaveDiaBR(agora))).map((a): VisitaQueSaiu => ({
    osNumero: a.ordemServico.numero, cliente: a.ordemServico.cliente?.nomeFantasia || a.ordemServico.cliente?.nome || null,
    quando: a.dataAgendada, semHorario: a.semHorario || (!!a.dataAgendada && ehDiaCivil(a.dataAgendada)),
  }));
  if (!visitas.length) return null;
  const msg = (q: QuemRecebe): MensagemPush => ({ ...msgSaiuDaVisita(visitas.map((v) => ({ ...v, cliente: clienteNoAviso(q, v.cliente) })), p.trocou, agora, p.atividadeIds[0]), validadeSegundos: validadeDoAviso(visitas, agora) });
  return enviarPush({
    empresaId: p.empresaId, tipo: "OS_REAGENDADA", alcance: "pessoal", usuarios: await usuariosDosTecnicos(p.empresaId, [p.tecnicoId]),
    // Cada saída é um evento: quem volta à visita e sai de novo recebe de novo
    chave: `saiu-da-visita:${p.tecnicoId}:${p.atividadeIds[0]}:${agora.getTime()}`,
    // Quem usa o sistema inteiro (fora do app do colaborador) abre a lista de Atividades
    mensagem: (q) => (q.restrito ? msg(q) : { ...msg(q), url: "/atividades?hoje=1" }),
  });
}
