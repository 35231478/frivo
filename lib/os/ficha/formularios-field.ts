/**
 * OS IGUAL AO FIELD, PARTE 3: A ABA FORMULÁRIOS — regra pura (sem React, sem banco).
 *
 * Um cartão por formulário respondido na OS, como no Field: o checklist de cada equipamento atendido em cada
 * atividade, o formulário do equipamento (quando o tipo de OS pede) e o formulário da atividade. Cada cartão tem a
 * situação, os pontos, o nome, Público ou Privado e quem respondeu e editou por último; à direita, as respostas
 * numeradas, com as opções e os pontos de cada uma e as fotos.
 */

import { avaliarFaixa, faixaNaUnidade } from "@/lib/checklist/faixas";
import { ROTULO_STATUS } from "@/lib/execucao/pendencias";
import { ehEscolha, opcoesDaEscolha, respostasSimNao, valoresMultiplos } from "@/lib/formularios/perguntas";
import { desenhoDaAssinatura, nomeDaAssinatura } from "@/lib/formularios/assinatura-resposta";
import type { EditorDaPergunta } from "@/lib/os/ficha/formularios-editar";

export type OrigemFormulario = "checklist" | "formulario_equipamento" | "formulario_atividade";
export type SituacaoFormulario = "RESPONDIDO" | "EM_ANDAMENTO" | "NAO_RESPONDIDO";
export const ROTULO_SITUACAO_FORMULARIO: Record<SituacaoFormulario, string> = {
  RESPONDIDO: "Concluído", EM_ANDAMENTO: "Em andamento", NAO_RESPONDIDO: "Não respondido",
};

/** O tipo do checklist no filtro "Tipo de formulário" (os outros usam o nome do formulário) */
export const TIPO_CHECKLIST = "Checklist do equipamento";

export interface OpcaoDaPergunta { texto: string; pontos: number; marcada: boolean }
export interface PerguntaDoFormulario {
  id: string;
  texto: string;
  /** A resposta por extenso ("OK", "Sim", "12,5 psi", o texto); null = sem resposta */
  resposta: string | null;
  /** Escolha (OK/Atenção/Não se aplica, Sim/Não, múltipla escolha): as opções, com os pontos e a marcada */
  opcoes: OpcaoDaPergunta[] | null;
  observacao: string | null;
  /** Ids das fotos desta pergunta (FotoAtendimento: a galeria da OS dá o endereço) */
  fotos: string[];
  /** Medição fora da faixa esperada, ou checklist em Atenção */
  alerta: boolean;
  /** Resposta em arquivo (foto ou assinatura do formulário) */
  arquivo: string | null;
  /** O número dela no formulário (a condicional que não aparece não muda o número das outras); ausente = a posição */
  numero?: number;
  /** Condicional que não se aplica às respostas de agora: não aparece e não conta */
  oculta?: boolean;
  /** O que a edição na aba precisa (lib/os/ficha/formularios-editar); ausente = só leitura */
  editor?: EditorDaPergunta;
}

export interface Quem { nome: string | null; em: string | null }

export interface FormularioDaOs {
  /** "chk:<atividade>:<equipamento>", "feq:<atividade>:<equipamento>:<formulário>" ou "fat:<atividade>:<formulário>" */
  chave: string;
  origem: OrigemFormulario;
  /** O formulário vinculado ao tipo de OS (respondido uma vez por atividade): aparece e se responde aqui, também sem resposta */
  doTipoOs?: true;
  /** O nome do formulário ("Checklist do equipamento" no checklist) — o filtro "Tipo de formulário" usa este */
  tipo: string;
  /** O que aparece em destaque no cartão: o equipamento, ou o nome do formulário da atividade */
  nome: string;
  /** A linha de baixo: a atividade (e o formulário, no do equipamento) */
  detalhe: string;
  atividade: { id: string; titulo: string };
  equipamentoId: string | null;
  situacao: SituacaoFormulario;
  pontos: number;
  privado: boolean;
  /** Formulário com "Visibilidade: Interno" no cadastro: sempre Privado, sem escolha na OS */
  interno?: boolean;
  arquivado: boolean;
  respondido: Quem | null;
  editado: Quem | null;
  perguntas: PerguntaDoFormulario[];
  /** Checklist: as fotos do equipamento que não são de uma pergunta (antes, depois e gerais) */
  fotosGerais?: string[];
  /** Quantas fotos do equipamento ainda cabem nesta atividade */
  fotosRestantes?: number;
  /** As respostas podem ser corrigidas aqui; senão, `motivoTravado` diz por quê (null: não há o que dizer) */
  editavel?: boolean;
  motivoTravado?: string | null;
}

/* ───────── chaves ───────── */

