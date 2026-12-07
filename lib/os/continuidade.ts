/**
 * A26: CONTINUIDADE ENTRE EQUIPES NA MESMA OS. As regras puras (sem banco), um lugar só para o escritório e o app:
 *  - a atividade anterior (a última concluída), de que a nova é a continuação: o resumo e o "Recado para a próxima equipe";
 *  - os equipamentos pendentes da OS (vinculados, nunca atendidos e fora de uma atividade em aberto), que a nova já traz;
 *  - cada equipamento conta para UMA atividade só: vincular de novo o que já foi atendido (ou está numa atividade em
 *    aberto) é recusado, salvo "Atender de novo (refazer)", que conta de novo de propósito;
 *  - a "Conversa da OS": quando fica só para leitura e o título do aviso ("Pergunta da Equipe 3 sobre a OS-4475").
 */

/** Uma atividade da OS, no que a continuidade precisa */
export interface AtividadeContinuidade {
  id: string;
  titulo: string;
  status: string;
  concluidaEm: Date | null;
  criadoEm: Date;
}

/** Um vínculo de equipamento com atividade da OS */
export interface VinculoContinuidade {
  atividadeId: string;
  equipamentoId: string;
  feito: boolean;
  refazer?: boolean;
  observacao?: string | null;
  necessidade?: string | null;
  situacao?: string | null;
}

export const RECADO_MAX = 1000;
export const DIAS_LEITURA_MAX = 365;
export const DIAS_LEITURA_PADRAO = 30;

/** Concluída ou cancelada: a atividade não está mais em aberto */
export const atividadeEmAberto = (status: string) => status !== "CONCLUIDA" && status !== "CANCELADA";

/** O recado como é gravado: sem espaços nas pontas, até RECADO_MAX; vazio = sem recado */
export function normalizarRecado(texto: string | null | undefined): string | null {
  const t = (texto ?? "").trim();
  return t ? t.slice(0, RECADO_MAX) : null;
}

/** Os dias de "só leitura" da conversa da OS: inteiro de 0 (nunca fecha) a DIAS_LEITURA_MAX */
export function normalizarDiasLeitura(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return DIAS_LEITURA_PADRAO;
  return Math.min(DIAS_LEITURA_MAX, Math.max(0, v));
}

/**
 * A atividade anterior: a última CONCLUÍDA (pela hora da conclusão), fora a própria. Sem nenhuma concluída: nenhuma
 * (a primeira atividade da OS não é continuação de nada).
 */
export function atividadeAnterior<T extends AtividadeContinuidade>(atividades: readonly T[], foraDe?: string | null): T | null {
  const concluidas = atividades.filter((a) => a.status === "CONCLUIDA" && a.id !== foraDe);
  if (!concluidas.length) return null;
  const quando = (a: T) => (a.concluidaEm ?? a.criadoEm).getTime();
  return concluidas.reduce((u, a) => (quando(a) > quando(u) ? a : u));
}

/** Um equipamento que ficou para a próxima equipe, com o porquê (o que o técnico escreveu da última vez) */
export interface Pendente {
  equipamentoId: string;
  /** A última atividade em que ele esteve (vazio: só o equipamento principal da OS, nunca vinculado) */
  atividadeId: string | null;
  motivo: string | null;
}

/**
 * Os equipamentos pendentes da OS: os vinculados às atividades não canceladas (e o equipamento principal da OS) que
 * nunca foram atendidos e que não estão numa atividade em aberto (estes já têm quem atenda). Na ordem em que entraram
 * na OS; o motivo é o da última atividade em que o equipamento esteve.
 */
export function pendentesDaOs(atividades: readonly AtividadeContinuidade[], vinculos: readonly VinculoContinuidade[], principal?: string | null): Pendente[] {
  const porId = new Map(atividades.map((a) => [a.id, a]));
  const validos = vinculos.filter((v) => { const a = porId.get(v.atividadeId); return !!a && a.status !== "CANCELADA"; });
  const atendidos = new Set(validos.filter((v) => v.feito).map((v) => v.equipamentoId));
  const emAberto = new Set(validos.filter((v) => atividadeEmAberto(porId.get(v.atividadeId)!.status)).map((v) => v.equipamentoId));
  const quando = (atividadeId: string) => { const a = porId.get(atividadeId)!; return (a.concluidaEm ?? a.criadoEm).getTime(); };
  const ordem: string[] = [...new Set([...validos.map((v) => v.equipamentoId), ...(principal ? [principal] : [])])];
  return ordem.filter((id) => !atendidos.has(id) && !emAberto.has(id)).map((equipamentoId) => {
    const dele = validos.filter((v) => v.equipamentoId === equipamentoId).sort((a, b) => quando(b.atividadeId) - quando(a.atividadeId));
    const ultimo = dele[0];
    const motivo = ultimo ? [ultimo.necessidade, ultimo.observacao].map((t) => (t ?? "").trim()).filter(Boolean).join(" · ") || null : null;
    return { equipamentoId, atividadeId: ultimo?.atividadeId ?? null, motivo };
  });
}

/** Por que o equipamento não entra (sem refazer): já atendido em outra atividade, ou numa atividade ainda em aberto */
export interface ConflitoEquipamento {
  equipamentoId: string;
  atividadeId: string;
  tipo: "ATENDIDO" | "EM_ABERTO";
}

/**
 * Cada equipamento conta para uma atividade só: ao vincular `equipamentoIds` à atividade `destinoId`, os que já foram
 * atendidos em outra atividade não cancelada da OS, ou que estão numa outra atividade em aberto, só entram com
 * "refazer" (`refazer`: os ids marcados). O que já está no destino não conflita (repetir não duplica).
 */
