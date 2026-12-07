/**
 * "PRECISA DE ORÇAMENTO" JÁ MARCADO PELA SITUAÇÃO (item 4 da 2ª rodada do app). Puro: aparelho (sem sinal) e testes.
 *
 *  - No Concluir do app, "Precisa de orçamento" já vem marcado quando algum equipamento da atividade ficou em Atenção
 *    ou Parado. A situação é a que o relatório mostra (`situacaoNaTela(...).marcada` = lib/relatorio-os/situacao ›
 *    situacaoEfetiva): a informada pelo técnico (inclusive a gravada sem sinal, ainda na fila: a tela já a aplica) ou,
 *    sem ela, a do checklist (algo em Atenção ou medição fora da faixa). O equipamento não atendido não conta.
 *  - Configuração do tipo de OS (tipos_os.orcamento_pela_situacao, padrão de fábrica ligado; OS sem tipo, ligado):
 *    desligada, a caixa vem desmarcada, como antes. Tipo que já pede orçamento ao concluir: só o aviso, nada muda.
 *  - O técnico desmarca: fica desmarcado. A decisão dele fica guardada no aparelho por atividade (fechar e reabrir o
 *    Concluir não remarca), até concluir. Marcar de novo apaga a decisão.
 *  - É só a caixa da tela: o que sobe é a marcação que estiver na caixa ao tocar em Concluir (o caminho do item 23).
 */
import { comDefeito, ROTULO_SITUACAO } from "@/lib/relatorio-os/situacao";
import { situacaoNaTela } from "@/lib/tecnico/situacao-equipamento";
import type { ExecucaoTela } from "@/lib/tecnico/offline/tipos";

/** Não atendido: a mesma regra da tela (lib/tecnico/offline/estado › naoAtendido) */
const naoAtendido = (e: ExecucaoTela["equipamentos"][number]) => !e.feito && !!(e.observacao ?? "").trim();

/** Quantos equipamentos (fora os não atendidos) estão em Atenção e quantos Parados */
export function defeitosDaAtividade(x: Pick<ExecucaoTela, "equipamentos">): { atencao: number; parados: number } {
  let atencao = 0, parados = 0;
  for (const e of x.equipamentos ?? []) {
    if (naoAtendido(e)) continue;
    const s = situacaoNaTela(e).marcada;
    if (!comDefeito(s)) continue;
    if (s === "PARADO") parados++; else atencao++;
  }
  return { atencao, parados };
}

/** A sugestão vale nesta atividade? (tipo com a opção ligada, que não pede orçamento ao concluir, e algum com defeito) */
export function sugereOrcamento(x: Pick<ExecucaoTela, "equipamentos" | "orcamento">): boolean {
  if (!x.orcamento?.pelaSituacao || x.orcamento.aoConcluir) return false;
  const d = defeitosDaAtividade(x);
  return d.atencao + d.parados > 0;
}

/** O porquê em rótulo e número, sem frase: "1 em Atenção", "2 em Atenção, 1 Parado", "2 Parados" */
export function textoDefeitos(d: { atencao: number; parados: number }): string {
  return [
    d.atencao > 0 && `${d.atencao} em ${ROTULO_SITUACAO.COM_RESTRICAO}`,
    d.parados > 0 && `${d.parados} ${d.parados === 1 ? ROTULO_SITUACAO.PARADO : `${ROTULO_SITUACAO.PARADO}s`}`,
  ].filter(Boolean).join(", ");
}

/**
 * "O técnico desmarcou a sugestão": guardado no aparelho por atividade (sem armazenamento, vale enquanto o app está
 * aberto). Apagado ao marcar de novo e ao concluir.
 */
export const DESMARCOU_ORCAMENTO = "frivo:orcamento-desmarcado:";
const memoria = new Set<string>();
export function desmarcouOrcamento(atividadeId: string): boolean {
  const chave = DESMARCOU_ORCAMENTO + atividadeId;
  try { if (globalThis.localStorage?.getItem(chave) === "1") return true; } catch { /* sem armazenamento */ }
  return memoria.has(chave);
}
export function guardarDesmarcouOrcamento(atividadeId: string, desmarcou: boolean): void {
  const chave = DESMARCOU_ORCAMENTO + atividadeId;
  if (desmarcou) memoria.add(chave); else memoria.delete(chave);
  try {
    if (desmarcou) globalThis.localStorage?.setItem(chave, "1"); else globalThis.localStorage?.removeItem(chave);
  } catch { /* sem armazenamento */ }
}