export const chaveChecklist = (atividadeId: string, equipamentoId: string) => `chk:${atividadeId}:${equipamentoId}`;
export const chaveFormularioEquipamento = (atividadeId: string, equipamentoId: string, formularioId: string) => `feq:${atividadeId}:${equipamentoId}:${formularioId}`;
export const chaveFormularioAtividade = (atividadeId: string, formularioId: string) => `fat:${atividadeId}:${formularioId}`;

/** A chave é de um formulário que existe? (o servidor confere o resto: a atividade é desta OS) */
export function lerChave(chave: unknown): { origem: OrigemFormulario; atividadeId: string; equipamentoId: string | null; formularioId: string | null } | null {
  if (typeof chave !== "string" || chave.length > 200) return null;
  const p = chave.split(":");
  const ok = (x: string | undefined) => !!x && /^[A-Za-z0-9_-]+$/.test(x);
  if (p[0] === "chk" && p.length === 3 && ok(p[1]) && ok(p[2])) return { origem: "checklist", atividadeId: p[1], equipamentoId: p[2], formularioId: null };
  if (p[0] === "feq" && p.length === 4 && ok(p[1]) && ok(p[2]) && ok(p[3])) return { origem: "formulario_equipamento", atividadeId: p[1], equipamentoId: p[2], formularioId: p[3] };
  if (p[0] === "fat" && p.length === 3 && ok(p[1]) && ok(p[2])) return { origem: "formulario_atividade", atividadeId: p[1], equipamentoId: null, formularioId: p[2] };
  return null;
}

/* ───────── pontos ───────── */

/** Os pontos gravados no campo ({ "Opção": n }); o que não é número inteiro é ignorado */
export function pontosDoCampo(p: unknown): Record<string, number> {
  if (!p || typeof p !== "object" || Array.isArray(p)) return {};
  const r: Record<string, number> = {};
  for (const [k, v] of Object.entries(p as Record<string, unknown>)) if (typeof v === "number" && Number.isInteger(v)) r[k] = v;
  return r;
}

/** O que o construtor grava: só as opções que existem e com número; nada = null */
export function pontosParaGravar(opcoes: string[], pontos: Record<string, number | string | null | undefined> | null | undefined): Record<string, number> | null {
  if (!pontos) return null;
  const r: Record<string, number> = {};
  for (const o of opcoes) {
    const v = pontos[o];
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (Number.isInteger(n) && n !== 0 && Math.abs(n) <= 1000) r[o] = n;
  }
  return Object.keys(r).length ? r : null;
}

/** "(0 pts.)", "(1 pt.)", "(5 pts.)" */
export const textoPontos = (n: number) => `(${n} ${Math.abs(n) === 1 ? "pt." : "pts."})`;

/** O formulário pontua? Alguma opção de alguma pergunta vale ponto. O checklist e o formulário sem pontos não mostram "(0 pts.)". */
export const formularioAvaliado = (perguntas: readonly PerguntaDoFormulario[]) =>
  perguntas.some((p) => (p.opcoes ?? []).some((o) => o.pontos !== 0));

export const somaDosPontos = (perguntas: readonly PerguntaDoFormulario[]) =>
  perguntas.reduce((t, p) => t + (p.opcoes ?? []).filter((o) => o.marcada).reduce((s, o) => s + o.pontos, 0), 0);

/* ───────── perguntas ───────── */

const limpo = (x: string | null | undefined) => (x ?? "").trim() || null;
const numeroBr = (n: number) => String(n).replace(".", ",");

/** Uma pergunta do checklist do equipamento, com as três opções do app (sem pontos: o checklist não pontua) */
export function perguntaDoChecklist(item: {
  id: string; texto: string; tipoResposta: string; unidade: string | null; grandeza?: string | null; valorMin?: number | null; valorMax?: number | null;
}, r: { status: string | null; observacao: string | null; valor: number | null; unidade: string | null } | undefined, fotos: string[]): PerguntaDoFormulario {
  if (item.tipoResposta === "MEDICAO") {
    const valor = r?.valor ?? null;
    const unidade = r?.unidade || item.unidade || "";
    // A faixa vai para a unidade medida (o técnico mede em °F ou bar, e a faixa está em °C ou psi), como no app
    const faixa = faixaNaUnidade({ valorMin: item.valorMin ?? null, valorMax: item.valorMax ?? null, unidade: item.unidade, grandeza: item.grandeza }, unidade || null);
    const fora = ["acima", "abaixo"].includes(avaliarFaixa(valor, faixa) ?? "");
    return { id: item.id, texto: item.texto, resposta: valor === null ? null : `${numeroBr(valor)}${unidade ? ` ${unidade}` : ""}`, opcoes: null, observacao: limpo(r?.observacao), fotos, alerta: fora, arquivo: null };
  }
  if (item.tipoResposta === "TEXTO_LONGO") {
    return { id: item.id, texto: item.texto, resposta: limpo(r?.observacao), opcoes: null, observacao: null, fotos, alerta: false, arquivo: null };
  }
  const status = r?.status ?? null;
  return {
    id: item.id, texto: item.texto,
    resposta: status ? ROTULO_STATUS[status as keyof typeof ROTULO_STATUS] ?? status : null,
    opcoes: (Object.keys(ROTULO_STATUS) as (keyof typeof ROTULO_STATUS)[]).map((k) => ({ texto: ROTULO_STATUS[k], pontos: 0, marcada: status === k })),
    observacao: limpo(r?.observacao), fotos, alerta: status === "ATENCAO", arquivo: null,
  };
}

