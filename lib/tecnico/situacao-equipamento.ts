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
import { PREFIXO_RESOLVIDO, SITUACOES_EQUIPAMENTO, ehResolvido, situacaoValida, type SituacaoEquipamento } from "@/lib/relatorio-os/situacao";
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
  // P-10: a caixa única de Atenção/Parado mostra a observação já escrita quando o "O que está acontecendo" está vazio
  // (caixasDeTexto): esse texto já descreve o problema
  if (!necessidadeLimpa(e.necessidade) && !temAudioSituacao(e) && !(e.observacao ?? "").trim()) faltas.push("descricao");
  if (regras.fotoProblema === "OBRIGATORIA" && !e.fotos.some(ehFotoProblema)) faltas.push("foto");
  return faltas;
}

/**
 * P-10 (varredura g3-11, aprovada pelo Edione 08/12): UMA caixa de texto por equipamento. Antes, em Atenção ou Parado,
 * apareciam "Observação (opcional)" e "O que está acontecendo", e o técnico escrevia o mesmo duas vezes.
 *  - Normal ou sem situação: só "Observação (opcional)" (coluna `observacao`, como antes). O "O que está acontecendo"
 *    já gravado sem situação (ou na leitura) continua à vista, como antes.
 *  - Atenção ou Parado: só "O que está acontecendo". Ele grava em `necessidade` (a coluna que o escritório e o
 *    relatório já leem como "O que precisa"). Se o técnico já tinha escrito a observação e o "O que está acontecendo"
 *    está vazio, a caixa única É a observação: mostra aquele texto e, editada, grava em `observacao` (o texto fica onde
 *    foi escrito; nada copia nem apaga). Esse texto já conta como a descrição (faltasDaSituacao).
 *  - Nada se perde: quem já escreveu nas duas vê as duas (a observação continua embaixo, no lugar dela).
 *  - Não atendido: a observação é o motivo (a Situação não aparece). Empresa com a Situação desligada: só a
 *    observação, como antes.
 * Nada muda no banco nem no que o escritório lê: cada texto continua na coluna de sempre.
 */
export interface CaixasDeTexto {
  /** A caixa "O que está acontecendo" na Situação: a coluna que ela mostra e grava; null = não aparece */
  oQueAcontece: "necessidade" | "observacao" | null;
  /** A caixa "Observação (opcional)" (ou o motivo do não atendido), no fim da última etapa */
  observacao: boolean;
}
export function caixasDeTexto(
  e: Pick<EquipamentoTela, "feito" | "observacao" | "situacao" | "necessidade">, so: boolean,
  /** Como a empresa usa a Situação (ausente = retrato antigo: a seção aparece, opcional) */ regras?: Pick<RegrasSituacao, "situacao">,
): CaixasDeTexto {
  const obs = !!(e.observacao ?? "").trim(), nec = !!necessidadeLimpa(e.necessidade);
  if ((!e.feito && obs) || regras?.situacao === "DESLIGADA") return { oQueAcontece: null, observacao: true };
  const escolhida = situacaoValida(e.situacao);
  if (pedeDescricao(escolhida)) return !nec && obs ? { oQueAcontece: "observacao", observacao: false } : { oQueAcontece: "necessidade", observacao: obs };
  return { oQueAcontece: nec && (!escolhida || so) ? "necessidade" : null, observacao: true };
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

/** O que a tela muda: a situação, o "O que está acontecendo" ou os dois juntos (o defeito resolvido, abaixo) */
export type MudancaSituacao = { situacao: SituacaoEquipamento | null; necessidade?: string | null } | { necessidade: string | null; situacao?: undefined };
/** A gravação, com o que a tela mostrava (o `antes` da regra de quem prevalece) */
export function dadosDaSituacao(e: Pick<EquipamentoTela, "situacao" | "necessidade">, muda: MudancaSituacao): DadosSituacao {
  return {
    ...(muda.situacao !== undefined && { situacao: muda.situacao }),
    ...(muda.necessidade !== undefined && { necessidade: muda.necessidade === null ? null : muda.necessidade.trim().slice(0, MAX_NECESSIDADE) }),
    antes: valorSituacao(e),
  };
}

/* ───────── Cada tipo de serviço (24/12): o defeito resolvido na visita ───────── */

/**
 * A corretiva: o técnico marca Parado e escreve "compressor em curto"; troca a peça e volta para Normal. O texto ficava
 * no "O que está acontecendo" (coluna `necessidade`), escondido no app, e o cliente lia "Funcionando normalmente" e, na
 * linha de baixo, "Recomendação: compressor em curto". Ao voltar para Normal, o texto passa para a observação, à vista
 * e editável, como "Resolvido: compressor em curto": deixa de ser algo que o equipamento precisa e conta o que foi
 * feito. Voltar para Atenção ou Parado (toque errado) devolve o texto para a caixa dele. Nada se perde.
 * null = só a situação muda, como antes.
 */
export function trocaComDefeito(e: Pick<EquipamentoTela, "situacao" | "necessidade" | "observacao">, para: SituacaoEquipamento | null): { necessidade: string | null; observacao: string } | null {
  const obs = (e.observacao ?? "").trim(), nec = necessidadeLimpa(e.necessidade);
  if (para === "FUNCIONANDO" && pedeDescricao(situacaoValida(e.situacao))) {
    if (nec) return { necessidade: null, observacao: [`${PREFIXO_RESOLVIDO} ${nec}`, obs].filter(Boolean).join("\n") };
    // P-10: a caixa única era a própria observação
    return obs && !ehResolvido(obs) ? { necessidade: null, observacao: `${PREFIXO_RESOLVIDO} ${obs}` } : null;
  }
  if (pedeDescricao(para) && !nec && ehResolvido(obs)) {
    const [primeira, ...resto] = obs.split("\n");
    return { necessidade: primeira.slice(PREFIXO_RESOLVIDO.length).trim().slice(0, MAX_NECESSIDADE), observacao: resto.join("\n").trim() };
  }
  return null;
}
