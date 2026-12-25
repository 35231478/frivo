/**
 * IMPORTAÇÃO "FOTOS DOS EQUIPAMENTOS" — o que a TELA também usa (sem nada de servidor): nomes, limites, situações e o
 * formato da análise. A análise em si está em lib/importacao/fotos-equipamentos.
 */
import type { LugarDaLinha } from "@/lib/importacao/planilha-equipamentos";

/** A "entidade" do lote (Implantação › Importações) e dos itens dele */
export const ENTIDADE_FOTOS = "fotosEquipamentos";
export const NOME_FOTOS = { singular: "foto de equipamento", plural: "fotos de equipamentos", titulo: "Fotos dos equipamentos" } as const;
/** O mesmo teto do cadastro (lib/validations: equipamentoSchema.fotos) */
export const MAX_FOTOS_EQUIPAMENTO = 5;
export const MAX_LINHAS_FOTOS = 3000;
/** Linhas por requisição ao gravar (cada uma baixa uma imagem de até 5 MB em até 10 s) */
export const TAMANHO_LOTE_FOTOS = 6;

export type SituacaoFoto = "achado" | "nao_achado" | "repetido" | "link_erro" | "sem_espaco";
export const ROTULO_SITUACAO_FOTO: Record<SituacaoFoto, string> = {
  achado: "Achados", nao_achado: "Não achados", repetido: "Repetidos", link_erro: "Link com erro", sem_espaco: "Sem espaço (5 fotos)",
};

export interface LinhaFoto extends LugarDaLinha {
  situacao: SituacaoFoto;
  /** Por que não é "achado" (para a tela e a planilha de erros) */
  motivo?: string;
  chave: string;
  url: string;
  equipamentoId?: string;
  /** "Daikin FTX — Sala 201 (série LGX-0001)" */
  equipamento?: string;
  /** Hash curto do link (identifica "a mesma foto" entre importações) */
  hashLink?: string;
  /** Esta foto já foi importada antes e continua no equipamento */
  jaImportada?: boolean;
}

export interface AnaliseFotos {
  linhas: LinhaFoto[];
  resumo: Record<SituacaoFoto, number> & { total: number };
  colunasIgnoradas: string[];
  /** Linhas sem foto: puladas, sem virar erro */
  puladas: number;
  /** Abas sem as colunas da planilha */
  abasIgnoradas: string[];
}

