/**
 * O MÊS QUE NÃO FOI FEITO (segundo ano do plano, assunto 4). Regras puras; o servidor está em lib/pmoc-mes-server.
 *
 * As visitas do plano que ficaram sem fazer, mês a mês, e as três saídas:
 *  - REMARCAR as que ainda não começaram, o mês inteiro de uma vez, com o mesmo intervalo entre elas;
 *  - JUSTIFICAR (cliente fechado, sem acesso…): o motivo sai no relatório do mês e no documento do plano. A conta não muda:
 *    a manutenção segue não realizada;
 *  - NOVA VISITA para os equipamentos que ficaram sem atender numa OS já concluída ou cancelada: OS nova, mesma competência.
 *
 * Sem tabela nova: a justificativa mora no histórico do plano, num texto que se lê de volta (vale a última de cada OS).
 */
import { z } from "zod";
import { cumprimentoDoPlano, type ExecucaoClassificada } from "@/lib/pmoc-cumprimento";
import type { EstadoCronograma, ExecucaoExistente } from "@/lib/pmoc-cronograma";

export const MOTIVOS_DO_MES = ["Cliente fechado", "Sem acesso", "Cliente não autorizou", "Outro motivo"] as const;
export type MotivoDoMes = (typeof MOTIVOS_DO_MES)[number];
export interface JustificativaDaVisita { motivo: MotivoDoMes; observacao: string | null }

export const ACAO_JUSTIFICOU = "Justificou visita não feita";
export const ACAO_RETIROU_JUSTIFICATIVA = "Retirou a justificativa";
export const ACAO_REMARCOU_MES = "Remarcou o mês";
export const ACAO_NOVA_VISITA = "Marcou nova visita";

const umaLinha = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();
/** "Julho de 2026 · OS-140, OS-141 · Cliente fechado: recesso." (sem o motivo ao retirar) */
export function detalheDaJustificativa(tituloDoMes: string, numeros: string[], j: JustificativaDaVisita | null): string {
  const obs = umaLinha(j?.observacao);
  return [tituloDoMes, numeros.join(", "), ...(j ? [obs ? `${j.motivo}: ${obs}` : j.motivo] : [])].join(" · ");
}

/** A justificativa que vale para cada OS (pelo número), do histórico do plano na ordem em que foi gravado */
export function justificativasDoHistorico(linhas: { acao: string; detalhes: string | null }[]): Map<string, JustificativaDaVisita> {
  const porOs = new Map<string, JustificativaDaVisita>();
  for (const l of linhas) {
    if (l.acao !== ACAO_JUSTIFICOU && l.acao !== ACAO_RETIROU_JUSTIFICATIVA) continue;
    const [, numeros, ...resto] = (l.detalhes ?? "").split("\n")[0].split(" · ");
    if (!numeros) continue;
    const texto = resto.join(" · "), motivo = MOTIVOS_DO_MES.find((m) => texto === m || texto.startsWith(`${m}: `));
    if (l.acao === ACAO_JUSTIFICOU && !motivo) continue;
    for (const n of numeros.split(", ")) {
      if (l.acao === ACAO_JUSTIFICOU) porOs.set(n, { motivo: motivo!, observacao: umaLinha(texto.slice(motivo!.length + 1)) || null });
      else porOs.delete(n);
    }
  }
  return porOs;
}

/** ATRASADA e POR_VIR ainda dá para remarcar; NAO_ATENDIDOS e CANCELADA pedem uma visita nova */
export type TipoDeVisita = "ATRASADA" | "POR_VIR" | "NAO_ATENDIDOS" | "CANCELADA";
export interface VisitaDoMes {
  pmocId: string; mes: string; osId: string; numero: string; atividadeId: string | null; cronogramaId: string;
  tipo: TipoDeVisita; dia: string;
  /** A visita ainda não começou e não está dividida em dias: dá para remarcar */
  remarcavel: boolean;
  /** Os equipamentos sem fazer, com o motivo do técnico; `total` são todos os da competência nesta OS */
  equipamentos: { id: string; motivo: string | null }[]; total: number;
  justificativa: JustificativaDaVisita | null;
}

export const porMesEDia = (a: VisitaDoMes, b: VisitaDoMes) => a.mes.localeCompare(b.mes) || a.dia.localeCompare(b.dia) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true });

const ABERTAS = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA"];
const remarcavel = (os: NonNullable<ExecucaoExistente["os"]>) => ABERTAS.includes(os.status) && os.atividadeStatus === "AGENDADA" && !os.comecou && !os.emVisitas && !os.feitos.length;

