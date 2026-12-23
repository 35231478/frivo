/**
 * OS IGUAL AO FIELD: EDITAR AS RESPOSTAS NA ABA FORMULÁRIOS — regra pura (sem React, sem banco).
 *
 * A aba guarda um rascunho por pergunta; "Salvar" manda só o que mudou. As conferências são as do app e da execução
 * (número com vírgula, tamanho do texto); quem decide é o servidor, pelas mesmas ações (lib/execucao/acoes).
 */
import { ROTULO_STATUS, STATUS_ITEM, type StatusItem, type TipoResposta } from "@/lib/execucao/pendencias";
import { MAX_TEXTO_LONGO } from "@/lib/checklist/tipo";
import { camposVisiveis, ehEscolha, gravarMultiplos, valoresMultiplos, type CondicaoPergunta } from "@/lib/formularios/perguntas";
import type { FormularioDaOs, OpcaoDaPergunta, PerguntaDoFormulario } from "@/lib/os/ficha/formularios-field";

/** Item do checklist do equipamento: a resposta de agora e o que ele pede */
export interface EditorDoItem {
  de: "item"; tipo: TipoResposta;
  status: StatusItem | null; valor: number | null; unidade: string | null; observacao: string | null;
  /** ΔT e afins: o Frivo calcula, ninguém digita */
  calculada: boolean;
  pedirObservacao: boolean; pedirFoto: boolean;
  /** "Esperado: 115–140 psi" */
  esperado: string | null;
}
/** Pergunta do formulário do equipamento */
export interface EditorDoCampo {
  de: "campo"; tipo: string; opcoes: unknown; descricao: string | null; obrigatorio: boolean; condicao: CondicaoPergunta | null;
  resposta: string | null; arquivoUrl: string | null;
}
export type EditorDaPergunta = EditorDoItem | EditorDoCampo;

/** O que a pessoa mudou numa pergunta e ainda não salvou (só as chaves mexidas) */
export interface Rascunho {
  status?: StatusItem | null;
  /** O número como foi digitado ("22,4") */
  valor?: string;
  observacao?: string;
  resposta?: string | null;
  arquivoUrl?: string | null;
}
export type Rascunhos = Readonly<Record<string, Rascunho | undefined>>;

/** Uma mudança que vai ao servidor: do item do checklist ou da pergunta do formulário */
export interface RespostaEditada {
  id: string;
  status?: StatusItem | null; valor?: number | null; observacao?: string | null;
  resposta?: string | null; arquivoUrl?: string | null;
}

/** Texto da resposta longa e da curta (o limite da rota do formulário) */
export const MAX_RESPOSTA = 5000;
export const MAX_OBSERVACAO = MAX_TEXTO_LONGO;
export const MSG_NUMERO = "Informe um número. Use vírgula para os decimais.";

const numeroBr = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));
const limpo = (v: string | null | undefined) => (v ?? "").trim();

/** "22,4", "1.250,5" ou "22.4" em número; vazio = null; o que não é número = undefined */
export function lerNumero(v: string): number | null | undefined {
  const t = v.trim();
  if (!t) return null;
  const normal = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  return /^-?\d+(\.\d+)?$/.test(normal) ? Number(normal) : undefined;
}

/** A resposta que está na tela: a do rascunho ou a gravada */
export const statusNaTela = (e: EditorDoItem, r: Rascunho | undefined): StatusItem | null => (r?.status !== undefined ? r.status : e.status);
export const valorNaTela = (e: EditorDoItem, r: Rascunho | undefined) => (r?.valor !== undefined ? r.valor : numeroBr(e.valor));
export const observacaoNaTela = (e: EditorDoItem, r: Rascunho | undefined) => (r?.observacao !== undefined ? r.observacao : e.observacao ?? "");
export const respostaNaTela = (e: EditorDoCampo, r: Rascunho | undefined) => (r?.resposta !== undefined ? r.resposta : e.resposta);
export const arquivoNaTela = (e: EditorDoCampo, r: Rascunho | undefined) => (r?.arquivoUrl !== undefined ? r.arquivoUrl : e.arquivoUrl);

/** As opções com a marcada de agora (a do rascunho, quando há) */
export function opcoesNaTela(p: PerguntaDoFormulario, r: Rascunho | undefined): OpcaoDaPergunta[] | null {
  if (!p.opcoes || !p.editor) return p.opcoes;
  if (p.editor.de === "item") {
    const s = statusNaTela(p.editor, r);
    return p.opcoes.map((o) => ({ ...o, marcada: !!s && o.texto === ROTULO_STATUS[s] }));
  }
  const v = respostaNaTela(p.editor, r);
  const marcadas = p.editor.tipo === "MULTIPLA_ESCOLHA" ? valoresMultiplos(v) : limpo(v) ? [limpo(v)] : [];
  return p.opcoes.map((o) => ({ ...o, marcada: marcadas.includes(o.texto) }));
}

