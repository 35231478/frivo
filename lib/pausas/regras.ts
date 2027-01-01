/**
 * PAUSAR / IMPEDIMENTO na atividade (app do técnico) — as regras puras (tela, servidor e testes usam as mesmas).
 *
 * - A atividade em andamento pode ser PAUSADA com um motivo obrigatório da lista da empresa (Configurações › Motivos
 *   de pausa). "Retomar" fecha a pausa e a atividade segue em execução.
 * - O tempo pausado NÃO conta como tempo de execução: cada pausa guarda o início e o fim (relógio do aparelho).
 * - Motivo de IMPEDIMENTO avisa o escritório (sino/push) e permite encerrar a visita como "Não concluída — precisa
 *   voltar" (a atividade volta para reagendar, com o motivo). INTERVALO (almoço) só para o relógio.
 * - O cliente nunca vê as pausas (relatório e PDF do cliente); o escritório vê na OS, na lista e nas Pendências.
 */
import { z } from "zod";

export type TipoMotivo = "IMPEDIMENTO" | "INTERVALO";
export interface MotivoPausaTela { id: string; nome: string; tipo: TipoMotivo; pedeTexto: boolean }

/** Os padrões que nascem para a empresa na 1ª vez (ela edita, inativa e cria outros) */
export const MOTIVOS_PADRAO: readonly { nome: string; tipo: TipoMotivo; pedeTexto: boolean; ordem: number }[] = [
  { nome: "Falta de peça/material", tipo: "IMPEDIMENTO", pedeTexto: false, ordem: 1 },
  { nome: "Cliente ausente", tipo: "IMPEDIMENTO", pedeTexto: false, ordem: 2 },
  { nome: "Acesso negado", tipo: "IMPEDIMENTO", pedeTexto: false, ordem: 3 },
  { nome: "Aguardando aprovação do cliente", tipo: "IMPEDIMENTO", pedeTexto: false, ordem: 4 },
  { nome: "Chuva/condição do local", tipo: "IMPEDIMENTO", pedeTexto: false, ordem: 5 },
  { nome: "Almoço/intervalo", tipo: "INTERVALO", pedeTexto: false, ordem: 6 },
  { nome: "Retirado para a oficina", tipo: "IMPEDIMENTO", pedeTexto: false, ordem: 7 },
  { nome: "Outro", tipo: "IMPEDIMENTO", pedeTexto: true, ordem: 8 },
];

/** 24/12: pronto depois dos outros. A empresa nova nasce com ele; na que já tem a lista, é a sugestão de Configurações › Motivos de pausa */
export const MOTIVO_OFICINA = MOTIVOS_PADRAO.find((m) => m.nome === "Retirado para a oficina")!;

/**
 * "Pedir material" (atalho da área de Materiais): o motivo que já vem marcado na pausa. O padrão pelo nome; na empresa que
 * renomeou, o impedimento que fala de peça ou de material. null = a empresa não tem: a folha abre sem motivo marcado.
 */
export function motivoDeMaterial<T extends { nome: string; tipo: TipoMotivo }>(lista: readonly T[]): T | null {
  const impedimentos = lista.filter((m) => m.tipo === "IMPEDIMENTO");
  return impedimentos.find((m) => m.nome === MOTIVOS_PADRAO[0].nome) ?? impedimentos.find((m) => /\b(pe[çc]as?|materia(l|is))\b/i.test(m.nome)) ?? null;
}

/**
 * O lugar do motivo novo na lista que a empresa já tem: antes do "Outro" (o que pede texto, no fim); sem ele, no fim.
 * null = a empresa já tem um motivo de oficina, com o nome dela.
 */
export function ordemDoMotivoOficina(lista: readonly { nome: string; pedeTexto: boolean; ordem: number }[]): number | null {
  if (lista.some((m) => /\boficina\b/i.test(m.nome))) return null;
  const outro = lista.filter((m) => m.pedeTexto).sort((a, b) => b.ordem - a.ordem)[0];
  return outro ? Math.max(0, outro.ordem - 1) : Math.max(0, ...lista.map((m) => m.ordem)) + 1;
}

export const ROTULO_TIPO_MOTIVO: Record<TipoMotivo, string> = { IMPEDIMENTO: "Impedimento", INTERVALO: "Intervalo" };
/** A espera entre a conclusão e a retomada da OS reaberta (lib/os/reabrir-server): não é hora de serviço */
/** A pausa da reabertura nasce com este prefixo no `clientId` (lib/os/reabrir-server) */
export const PREFIXO_REABERTURA = "reabertura:";
export const MOTIVO_REABERTA = "Reabertura da OS";
/** O que o "Em andamento há" lê das pausas: a aberta (parada agora) e a espera da OS reaberta (a retomada) */
export const PAUSAS_DO_ANDAMENTO = { where: { OR: [{ fim: null }, { motivo: MOTIVO_REABERTA }] }, select: { motivo: true, fim: true } };
/**
 * Quando a OS reaberta foi retomada; null = não foi. O início de verdade fica (é a base das horas), e o "há quanto tempo"
 * conta daqui. A visita que começou de novo depois da retomada conta do próprio início.
 */