export function conflitosAoVincular(destinoId: string, equipamentoIds: readonly string[], atividades: readonly AtividadeContinuidade[],
  vinculos: readonly VinculoContinuidade[], refazer: ReadonlySet<string> = new Set()): ConflitoEquipamento[] {
  const porId = new Map(atividades.map((a) => [a.id, a]));
  const noDestino = new Set(vinculos.filter((v) => v.atividadeId === destinoId).map((v) => v.equipamentoId));
  const r: ConflitoEquipamento[] = [];
  for (const equipamentoId of new Set(equipamentoIds)) {
    if (noDestino.has(equipamentoId) || refazer.has(equipamentoId)) continue;
    const outros = vinculos.filter((v) => {
      const a = porId.get(v.atividadeId);
      return v.equipamentoId === equipamentoId && v.atividadeId !== destinoId && !!a && a.status !== "CANCELADA";
    });
    const atendido = outros.find((v) => v.feito);
    const aberto = outros.find((v) => atividadeEmAberto(porId.get(v.atividadeId)!.status));
    if (atendido) r.push({ equipamentoId, atividadeId: atendido.atividadeId, tipo: "ATENDIDO" });
    else if (aberto) r.push({ equipamentoId, atividadeId: aberto.atividadeId, tipo: "EM_ABERTO" });
  }
  return r;
}

/**
 * Item 15 (A26 no app): onde cada equipamento da OS já conta, FORA da atividade `destinoId` — o selo "Feito em 05/12
 * por Equipe B" da lista do app. A mesma regra do conflitosAoVincular (atividade não cancelada; atendido vale mais que
 * em aberto), mas também para o que já está no destino (o "Atender de novo" que entrou de propósito). Atendido em mais
 * de uma: a vez mais recente (`quando`: a hora em que foi feito; sem ela, a da atividade).
 */
export function ondeJaConta(destinoId: string, atividades: readonly AtividadeContinuidade[],
  vinculos: readonly (VinculoContinuidade & { feitoEm?: Date | null })[]): ConflitoEquipamento[] {
  const porId = new Map(atividades.map((a) => [a.id, a]));
  const quando = (v: VinculoContinuidade & { feitoEm?: Date | null }) => {
    const a = porId.get(v.atividadeId)!;
    return (v.feitoEm ?? a.concluidaEm ?? a.criadoEm).getTime();
  };
  const r = new Map<string, { c: ConflitoEquipamento; t: number }>();
  for (const v of vinculos) {
    const a = porId.get(v.atividadeId);
    if (!a || v.atividadeId === destinoId || a.status === "CANCELADA") continue;
    const tipo = v.feito ? "ATENDIDO" : atividadeEmAberto(a.status) ? "EM_ABERTO" : null;
    if (!tipo) continue;
    const atual = r.get(v.equipamentoId);
    const t = quando(v);
    const melhor = !atual || (tipo === "ATENDIDO" && atual.c.tipo !== "ATENDIDO") || (tipo === atual.c.tipo && t > atual.t);
    if (melhor) r.set(v.equipamentoId, { c: { equipamentoId: v.equipamentoId, atividadeId: v.atividadeId, tipo }, t });
  }
  return [...r.values()].map((x) => x.c);
}

/** "Split Sala já foi atendido na atividade "Preventiva". Para atender de novo, use Refazer." */
export function mensagemConflito(c: ConflitoEquipamento, nomeEquipamento: string, tituloAtividade: string): string {
  return c.tipo === "ATENDIDO"
    ? `${nomeEquipamento} já foi atendido na atividade "${tituloAtividade}". Para atender de novo, use Refazer.`
    : `${nomeEquipamento} já está na atividade "${tituloAtividade}", ainda em aberto. Para incluir nas duas, use Refazer.`;
}

/**
 * A conversa da OS fica só para leitura: com a OS cancelada, ou concluída há mais de `dias` dias (0 = nunca fecha).
 * `concluidaEm`: a conclusão da OS (sem a data, conta como concluída agora: ainda aberta).
 */
export function conversaOsSomenteLeitura(os: { status: string; dataConclusao: Date | null }, dias: number, agora: Date = new Date()): boolean {
  if (os.status === "CANCELADA") return true;
  if (os.status !== "CONCLUIDA" || dias <= 0 || !os.dataConclusao) return false;
  return agora.getTime() - os.dataConclusao.getTime() > dias * 86_400_000;
}

export const MSG_CONVERSA_OS_FECHADA = "Conversa da OS encerrada: fica só para leitura.";
export const MSG_CONVERSA_OS_DESLIGADA = "A conversa da OS está desligada nesta empresa.";
export const MSG_FORA_DA_CONVERSA_OS = "Só quem teve atividade nesta OS participa da conversa dela.";

/**
 * O título do aviso de mensagem nova na conversa da OS: "Pergunta da Equipe 3 sobre a OS-4475" (com "?" no texto),
 * senão "Mensagem da ..."; de uma pessoa sem equipe, "de Ana"; do escritório, "do escritório".
 */
export function tituloAvisoConversaOs(a: { equipe?: string | null; autor: string; escritorio: boolean; osNumero: string | null; texto: string }): string {
  const tipo = a.texto.includes("?") ? "Pergunta" : "Mensagem";
  const quem = a.escritorio ? "do escritório" : a.equipe ? `da ${a.equipe}` : `de ${a.autor}`;
  return `${tipo} ${quem} sobre a ${a.osNumero ?? "OS"}`;
}
