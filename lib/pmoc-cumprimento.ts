/**
 * PMOC B-2 (B4/B5) — PLANEJADO × EXECUTADO, por equipamento e por mês (regra pura: sem banco).
 *
 * Cada execução que o cronograma gerou (lib/pmoc-cronograma › ExecucaoExistente: item × equipamento × competência,
 * com a OS) tem UMA situação:
 *  - REALIZADA: o técnico marcou o equipamento como atendido na OS, ou a OS foi concluída com ele (e sem a marca de
 *    "não atendido");
 *  - ATRASADA: a OS segue aberta, a data (a da agenda; sem ela, a prevista) já passou e a visita não começou;
 *  - NAO_REALIZADA: a data passou e a OS foi cancelada, apagada, concluída sem este equipamento ou concluída com ele
 *    marcado como NÃO ATENDIDO pelo técnico (parado, sem acesso), com o motivo;
 *  - CANCELADA: OS cancelada (ou apagada) com data que ainda não chegou — não conta para nada;
 *  - PREVISTA: ainda não chegou a data, ou a visita está em andamento (lib/os/comecou).
 *
 * O percentual cumprido é REALIZADAS ÷ DEVIDAS, e devida é a que já venceu (ou que já foi feita, mesmo adiantada).
 * Pendências = atrasadas + não realizadas. O documento, a lista de PMOC e o Painel de Pendências usam esta regra.
 */
import { chaveDiaBR } from "@/lib/fuso";
import type { ExecucaoExistente, OsDaExecucao } from "@/lib/pmoc-cronograma";

export type SituacaoExecucao = "REALIZADA" | "ATRASADA" | "NAO_REALIZADA" | "CANCELADA" | "PREVISTA";

export const ROTULO_SITUACAO: Record<SituacaoExecucao, string> = {
  REALIZADA: "Realizada", ATRASADA: "Atrasada", NAO_REALIZADA: "Não realizada", CANCELADA: "Cancelada", PREVISTA: "Prevista",
};

/** O dia da execução ("AAAA-MM-DD"): o da agenda da OS, quando há; senão o que o cronograma previu */
export const diaDaExecucao = (x: Pick<ExecucaoExistente, "dataPrevista" | "os">) => chaveDiaBR(x.os?.dataAgendada ?? x.dataPrevista);

/** O motivo do "não atendido" que o técnico gravou neste equipamento (null = não marcou, ou foi feito em outra visita) */
const motivoNaoAtendido = (x: Pick<ExecucaoExistente, "equipamentoId" | "os">) =>
  (x.os && !x.os.feitos.includes(x.equipamentoId) ? x.os.naoAtendidos?.[x.equipamentoId] ?? null : null);

/** O equipamento foi atendido nesta OS? Marcado como feito, ou a OS concluída com ele dentro e sem "não atendido" */
export function equipamentoAtendido(x: Pick<ExecucaoExistente, "equipamentoId" | "os">): boolean {
  const os = x.os;
  if (!os) return false;
  return os.feitos.includes(x.equipamentoId) || (os.status === "CONCLUIDA" && os.equipamentoIds.includes(x.equipamentoId) && !motivoNaoAtendido(x));
}

/** A situação de UMA execução em `hoje` ("AAAA-MM-DD", o dia no Brasil) */
export function situacaoDaExecucao(x: Pick<ExecucaoExistente, "equipamentoId" | "dataPrevista" | "os">, hoje: string): SituacaoExecucao {
  if (equipamentoAtendido(x)) return "REALIZADA";
  const venceu = diaDaExecucao(x) < hoje;
  const semOs = !x.os || x.os.status === "CANCELADA";
  if (semOs) return venceu ? "NAO_REALIZADA" : "CANCELADA";
  if (x.os!.status === "CONCLUIDA") return "NAO_REALIZADA"; // concluída sem este equipamento, ou com ele não atendido
  return venceu && !x.os!.comecou ? "ATRASADA" : "PREVISTA";
}

