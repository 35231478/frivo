/**
 * Execução da OS — o que falta para CONCLUIR (puro: usado pelo servidor para travar e pela tela para
 * mostrar). Regra:
 *  - pelo menos 1 equipamento ATENDIDO (vinculado e marcado como atendido);
 *  - em cada atendido, todo item ATIVO do checklist do tipo com resposta (OK / Atenção / Não se
 *    aplica; item de MEDIÇÃO = o número, ou "Não se aplica"); a foto e a observação que o item pede
 *    (dispensadas em "Não se aplica"); "Atenção" SEMPRE pede foto do item + observação (escrita ou
 *    em áudio) — o adm precisa ver o problema;
 *  - e, se o tipo tem formulário obrigatório para concluir (tipo de OS × tipo de equipamento), todos
 *    os campos ativos dele preenchidos — POR EQUIPAMENTO, contando o valor (não só a linha gravada).
 *  - o formulário vinculado ao TIPO DE OS (uma vez por atividade, sem equipamento), quando obrigatório ao iniciar ou ao
 *    concluir: vale também na atividade que dispensa equipamento.
 * Equipamento vinculado e NÃO atendido não trava: sai como "não atendido" no relatório.
 *
 * Saídas da exigência de equipamento (os ATENDIDOS continuam exigindo o checklist completo):
 *  - MODULO: a empresa desligou o módulo Equipamentos — não há equipamento a vincular, e concluir a
 *    OS (que é do núcleo) não pode depender de um módulo opcional;
 *  - TIPO: o tipo de OS da atividade "não exige equipamento" (visita técnica, vistoria, orçamento);
 *  - RECORRENTE: OS recorrente de contrato sem nenhum equipamento vinculado;
 *  - JUSTIFICADA: exceção pontual, autorizada com motivo por quem pode concluir OS.
 */

import { camposVisiveis, type CondicaoPergunta } from "@/lib/formularios/perguntas";
import { ehCalculada, grandezaDoItem } from "@/lib/checklist/faixas";

export type StatusItem = "OK" | "ATENCAO" | "NAO_SE_APLICA";
export const STATUS_ITEM: StatusItem[] = ["OK", "ATENCAO", "NAO_SE_APLICA"];
export const ROTULO_STATUS: Record<StatusItem, string> = { OK: "OK", ATENCAO: "Atenção", NAO_SE_APLICA: "Não se aplica" };

/** T2 (12): TEXTO_LONGO = o item é respondido com um texto (gravado na observação da resposta) */
export type TipoResposta = "OK_ATENCAO_NA" | "MEDICAO" | "TEXTO_LONGO";
export interface ItemExecucao {
  id: string; texto: string; pedirFoto: boolean; pedirObservacao: boolean; ativo: boolean;
  /** MEDICAO: o técnico só captura número + unidade (nada de avaliar se está bom ou ruim) */
  tipoResposta: TipoResposta;
  /** Unidade padrão da medição (psi, °C, A…) */
  unidade: string | null;
  /** Medição: o que mede (DELTA_T e afins são calculados: o técnico não digita) */
  grandeza?: string | null;
  /** Medição: faixa esperada, na unidade do item (fora dela o app só alerta) */
  valorMin?: number | null;
  valorMax?: number | null;
}
export interface RespostaItem {
  status: StatusItem | null;
  observacao: string | null;
  /** Medição: o número capturado e a unidade */
  valor: number | null;
  unidade: string | null;
  /** Tem observação em áudio (vale como observação) */
  audio: boolean;
}
export interface CampoExecucao {
  id: string; label: string; tipo: string; ativo: boolean;
  /** Pergunta obrigatória (sem o dado, como antes: todas as ativas contam) */
  obrigatorio?: boolean;
  /** A pergunta condicional escondida não é cobrada */
  condicao?: CondicaoPergunta | null;
}
export interface FormularioExecucao {
  id: string; nome: string; obrigatorioConcluir: boolean;
  campos: CampoExecucao[];
  respostas: Record<string, { resposta: string | null; arquivoUrl: string | null }>;
}
/** O formulário do tipo de OS: respondido uma vez por atividade, sem equipamento */
export interface FormularioDaAtividade extends FormularioExecucao { obrigatorioIniciar: boolean; obrigatorioImpedir: boolean }
export interface FaltaFormulario { formularioId: string; nome: string; campos: string[] }
export type MomentoFormulario = "iniciar" | "concluir" | "impedir";
export interface EquipamentoParaPendencia {
  equipamentoId: string;
  titulo: string;
  feito: boolean;
  itens: ItemExecucao[];
  respostas: Record<string, RespostaItem>;
  /** Fotos por item do checklist (id do item → quantidade) */
  fotosPorItem: Record<string, number>;
  formulario: FormularioExecucao | null;
  /**
   * Item 9 (A22+A33): o que falta na Situação, calculado SÓ no app (lib/tecnico/situacao-equipamento ›
   * faltasDaSituacao) para o que o técnico grava daqui em diante. O servidor nunca preenche: a trava da conclusão no
   * servidor e o escritório continuam como antes.
   */
  situacao?: FaltaSituacao[];
}