/** As visitas do plano que faltam fazer (uma por OS), da mais antiga para a mais nova */
export function visitasSemFazer(pmocId: string, estado: Pick<EstadoCronograma, "pmoc" | "execucoes">, hoje: string): VisitaDoMes[] {
  const osDe = new Map(estado.execucoes.flatMap((x) => (x.os ? [[x.os.id, x.os] as const] : [])));
  const porOs = new Map<string, ExecucaoClassificada[]>();
  for (const x of cumprimentoDoPlano(estado.execucoes, estado.pmoc, hoje).execucoes) if (x.osId) porOs.set(x.osId, [...(porOs.get(x.osId) ?? []), x]);
  const saida: VisitaDoMes[] = [];
  for (const [osId, xs] of porOs) {
    const os = osDe.get(osId)!, move = remarcavel(os);
    const faltam = xs.filter((x) => x.situacao === "ATRASADA" || x.situacao === "NAO_REALIZADA" || (x.situacao === "PREVISTA" && move));
    if (!faltam.length) continue;
    const s = faltam[0].situacao;
    saida.push({
      pmocId, mes: xs[0].periodo, osId, numero: os.numero, atividadeId: os.atividadeId, cronogramaId: xs[0].cronogramaId, dia: xs[0].dia, remarcavel: move,
      tipo: s === "ATRASADA" ? "ATRASADA" : s === "PREVISTA" ? "POR_VIR" : os.status === "CONCLUIDA" ? "NAO_ATENDIDOS" : "CANCELADA",
      equipamentos: faltam.map((x) => ({ id: x.equipamentoId, motivo: x.naoAtendido ?? null })), total: xs.length, justificativa: os.justificativa ?? null,
    });
  }
  return saida.sort(porMesEDia);
}

const DIA_MS = 86_400_000;
const somar = (dia: string, n: number) => new Date(Date.parse(dia) + n * DIA_MS).toISOString().slice(0, 10);
/** Os dias novos de cada visita quando a primeira vai para `inicio`: as outras guardam a distância que tinham dela */
export function diasRemarcados(visitas: { osId: string; dia: string }[], inicio: string): Map<string, string> {
  const primeiro = visitas.reduce((m, v) => (v.dia < m ? v.dia : m), "9999-12-31");
  return new Map(visitas.map((v) => [v.osId, somar(inicio, Math.round((Date.parse(v.dia) - Date.parse(primeiro)) / DIA_MS))]));
}

const id = z.string().min(1).max(40);
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o novo dia.").refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d, "Data inválida. Confira o dia, o mês e o ano.");
const observacao = z.string().trim().max(500, "O texto vai até 500 caracteres.").optional().nullable().transform((v) => v || null);
export const MAX_VISITAS_DO_MES = 50;
export const MSG_ESCOLHA_VISITA = "Escolha pelo menos uma visita.";
export const MSG_EXPLIQUE_OUTRO = "Descreva o motivo.";
export const mesSchema = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("remarcar"), motivo: observacao, confirmarConflito: z.boolean().optional(), avisarCliente: z.boolean().optional(),
    visitas: z.array(z.object({ osId: id, dia })).min(1, MSG_ESCOLHA_VISITA).max(MAX_VISITAS_DO_MES),
  }),
  z.object({
    acao: z.literal("justificar"), motivo: z.enum(MOTIVOS_DO_MES, { errorMap: () => ({ message: "Escolha o motivo." }) }), observacao, cancelar: z.boolean().optional(),
    osIds: z.array(id).min(1, MSG_ESCOLHA_VISITA).max(MAX_VISITAS_DO_MES),
  }),
  z.object({ acao: z.literal("retirar"), osId: id }),
  z.object({ acao: z.literal("nova-visita"), osId: id, dia, equipamentoIds: z.array(id).min(1, "Escolha pelo menos um equipamento.").max(500) }),
]).superRefine((d, ctx) => {
  if (d.acao === "justificar" && d.motivo === "Outro motivo" && !d.observacao) ctx.addIssue({ code: "custom", path: ["observacao"], message: MSG_EXPLIQUE_OUTRO });
});
export type PedidoDoMes = z.infer<typeof mesSchema>;

/** O que volta de cada visita: a falha de uma não para as outras */
export interface ResultadoDaVisita { osId: string; numero: string; ok: boolean; erro?: string; conflito?: boolean; aviso?: string }

/** A visita como a tela mostra */
export interface VisitaNaTela extends Omit<VisitaDoMes, "equipamentos"> {
  plano: string; fimDoPlano: string; local: string | null; servico: string; hora: string | null; tecnico: string | null;
  equipamentos: { id: string; rotulo: string; motivo: string | null }[];
}
export interface MesesDoPlano { visitas: VisitaNaTela[]; podeEditar: boolean; podeCancelar: boolean }
