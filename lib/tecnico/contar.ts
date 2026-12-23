/**
 * "Contar o que foi feito" no app: monta o contexto da fala (lib/ia/contar) a partir dos equipamentos da atividade,
 * do retrato do aparelho ou do banco (o mesmo formato: lib/execucao/dados). Puro e sem rede.
 */
import { linhaDoEquipamento } from "@/lib/tecnico/equipamento-na-lista";
import type { ContextoContar, EquipamentoContar, ItemContar, RespostaAtual } from "@/lib/ia/contar";

/** O que basta de cada equipamento (EquipamentoTela no aparelho, EquipamentoExecucao no servidor) */
export interface EquipamentoParaContar {
  equipamento: {
    id: string; titulo: string; descricao: string; tag: string | null; local: string | null; unidade: string | null;
    marca?: string | null; setor?: string | null; ambiente?: string | null; fabricante?: string;
  };
  itens: (ItemContar & { pedirFoto?: boolean; pedirObservacao?: boolean })[];
  respostas: Record<string, Partial<RespostaAtual> & { status?: string | null }>;
  formulario: { id: string; campos: { id: string; label: string; tipo: string; obrigatorio?: boolean; ativo: boolean; opcoes?: unknown }[]; respostas: Record<string, { resposta: string | null }> } | null;
  /** Não atendido: fica fora */
  feito?: boolean;
  observacao?: string | null;
}

const limpo = (s: string | null | undefined) => (s ?? "").trim();

/** O nome da linha do app (a sala em letra grande) e os outros nomes pelos quais a fala cita o equipamento */
export function nomesDoEquipamento(e: EquipamentoParaContar["equipamento"]): { nome: string; apelidos: string[] } {
  const l = linhaDoEquipamento(e as Parameters<typeof linhaDoEquipamento>[0]);
  const apelidos = [
    l.nome, l.tag, l.bloco && l.sala ? `${l.bloco} ${l.sala}` : null, limpo(e.ambiente), limpo(e.setor), limpo(e.titulo),
    l.tag ? `tag ${l.tag}` : null,
  ].map(limpo).filter((a) => a && a !== l.sala);
  return { nome: l.sala, apelidos: [...new Set(apelidos)] };
}

const statusValido = (s: unknown): RespostaAtual["status"] => (s === "OK" || s === "ATENCAO" || s === "NAO_SE_APLICA" ? s : null);

export function equipamentoParaContar(q: EquipamentoParaContar, outros?: Record<string, string>): EquipamentoContar {
  const { nome, apelidos } = nomesDoEquipamento(q.equipamento);
  const respostas: Record<string, RespostaAtual> = {};
  for (const [id, r] of Object.entries(q.respostas ?? {})) {
    respostas[id] = { status: statusValido(r.status), valor: typeof r.valor === "number" ? r.valor : null, unidade: r.unidade ?? null, observacao: r.observacao ?? null };
  }
  return {
    id: q.equipamento.id, nome, apelidos,
    itens: q.itens.map((i) => ({ id: i.id, texto: i.texto, tipoResposta: i.tipoResposta, ativo: i.ativo, unidade: i.unidade, grandeza: i.grandeza ?? null, valorMin: i.valorMin ?? null, valorMax: i.valorMax ?? null })),
    respostas,
    formulario: q.formulario ? { id: q.formulario.id, campos: q.formulario.campos, respostas: q.formulario.respostas } : null,
    ...(outros && Object.keys(outros).length && { outros }),
  };
}

/** O contexto da fala: os equipamentos da atividade (o aberto primeiro), PMOC e quem respondeu o quê */
export function contextoContar(eqs: EquipamentoParaContar[], atualId: string | null, pmoc: boolean, outros: Record<string, Record<string, string>> = {}): ContextoContar {
  return { equipamentos: eqs.map((q) => equipamentoParaContar(q, outros[q.equipamento.id])), atualId, pmoc };
}
