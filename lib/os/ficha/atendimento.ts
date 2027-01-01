/**
 * FICHA DA OS (redesenho, parte 2) — O ATENDIMENTO NA FRENTE: a linha de cada equipamento da visita (regra pura).
 *
 * No escritório, o equipamento aparece como no app do técnico (item 17): a sala em destaque, a linha curta
 * ("Split 9.000 · Consul · TAG 7") e o chip do estado (A fazer, Em andamento, Feito, Atenção, Parado, Não atendido),
 * com as mesmas regras e cores. Embaixo: o relato do técnico com o nome e a hora, e o checklist resumido
 * ("10 de 10", ou "1 em atenção: dreno obstruído") que abre as respostas.
 *
 * Entra o que a execução da atividade já carrega (lib/execucao/dados.ts › carregarExecucao) e quem marcou o
 * equipamento como atendido (atividade_equipamentos.feito_em / feito_por_id).
 */
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";
import { estadoDoEquipamento, ROTULO_ESTADO_EQUIPAMENTO, type EstadoEquipamento } from "@/lib/tecnico/estado-do-equipamento";
import { linhaDoEquipamento, textoCurto } from "@/lib/tecnico/equipamento-na-lista";
import { ROTULO_STATUS, type ItemExecucao, type RespostaItem, type StatusItem } from "@/lib/execucao/pendencias";

type Data = Date | string;

/** O equipamento como a execução da atividade entrega (o que esta regra lê dele) */
export interface EquipamentoDaVisita {
  vinculoId: string;
  feito: boolean;
  observacao: string | null;
  situacao?: string | null;
  necessidade?: string | null;
  completo: boolean;
  equipamento: {
    id: string; titulo: string; descricao: string | null; tag: string | null; local: string | null; marca: string | null;
    setor: string | null; ambiente: string | null; capacidade: string | null; tipo: { id: string; nome: string } | null;
    /** false = baixado do cadastro */ ativo?: boolean;
    /** O local (unidade): a visita em várias lojas diz qual é */ unidade?: string | null;
  };
  itens: Pick<ItemExecucao, "id" | "texto" | "tipoResposta" | "unidade">[];
  respostas: Record<string, Pick<RespostaItem, "status" | "observacao" | "valor" | "unidade">>;
  fotos: { id: string; momento?: string | null }[];
  formulario?: unknown;
  faltas?: unknown;
}

export interface ItemDoChecklist {
  id: string;
  texto: string;
  /** "OK", "Atenção", "Não se aplica", a medição ("12 psi") ou o texto respondido; null = sem resposta */
  resposta: string | null;
  status: StatusItem | null;
  observacao: string | null;
}

export interface ChecklistResumido {
  total: number;
  respondidos: number;
  /** Os itens que pediram atenção (o texto da observação, ou o do item) */
  atencao: string[];
  /** "10 de 10" · "1 em atenção: dreno obstruído" · "2 em atenção" */
  texto: string;
  itens: ItemDoChecklist[];
}

export interface LinhaDaVisita {
  vinculoId: string;
  equipamentoId: string;
  /** A sala (ou o nome do equipamento, sem sala): o texto grande */
  sala: string;
  /** "Split 9.000 · Consul · TAG 7" */
  linha: string;
  estado: EstadoEquipamento;
  /** O técnico marcou como atendido (também em Atenção ou Parado) */
  atendido?: boolean;
  rotuloEstado: string;
  /** O cadastro foi inativado e a visita ainda não o atendeu: quem agenda decide se a visita segue */
  inativo?: boolean;
  /** O que o técnico escreveu, com quem e quando marcou como atendido; null = nada escrito */
  relato: { texto: string; quem: string | null; quando: Data | null } | null;
  /** Atenção / Parado: "o que está acontecendo" */
  necessidade: string | null;
  checklist: ChecklistResumido | null;
}

const limpo = (x: string | null | undefined) => (x ?? "").trim();

function respostaDoItem(item: EquipamentoDaVisita["itens"][number], r: EquipamentoDaVisita["respostas"][string] | undefined): string | null {
  if (!r) return null;
  if (item.tipoResposta === "MEDICAO") return r.valor === null || r.valor === undefined ? null : `${String(r.valor).replace(".", ",")}${r.unidade || item.unidade ? ` ${r.unidade || item.unidade}` : ""}`;
  if (item.tipoResposta === "TEXTO_LONGO") return limpo(r.observacao) || null;
  return r.status ? ROTULO_STATUS[r.status] : null;
}

/** O checklist em uma linha, e as respostas para abrir; null = o equipamento não tem checklist */
export function resumoDoChecklist(e: Pick<EquipamentoDaVisita, "itens" | "respostas">): ChecklistResumido | null {
  if (!e.itens.length) return null;
  const itens: ItemDoChecklist[] = e.itens.map((i) => {
    const r = e.respostas[i.id];
    const resposta = respostaDoItem(i, r);
    return { id: i.id, texto: i.texto, resposta, status: r?.status ?? null, observacao: i.tipoResposta === "TEXTO_LONGO" ? null : limpo(r?.observacao) || null };
  });
  const respondidos = itens.filter((i) => i.resposta !== null).length;
  const atencao = itens.filter((i) => i.status === "ATENCAO").map((i) => (i.observacao ?? i.texto).replace(/\.$/, ""));
  const primeira = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
  const texto = atencao.length === 1 ? `1 em atenção: ${primeira(atencao[0])}`
    : atencao.length > 1 ? `${atencao.length} em atenção`
    : `${respondidos} de ${itens.length}`;
  return { total: itens.length, respondidos, atencao, texto, itens };
}

/** A linha do equipamento na visita: o mesmo desenho e o mesmo estado do app do técnico */
export function linhaDaVisita(e: EquipamentoDaVisita, feito: { em: Data | null; por: string | null } | null = null, comLocal = false): LinhaDaVisita {
  const l = linhaDoEquipamento({
    titulo: e.equipamento.titulo, descricao: e.equipamento.descricao, tag: e.equipamento.tag, local: e.equipamento.local,
    marca: e.equipamento.marca, setor: e.equipamento.setor, ambiente: e.equipamento.ambiente, tipo: e.equipamento.tipo,
    capacidade: e.equipamento.capacidade, unidade: e.equipamento.unidade,
  } as Parameters<typeof linhaDoEquipamento>[0], { comLocal });
  // A regra do chip é a do app; o que ela lê da execução tem o mesmo formato (sem as fotos mínimas: o escritório
  // não pede foto, só mostra)
  const estado = estadoDoEquipamento({ ...e, fotos: e.fotos as EquipamentoTela["fotos"] } as unknown as EquipamentoTela);
  const texto = limpo(e.observacao);
  return {
    vinculoId: e.vinculoId,
    equipamentoId: e.equipamento.id,
    sala: l.sala,
    linha: textoCurto(l),
    estado,
    atendido: !!e.feito && e.completo,
    rotuloEstado: ROTULO_ESTADO_EQUIPAMENTO[estado],
    ...(e.equipamento.ativo === false && !e.feito && { inativo: true }),
    relato: texto ? { texto, quem: feito?.por ?? null, quando: feito?.em ?? null } : null,
    necessidade: limpo(e.necessidade) || null,
    checklist: resumoDoChecklist(e),
  };
}
