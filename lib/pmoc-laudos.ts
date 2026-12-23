/**
 * PMOC PR C (C3) — LAUDO DA QUALIDADE DO AR: as regras PURAS (sem banco, sem Node; a tela, o servidor e os testes usam
 * as mesmas). O laudo é do LOCAL do cliente (a unidade), não do plano: a coleta vale para o ambiente, e o plano do local
 * mostra o laudo dele. Base: RE ANVISA 09/2003 (análise periódica; o comum é semestral).
 *
 *  - a validade vem do laudo (o laboratório diz); a tela sugere a coleta + 6 meses;
 *  - o laudo ATUAL de um local é o da coleta mais recente — o aviso de vencimento olha só para ele (um laudo novo
 *    tira o aviso do antigo);
 *  - VIGENTE até o último dia da validade; VENCENDO quando faltam até N dias (N da empresa, padrão 30); VENCIDO a
 *    partir do dia seguinte.
 */
import { z } from "zod";
import { dataISO, hojeISO } from "@/lib/pmoc";

export const RESULTADOS_LAUDO = ["CONFORME", "NAO_CONFORME"] as const;
export type ResultadoLaudo = (typeof RESULTADOS_LAUDO)[number];
export const LABEL_RESULTADO: Record<ResultadoLaudo, string> = { CONFORME: "Conforme", NAO_CONFORME: "Não conforme" };

/** O arquivo do laudo: PDF ou foto (o tipo é decidido pelo conteúdo). Até 4 MB (cabe no envio de uma função). */
export const TIPOS_ARQUIVO_LAUDO = ["application/pdf", "image/jpeg", "image/png"];
export const TAMANHO_MAX_ARQUIVO_LAUDO = 4 * 1024 * 1024;

export const MESES_VALIDADE_SUGERIDA = 6;
export const DIAS_AVISO_LAUDO_PADRAO = 30;
export const OBSERVACAO_MAX = 1000;
export const LABORATORIO_MAX = 120;

export const MSG_LAUDO_NAO_ENCONTRADO = "Laudo não encontrado. Atualize a página.";
export const MSG_LOCAL_NAO_ENCONTRADO = "Local não encontrado. Atualize a página.";
export const MSG_ARQUIVO_OBRIGATORIO = "Anexe o arquivo do laudo (PDF, JPG ou PNG).";
export const MSG_TIPO_ARQUIVO = "O laudo deve ser PDF, JPG ou PNG.";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dataValida = (s: string) => ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** A validade sugerida: a coleta + 6 meses (o fim do mês quando o dia não existe: 31/08 → 28/02) */
export function validadeSugerida(dataColeta: string, meses = MESES_VALIDADE_SUGERIDA): string {
  if (!dataValida(dataColeta)) return "";
  const [a, m, d] = dataColeta.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** O que a tela manda (o arquivo vai à parte). `agora` decide "a coleta não pode ser no futuro". */
export function laudoSchema(agora = new Date()) {
  const hoje = hojeISO(agora);
  return z.object({
    dataColeta: z.string({ required_error: "Informe a data da coleta." }).trim()
      .refine(dataValida, "Informe a data da coleta.")
      .refine((s) => s <= hoje, "A data da coleta não pode ser no futuro."),
    laboratorio: z.string({ required_error: "Informe o laboratório." }).trim()
      .min(2, "Informe o laboratório.").max(LABORATORIO_MAX, `O laboratório vai até ${LABORATORIO_MAX} caracteres.`),
    validade: z.string({ required_error: "Informe a validade do laudo." }).trim().refine(dataValida, "Informe a validade do laudo."),
    resultado: z.enum(RESULTADOS_LAUDO, { errorMap: () => ({ message: "Escolha o resultado: conforme ou não conforme." }) }),
    observacao: z.string().max(OBSERVACAO_MAX, `A observação vai até ${OBSERVACAO_MAX} caracteres.`).optional().nullable()
      .transform((v) => (v && v.trim() ? v.trim() : null)),
  }).refine((d) => !dataValida(d.dataColeta) || !dataValida(d.validade) || d.validade > d.dataColeta,
    { path: ["validade"], message: "A validade deve ser depois da data da coleta." });
}
export type LaudoInput = z.infer<ReturnType<typeof laudoSchema>>;

/** Os erros da validação no padrão do formulário: a 1ª mensagem e um por campo */
export function errosDoLaudo(issues: readonly { path: (string | number)[]; message: string }[]): { erro: string; campos: Record<string, string> } {
  const campos: Record<string, string> = {};
  for (const i of issues) { const c = String(i.path[0] ?? ""); if (c && !campos[c]) campos[c] = i.message; }
  return { erro: issues[0]?.message ?? "Confira os campos do laudo.", campos };
}

export type SituacaoLaudo = "VIGENTE" | "VENCENDO" | "VENCIDO";
export const LABEL_SITUACAO_LAUDO: Record<SituacaoLaudo, string> = { VIGENTE: "Vigente", VENCENDO: "Vencendo", VENCIDO: "Vencido" };

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 864e5);