/** Onde a visita (OS) do plano está */
export type SituacaoVisita = "POR_VIR" | "EM_ANDAMENTO" | "ATRASADA" | "CONCLUIDA" | "CANCELADA";
export const ROTULO_VISITA: Record<SituacaoVisita, string> = { POR_VIR: "Por vir", EM_ANDAMENTO: "Em andamento", ATRASADA: "Atrasadas", CONCLUIDA: "Concluídas", CANCELADA: "Canceladas" };

const NAO_COMECOU = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"];

/** `dia` e `hoje`: "AAAA-MM-DD". A OS que já começou não está atrasada nem por vir */
export function situacaoDaVisita(status: string, dia: string | null, hoje: string): SituacaoVisita {
  if (status === "CONCLUIDA" || status === "CANCELADA") return status;
  if (!NAO_COMECOU.includes(status)) return "EM_ANDAMENTO";
  return dia && dia < hoje ? "ATRASADA" : "POR_VIR";
}

export interface ContagemCumprimento {
  /** As que já venceram (ou já foram feitas) */
  devidas: number; realizadas: number; atrasadas: number; naoRealizadas: number;
  /** As que ainda vêm (não entram no percentual) */
  previstas: number;
  /** REALIZADAS ÷ DEVIDAS, em % inteiro arredondado para baixo (99,5% não vira 100%); null = nada venceu ainda */
  percentual: number | null;
}

export const contagemVazia = (): ContagemCumprimento => ({ devidas: 0, realizadas: 0, atrasadas: 0, naoRealizadas: 0, previstas: 0, percentual: null });

function somar(c: ContagemCumprimento, s: SituacaoExecucao) {
  if (s === "REALIZADA") { c.realizadas++; c.devidas++; }
  else if (s === "ATRASADA") { c.atrasadas++; c.devidas++; }
  else if (s === "NAO_REALIZADA") { c.naoRealizadas++; c.devidas++; }
  else if (s === "PREVISTA") c.previstas++;
  c.percentual = c.devidas ? Math.floor((c.realizadas * 100) / c.devidas) : null;
}

export interface ExecucaoClassificada {
  execucaoId: string; cronogramaId: string; equipamentoId: string; periodo: string;
  /** "AAAA-MM-DD" */
  dia: string;
  situacao: SituacaoExecucao;
  osId: string | null; osNumero: string | null; osStatus: string | null;
  /** O que o técnico escreveu ao marcar o equipamento como não atendido */
  naoAtendido?: string;
  /** Por que não foi feita, dito pelo escritório (lib/pmoc-mes) */
  justificativa?: NonNullable<OsDaExecucao["justificativa"]>;
}

export interface CumprimentoDoPlano {
  execucoes: ExecucaoClassificada[];
  total: ContagemCumprimento;
  porMes: Map<string, ContagemCumprimento>;
  porEquipamento: Map<string, ContagemCumprimento>;
  /** As OS com alguma execução atrasada (uma OS com 3 equipamentos atrasados conta 1) */
  osAtrasadas: string[];
  /** Atrasadas e não realizadas, da mais antiga para a mais nova */
  pendencias: ExecucaoClassificada[];
}

/**
 * O cumprimento do plano em `hoje`. Só entram as execuções DENTRO da vigência (competência entre o mês de início e o de
 * expiração): o que ficou de fora depois de encurtar a vigência não é deste plano.
 */
