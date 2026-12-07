/**
 * A SITUAÇÃO e O QUE PRECISA de cada equipamento, marcadas pelo técnico no app (ponta solta do R4: as colunas
 * atividade_equipamentos.situacao e necessidade). Puro: aparelho (sem sinal) e servidor.
 *
 *  - Um vocabulário só: no app, as MESMAS palavras do relatório e do escritório — Normal, Atenção, Parado
 *    (lib/relatorio-os/situacao › ROTULO_SITUACAO; combina com o OK / Atenção do checklist). O valor gravado continua
 *    FUNCIONANDO / COM_RESTRICAO / PARADO. Tocar na escolhida de novo desmarca.
 *  - A SUGESTÃO pelo checklist é a MESMA regra do relatório (lib/relatorio-os/resumo-equipamentos › situacaoDoBloco,
 *    sem situação informada): algum item em Atenção ou medição fora do esperado = Atenção; senão, Normal.
 *    "Parado" nunca é sugerido. A sugestão só aparece: o que é GRAVADO é só o que o técnico escolheu (sem escolha, o
 *    relatório já calcula pelo checklist, `situacaoEfetiva` — a regra não se duplica no banco).
 *  - Item 9 (A22+A33): a EMPRESA decide (Configuracao.app_situacao_equipamento, lib/tecnico/regras-situacao): obrigatória
 *    (padrão de fábrica: entra no "Faltam N" do app), opcional (como antes: nunca entra no falta) ou desligada (some).
 *    Em Atenção/Parado o "O que está acontecendo" (texto ou áudio) é obrigatório na entrada nova do app; a foto do
 *    problema é opcional (um lembrete só) salvo se a empresa obriga. Nada disso reescreve o que já foi gravado, e o
 *    servidor nunca recusa por isso (a conta é do app, `faltasDaSituacao`). Não marcam o equipamento como atendido.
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
import type { FaltaSituacao } from "@/lib/execucao/pendencias";
import type { RegrasSituacao } from "@/lib/tecnico/regras-situacao";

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

/** A sugestão pelo checklist (a regra do relatório sem situação informada): Atenção ou Normal */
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

/* ───────── Item 9 da 2ª rodada (A22 + A33): situação obrigatória e "O que está acontecendo" ───────── */

// As regras da empresa (o que é configuração) ficam num módulo leve, lido também pelo ConfigApp
export {
  MODOS_SITUACAO, MODOS_FOTO_PROBLEMA, REGRAS_SITUACAO_PADRAO, REGRAS_SITUACAO_RETRATO_ANTIGO, lerRegrasSituacao, regrasSituacaoNoPadrao, regrasSituacaoSchema,
  type ModoSituacao, type ModoFotoProblema, type RegrasSituacao,
} from "@/lib/tecnico/regras-situacao";

/** Atenção e Parado pedem "O que está acontecendo"; Normal não (a caixa some) */
export const pedeDescricao = (s: SituacaoEquipamento | null | undefined): boolean => s === "COM_RESTRICAO" || s === "PARADO";

/** A foto do problema: do equipamento, sem item e sem antes/depois, marcada como do problema */
export const ehFotoProblema = (f: { problema?: boolean | null }) => !!f.problema;

/** O que falta na situação: escolher, descrever (texto ou áudio) e, se a empresa obriga, a foto do problema */
export type { FaltaSituacao };
export const NOMES_FALTA_SITUACAO: Record<FaltaSituacao, string> ={ situacao: "Situação", descricao: "O que está acontecendo", foto: "Foto do problema" };

type EquipamentoDaSituacao = Pick<EquipamentoTela, "feito" | "observacao" | "situacao" | "necessidade" | "fotos" | "situacaoAudio" | "situacaoAudioLocal">;

/** Tem áudio do "O que está acontecendo" (no servidor ou gravado agora no aparelho)? */
export const temAudioSituacao = (e: Pick<EquipamentoTela, "situacaoAudio" | "situacaoAudioLocal">) =>
  e.situacaoAudioLocal !== undefined ? !!e.situacaoAudioLocal : !!e.situacaoAudio;

