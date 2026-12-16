/**
 * PMOC — OCORRÊNCIAS AUTOMÁTICAS (regras puras). Princípio: o que o técnico registra em campo vai sozinho para onde
 * deveria estar; tudo que acontece com um equipamento coberto por um plano vigente fica no PMOC.
 *
 *  1. A resposta "Atenção" (ou a medição fora da faixa) do checklist vira ocorrência (origem "APP");
 *  2. A OS corretiva ou o chamado (toda OS que não é a preventiva do próprio cronograma) vira ocorrência por
 *     equipamento coberto (origem "OS"), e a situação segue a OS. A OS SEM equipamento, num local com plano vigente,
 *     vira UMA ocorrência do local ("Geral da unidade") — item 4 de 12/2026: nada fica fora do livro do PMOC.
 *
 * O servidor está em lib/pmoc-ocorrencias-auto-server.ts.
 */
import type { GravidadeOcorrencia, SituacaoOcorrencia } from "@/lib/pmoc-ocorrencias";
import { DESCRICAO_MAX } from "@/lib/pmoc-ocorrencias";

export const ORIGEM_APP = "APP";
/** A mesma "Atenção" do checklist, mas preenchido pelo ESCRITÓRIO (as rotas de execução da OS): selo "Checklist" */
export const ORIGEM_CHECKLIST = "CHECKLIST";
export const ORIGEM_OS = "OS";
/** As origens da resposta do checklist (o app ou o escritório) */
export const ORIGENS_DO_CHECKLIST = [ORIGEM_APP, ORIGEM_CHECKLIST] as const;
/** As origens que a automação cria e mantém (a "MANUAL" é só do escritório) */
export const ORIGENS_AUTOMATICAS = [ORIGEM_APP, ORIGEM_CHECKLIST, ORIGEM_OS] as const;
/** De onde veio a resposta: o app do técnico ou o escritório preenchendo o checklist da OS */
export type CanalDoChecklist = "app" | "escritorio";
export const origemDoCanal = (canal: CanalDoChecklist | undefined) => (canal === "escritorio" ? ORIGEM_CHECKLIST : ORIGEM_APP);
export const ehAutomatica = (origem: string) => (ORIGENS_AUTOMATICAS as readonly string[]).includes(origem);

/** Gravidade da ocorrência do app: Média; o escritório ajusta (o técnico não escolhe) */
export const GRAVIDADE_PADRAO_APP: GravidadeOcorrencia = "MEDIA";

/** A prioridade da OS vira a gravidade da ocorrência (o escritório ajusta depois) */
export const GRAVIDADE_DA_PRIORIDADE: Record<string, GravidadeOcorrencia> = {
  BAIXA: "BAIXA", NORMAL: "MEDIA", ALTA: "ALTA", URGENTE: "ALTA", CRITICO: "CRITICA",
};
export const gravidadeDaPrioridade = (prioridade: string | null | undefined): GravidadeOcorrencia =>
  GRAVIDADE_DA_PRIORIDADE[prioridade ?? ""] ?? "MEDIA";

/** A que vai ao sino: nova (o escritório ainda não mexeu), automática, Alta ou Crítica e não resolvida */
export const GRAVIDADES_DO_SINO: GravidadeOcorrencia[] = ["ALTA", "CRITICA"];

/* ───────── 1. a resposta do checklist ───────── */

export interface RespostaDoChecklist {
  status: string | null;
  observacao: string | null;
  textoItem: string;
  valor: number | null;
  unidade: string | null;
  faixaMin: number | null;
  faixaMax: number | null;
  foraDaFaixa: boolean | null;
}

/** A resposta pede ocorrência? "Atenção" ou a medição fora da faixa (não conforme) */
export const respostaPedeOcorrencia = (r: Pick<RespostaDoChecklist, "status" | "foraDaFaixa">) => r.status === "ATENCAO" || r.foraDaFaixa === true;

const num = (v: number) => (Number.isInteger(v) ? String(v) : String(Number(v.toFixed(2))).replace(".", ","));

/** "Filtro de ar: Atenção — Sujeira acumulada." · "Pressão de sucção: 45 psi, fora da faixa (60 a 80 psi) — …" */
export function descricaoDaResposta(r: RespostaDoChecklist): string {
  const item = r.textoItem.replace(/\s+/g, " ").trim() || "Item do checklist";
  let o: string;
  if (r.foraDaFaixa && r.valor !== null) {
    const u = r.unidade ? ` ${r.unidade}` : "";
    const faixa = r.faixaMin !== null && r.faixaMax !== null ? ` (${num(r.faixaMin)} a ${num(r.faixaMax)}${u})`
      : r.faixaMin !== null ? ` (mínimo ${num(r.faixaMin)}${u})` : r.faixaMax !== null ? ` (máximo ${num(r.faixaMax)}${u})` : "";
    o = `${item}: ${num(r.valor)}${u}, fora da faixa${faixa}`;
  } else {
    o = `${item}: Atenção`;
  }
  const obs = r.observacao?.replace(/\s+/g, " ").trim();
  return (obs ? `${o} — ${obs}` : o).slice(0, DESCRICAO_MAX);
}

