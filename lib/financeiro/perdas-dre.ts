/**
 * D-13 (aprovada pelo Edione): a perda de contas a receber entra na DRE de competência como despesa, numa linha
 * própria ("Perdas com contas a receber", em 08 Outras despesas: as despesas não operacionais do Conta Azul, 23/12), no
 * mês em que a conta foi dada como perda, pelo valor que continua perdido (valor_perda). A receita original fica onde estava (a perda não a estorna); o resultado
 * passa a mostrar o que de fato não vai entrar. Na recuperação parcial, o que o cliente pagou sai da perda e o resto
 * continua perda (lib/financeiro/perda-estorno-server).
 * Recuperada depois que o mês da perda fechou, a perda fica inteira no mês dela e o que o cliente pagou entra no mês do
 * recebimento, na categoria "Perdas recuperadas" do mesmo grupo. A Visão de caixa não muda: perda não é dinheiro.
 *
 * Como as retenções (categoriasDeRetencao), é um grupo da DRE que não é do plano da empresa: o centro de custo e o
 * rateio por centro vêm da conta (dividirPelosRateios, só centros), então a DRE por centro mostra a perda de cada um.
 */
import type { CategoriaDre, MovimentoDre } from "@/lib/financeiro/dre";

export const GRUPO_PERDAS_DRE = "perdas-receber";
export const CATEGORIA_PERDAS_DRE = `${GRUPO_PERDAS_DRE}:contas`;
export const ROTULO_GRUPO_PERDAS_DRE = "Perdas com contas a receber";
export const ROTULO_CATEGORIA_PERDAS_DRE = "Contas dadas como perda";
export const CATEGORIA_RECUPERADAS_DRE = `${GRUPO_PERDAS_DRE}:recuperadas`;
export const ROTULO_CATEGORIA_RECUPERADAS_DRE = "Perdas recuperadas";

/** O grupo e a categoria da perda: código 4.11.99 = 08 Outras despesas (não operacionais), depois dos grupos do plano */
export function categoriasDePerda(): CategoriaDre[] {
  return [
    { id: GRUPO_PERDAS_DRE, nome: ROTULO_GRUPO_PERDAS_DRE, grupo: true, codigo: "4.11.99", rotulo: ROTULO_GRUPO_PERDAS_DRE },
    { id: CATEGORIA_PERDAS_DRE, nome: ROTULO_CATEGORIA_PERDAS_DRE, grupoId: GRUPO_PERDAS_DRE },
    { id: CATEGORIA_RECUPERADAS_DRE, nome: ROTULO_CATEGORIA_RECUPERADAS_DRE, grupoId: GRUPO_PERDAS_DRE },
  ];
}

export interface PerdaDaConta {
  contaId: string; dia: string; valor: number; centroCustoId: string | null;
  /** O que o cliente pagou depois que o mês da perda fechou: soma de volta, no dia do recebimento */
  recuperada?: boolean;
  /** A conta, para a lista dos lançamentos do valor */
  numero?: string; descricao?: string; cliente?: string;
}

/** Uma despesa por conta em perda e uma entrada por recuperação (sem valor, nada) */
export function movimentosDePerda(perdas: readonly PerdaDaConta[]): MovimentoDre[] {
  return perdas.filter((p) => p.valor > 0).map((p) => ({
    tipo: p.recuperada ? "ENTRADA" : "SAIDA", dia: p.dia, valor: p.valor, categoriaId: p.recuperada ? CATEGORIA_RECUPERADAS_DRE : CATEGORIA_PERDAS_DRE, centroCustoId: p.centroCustoId,
  }));
}
