/**
 * O que o técnico fez sem sinal e voltou recusado (a OS foi cancelada ou passou para outro técnico enquanto isso). Ele vê
 * o motivo na Sincronização; o escritório não via nada. Agora o histórico da OS diz o que não entrou, a hora e o motivo,
 * e o sino avisa uma vez por visita.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { formatarData } from "@/lib/utils";
import { agendarPush, notificarNaoEntrou } from "@/lib/push/eventos";
import { MSG_OS_CANCELADA } from "@/lib/execucao/contexto";
import { MSG_FORA_DO_ESCOPO } from "@/lib/tecnico/escopo";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import { STATUS_JA_CONCLUIDA, STATUS_TECNICO_TROCADO, falhaPassageira } from "@/lib/tecnico/offline/trava";

export const ACAO_NAO_ENTROU = "Registro feito sem sinal não entrou";
/** Feito há menos que isto, o técnico estava com sinal: ele vê a recusa na hora e resolve ali mesmo */
const SEM_SINAL_MS = 60_000;

/** O motivo sem a parte que repete o que não entrou ("OS com outro técnico: a chegada não entra mais. …") */
function motivoCurto(status: number, erro: string): string {
  if (erro === MSG_OS_CANCELADA) return "OS cancelada";
  const corte = status === STATUS_JA_CONCLUIDA || status === STATUS_TECNICO_TROCADO ? erro.search(/: \S.* não entra mais/) : -1;
  return (corte > 0 ? erro.slice(0, corte) : erro).trim().replace(/\.$/, "");
}

export async function registrarNaoEntrou(p: {
  empresaId: string; usuarioId: string; atividadeId: string; oque: string; em?: string; agoraAparelho?: string | null; status: number; erro: string;
  /** O tipo não segura o resto da visita quando recusado (lib/tecnico/offline/trava › NAO_TRAVAM) */
  solta: boolean;
}): Promise<void> {
  if (p.status < 400 || falhaPassageira(p.status) || p.erro === MSG_FORA_DO_ESCOPO) return;
  const agora = new Date();
  const { registradoEm, atrasoMs } = horarioDoToque(p.em, agora.getTime(), p.agoraAparelho);
  if (atrasoMs <= SEM_SINAL_MS) return;
  const a = await prisma.atividadeOs.findFirst({ where: { id: p.atividadeId, empresaId: p.empresaId }, select: { titulo: true, ordemServicoId: true } });
  if (!a) return;
  const hora = `${chaveDiaBR(registradoEm) === chaveDiaBR(agora) ? "" : `${formatarData(registradoEm, "dd/MM")} `}${horaBR(registradoEm)}`;
  const item = `${p.oque} (${hora})`, motivo = motivoCurto(p.status, p.erro);
  const espera = p.solta ? "" : p.status === STATUS_JA_CONCLUIDA || p.status === STATUS_TECNICO_TROCADO
    ? " Fotos e respostas do equipamento entram; o resto espera no celular." : " O que foi feito depois espera no celular.";
  const inicio = `"${a.titulo}": `, fim = `. Motivo: ${motivo}.${espera}`;
  // Uma linha por visita e motivo, com tudo o que voltou: o envio repetido não acrescenta nada
  const daVisita = { ordemServicoId: a.ordemServicoId, usuarioId: p.usuarioId, acao: ACAO_NAO_ENTROU, detalhes: { startsWith: inicio } };
  const linhas = await prisma.osHistorico.findMany({ where: daVisita, select: { id: true, detalhes: true } });
  const mesma = linhas.find((l) => l.detalhes?.endsWith(fim));
  if (mesma?.detalhes?.includes(item)) return;
  if (mesma) { await prisma.osHistorico.update({ where: { id: mesma.id }, data: { detalhes: `${mesma.detalhes!.slice(0, -fim.length)}, ${item}${fim}` } }); return; }
  await prisma.osHistorico.create({ data: { ordemServicoId: a.ordemServicoId, usuarioId: p.usuarioId, acao: ACAO_NAO_ENTROU, detalhes: `${inicio}${item}${fim}` } });
  if (!linhas.length) agendarPush(() => notificarNaoEntrou({ empresaId: p.empresaId, atividadeId: p.atividadeId, usuarioId: p.usuarioId, motivo }));
}