export function retomadaDaReabertura(iniciadaEm: Date | null | undefined, pausas: readonly { motivo: string; fim: Date | null }[]): Date | null {
  const ultima = Math.max(0, ...pausas.map((p) => (p.motivo === MOTIVO_REABERTA && p.fim ? p.fim.getTime() : 0)));
  return ultima > (iniciadaEm?.getTime() ?? 0) ? new Date(ultima) : null;
}
export const OBSERVACAO_MAX = 500;
export const MOTIVO_MAX = 80;

export const MSG_MOTIVO_OBRIGATORIO = "Escolha o motivo da pausa.";
export const MSG_TEXTO_OBRIGATORIO = "Escreva o motivo (pelo menos 3 letras).";
export const MSG_JA_PAUSADA = "A atividade já está pausada. Atualize a tela.";
/** Encerrar a visita quando o colega (mesma OS) já tocou em Retomar */
export const MSG_JA_RETOMADA = "OS já retomada por outro técnico. A visita continua aberta.";
export const MSG_NAO_PAUSADA = "A atividade não está pausada.";
export const MSG_NAO_EM_ANDAMENTO = "Só a atividade em andamento pode ser pausada. Toque em “Cheguei” antes.";
export const MSG_SO_IMPEDIMENTO = "Só uma pausa por impedimento encerra a visita como não concluída.";

/** Os dados da operação "pausar" (vêm do aparelho; o servidor confere o motivo no cadastro) */
export const pausarSchema = z.object({
  clientId: z.string().min(8).max(64),
  motivoId: z.string().min(1).max(64).nullable(),
  motivo: z.string().trim().min(1).max(MOTIVO_MAX),
  impedimento: z.boolean(),
  observacao: z.string().trim().max(OBSERVACAO_MAX).nullable().optional(),
});
export const retomarSchema = z.object({ pausaClientId: z.string().min(8).max(64) });
export const naoConcluidaSchema = z.object({ pausaClientId: z.string().min(8).max(64), observacao: z.string().trim().max(OBSERVACAO_MAX).nullable().optional() });

/** O que falta para poder pausar (null = pode) */
export function problemaDaPausa(motivo: Pick<MotivoPausaTela, "pedeTexto"> | null, observacao: string | null | undefined): string | null {
  if (!motivo) return MSG_MOTIVO_OBRIGATORIO;
  if (motivo.pedeTexto && (observacao ?? "").trim().length < 3) return MSG_TEXTO_OBRIGATORIO;
  return null;
}

export interface Intervalo { inicio: Date | string; fim: Date | string | null }
const ms = (d: Date | string) => (d instanceof Date ? d : new Date(d)).getTime();

/** Quanto do período [de, ate] ficou pausado (as pausas abertas vão até `ate`; sobreposição conta uma vez só) */
export function tempoPausadoMs(de: Date | string, ate: Date | string, pausas: readonly Intervalo[]): number {
  // Período invertido ou vazio: todo pedaço fica com fim <= início e sai no filtro (dá 0)
  const a = ms(de), b = ms(ate);
  const partes = pausas
    .map((p) => [Math.max(a, ms(p.inicio)), Math.min(b, p.fim ? ms(p.fim) : b)] as const)
    .filter(([x, y]) => y > x)
    .sort((x, y) => x[0] - y[0]);
  let total = 0, ini = -Infinity, fim = -Infinity;
  for (const [x, y] of partes) {
    if (x > fim) { if (fim > ini) total += fim - ini; ini = x; fim = y; }
    else fim = Math.max(fim, y);
  }
  if (fim > ini) total += fim - ini;
  return total;
}

/** Tempo de execução = do início ao fim (ou agora), menos o tempo pausado */
export function tempoDeExecucaoMs(inicio: Date | string, fim: Date | string, pausas: readonly Intervalo[]): number {
  const total = ms(fim) - ms(inicio);
  return total > 0 ? total - tempoPausadoMs(inicio, fim, pausas) : 0;
}

