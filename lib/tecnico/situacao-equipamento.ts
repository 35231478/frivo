/**
 * A SITUAÇÃO e O QUE PRECISA de cada equipamento, marcadas pelo técnico no app (ponta solta do R4: as colunas
 * atividade_equipamentos.situacao e necessidade). Puro: aparelho (sem sinal) e servidor.
 *
 *  - No app, três palavras do ofício: Funcionando, Com restrição, Parado (o relatório ao cliente continua com as dele:
 *    Normal, Atenção, Parado — lib/relatorio-os/situacao › ROTULO_SITUACAO). Tocar na escolhida de novo desmarca.
 *  - A SUGESTÃO pelo checklist é a MESMA regra do relatório (lib/relatorio-os/resumo-equipamentos › situacaoDoBloco,
 *    sem situação informada): algum item em Atenção ou medição fora do esperado = Com restrição; senão, Funcionando.
 *    "Parado" nunca é sugerido. A sugestão só aparece: o que é GRAVADO é só o que o técnico escolheu (sem escolha, o
 *    relatório já calcula pelo checklist, `situacaoEfetiva` — a regra não se duplica no banco).
 *  - Opcionais: nunca entram no "falta" do equipamento nem travam o Concluir, e não marcam o equipamento como atendido.
 *  - QUEM PREVALECE (o escritório corrige na aba Relatórios da OS): cada gravação do app leva o valor que o técnico
 *    estava vendo (`antes`). O servidor grava um campo só se o valor dele ainda é esse; se o escritório (ou um colega)
 *    mudou depois, vale o que está no servidor, e o técnico é avisado. A mesma regra no aparelho (`decidirSituacao`):
 *    a tela mostra o que o servidor vai guardar.
 */
import { z } from "zod";
import { SITUACOES_EQUIPAMENTO, situacaoValida, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
import { situacaoDoBloco } from "@/lib/relatorio-os/resumo-equipamentos";
import { equipamentoDoResumo } from "@/lib/tecnico/conclusao-os";
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";

/** O nome no app (o do relatório ao cliente não muda) */
export const ROTULO_SITUACAO_CAMPO: Record<SituacaoEquipamento, string> = {
  FUNCIONANDO: "Funcionando",
  COM_RESTRICAO: "Com restrição",
  PARADO: "Parado",
};

/** "O que precisa" é curto (o mesmo limite do campo do escritório) */
export const MAX_NECESSIDADE = 300;
/** O escritório grava até 2.000 (relatorio-conteudo): o valor de antes pode vir dele */
const MAX_NECESSIDADE_ESCRITORIO = 2000;

export const MSG_ESCRITORIO_CORRIGIU = "A situação deste equipamento foi corrigida pelo escritório: vale a do escritório.";

/** O texto como é gravado: sem espaços nas pontas; vazio = não informado */
export const necessidadeLimpa = (v: string | null | undefined) => (v ?? "").trim() || null;

const situacao = z.enum(SITUACOES_EQUIPAMENTO as unknown as [SituacaoEquipamento, ...SituacaoEquipamento[]], { errorMap: () => ({ message: "Situação inválida." }) }).nullable();

/** A gravação na fila: o que muda (situação e/ou o que precisa) e o que o técnico via antes */
export const situacaoEquipamentoSchema = z.object({
  situacao: situacao.optional(),
  necessidade: z.string().max(MAX_NECESSIDADE, `O que precisa: até ${MAX_NECESSIDADE} caracteres.`).nullable().optional(),
  antes: z.object({ situacao, necessidade: z.string().max(MAX_NECESSIDADE_ESCRITORIO).nullable() }).strict(),
}).strict().refine((d) => d.situacao !== undefined || d.necessidade !== undefined, "Nada para gravar.");
export type DadosSituacao = z.infer<typeof situacaoEquipamentoSchema>;

export interface ValorSituacao { situacao: SituacaoEquipamento | null; necessidade: string | null }
export type CampoSituacao = keyof ValorSituacao;

/** O valor que está gravado (no servidor ou no retrato), como a regra compara */
export const valorSituacao = (v: { situacao?: unknown; necessidade?: string | null }): ValorSituacao =>
  ({ situacao: situacaoValida(v.situacao), necessidade: necessidadeLimpa(v.necessidade) });

/**
 * A regra de quem prevalece, campo a campo: grava o que o técnico mudou se o valor atual ainda é o que ele via
 * (`antes`); o mesmo valor que já está lá não muda nada; outro valor (o escritório corrigiu depois) fica — `mantidos`.
 */
export function decidirSituacao(atualBruto: { situacao?: unknown; necessidade?: string | null }, d: DadosSituacao): { grava: Partial<ValorSituacao>; mantidos: CampoSituacao[] } {
  const atual = valorSituacao(atualBruto), antes = valorSituacao(d.antes);
  const novo: Partial<ValorSituacao> = {
    ...(d.situacao !== undefined && { situacao: d.situacao }),
    ...(d.necessidade !== undefined && { necessidade: necessidadeLimpa(d.necessidade) }),
  };
  const grava: Partial<ValorSituacao> = {};
  const mantidos: CampoSituacao[] = [];
  for (const campo of Object.keys(novo) as CampoSituacao[]) {
    const v = novo[campo] ?? null;
    if (v === atual[campo]) continue;
    if (atual[campo] === antes[campo]) Object.assign(grava, { [campo]: v });
    else mantidos.push(campo);
  }
  return { grava, mantidos };
}

/** A sugestão pelo checklist (a regra do relatório sem situação informada): Com restrição ou Funcionando */
export const situacaoSugerida = (e: EquipamentoTela): SituacaoEquipamento =>
  situacaoDoBloco({ situacao: null, checklistTipo: equipamentoDoResumo(e).checklistTipo });

/** O que a tela mostra: a escolhida; sem ela, a sugestão (marcada como sugestão) */
export function situacaoNaTela(e: EquipamentoTela): { escolhida: SituacaoEquipamento | null; sugerida: SituacaoEquipamento; marcada: SituacaoEquipamento; sugestao: boolean } {
  const escolhida = situacaoValida(e.situacao), sugerida = situacaoSugerida(e);
  return { escolhida, sugerida, marcada: escolhida ?? sugerida, sugestao: !escolhida };
}

/** Tocar numa opção: escolhe; tocar na já escolhida: desmarca (volta à sugestão) */
export const proximaSituacao = (escolhida: SituacaoEquipamento | null, tocada: SituacaoEquipamento): SituacaoEquipamento | null =>
  (escolhida === tocada ? null : tocada);

/** A gravação de um campo, com o que a tela mostrava (o `antes` da regra de quem prevalece) */
export function dadosDaSituacao(e: Pick<EquipamentoTela, "situacao" | "necessidade">, muda: { situacao: SituacaoEquipamento | null } | { necessidade: string | null }): DadosSituacao {
  const antes = valorSituacao(e);
  if ("necessidade" in muda) return { necessidade: muda.necessidade === null ? null : muda.necessidade.trim().slice(0, MAX_NECESSIDADE), antes };
  return { situacao: muda.situacao, antes };
}