/** Item 9 (A22+A33): escolher a situação, "O que está acontecendo" e a foto do problema (quando a empresa obriga) */
export type FaltaSituacao = "situacao" | "descricao" | "foto";

export interface FaltasEquipamento {
  semResposta: string[];
  semFoto: string[];
  semObservacao: string[];
  formulario: { nome: string; campos: string[] } | null;
  /** Item 9: só no app — ausente = a situação não conta neste equipamento; [] = conta e está pronta */
  situacao?: FaltaSituacao[];
}
export interface PendenciaEquipamento extends FaltasEquipamento { equipamentoId: string; titulo: string }

const preenchido = (v: string | null | undefined) => !!(v ?? "").trim();

/** O item tem resposta? Medição = tem o número; os demais = OK / Atenção / Não se aplica. */
/**
 * O progresso do checklist do equipamento ("X de Y"): os itens que o técnico RESPONDE. O calculado (ΔT) sai do
 * total, como sai das pendências — senão a barra dizia "0 de 19" e o botão "Faltam 18".
 */
export function progressoDoChecklist(itens: readonly ItemExecucao[], respostas: Record<string, RespostaItem | undefined>): { feitos: number; total: number } {
  const conta = itens.filter((it) => it.ativo && !ehCalculada(grandezaDoItem(it)));
  return { feitos: conta.filter((it) => respondido(it, respostas[it.id])).length, total: conta.length };
}

export function respondido(it: Pick<ItemExecucao, "tipoResposta">, r: RespostaItem | undefined): boolean {
  if (!r) return false;
  if (r.status === "NAO_SE_APLICA") return true;
  if (it.tipoResposta === "TEXTO_LONGO") return preenchido(r.observacao);
  return it.tipoResposta === "MEDICAO" ? r.valor !== null && Number.isFinite(r.valor) : !!r.status;
}

/** As perguntas obrigatórias ainda sem resposta: só as que estão à vista (a condicional escondida não conta) */
const camposEmFalta = (form: Pick<FormularioExecucao, "campos" | "respostas">) => camposVisiveis(form.campos, form.respostas)
  .filter((c) => c.ativo && c.obrigatorio !== false && !preenchido(form.respostas[c.id]?.resposta) && !preenchido(form.respostas[c.id]?.arquivoUrl)).map((c) => c.label);

/** O obrigatório ao iniciar também trava a conclusão: a atividade começada de outro jeito não termina sem ele */
const cobrado = (f: FormularioDaAtividade, quando: MomentoFormulario) =>
  quando === "iniciar" ? f.obrigatorioIniciar : quando === "impedir" ? f.obrigatorioImpedir : f.obrigatorioConcluir || f.obrigatorioIniciar;

/** Os formulários do tipo de OS com pergunta obrigatória sem resposta, no momento perguntado */
export function faltasDosFormularios(forms: readonly FormularioDaAtividade[] | null | undefined, quando: MomentoFormulario): FaltaFormulario[] {
  return (forms ?? []).filter((f) => cobrado(f, quando))
    .map((f) => ({ formularioId: f.id, nome: f.nome, campos: camposEmFalta(f) })).filter((f) => f.campos.length > 0);
}

/** "formulário “Laudo”: “Pressão”, “Foto”" */
export const textoFaltaFormulario = (f: Pick<FaltaFormulario, "nome" | "campos">) => `formulário “${f.nome}”: ${listaCurta(f.campos)}`;
const INICIO_DA_FALTA: Record<MomentoFormulario, string> = { iniciar: "Para iniciar, falta", concluir: "Para concluir, falta", impedir: "Para encerrar sem concluir, falta" };
export const mensagemFaltaFormularios = (l: readonly FaltaFormulario[], quando: MomentoFormulario): string | null =>
  l.length ? `${INICIO_DA_FALTA[quando]}: ${l.map(textoFaltaFormulario).join(" | ")}.` : null;