/* ───────── 2. a OS corretiva ou o chamado ───────── */

/** A preventiva do PRÓPRIO cronograma (não vira ocorrência): ligada a uma execução do plano ou com o período "PMOC:" */
export function ehPreventivaDoCronograma(os: { periodoRecorrencia: string | null; temExecucaoPmoc: boolean }): boolean {
  return os.temExecucaoPmoc || (os.periodoRecorrencia ?? "").startsWith("PMOC:");
}

/** A OS vira ocorrência? Toda OS que não é a preventiva do cronograma, nem a recorrente de contrato (decisão do PR) */
export function osGeraOcorrencia(os: { origem: string; periodoRecorrencia: string | null; temExecucaoPmoc: boolean }): boolean {
  if (ehPreventivaDoCronograma(os)) return false;
  return os.origem !== "RECORRENTE";
}

/** A situação da ocorrência pela OS (cancelada: a ocorrência sai — null) */
export function situacaoDaOs(status: string): SituacaoOcorrencia | null {
  if (status === "CANCELADA") return null;
  if (status === "CONCLUIDA") return "RESOLVIDA";
  if (status === "EM_ANDAMENTO" || status === "PAUSADA" || status === "AGUARDANDO_PECA") return "EM_ANDAMENTO";
  return "ABERTA";
}

/** O problema relatado na OS, como descrição da ocorrência */
export const descricaoDaOs = (descricao: string) => (descricao.replace(/\s+\n/g, "\n").trim() || "Chamado sem descrição").slice(0, DESCRICAO_MAX);

/** "O que foi feito", do relatório da OS: o resumo de cada atividade concluída e a observação do equipamento */
export function resolucaoDaOs(atividades: { status: string; resumo: string | null; observacaoDoEquipamento: string | null }[]): string | null {
  const partes: string[] = [];
  for (const a of atividades) {
    if (a.status !== "CONCLUIDA") continue;
    for (const t of [a.resumo, a.observacaoDoEquipamento]) {
      const x = t?.replace(/\s+/g, " ").trim();
      if (x && !partes.includes(x)) partes.push(x);
    }
  }
  return partes.length ? partes.join(" · ").slice(0, DESCRICAO_MAX) : null;
}

/* ───────── as linhas no histórico do plano ───────── */

export const ACAO_AUTO_APP = "Ocorrência registrada pelo app";
export const ACAO_AUTO_OS = "Ocorrência registrada pela OS";
export const ACAO_AUTO_DESFEITA = "Ocorrência desfeita (a resposta voltou a conforme)";
export const ACAO_AUTO_RETIRADA = "Ocorrência retirada (OS cancelada)";
export const ACAO_AUTO_FORA_DA_OS = "Ocorrência retirada (o equipamento saiu da OS)";
/** Item 4 (12/2026): a ocorrência do local (OS sem equipamento) sai quando a OS ganha equipamento */
export const ACAO_AUTO_LOCAL_COM_EQUIPAMENTO = "Ocorrência do local retirada (a OS ganhou equipamento)";
export const ACAO_AUTO_VOLTOU = "Ocorrência de volta (OS reaberta)";
export const ACAO_AUTO_SITUACAO = "Situação da ocorrência pela OS";
export const ACAO_TRAZIDAS = "Ocorrências trazidas do período";
export const ACAO_GEROU_ORCAMENTO = "Orçamento gerado da ocorrência";
export const ACAO_GEROU_OS = "OS corretiva gerada da ocorrência";

/* ───────── 3. gerar o orçamento e a OS corretiva a partir da ocorrência ───────── */

/** A gravidade da ocorrência vira a prioridade da OS corretiva (o inverso da regra da OS → ocorrência) */
export const PRIORIDADE_DA_GRAVIDADE: Record<string, "BAIXA" | "NORMAL" | "ALTA" | "CRITICO"> = { BAIXA: "BAIXA", MEDIA: "NORMAL", ALTA: "ALTA", CRITICA: "CRITICO" };
export const prioridadeDaGravidade = (gravidade: string) => PRIORIDADE_DA_GRAVIDADE[gravidade] ?? "NORMAL";

/** A descrição do orçamento e da OS gerados: o problema, o equipamento e o plano (de onde veio) */
export function descricaoParaGerar(a: { descricao: string; equipamento: string; plano: string }): string {
  return `${a.descricao.trim()}\n\nEquipamento: ${a.equipamento}\nOcorrência do PMOC: ${a.plano}`.slice(0, 4000);
}

/** O nome do orçamento gerado: curto, com o equipamento */
export const nomeDoOrcamentoDaOcorrencia = (equipamento: string) => `Correção — ${equipamento}`.slice(0, 120);
