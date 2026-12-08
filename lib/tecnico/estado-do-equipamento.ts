/**
 * Item 17 (pedido do Edione) — o ESTADO do equipamento no chip do cartão, um jeito só em toda lista do app:
 *   A fazer (neutro) · Em andamento (azul) · Feito (verde, com ✓) · Atenção (âmbar) · Parado (vermelho) · Não atendido (cinza).
 * Atenção e Parado são a SITUAÇÃO que o técnico marcou (ou, no feito, a que o checklist sugere: a mesma do relatório);
 * o resto vem do andamento. Puro (sem React): vale no aparelho, sem sinal.
 */
import type { EquipamentoTela } from "@/lib/tecnico/offline/tipos";
import { mexido, naoAtendido } from "@/lib/tecnico/offline/estado";
import { situacaoNaTela } from "@/lib/tecnico/situacao-equipamento";
import { contagemDoEquipamento, textoFaltam } from "@/lib/tecnico/contagem-equipamento";
import { textoFaltaFotos } from "@/lib/tecnico/fotos-minimas";
import { textoFaltas, type FaltasEquipamento } from "@/lib/execucao/pendencias";

export type EstadoEquipamento = "a-fazer" | "andamento" | "feito" | "atencao" | "parado" | "nao-atendido";

export const ROTULO_ESTADO_EQUIPAMENTO: Record<EstadoEquipamento, string> = {
  "a-fazer": "A fazer", andamento: "Em andamento", feito: "Feito", atencao: "Atenção", parado: "Parado", "nao-atendido": "Não atendido",
};

/**
 * O estado do chip. A situação escolhida pelo técnico vale assim que ele marca (Parado no meio do serviço já aparece
 * na lista); no equipamento feito e completo sem escolha, vale a sugerida pelo checklist (Atenção quando algum item
 * pediu atenção), como o relatório lê.
 */
export function estadoDoEquipamento(e: EquipamentoTela): EstadoEquipamento {
  if (naoAtendido(e)) return "nao-atendido";
  const s = situacaoNaTela(e);
  const marcada = e.completo ? s.marcada : s.escolhida;
  if (marcada === "PARADO") return "parado";
  if (marcada === "COM_RESTRICAO") return "atencao";
  // Item 14 (D3): "Feito" só o ATENDIDO e completo (a mesma regra do "a fazer": lib/tecnico/offline/estado › aFazer). O
  // equipamento sem checklist nasce "completo" (nada falta) e aparecia "Feito" sem ninguém ter tocado nele — no "Faltam
  // N", a folha dos a fazer, ele dizia "Feito"
  if (!e.feito && !mexido(e)) return "a-fazer";
  // Item 16 (2ª rodada): abaixo das fotos mínimas do tipo de OS, ainda não é "Feito"
  if (e.feito && e.completo && !e.fotosFaltam) return "feito";
  return "andamento";
}

/**
 * g2-40: o que falta num equipamento na trava do Concluir, UM item por linha e com a primeira letra maiúscula ("Foto em
 * “Dreno desobstruído”", "Observação em …", "O que está acontecendo"). O texto de cada parte é o mesmo do escritório
 * (lib/execucao/pendencias › textoFaltas, chamado parte a parte): só a quebra muda.
 */
export function faltasEmLinhas(f: FaltasEquipamento): string[] {
  const vazio: FaltasEquipamento = { semResposta: [], semFoto: [], semObservacao: [], formulario: null };
  const partes: FaltasEquipamento[] = [
    { ...vazio, semResposta: f.semResposta }, { ...vazio, semFoto: f.semFoto }, { ...vazio, semObservacao: f.semObservacao },
    { ...vazio, formulario: f.formulario }, { ...vazio, situacao: f.situacao },
  ];
  return partes.map(textoFaltas).filter(Boolean).map((t) => t.charAt(0).toUpperCase() + t.slice(1));
}

/**
 * g2-01/g2-40: nas listas do Concluir (trava e fotos mínimas) o que falta já vem em linhas embaixo do equipamento; o chip
 * "Em andamento" ao lado contradiz a linha e sai. Atenção, Parado e os outros estados continuam no chip.
 */
export function estadoAoLadoDaFalta(e: EquipamentoTela): EstadoEquipamento | null {
  const s = estadoDoEquipamento(e);
  return s === "andamento" ? null : s;
}

/**
 * Varredura g2-01: o que falta no equipamento ATENDIDO que ainda não é "Feito" — a mesma conta da tela do equipamento
 * ("Falta 1", contagemDoEquipamento) e, completo, a das fotos mínimas ("Sem foto de antes e de depois"). A regra do
 * que conta como feito não muda (estadoDoEquipamento); só o que já era calculado passa a aparecer na lista. Vazio = nada
 * a mostrar (a fazer, não atendido, ou feito e completo). Com as duas faltas, as duas linhas (o checklist primeiro).
 */
export function faltaNoAtendido(e: EquipamentoTela): string[] {
  if (!e.feito || naoAtendido(e)) return [];
  const faltas: string[] = [];
  if (!e.completo) faltas.push(textoFaltam(contagemDoEquipamento(e).faltam));
  if (e.fotosFaltam) faltas.push(textoFaltaFotos(e.fotosFaltam));
  return faltas;
}
