/**
 * GARANTIA E RETORNO (lote 8 da auditoria de padrão Field) — regra PURA, servidor e tela.
 *
 *  - Garantia do SERVIÇO: N dias (Configurações, padrão 90) contados do DIA da conclusão da OS, em Brasília. O último
 *    dia vale inteiro (vencida só no dia seguinte), como a garantia do equipamento (lib/equipamento-garantia).
 *  - Garantia da PEÇA: os meses de garantia do fabricante do produto, contados do dia da conclusão da OS em que a peça
 *    foi usada.
 *  - OS de GARANTIA: volta de um serviço ainda em garantia. Não gera cobrança e mostra o custo. Fora do prazo, a OS é
 *    cobrada como qualquer outra.
 */
import { diaCivilUTC, diasAteDiaCivil, partesBR } from "@/lib/fuso";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { formatarData } from "@/lib/utils";

export const GARANTIA_SERVICO_DIAS_PADRAO = 90;
export const GARANTIA_SERVICO_DIAS_MAX = 3650;
export const GARANTIA_PECA_MESES_MAX = 120;

/**
 * A PREVENTIVA e o RETORNO NÃO RENOVAM a garantia (coordenação, 01/01/2027): o prazo conta do serviço que foi feito. A
 * preventiva do contrato ou do PMOC não abre prazo novo, e a OS de garantia mantém o da OS original. Vale para a OS
 * concluída a partir deste dia (início em Brasília); nas concluídas antes, o prazo já informado ao cliente continua.
 */
export const GARANTIA_SEM_RENOVAR_DESDE = new Date("2027-01-11T00:00:00-03:00");

export type SituacaoGarantiaServico = "vigente" | "vencida";

/** O último dia (civil) da garantia do serviço: o dia da conclusão em Brasília + N dias. */
export function fimGarantiaServico(concluidaEm: Date | string, dias: number): Date {
  const { ano, mes, dia } = partesBR(concluidaEm);
  return diaCivilUTC(ano, mes, dia + dias);
}

/** O último dia (civil) da garantia do fabricante da peça: o dia da conclusão em Brasília + N meses. */
export function fimGarantiaPeca(concluidaEm: Date | string, meses: number): Date {
  const { ano, mes, dia } = partesBR(concluidaEm);
  // O dia que não existe no mês de chegada fica no último dele (31/08 + 6 meses = 28/02), como na garantia da obra
  return diaCivilUTC(ano, mes + meses, Math.min(dia, diaCivilUTC(ano, mes + meses + 1, 0).getUTCDate()));
}

export function situacaoDoFim(fim: Date | string, hoje: Date = new Date()): SituacaoGarantiaServico {
  return (diasAteDiaCivil(fim, hoje) ?? -1) >= 0 ? "vigente" : "vencida";
}

/** `osRotulo`: a OS em que a peça foi usada (pode ser anterior à do último serviço). `equipamento`: só com vários na OS */
export interface PecaEmGarantia { nome: string; fim: string; situacao: SituacaoGarantiaServico; osId: string; osRotulo: string; equipamento?: string | null }

/** O serviço anterior de onde a OS nova "volta" (o último concluído no mesmo equipamento ou, sem equipamento, no local). */
export interface ServicoAnterior {
  osId: string;
  rotulo: string;
  concluidaEm: string;
  fim: string;
  situacao: SituacaoGarantiaServico;
  /** Achado pelo local (a OS não tinha equipamento em comum) */
  porLocal: boolean;
  equipamento: string | null;
  tecnicos: { id: string; nome: string }[];
  pecas: PecaEmGarantia[];
}

export const rotuloDaOsDe = (os: { numero: string; chamadoNumero?: string | null }) => rotuloDaOs(os.chamadoNumero ?? os.numero);

/** "Serviço da OS 1200 em garantia até 10/01/2027." · "Garantia do serviço da OS 1200 venceu em 10/12/2026. A OS é cobrada." */
export function textoServicoAnterior(s: Pick<ServicoAnterior, "rotulo" | "fim" | "situacao">): string {
  return s.situacao === "vigente"
    ? `Serviço da ${s.rotulo} em garantia até ${formatarData(s.fim)}.`
    : `Garantia do serviço da ${s.rotulo} venceu em ${formatarData(s.fim)}. A OS é cobrada.`;
}