const ARQUIVO = new Set(["FOTO", "ASSINATURA", "MULTIPLAS_IMAGENS", "DOCUMENTO"]);

/** Uma pergunta de formulário (do equipamento ou da atividade), com as opções da escolha e os pontos delas */
export function perguntaDoFormulario(campo: { id: string; label: string; tipo: string; opcoes: unknown; pontos?: unknown },
  r: { resposta: string | null; arquivoUrl: string | null } | undefined): PerguntaDoFormulario {
  const resposta = limpo(r?.resposta);
  const pontos = pontosDoCampo(campo.pontos);
  let opcoes: OpcaoDaPergunta[] | null = null;
  const lista = ehEscolha(campo.tipo) ? opcoesDaEscolha(campo.opcoes) : campo.tipo === "SIM_NAO" ? respostasSimNao(campo) : null;
  // múltipla seleção: a resposta é a lista das marcadas
  const marcadas = campo.tipo === "MULTIPLA_ESCOLHA" ? valoresMultiplos(resposta) : resposta ? [resposta] : [];
  if (lista) opcoes = lista.map((o) => ({ texto: o, pontos: pontos[o] ?? 0, marcada: marcadas.includes(o) }));
  return {
    id: campo.id, texto: campo.label,
    resposta: ARQUIVO.has(campo.tipo) ? (r?.arquivoUrl ? (campo.tipo === "ASSINATURA" ? nomeDaAssinatura(r) ?? "Assinado" : campo.tipo === "FOTO" ? "Enviado" : resposta ?? "Enviado") : null)
      : campo.tipo === "MULTIPLA_ESCOLHA" ? (marcadas.join(", ") || null) : resposta,
    opcoes, observacao: null, fotos: [], alerta: resposta === "Atenção", // a imagem e a assinatura vão como arquivo; múltiplas imagens e documento aparecem pelo texto ("3 imagens", o nome do arquivo)
    arquivo: campo.tipo === "ASSINATURA" ? desenhoDaAssinatura(r) : campo.tipo === "FOTO" ? r?.arquivoUrl ?? null : null,
  };
}

/** As perguntas que aparecem (sem as condicionais que não se aplicam) */
export const perguntasVisiveis = (perguntas: readonly PerguntaDoFormulario[]) => perguntas.filter((p) => !p.oculta);

/**
 * Concluído: todas as perguntas que aparecem; em andamento: alguma; não respondido: nenhuma. O equipamento sem checklist
 * nem formulário não tem o que responder: vale o que o técnico marcou (`semPerguntasFeito` = atendido).
 */
export function situacaoDoFormulario(todas: readonly PerguntaDoFormulario[], semPerguntasFeito = false): SituacaoFormulario {
  const perguntas = perguntasVisiveis(todas);
  if (!perguntas.length && semPerguntasFeito) return "RESPONDIDO";
  const feitas = perguntas.filter((p) => p.resposta !== null).length;
  return perguntas.length && feitas === perguntas.length ? "RESPONDIDO" : feitas ? "EM_ANDAMENTO" : "NAO_RESPONDIDO";
}

/* ───────── a lista ───────── */

export const POR_PAGINA = 10;

/** Os tipos do filtro, na ordem em que aparecem; "Todos" fica fora (é o vazio) */
export function tiposDeFormulario(lista: readonly FormularioDaOs[]): string[] {
  return [...new Set(lista.map((f) => f.tipo))];
}

/** O filtro "Tipo de formulário", a busca (nome, detalhe, tipo) e os arquivados (só com "mostrar arquivados") */
export function filtrarFormularios(lista: readonly FormularioDaOs[], f: { tipo: string; busca: string; arquivados: boolean }): FormularioDaOs[] {
  const termo = semAcento(f.busca.trim().toLowerCase());
  return lista.filter((x) => (f.arquivados ? x.arquivado : !x.arquivado)
    && (!f.tipo || x.tipo === f.tipo)
    && (!termo || semAcento(`${x.nome} ${x.detalhe} ${x.tipo}`.toLowerCase()).includes(termo)));
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** "Respostas (12)" */
export const tituloRespostas = (f: Pick<FormularioDaOs, "perguntas">) => `Respostas (${perguntasVisiveis(f.perguntas).length})`;
