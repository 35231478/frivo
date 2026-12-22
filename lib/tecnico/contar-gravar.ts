/**
 * "Contar o que foi feito": o que o técnico CONFERIU e confirmou vira as MESMAS gravações do toque (a fila do
 * aparelho, sem sinal também): resposta do item, pergunta do formulário, material, observação e situação do
 * equipamento. Puro: a tela monta a conferência e este arquivo diz o que gravar.
 */
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { dadosDaSituacao } from "@/lib/tecnico/situacao-equipamento";
import type { CampoProposto, EquipamentoContado, ItemProposto, PecaContar } from "@/lib/ia/contar";
import type { EquipamentoTela, NovaOperacao } from "@/lib/tecnico/offline/tipos";

/** O que ficou da proposta depois da conferência de UM equipamento */
export interface Conferencia {
  itens: ItemProposto[];
  campos: CampoProposto[];
  pecas: PecaContar[];
  /** A observação nova (vai depois da que já existe) */
  observacao: string | null;
  parado: boolean;
  /** "Tudo normal" aceito: os itens não citados que ficam OK */
  tudoNormal: string[];
}

/** A conferência começa VAZIA de confirmações: o que é um a um ou tem resposta de outra pessoa espera o toque dele */
export const precisaToque = (p: Pick<ItemProposto, "umAUm" | "atual">) => !!p.umAUm || !!p.atual;

export const MAX_OBSERVACAO_EQUIP = 2000;

export function operacoesDaConferencia(atividadeId: string, e: Pick<EquipamentoTela, "equipamento" | "observacao" | "situacao" | "necessidade">, c: Conferencia): NovaOperacao[] {
  const equipamentoId = e.equipamento.id;
  const ops: NovaOperacao[] = [];
  const op = (o: Record<string, unknown>) => ops.push({ ...o, atividadeId, equipamentoId } as unknown as NovaOperacao);
  for (const p of c.itens) {
    const dados: Record<string, unknown> = p.valor !== undefined ? { valor: p.valor, ...(p.unidade && { unidade: p.unidade }) }
      : p.status ? { status: p.status, ...(p.status === "ATENCAO" && p.observacao && { observacao: p.observacao.slice(0, MAX_OBSERVACAO_EQUIP) }) }
      : p.observacao ? { observacao: p.observacao.slice(0, MAX_OBSERVACAO_EQUIP) } : {};
    if (Object.keys(dados).length) op({ tipo: "resposta", itemId: p.itemId, dados });
  }
  for (const itemId of c.tudoNormal) op({ tipo: "resposta", itemId, dados: { status: "OK" } });
  for (const f of c.campos) op({ tipo: "formulario", dados: { formularioId: f.formularioId, campoId: f.campoId, resposta: f.resposta } });
  for (const p of c.pecas) {
    ops.push({ tipo: "material", atividadeId, dados: { clientId: novoClientId(), quantidade: p.quantidade, equipamentoId, produtoId: null, descricao: p.descricao.slice(0, 160), unidade: p.unidade.slice(0, 12) } } as unknown as NovaOperacao);
  }
  const nova = (c.observacao ?? "").trim();
  if (nova) {
    const antes = (e.observacao ?? "").trim();
    op({ tipo: "equipamento", dados: { observacao: (antes ? `${antes}\n${nova}` : nova).slice(0, MAX_OBSERVACAO_EQUIP) } });
  }
  if (c.parado && e.situacao !== "PARADO") op({ tipo: "situacaoEquipamento", dados: dadosDaSituacao(e, { situacao: "PARADO" }) });
  return ops;
}

/** O que a proposta tem para conferir num equipamento (os que já vêm marcados para entrar: os que não pedem toque) */
export function conferenciaInicial(s: EquipamentoContado): { confirmados: Set<string> } {
  return { confirmados: new Set(s.itens.filter((p) => !precisaToque(p)).map((p) => `item:${p.itemId}`).concat(s.campos.filter((f) => !f.umAUm && !f.atual).map((f) => `campo:${f.campoId}`))) };
}


/** "Gravado: 3 respostas, 1 material e a observação." */
export function textoGravados(c: Conferencia): string {
  const n = c.itens.length + c.campos.length + c.tudoNormal.length;
  const partes = [
    n ? (n === 1 ? "1 resposta" : `${n} respostas`) : null,
    c.pecas.length ? (c.pecas.length === 1 ? "1 material" : `${c.pecas.length} materiais`) : null,
    (c.observacao ?? "").trim() ? "a observação" : null,
    c.parado ? "a situação Parado" : null,
  ].filter((p): p is string => !!p);
  if (!partes.length) return "Nada gravado.";
  return `Gravado: ${partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`}.`;
}