/** "Carlos" · "Carlos e Ana" · "Carlos, Ana e Bia" */
export function nomesDosTecnicos(tecnicos: { nome: string }[]): string {
  const n = tecnicos.map((t) => t.nome.trim().split(/\s+/)[0]).filter(Boolean);
  return n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} e ${n.at(-1)}`;
}

/** "(usada na OS-100)" · com vários aparelhos na OS: "(usada na OS-100, em TAG-01 · Split)" */
export const ondePecaFoiUsada = (p: Pick<PecaEmGarantia, "osRotulo" | "equipamento">) => `(usada na ${p.osRotulo}${p.equipamento ? `, em ${p.equipamento}` : ""})`;

/** "Compressor em garantia do fabricante até 10/04/2027" */
export function textoPeca(p: PecaEmGarantia): string {
  return p.situacao === "vigente"
    ? `${p.nome} em garantia do fabricante até ${formatarData(p.fim)}`
    : `${p.nome}: garantia do fabricante venceu em ${formatarData(p.fim)}`;
}

/** D-34 (decisão do Edione, 23/12/2026): a ⓘ da OS de garantia e de Configurações › Comissões. A conta: lib/comissoes/garantia-server */
export const DICA_COMISSAO_GARANTIA = "OS de garantia: quem fez o serviço original não recebe comissão de novo. Outro técnico recebe normalmente. Garantia por cortesia paga comissão.";
export const MSG_OS_GARANTIA_NAO_COBRA = "OS de garantia não gera cobrança.";
export const MSG_GARANTIA_COM_FATURA = "A OS já tem fatura. Cancele a fatura antes de marcar como garantia.";
export const MSG_GARANTIA_SEM_SERVICO = "Nenhum serviço concluído neste equipamento ou local para dar garantia.";
/** D-35: a OS atende um orçamento aprovado que ainda não foi faturado */
export const MSG_ESCOLHA_ORCAMENTO = "Esta OS tem orçamento aprovado e ainda não faturado. Escolha entre cobrar e cancelar o orçamento.";
export const MSG_GARANTIA_CANCELADA = "OS cancelada não pode ser marcada como garantia.";
export const msgGarantiaVencida = (s: Pick<ServicoAnterior, "rotulo" | "fim">) =>
  `A garantia do serviço da ${s.rotulo} venceu em ${formatarData(s.fim)}. A OS é cobrada.`;

/**
 * Pode marcar esta OS como garantia? Só com serviço anterior AINDA em garantia (na data de abertura da OS), sem fatura e
 * não cancelada. Devolve a mensagem do motivo, ou null quando pode.
 */
export function motivoNaoMarcarGarantia(ctx: {
  servico: Pick<ServicoAnterior, "rotulo" | "fim" | "situacao"> | null; temFatura: boolean; cancelada: boolean;
  /** Garantia por cortesia (fora do prazo): quem tem a permissão e o motivo escrito (lerMotivoCortesia) */
  cortesia?: { pode: boolean; motivo: string | null };
}): string | null {
  if (ctx.cancelada) return MSG_GARANTIA_CANCELADA;
  if (ctx.temFatura) return MSG_GARANTIA_COM_FATURA;
  if (!ctx.servico) return MSG_GARANTIA_SEM_SERVICO;
  if (ctx.servico.situacao !== "vigente") {
    if (!ctx.cortesia?.pode) return msgGarantiaVencida(ctx.servico);
    if (!ctx.cortesia.motivo) return `A garantia do serviço da ${ctx.servico.rotulo} venceu em ${formatarData(ctx.servico.fim)}. ${MSG_CORTESIA_SEM_MOTIVO}`;
  }
  return null;
}

/**
 * GARANTIA POR CORTESIA (decisão do Edione): fora do prazo, a OS pode ser de garantia com o motivo escrito e a permissão
 * "Ordens de serviço › Dar garantia fora do prazo" (Administrador e Supervisor por padrão). O motivo fica na OS e no
 * Histórico.
 */
export const MOTIVO_CORTESIA_MIN = 5;
export const MOTIVO_CORTESIA_MAX = 500;
export const MSG_CORTESIA_SEM_MOTIVO = `Para dar por cortesia, informe o motivo (mínimo de ${MOTIVO_CORTESIA_MIN} caracteres).`;
/** O que o Histórico da OS diz da garantia por cortesia */
export const historicoCortesia = (s: Pick<ServicoAnterior, "rotulo" | "fim">, motivo: string) =>
  `Cortesia: garantia da ${s.rotulo} venceu em ${formatarData(s.fim)}. Motivo: ${motivo}.`;
/** O motivo limpo (espaços juntados), ou null quando curto demais */
export function lerMotivoCortesia(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim().slice(0, MOTIVO_CORTESIA_MAX);
  return t.length >= MOTIVO_CORTESIA_MIN ? t : null;
}

/**
 * A garantia do serviço anterior que venceu há pouco (até 30 dias antes da abertura da OS) aparece no topo, para o
 * escritório saber de cara que a OS é cobrada. Vencida há mais tempo não aparece (seria ruído em toda OS).
 */
export const DIAS_MOSTRAR_VENCIDA = 30;
export function mostrarServicoAnterior(s: Pick<ServicoAnterior, "fim" | "situacao"> | null, referencia: Date = new Date()): boolean {
  if (!s) return false;
  if (s.situacao === "vigente") return true;
  return -(diasAteDiaCivil(s.fim, referencia) ?? -Infinity) <= DIAS_MOSTRAR_VENCIDA;
}

/** Depois do número da OS original no topo: "serviço em garantia até 10/01/2027." · "garantia do serviço venceu em 10/12/2026. A OS é cobrada." */
export function textoDepoisDaOsOriginal(s: Pick<ServicoAnterior, "fim" | "situacao">): string {
  return s.situacao === "vigente" ? `serviço em garantia até ${formatarData(s.fim)}.` : `garantia do serviço venceu em ${formatarData(s.fim)}. A OS é cobrada.`;
}