/** A situação pela validade: o último dia ainda vale. `dias`: quantos faltam (VENCIDO: negativo, desde quando venceu). */
export function situacaoLaudo(validade: Date | string, agora = new Date(), diasAviso = DIAS_AVISO_LAUDO_PADRAO): { situacao: SituacaoLaudo; dias: number } {
  const dias = diasEntre(hojeISO(agora), dataISO(validade)!);
  if (dias < 0) return { situacao: "VENCIDO", dias };
  return { situacao: dias <= diasAviso ? "VENCENDO" : "VIGENTE", dias };
}

/** O laudo ATUAL do local: a coleta mais recente (no mesmo dia, o registrado por último) */
export function laudoAtual<T extends { dataColeta: Date | string; criadoEm: Date | string }>(laudos: readonly T[]): T | null {
  let atual: T | null = null;
  for (const l of laudos) {
    if (!atual) { atual = l; continue; }
    const a = dataISO(atual.dataColeta)!, b = dataISO(l.dataColeta)!;
    if (b > a || (b === a && new Date(l.criadoEm).getTime() > new Date(atual.criadoEm).getTime())) atual = l;
  }
  return atual;
}

/** O texto da situação para a tela e o portal ("Vence em 12 dias", "Venceu há 3 dias", "Vence hoje") */
export function textoSituacaoLaudo(s: { situacao: SituacaoLaudo; dias: number }): string {
  if (s.situacao === "VENCIDO") return s.dias === -1 ? "Venceu ontem" : `Venceu há ${-s.dias} dias`;
  if (s.dias === 0) return "Vence hoje";
  return s.dias === 1 ? "Vence amanhã" : `Vence em ${s.dias} dias`;
}

/* ───────── Decisão 6 do PR C: editar os dados e trocar o arquivo, com a trilha ───────── */

export const ACOES_LAUDO = ["REGISTROU", "EDITOU", "TROCOU_ARQUIVO", "EXCLUIU"] as const;
export type AcaoLaudo = (typeof ACOES_LAUDO)[number];
export const LABEL_ACAO_LAUDO: Record<AcaoLaudo, string> = {
  REGISTROU: "Registrou o laudo", EDITOU: "Editou os dados", TROCOU_ARQUIVO: "Trocou o arquivo", EXCLUIU: "Excluiu o laudo",
};
export const MSG_NADA_MUDOU = "Nada mudou nos dados do laudo.";

const br = (iso: string) => { const [a, m, d] = iso.split("-"); return `${d}/${m}/${a}`; };

/**
 * O que mudou nos dados (a trilha): uma linha por campo, "Campo: antes → depois". A observação, que pode ser longa,
 * aparece como incluída, alterada ou removida. Vazio: nada mudou (a gravação não acontece).
 */
export function diferencasDoLaudo(
  antes: { dataColeta: Date | string; laboratorio: string; validade: Date | string; resultado: string; observacao: string | null },
  depois: { dataColeta: string; laboratorio: string; validade: string; resultado: ResultadoLaudo; observacao: string | null },
): string[] {
  const d: string[] = [];
  const coletaAntes = dataISO(antes.dataColeta)!, validadeAntes = dataISO(antes.validade)!;
  if (coletaAntes !== depois.dataColeta) d.push(`Data da coleta: ${br(coletaAntes)} → ${br(depois.dataColeta)}`);
  if (antes.laboratorio !== depois.laboratorio) d.push(`Laboratório: ${antes.laboratorio} → ${depois.laboratorio}`);
  if (validadeAntes !== depois.validade) d.push(`Validade: ${br(validadeAntes)} → ${br(depois.validade)}`);
  if (antes.resultado !== depois.resultado) d.push(`Resultado: ${LABEL_RESULTADO[antes.resultado as ResultadoLaudo] ?? antes.resultado} → ${LABEL_RESULTADO[depois.resultado]}`);
  const obsAntes = antes.observacao ?? null, obsDepois = depois.observacao ?? null;
  if (obsAntes !== obsDepois) d.push(!obsAntes ? "Observação incluída" : !obsDepois ? "Observação removida" : "Observação alterada");
  return d;
}
