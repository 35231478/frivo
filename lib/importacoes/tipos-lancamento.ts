/**
 * IMPORTAÇÕES — os tipos, as abas e os filtros que a tela e o servidor usam (sem leitor de XML, para não ir ao navegador).
 */
import type { LeituraDocumento } from "@/lib/financeiro/documento-despesa";

export const TIPOS_LANCAMENTO = ["DESPESA", "RECEITA"] as const;
export type TipoLancamentoFila = (typeof TIPOS_LANCAMENTO)[number];
export const ehTipoLancamento = (v: unknown): v is TipoLancamentoFila => v === "DESPESA" || v === "RECEITA";
export const ROTULO_LANCAMENTO: Record<TipoLancamentoFila, string> = { DESPESA: "Despesa", RECEITA: "Receita" };

/** Quantos lançamentos de um arquivo só a leitura traz, no máximo */
export const MAX_LANCAMENTOS_POR_ARQUIVO = 40;

/* ───────── As abas da tela ───────── */

/** Além das situações (Pendentes, Lançados e Descartados), as duas telas de ajuste, como no Conta Azul */
export const TELAS_AJUSTE = [{ id: "automacoes", rotulo: "Automações" }, { id: "integracoes", rotulo: "Integrações" }] as const;
export type TelaAjuste = (typeof TELAS_AJUSTE)[number]["id"];
export const telaDeAjuste = (v: string | null | undefined): TelaAjuste | null => TELAS_AJUSTE.find((t) => t.id === v)?.id ?? null;

/* ───────── Filtrar por tipo de documento ───────── */

export const FILTROS_TIPO = [
  { id: "NFE", rotulo: "NF-e (produto)" }, { id: "NFSE", rotulo: "NFS-e (serviço)" }, { id: "BOLETO", rotulo: "Boleto" },
  { id: "RECIBO", rotulo: "Recibo" }, { id: "OUTRO", rotulo: "Outro" }, { id: "NAO_LIDO", rotulo: "Não lido" },
] as const;
export type FiltroTipo = (typeof FILTROS_TIPO)[number]["id"];
export const filtroTipo = (v: string | null | undefined): FiltroTipo | null => FILTROS_TIPO.find((f) => f.id === v)?.id ?? null;

/** Quem aparece na linha: quem emitiu, na despesa; o cliente, na receita */
export const contraparteDaLeitura = (l: LeituraDocumento, tipo: TipoLancamentoFila) =>
  tipo === "RECEITA" ? { nome: l.destinatarioNome ?? null, documento: l.destinatarioDocumento } : { nome: l.fornecedorNome, documento: l.fornecedorDocumento };
