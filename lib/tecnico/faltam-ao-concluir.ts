/**
 * Item 14 (D3, 2ª rodada do app) — "FALTAM N" ao concluir pelo menu. "Concluir atividade" é o último item do "Mais
 * ações" (⋯) da OS; com equipamento ainda a fazer, o toque abre antes uma folha curta: o título "Faltam N", a lista dos
 * equipamentos a fazer (cada um um atalho para ele) e "Seguir para concluir" / "Voltar". Sem pendência, vai direto ao
 * Concluir de sempre (ModalConcluir). Um caminho só: a folha só decide se o Concluir abre agora.
 *
 * Regra pura, no aparelho (sem sinal também: retrato + fila, lib/tecnico/offline/estado):
 *  - N conta os equipamentos A FAZER com a mesma regra do "Próximo equipamento" (estado › aFazer): nem atendido e
 *    completo, nem marcado como não atendido (o técnico já decidiu);
 *  - não aparece quando o Concluir já trava (atendido incompleto ou nenhum atendido): o Concluir abre com a trava, que
 *    já lista o que falta — duas folhas seguidas dizendo a mesma coisa, não;
 *  - não aparece com a OS dispensada de equipamento (o tipo não exige, sem tipo, sem o módulo, recorrente sem
 *    equipamento ou justificada): equipamento não é obrigatório, então nada "falta";
 *  - OS só para leitura, pausada (pausa ou impedimento) ou encerrada como não concluída: o menu nem tem o Concluir
 *    (components/tecnico/execucao › concluirNoMenu), e a regra também devolve vazio para a só leitura.
 *
 * A ordem com as fotos mínimas (item 16): primeiro "Faltam N" (os que ficariam sem atender), depois o Concluir, que
 * tem o "Faltam fotos" dos ATENDIDOS abaixo do mínimo (com a permissão para concluir sem elas). As duas listas nunca se
 * cruzam: aqui só entra quem não foi atendido (com o Concluir liberado, todo atendido está completo); lá, só atendido.
 */
import { equipamentosAFazer } from "@/lib/tecnico/offline/estado";
import { textoFaltam } from "@/lib/tecnico/contagem-equipamento";
import type { EquipamentoTela, ExecucaoTela } from "@/lib/tecnico/offline/tipos";

/** Os equipamentos que pedem o "Faltam N" antes do Concluir (vazio = o Concluir abre direto) */
export function pendentesAoConcluir(x: Pick<ExecucaoTela, "equipamentos" | "conclusao" | "bloqueada" | "dispensaEquipamento">): EquipamentoTela[] {
  if (x.bloqueada || x.dispensaEquipamento) return [];
  if (!x.conclusao.ok) return [];
  return equipamentosAFazer(x);
}

/** O título da folha: "Faltam 3" ("Falta 1"), o mesmo texto do "Faltam N" do resto do app */
export const tituloFaltamAoConcluir = (n: number) => textoFaltam(n);

export const ROTULO_FICAM_NAO_ATENDIDOS = "Ficam como não atendidos";
/** g2-39: "Continuar" (antes, "Seguir para concluir") */
export const ROTULO_SEGUIR_PARA_CONCLUIR = "Continuar";
/** g2-39: o (i) curto; tocar num deles abre o equipamento (o cartão já é um botão) */
export const DICA_FALTAM_AO_CONCLUIR = "Entram no relatório como não atendidos. Toque num deles para abrir.";