/** "45 min", "2 h", "2 h 10 min", "3 dias" */
export function duracaoCurta(msTotal: number): string {
  const min = Math.max(0, Math.floor(msTotal / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), resto = min % 60;
  if (h < 24) return resto ? `${h} h ${resto} min` : `${h} h`;
  const dias = Math.floor(h / 24);
  return dias === 1 ? "1 dia" : `${dias} dias`;
}

/**
 * "Pausada: Falta de peça/material, há 2 h" (o que o escritório e o técnico leem). Sem o relógio (`agora` nulo:
 * a tela que nasce no servidor, antes de montar no navegador), só "Pausada: motivo" (QA-09: components/os/texto-pausada).
 */
export function textoPausada(p: { motivo: string; inicio: Date | string }, agora: Date | string | number | null): string {
  if (agora === null) return `Pausada: ${p.motivo}`;
  const t = typeof agora === "number" ? agora : ms(agora);
  return `Pausada: ${p.motivo}, há ${duracaoCurta(t - ms(p.inicio))}`;
}

/** A pausa aberta (fim nulo), se houver — a mais recente */
export function pausaAberta<T extends { fim: Date | string | null; inicio: Date | string }>(pausas: readonly T[]): T | null {
  return [...pausas].filter((p) => !p.fim).sort((a, b) => ms(b.inicio) - ms(a.inicio))[0] ?? null;
}

/** Encerrar a visita como "Não concluída — precisa voltar": só com uma pausa ABERTA de impedimento */
export const podeEncerrarNaoConcluida = (p: { fim: Date | string | null; impedimento: boolean } | null) => !!p && !p.fim && p.impedimento;

/** O texto que vai para os equipamentos não feitos (o mesmo "não atendido" de sempre) e para o histórico da OS */
export const PREFIXO_NAO_CONCLUIDA = "Não concluída — precisa voltar: ";
export const textoNaoConcluida = (motivo: string, observacao?: string | null) =>
  `${PREFIXO_NAO_CONCLUIDA}${motivo}${observacao?.trim() ? ` (${observacao.trim()})` : ""}`;

/**
 * 23/12 (retorno): a observação do equipamento na visita de AGORA. O "não atendido" que o encerramento da visita
 * anterior escreveu não vale na nova: com a nova data (ou já em andamento), o equipamento volta a estar por fazer.
 */
export const observacaoDestaVisita = (v: { feito: boolean; observacao: string | null }, a: { status: string; dataAgendada: Date | string | null }): string | null =>
  !v.feito && v.observacao?.startsWith(PREFIXO_NAO_CONCLUIDA) && (a.status === "EM_ANDAMENTO" || (a.status === "AGENDADA" && !!a.dataAgendada)) ? null : v.observacao;

type PausaCartao = { clientId: string; motivo: string; inicio: string; impedimento: boolean; /** O que o técnico escreveu ao pausar */ observacao?: string | null };
type OpPausa = { tipo: string; atividadeId: string; em?: string | null; criadoEm: string; dados?: unknown };
/**
 * A pausa que o cartão do Meu dia mostra: a do servidor, corrigida pelo que está na fila deste aparelho (pausou ou
 * retomou sem sinal), na ordem em que o técnico tocou.
 */
export function pausaDoCartao(atividadeId: string, doServidor: PausaCartao | null | undefined, fila: readonly OpPausa[]): PausaCartao | null {
  let p: PausaCartao | null = doServidor ?? null;
  for (const op of fila) {
    if (op.atividadeId !== atividadeId) continue;
    const d = (op.dados ?? {}) as Record<string, unknown>;
    if (op.tipo === "pausar" && !p) p = { clientId: String(d.clientId), motivo: String(d.motivo), inicio: op.em ?? op.criadoEm, impedimento: d.impedimento === true, ...(typeof d.observacao === "string" && d.observacao.trim() && { observacao: d.observacao }) };
    else if ((op.tipo === "retomar" || op.tipo === "naoConcluida") && p?.clientId === d.pausaClientId) p = null;
    else if (op.tipo === "concluir") p = null;
  }
  return p;
}

/** As pausas da visita para o tempo de serviço: as do servidor e as feitas neste aparelho que ainda não subiram */
export function pausasDaVisita(atividadeId: string, c: { pausa?: PausaCartao | null; pausasFeitas?: readonly Intervalo[] }, fila: readonly OpPausa[]): Intervalo[] {
  const abertas = new Map<string, Date | string>(c.pausa ? [[c.pausa.clientId, c.pausa.inicio]] : []), feitas = [...(c.pausasFeitas ?? [])];
  for (const op of fila) {
    if (op.atividadeId !== atividadeId) continue;
    const d = (op.dados ?? {}) as Record<string, unknown>, em = op.em ?? op.criadoEm, retomada = String(d.pausaClientId), inicio = abertas.get(retomada);
    if (op.tipo === "pausar") abertas.set(String(d.clientId), em);
    else if (op.tipo === "retomar" && inicio) { feitas.push({ inicio, fim: em }); abertas.delete(retomada); }
  }
  return feitas;
}

/** "Execução 1 h 20 min · pausas 45 min" (o escritório, na OS) */
export function resumoTempo(inicio: Date | string, fim: Date | string, pausas: readonly Intervalo[]): string {
  const pausado = tempoPausadoMs(inicio, fim, pausas);
  return `Execução ${duracaoCurta(tempoDeExecucaoMs(inicio, fim, pausas))}${pausado > 0 ? ` · pausas ${duracaoCurta(pausado)}` : ""}`;
}
