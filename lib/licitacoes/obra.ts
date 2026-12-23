/**
 * Licitações › Execução: a obra que nasce da licitação ganha, já preenchida. Arquivo puro (tela e testes).
 *  - Título: o número e o objeto (até 160 caracteres, o limite da obra).
 *  - Valor fechado: o valor ganho na disputa; o período: a assinatura e a validade da ata, quando houver.
 *  - O responsável da licitação segue para a obra.
 */
import type { ProjetoFormDados } from "@/components/projetos/projeto-gaveta";

export const TITULO_OBRA_MAX = 160;

export function obraDaLicitacao(l: {
  numero: string; objeto: string; clienteId: string | null; valorProposta: number | null; responsavelId: string | null;
  ataAssinadaEm: string | null; ataValidaAte: string | null;
}): ProjetoFormDados {
  const titulo = `${l.numero}: ${l.objeto}`.replace(/\s+/g, " ").trim();
  return {
    titulo: titulo.length > TITULO_OBRA_MAX ? `${titulo.slice(0, TITULO_OBRA_MAX - 1).trimEnd()}…` : titulo,
    descricao: null,
    clienteId: l.clienteId ?? "",
    unidadeId: null,
    responsavelId: l.responsavelId,
    dataInicio: l.ataAssinadaEm,
    dataFim: l.ataValidaAte,
    valorFechado: l.valorProposta != null && l.valorProposta > 0 ? l.valorProposta : null,
  };
}