/**
 * As faltas da situação no APP (lib/tecnico/offline/estado › recalcular). `undefined` = a situação não conta neste
 * equipamento (seção desligada, opcional sem Atenção/Parado, não atendido ou atividade encerrada, que só se lê);
 * `[]` = conta e está pronta; senão, o que falta.
 */
export function faltasDaSituacao(e: EquipamentoDaSituacao, regras: RegrasSituacao, bloqueada: boolean): FaltaSituacao[] | undefined {
  if (bloqueada || regras.situacao === "DESLIGADA") return undefined;
  // O marcado como não atendido não tem situação (o motivo diz tudo)
  if (!e.feito && (e.observacao ?? "").trim()) return undefined;
  const escolhida = situacaoValida(e.situacao);
  if (!escolhida) return regras.situacao === "OBRIGATORIA" ? ["situacao"] : undefined;
  if (!pedeDescricao(escolhida)) return regras.situacao === "OBRIGATORIA" ? [] : undefined;
  const faltas: FaltaSituacao[] = [];
  if (!necessidadeLimpa(e.necessidade) && !temAudioSituacao(e)) faltas.push("descricao");
  if (regras.fotoProblema === "OBRIGATORIA" && !e.fotos.some(ehFotoProblema)) faltas.push("foto");
  return faltas;
}

/** O rótulo da pendência da situação no "ver o que falta" ("O que está acontecendo e foto do problema") */
export function rotuloFaltaSituacao(f: readonly FaltaSituacao[]): string {
  const partes = f.map((x) => NOMES_FALTA_SITUACAO[x]);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1].toLowerCase()}` : partes[0] ?? "";
}

/**
 * O aviso discreto: o técnico escolheu Normal, mas o checklist tem item em Atenção (ou medição fora do esperado) —
 * a mesma regra da sugestão. Não trava nada: só uma linha embaixo da barra.
 */
export const avisoNormalComAtencao = (e: EquipamentoTela): boolean =>
  situacaoValida(e.situacao) === "FUNCIONANDO" && situacaoSugerida(e) === "COM_RESTRICAO";
export const MSG_NORMAL_COM_ATENCAO = "Checklist com Atenção";

/**
 * "Tudo normal": com o checklist sem Atenção depois de marcar, a situação já vai como Normal (se ainda não foi
 * escolhida e a empresa a usa como obrigatória; opcional = como antes, só a sugestão na tela). `depois` = o
 * equipamento como fica com os itens marcados OK.
 */
export function situacaoDoTudoNormal(depois: EquipamentoTela, regras: RegrasSituacao): SituacaoEquipamento | null {
  if (regras.situacao !== "OBRIGATORIA" || situacaoValida(depois.situacao)) return null;
  return situacaoSugerida(depois) === "FUNCIONANDO" ? "FUNCIONANDO" : null;
}

/** O lembrete único da foto do problema (opcional): Atenção ou Parado, sem foto do problema e ainda não lembrado */
export const MSG_LEMBRETE_FOTO_PROBLEMA = "Sem foto do problema. Tirar agora?";
export function lembrarFotoProblema(e: Pick<EquipamentoTela, "situacao" | "fotos">, regras: RegrasSituacao, jaLembrou: boolean): boolean {
  if (jaLembrou || regras.situacao === "DESLIGADA" || regras.fotoProblema === "OBRIGATORIA") return false;
  return pedeDescricao(situacaoValida(e.situacao)) && !e.fotos.some(ehFotoProblema);
}

/** A gravação de um campo, com o que a tela mostrava (o `antes` da regra de quem prevalece) */
export function dadosDaSituacao(e: Pick<EquipamentoTela, "situacao" | "necessidade">, muda: { situacao: SituacaoEquipamento | null } | { necessidade: string | null }): DadosSituacao {
  const antes = valorSituacao(e);
  if ("necessidade" in muda) return { necessidade: muda.necessidade === null ? null : muda.necessidade.trim().slice(0, MAX_NECESSIDADE), antes };
  return { situacao: muda.situacao, antes };
}