export function cumprimentoDoPlano(execucoes: ExecucaoExistente[], vigencia: { dataInicio: string; dataExpiracao: string }, hoje: string): CumprimentoDoPlano {
  const de = vigencia.dataInicio.slice(0, 7), ate = vigencia.dataExpiracao.slice(0, 7);
  const total = contagemVazia();
  const porMes = new Map<string, ContagemCumprimento>();
  const porEquipamento = new Map<string, ContagemCumprimento>();
  const classificadas: ExecucaoClassificada[] = [];
  const osAtrasadas = new Set<string>();
  for (const x of execucoes) {
    if (x.periodo < de || x.periodo > ate) continue;
    const situacao = situacaoDaExecucao(x, hoje);
    const motivo = situacao === "NAO_REALIZADA" ? motivoNaoAtendido(x) : null;
    const c: ExecucaoClassificada = {
      execucaoId: x.id, cronogramaId: x.cronogramaId, equipamentoId: x.equipamentoId, periodo: x.periodo,
      dia: diaDaExecucao(x), situacao, osId: x.os?.id ?? null, osNumero: x.os?.numero ?? null, osStatus: x.os?.status ?? null,
      ...(motivo ? { naoAtendido: motivo } : {}),
      ...(x.os?.justificativa && situacao !== "REALIZADA" && situacao !== "PREVISTA" ? { justificativa: x.os.justificativa } : {}),
    };
    classificadas.push(c);
    somar(total, situacao);
    if (!porMes.has(x.periodo)) porMes.set(x.periodo, contagemVazia());
    somar(porMes.get(x.periodo)!, situacao);
    if (!porEquipamento.has(x.equipamentoId)) porEquipamento.set(x.equipamentoId, contagemVazia());
    somar(porEquipamento.get(x.equipamentoId)!, situacao);
    if (situacao === "ATRASADA" && x.os) osAtrasadas.add(x.os.id);
  }
  classificadas.sort((a, b) => a.dia.localeCompare(b.dia) || a.equipamentoId.localeCompare(b.equipamentoId) || a.cronogramaId.localeCompare(b.cronogramaId));
  return {
    execucoes: classificadas, total, porMes, porEquipamento, osAtrasadas: [...osAtrasadas],
    pendencias: classificadas.filter((c) => c.situacao === "ATRASADA" || c.situacao === "NAO_REALIZADA"),
  };
}

/** Por que não foi realizada: a justificativa do escritório ("cliente fechado"); sem ela, "equipamento não atendido", "OS cancelada", "OS concluída sem este equipamento" ou "OS excluída" */
export function motivoNaoRealizada(x: Pick<ExecucaoClassificada, "osId" | "osStatus" | "naoAtendido" | "justificativa">): string {
  if (x.justificativa) return x.justificativa.motivo.charAt(0).toLowerCase() + x.justificativa.motivo.slice(1);
  if (!x.osId) return "OS excluída";
  if (x.osStatus === "CONCLUIDA" && x.naoAtendido) return "equipamento não atendido";
  return x.osStatus === "CONCLUIDA" ? "OS concluída sem este equipamento" : "OS cancelada";
}

/** A situação por extenso nos documentos: "Realizada", "Não realizada: cliente fechado", "Atrasada: sem acesso" */
export function textoDaExecucao(x: Pick<ExecucaoClassificada, "situacao" | "osId" | "osStatus" | "naoAtendido" | "justificativa">): string {
  return x.situacao === "NAO_REALIZADA" || (x.situacao === "ATRASADA" && x.justificativa) ? `${ROTULO_SITUACAO[x.situacao]}: ${motivoNaoRealizada(x)}` : ROTULO_SITUACAO[x.situacao];
}

/** "87%" | "—" (nada venceu ainda) */
export const textoPercentual = (p: number | null) => (p === null ? "—" : `${p}%`);

/** A frase do documento: "Até 15/03/2027: 14 de 16 manutenções devidas realizadas (87%); 1 atrasada e 1 não realizada." */
export function resumoDoCumprimento(c: ContagemCumprimento, ateDataBR: string): string {
  if (!c.devidas) return `Até ${ateDataBR}, nenhuma manutenção do plano venceu ainda.`;
  const partes = [`Até ${ateDataBR}: ${c.realizadas} de ${c.devidas} ${c.devidas === 1 ? "manutenção devida realizada" : "manutenções devidas realizadas"} (${c.percentual}%)`];
  const falta: string[] = [];
  if (c.atrasadas) falta.push(c.atrasadas === 1 ? "1 atrasada" : `${c.atrasadas} atrasadas`);
  if (c.naoRealizadas) falta.push(c.naoRealizadas === 1 ? "1 não realizada" : `${c.naoRealizadas} não realizadas`);
  return `${partes[0]}${falta.length ? `; ${falta.join(" e ")}` : ""}.`;
}