/** O que falta neste equipamento (vazio = completo). */
export function faltasEquipamento(e: EquipamentoParaPendencia): FaltasEquipamento {
  const f: FaltasEquipamento = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
  for (const it of e.itens) {
    if (!it.ativo) continue; // item removido do checklist do tipo não é mais exigido
    if (ehCalculada(grandezaDoItem(it))) continue; // ΔT: sai das leituras (que já são cobradas)
    const r = e.respostas[it.id];
    if (r?.status === "NAO_SE_APLICA") continue;
    if (!respondido(it, r)) { f.semResposta.push(it.texto); continue; }
    const atencao = r!.status === "ATENCAO";
    if ((it.pedirFoto || atencao) && !(e.fotosPorItem[it.id] > 0)) f.semFoto.push(it.texto);
    // Texto longo: a resposta já é o texto (não há observação à parte)
    if (it.tipoResposta !== "TEXTO_LONGO" && (it.pedirObservacao || atencao) && !preenchido(r!.observacao) && !r!.audio) f.semObservacao.push(it.texto);
  }
  const form = e.formulario;
  if (form?.obrigatorioConcluir) {
    const campos = camposEmFalta(form);
    if (campos.length) f.formulario = { nome: form.nome, campos };
  }
  if (e.situacao) f.situacao = [...e.situacao];
  return f;
}

export const completo = (f: FaltasEquipamento) => !f.semResposta.length && !f.semFoto.length && !f.semObservacao.length && !f.formulario && !f.situacao?.length;

const TEXTO_FALTA_SITUACAO: Record<FaltaSituacao, string> = { situacao: "a situação", descricao: "o que está acontecendo", foto: "a foto do problema" };

export type MotivoDispensa = "TIPO" | "SEM_TIPO" | "RECORRENTE" | "JUSTIFICADA" | "MODULO";
/** Por que esta atividade pode concluir sem equipamento atendido (null = a trava vale). */
export interface DispensaEquipamento { motivo: MotivoDispensa; texto: string }

export interface ResultadoConclusao {
  ok: boolean;
  /** Nenhum equipamento atendido (e a exigência vale) */
  semEquipamento: boolean;
  /** Concluiu/conclui sem equipamento atendido por uma das saídas (tipo, recorrente, justificada) */
  dispensa: DispensaEquipamento | null;
  /** Só os atendidos com alguma falta */
  pendencias: PendenciaEquipamento[];
  atendidos: number;
  naoAtendidos: number;
  mensagem: string | null;
  /** Os formulários do tipo de OS que faltam (sem equipamento); ausente = nenhum */
  formularios?: FaltaFormulario[];
}

/** Lista curta: até 3 nomes entre aspas e "mais N". */
export function listaCurta(nomes: string[], max = 3): string {
  const q = nomes.slice(0, max).map((n) => `“${n}”`);
  const resto = nomes.length - q.length;
  return resto > 0 ? `${q.join(", ")} e mais ${resto}` : q.join(", ");
}

/** Texto do que falta num equipamento, numa linha. */
export function textoFaltas(f: FaltasEquipamento): string {
  const partes: string[] = [];
  const n = f.semResposta.length;
  if (n) partes.push(`${n === 1 ? "1 item sem resposta" : `${n} itens sem resposta`} (${listaCurta(f.semResposta)})`);
  if (f.semFoto.length) partes.push(`foto em ${listaCurta(f.semFoto)}`);
  if (f.semObservacao.length) partes.push(`observação em ${listaCurta(f.semObservacao)}`);
  if (f.formulario) partes.push(`formulário “${f.formulario.nome}”: ${listaCurta(f.formulario.campos)}`);
  if (f.situacao?.length) partes.push(f.situacao.map((s) => TEXTO_FALTA_SITUACAO[s]).join(", "));
  return partes.join("; ");
}

export const MSG_SEM_EQUIPAMENTO = "Para concluir, vincule pelo menos 1 equipamento atendido (pelo QR Code ou pela lista do local) e responda o checklist dele.";
/** As saídas, ditas junto da trava (todo caso sem equipamento termina com o que fazer). */
export const MSG_SAIDAS_SEM_EQUIPAMENTO = "Serviço sem equipamento (visita técnica, vistoria)? Use um tipo de OS que não exige equipamento, ou conclua sem equipamento justificando o motivo (quem pode concluir OS).";

/** Texto da dispensa, para a tela e o histórico. */
export function textoDispensa(motivo: MotivoDispensa, extra?: string | null): string {
  if (motivo === "MODULO") return "A empresa não usa o módulo Equipamentos: pode concluir sem equipamento atendido.";
  if (motivo === "TIPO") return `O tipo de OS${extra ? ` “${extra}”` : ""} não exige equipamento: pode concluir sem equipamento atendido.`;
  if (motivo === "SEM_TIPO") return "Atividade sem tipo de OS: o equipamento só é exigido quando o tipo exige. Pode concluir sem equipamento atendido.";
  if (motivo === "RECORRENTE") return "OS recorrente do contrato sem equipamento vinculado: pode concluir sem equipamento atendido.";
  return `Conclusão sem equipamento autorizada${extra ? `: “${extra}”` : ""}.`;
}