/** O toque numa opção: troca a marcada (na múltipla seleção, marca e desmarca) */
export function escolherOpcao(p: PerguntaDoFormulario, r: Rascunho | undefined, texto: string): Rascunho {
  const e = p.editor!;
  if (e.de === "item") return { ...r, status: STATUS_ITEM.find((s) => ROTULO_STATUS[s] === texto) ?? null };
  if (e.tipo !== "MULTIPLA_ESCOLHA") return { ...r, resposta: texto };
  const agora = new Set((opcoesNaTela(p, r) ?? []).filter((o) => o.marcada).map((o) => o.texto));
  if (agora.has(texto)) agora.delete(texto); else agora.add(texto);
  // na ordem das opções, como o app grava
  return { ...r, resposta: gravarMultiplos((p.opcoes ?? []).map((o) => o.texto).filter((x) => agora.has(x))) };
}

/** As perguntas que aparecem com as respostas de agora (as condicionais acompanham o rascunho), com o número delas */
export function perguntasNaTela(perguntas: readonly PerguntaDoFormulario[], rascunhos: Rascunhos): (PerguntaDoFormulario & { numero: number })[] {
  const numeradas = perguntas.map((p, i) => ({ ...p, numero: p.numero ?? i + 1 }));
  if (!perguntas.some((p) => p.editor?.de === "campo" && p.editor.condicao)) return numeradas.filter((p) => !p.oculta);
  const campos = numeradas.flatMap((p) => (p.editor?.de === "campo" ? [{ id: p.id, tipo: p.editor.tipo, condicao: p.editor.condicao }] : []));
  const respostas = Object.fromEntries(numeradas.flatMap((p) => (p.editor?.de === "campo" ? [[p.id, { resposta: respostaNaTela(p.editor, rascunhos[p.id]) }]] : [])));
  const aparecem = new Set(camposVisiveis(campos, respostas).map((c) => c.id));
  return numeradas.filter((p) => aparecem.has(p.id));
}

/** O que mudou de verdade numa pergunta (o que voltou ao que estava não vai); `erro` = não dá para salvar assim */
function mudanca(p: PerguntaDoFormulario, r: Rascunho | undefined): { mudou: RespostaEditada | null; erro?: string } {
  const e = p.editor;
  if (!e || !r) return { mudou: null };
  const m: RespostaEditada = { id: p.id };
  if (e.de === "campo") {
    if (r.resposta !== undefined && (r.resposta ?? "") !== (e.resposta ?? "")) m.resposta = r.resposta ?? "";
    if (r.arquivoUrl !== undefined && (r.arquivoUrl ?? null) !== (e.arquivoUrl ?? null)) m.arquivoUrl = r.arquivoUrl;
  } else {
    if (e.tipo === "MEDICAO" && r.valor !== undefined && statusNaTela(e, r) !== "NAO_SE_APLICA") {
      const n = lerNumero(r.valor);
      if (n === undefined) return { mudou: null, erro: MSG_NUMERO };
      if (n !== e.valor) m.valor = n;
    }
    // medir já tira o "Não se aplica" (o servidor faz); sem número, o desmarcar vai sozinho
    if (r.status !== undefined && r.status !== e.status && !(r.status === null && typeof m.valor === "number")) m.status = r.status;
    if (r.observacao !== undefined && limpo(r.observacao) !== limpo(e.observacao)) m.observacao = limpo(r.observacao);
  }
  return { mudou: Object.keys(m).length > 1 ? m : null };
}

/** O que o Salvar manda (só as perguntas que aparecem) e os erros, por pergunta */
export function mudancasDoFormulario(perguntas: readonly PerguntaDoFormulario[], rascunhos: Rascunhos): { respostas: RespostaEditada[]; erros: Record<string, string> } {
  const respostas: RespostaEditada[] = [];
  const erros: Record<string, string> = {};
  for (const p of perguntasNaTela(perguntas, rascunhos)) {
    const { mudou, erro } = mudanca(p, rascunhos[p.id]);
    if (erro) erros[p.id] = erro;
    else if (mudou) respostas.push(mudou);
  }
  return { respostas, erros };
}

/** Os textos num envio só; cada arquivo no seu, porque juntos passariam do limite do servidor (4,5 MB) */
export function enviosDoSalvar(respostas: readonly RespostaEditada[]): RespostaEditada[][] {
  const textos = respostas.filter((r) => !r.arquivoUrl);
  return [...(textos.length ? [textos] : []), ...respostas.filter((r) => r.arquivoUrl).map((r) => [r])];
}

/** A pergunta usa opções na aba (escolha, Sim / Não e OK / Atenção / Não se aplica) */
export const temOpcoes = (e: EditorDaPergunta) => (e.de === "item" ? e.tipo === "OK_ATENCAO_NA" : ehEscolha(e.tipo) || e.tipo === "SIM_NAO");

/** Por que a aba não edita este formulário; null = edita */
export function travaDaEdicao(f: Pick<FormularioDaOs, "origem">, statusAtividade: string, statusOs: string): string | null {
  if (statusOs === "CANCELADA") return "OS cancelada: as respostas não mudam.";
  if (f.origem === "formulario_atividade") return "Formulário da versão anterior: só leitura.";
  if (statusAtividade === "CONCLUIDA") return "Atividade concluída. Para corrigir as respostas, mude a situação dela para Em andamento em Editar atividade.";
  return null;
}
