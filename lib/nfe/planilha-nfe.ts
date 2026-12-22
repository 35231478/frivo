/**
 * NF-e de produto (PR7): as linhas da planilha da aba NF-e (Ações › Exportar planilha), as mesmas colunas da lista e
 * o que a tela mostra por dentro (CPF/CNPJ, natureza, chave). Puro: a rota lê o banco e gera o arquivo.
 */
import { formatarDocumento } from "@/lib/documento";
import { formatarData } from "@/lib/utils";
import { formatarSerieNfe } from "@/lib/nfe/serie-nfe";
import type { NfeLinha } from "@/lib/nfe/central-nfe-server";

export const CABECALHO_PLANILHA_NFE = [
  "Série", "NF", "Emissão", "Cliente/Fornecedor", "CPF/CNPJ", "Tipo", "Natureza", "Situação", "Valor (R$)", "Chave de acesso", "Venda",
] as const;

type Nota = Pick<NfeLinha, "serie" | "numero" | "autorizadaEm" | "criadoEm" | "destNome" | "destCpfCnpj" | "tipo" | "naturezaNome" | "statusLabel" | "valorTotal" | "chave" | "origem">;

export function linhasPlanilhaNfe(notas: readonly Nota[], cortadas = 0): (string | number)[][] {
  const linhas: (string | number)[][] = [[...CABECALHO_PLANILHA_NFE]];
  for (const n of notas) {
    linhas.push([
      formatarSerieNfe(n.serie), n.numero, formatarData(n.autorizadaEm ?? n.criadoEm), n.destNome, formatarDocumento(n.destCpfCnpj),
      n.tipo, n.naturezaNome, n.statusLabel, Math.round(n.valorTotal * 100) / 100, n.chave ?? "", n.origem?.rotulo ?? "",
    ]);
  }
  if (cortadas > 0) linhas.push([`E mais ${cortadas} ${cortadas === 1 ? "nota" : "notas"}: escolha um período menor.`]);
  return linhas;
}
