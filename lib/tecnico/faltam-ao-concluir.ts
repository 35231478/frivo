/**
 * P-07 (varredura do app, g2-37) — "ANTES DE CONCLUIR": uma folha só com tudo o que falta ao tocar em Concluir. Antes
 * eram folhas em sequência ("Falta 1" › "Continuar" › "Faltam fotos") e o bloqueio só aparecia no fim. Agora o Concluir
 * (components/tecnico/execucao › ModalConcluir) abre primeiro esta lista, com um atalho em cada item:
 *  - Falta para concluir: o atendido com pendência (a trava de sempre, lib/execucao/pendencias) ou nenhum atendido (a
 *    trava sem equipamento, com a justificativa de quem pode concluir OS); o atalho abre o equipamento;
 *  - Ficam como não atendidos: os equipamentos a fazer ainda não atendidos (só aviso, como antes); o atalho abre o
 *    equipamento;
 *  - Faltam fotos: os atendidos abaixo das fotos mínimas do tipo de OS (item 16); o atalho abre o equipamento já na
 *    etapa das fotos;
 *  - Materiais: o passo Materiais ainda a confirmar (A17); o atalho abre o passo, no próprio Concluir.
 *
 * As regras de sempre, só juntas numa folha (nada novo trava nem deixa de travar):
 *  - o atendido com pendência e o "nenhum atendido" sem justificativa travam para todos;
 *  - as fotos travam para quem não tem a permissão "Concluir sem as fotos mínimas"; quem tem vê "Concluir mesmo assim";
 *  - o a fazer só avisa: "Continuar" para todos;
 *  - o material a confirmar trava no passo Materiais, como antes (sozinho, nem abre a folha: o passo já é o Concluir).
 *
 * Regra pura, no aparelho (sem sinal também: retrato + fila, lib/tecnico/offline/estado).
 */
import { equipamentosAFazer } from "@/lib/tecnico/offline/estado";
import type { EquipamentoTela, ExecucaoTela } from "@/lib/tecnico/offline/tipos";

/**
 * Os equipamentos a fazer que ficariam como NÃO ATENDIDOS: a regra do "Próximo equipamento" (estado › aFazer), sem o
 * atendido com pendência (esse está em "Falta para concluir"). Vazio com a OS só para leitura, dispensada de
 * equipamento (o tipo não exige, sem tipo, sem o módulo, recorrente sem equipamento ou justificada: nada "falta") ou
 * sem nenhum atendido (a trava sem equipamento já diz o que fazer).
 */
export function pendentesAoConcluir(x: Pick<ExecucaoTela, "equipamentos" | "conclusao" | "bloqueada" | "dispensaEquipamento">): EquipamentoTela[] {
  if (x.bloqueada || x.dispensaEquipamento || x.conclusao.semEquipamento) return [];
  return equipamentosAFazer(x).filter((e) => !e.feito);
}

export interface AntesDeConcluir {
  /** Atendidos com pendência (os ids da trava, na ordem dela) */
  incompletos: number;
  /** Nenhum atendido e sem a justificativa */
  semEquipamento: boolean;
  /** A fazer, que ficam como não atendidos */
  naoAtendidos: number;
  /** Salas atendidas sem as fotos mínimas */
  fotos: number;
  /** O passo Materiais a confirmar */
  materiais: boolean;
  podePularFotos: boolean;
}

/** A folha abre? Só o material a confirmar não abre (o passo Materiais já está no Concluir) */
export const pedeFolhaAntes = (a: AntesDeConcluir) => a.incompletos > 0 || a.semEquipamento || a.naoAtendidos > 0 || a.fotos > 0;

/** O que segura a conclusão para quem está com o aparelho (sem saída na folha) */
export const travaAntes = (a: AntesDeConcluir) => a.incompletos > 0 || a.semEquipamento || (a.fotos > 0 && !a.podePularFotos);

/**
 * O botão de seguir da folha: "Concluir mesmo assim" (fotos faltando, com a permissão), "Continuar" (só o aviso dos
 * não atendidos) ou nenhum (algo trava; o material a confirmar se resolve no passo, pelo atalho)
 */
export function seguirDaFolha(a: AntesDeConcluir): "mesmo-assim" | "continuar" | null {
  if (travaAntes(a)) return null;
  if (a.fotos > 0) return "mesmo-assim";
  return a.naoAtendidos > 0 ? "continuar" : null;
}

/** "Tirar as fotos" (g2-38) é o botão principal quando só as fotos travam (sem a permissão) */
export const soFotosTravam = (a: AntesDeConcluir) => a.fotos > 0 && !a.podePularFotos && !a.incompletos && !a.semEquipamento;

export const TITULO_ANTES_DE_CONCLUIR = "Antes de concluir";
/** g2-40: o título da trava (antes, "Ainda não dá para concluir:" em vermelho) */
export const TITULO_FALTA_PARA_CONCLUIR = "Falta para concluir";
export const ROTULO_FICAM_NAO_ATENDIDOS = "Ficam como não atendidos";
/** g2-39: "Continuar" (antes, "Seguir para concluir") */
export const ROTULO_SEGUIR_PARA_CONCLUIR = "Continuar";
/** g2-39: o (i) curto; tocar num deles abre o equipamento (o cartão já é um botão) */
export const DICA_FALTAM_AO_CONCLUIR = "Entram no relatório como não atendidos. Toque num deles para abrir.";
export const TITULO_MATERIAIS_ANTES = "Materiais";
/** O atalho do material a confirmar: abre o passo Materiais do Concluir */
export const ROTULO_ATALHO_MATERIAIS = "Confirmar os materiais";
