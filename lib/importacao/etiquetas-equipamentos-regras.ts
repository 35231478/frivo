/**
 * IMPORTAÇÃO "ETIQUETAS QR DOS EQUIPAMENTOS" — o que a TELA também usa (sem nada de servidor): nomes, limites, situações
 * e o formato da análise. A análise em si está em lib/importacao/etiquetas-equipamentos.
 */
import type { LugarDaLinha } from "@/lib/importacao/planilha-equipamentos";

/** A "entidade" do lote (Implantação › Importações) e dos itens dele (cada item é o id da etiqueta criada) */
export const ENTIDADE_ETIQUETAS = "etiquetasEquipamentos";
export const NOME_ETIQUETAS = { singular: "etiqueta QR de equipamento", plural: "etiquetas QR dos equipamentos", titulo: "Etiquetas QR dos equipamentos" } as const;
export const MAX_LINHAS_ETIQUETAS = 5000;
/** Linhas por requisição ao gravar (nada é baixado: cabe bem mais que nas fotos) */
export const TAMANHO_LOTE_ETIQUETAS = 100;

export type SituacaoEtiqueta = "achado" | "nao_achado" | "repetido" | "ja_tem" | "em_uso" | "invalido";
export const ROTULO_SITUACAO_ETIQUETA: Record<SituacaoEtiqueta, string> = {
  achado: "Achados", nao_achado: "Não achados", repetido: "Número repetido", ja_tem: "Já tem etiqueta", em_uso: "QR Code em uso", invalido: "QR Code com erro",
};

export interface LinhaEtiqueta extends LugarDaLinha {
  situacao: SituacaoEtiqueta;
  /** Por que não é "achado" */
  motivo?: string;
  chave: string;
  /** O que veio na coluna qr_code */
  qr: string;
  /** O UUID, em minúsculas: o que vai para a etiqueta */
  uuid?: string;
  equipamentoId?: string;
  /** "Daikin FTX — Sala 201 (série LGX-0001)" */
  equipamento?: string;
  /** O equipamento já tem exatamente esta etiqueta (planilha enviada de novo) */
  jaImportada?: boolean;
}

export interface AnaliseEtiquetas {
  linhas: LinhaEtiqueta[];
  resumo: Record<SituacaoEtiqueta, number> & { total: number };
  colunasIgnoradas: string[];
  /** Linhas sem QR Code: puladas, sem virar erro */
  puladas: number;
  /** Abas sem as colunas da planilha */
  abasIgnoradas: string[];
}