/** O aviso detalha até aqui e conta o resto: com 200 equipamentos eram 175 KB de texto num aviso. A lista inteira vai em `pendencias` */
export const PENDENCIAS_NO_AVISO = 4;

/**
 * Pode concluir? Se não, o que falta — por equipamento, com mensagem pronta. `dispensa`: a atividade
 * tem saída da exigência de equipamento (tipo, recorrente ou justificada). `formularios`: os do tipo de OS.
 */
export function verificarConclusao(equipamentos: EquipamentoParaPendencia[], dispensa: DispensaEquipamento | null = null, formularios?: readonly FormularioDaAtividade[] | null): ResultadoConclusao {
  const r = conclusaoDosEquipamentos(equipamentos, dispensa);
  const faltam = faltasDosFormularios(formularios, "concluir");
  if (!faltam.length) return r;
  const daVisita = mensagemFaltaFormularios(faltam, "concluir")!;
  const mensagem = !r.mensagem ? daVisita
    : r.semEquipamento ? `${r.mensagem} Falta também: ${faltam.map(textoFaltaFormulario).join(" | ")}.`
      : r.mensagem.replace(/\.$/, "") + ` | ${faltam.map(textoFaltaFormulario).join(" | ")}.`;
  return { ...r, ok: false, formularios: faltam, mensagem };
}

function conclusaoDosEquipamentos(equipamentos: EquipamentoParaPendencia[], dispensa: DispensaEquipamento | null): ResultadoConclusao {
  const atendidos = equipamentos.filter((e) => e.feito);
  const naoAtendidos = equipamentos.length - atendidos.length;
  if (!atendidos.length) {
    if (dispensa) return { ok: true, semEquipamento: false, dispensa, pendencias: [], atendidos: 0, naoAtendidos, mensagem: null };
    const extra = naoAtendidos ? ` Há ${naoAtendidos === 1 ? "1 equipamento vinculado" : `${naoAtendidos} equipamentos vinculados`} que ainda não ${naoAtendidos === 1 ? "foi atendido" : "foram atendidos"}.` : "";
    return { ok: false, semEquipamento: true, dispensa: null, pendencias: [], atendidos: 0, naoAtendidos, mensagem: `${MSG_SEM_EQUIPAMENTO}${extra} ${MSG_SAIDAS_SEM_EQUIPAMENTO}` };
  }
  const pendencias = atendidos
    .map((e) => ({ equipamentoId: e.equipamentoId, titulo: e.titulo, ...faltasEquipamento(e) }))
    .filter((p) => !completo(p));
  const resto = pendencias.length - PENDENCIAS_NO_AVISO;
  const mensagem = pendencias.length
    ? `Para concluir, falta: ${pendencias.slice(0, PENDENCIAS_NO_AVISO).map((p) => `${p.titulo} — ${textoFaltas(p)}`).join(" | ")}${resto > 0 ? ` | e mais ${resto === 1 ? "1 equipamento" : `${resto} equipamentos`}` : ""}.`
    : null;
  return { ok: !pendencias.length, semEquipamento: false, dispensa: null, pendencias, atendidos: atendidos.length, naoAtendidos, mensagem };
}

/** "Split Sala 3 (TAG AC-01)" — como o equipamento aparece nas mensagens de pendência. */
export function rotuloCurto(e: { titulo: string; tag: string | null; local?: string | null }) {
  const extra = e.tag ? `TAG ${e.tag}` : e.local;
  return extra ? `${e.titulo} (${extra})` : e.titulo;
}

/** Quantas fotos cada item do checklist tem (as gerais, sem item, não entram). */
export function contarFotosPorItem(fotos: { itemId: string | null }[]): Record<string, number> {
  const r: Record<string, number> = {};
  for (const f of fotos) if (f.itemId) r[f.itemId] = (r[f.itemId] ?? 0) + 1;
  return r;
}

/** Monta a entrada das regras a partir do equipamento como a tela/servidor o carregam. */
export function paraPendencia(x: {
  feito: boolean; equipamento: { id: string; titulo: string; tag: string | null; local: string | null; unidade?: string | null };
  itens: ItemExecucao[]; respostas: Record<string, RespostaItem>; fotos: { itemId: string | null }[]; formulario: FormularioExecucao | null;
}, /** OS em várias lojas: a pendência diz de qual ("Sala 01 · Loja 03") */ comLocal = false): EquipamentoParaPendencia {
  return {
    equipamentoId: x.equipamento.id, titulo: [rotuloCurto(x.equipamento), comLocal && x.equipamento.unidade].filter(Boolean).join(" · "), feito: x.feito, itens: x.itens, respostas: x.respostas,
    fotosPorItem: contarFotosPorItem(x.fotos), formulario: x.formulario,
  };
}
