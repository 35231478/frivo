/**
 * DOCUMENTOS DA FATURA do contrato com órgão público ou Sistema S: o que o fiscal pede junto da nota para pagar — as
 * certidões de regularidade em dia, o relatório mensal do contrato e a ART. Regra pura (servidor, tela e testes).
 * Nada é cadastrado aqui: as certidões são as de Documentos da empresa; a ART, a do contrato; o relatório sai na hora.
 */
import { tipoDocumento } from "@/lib/documentos-empresa/tipos";
import { situacaoDocumento, textoValidade } from "@/lib/documentos-empresa/regras";

/** As certidões que o órgão confere em todo pagamento, na ordem em que costumam ser pedidas */
export const CERTIDOES_DO_PAGAMENTO = ["CND_FEDERAL", "CND_ESTADUAL", "CND_MUNICIPAL", "CRF_FGTS", "CNDT"] as const;

export type SituacaoDaFatura = "PRONTO" | "VENCENDO" | "FALTA";
export interface DocumentoDaFatura {
  chave: string; nome: string; situacao: SituacaoDaFatura;
  /** A validade ou por que não vai ("venceu há 3 dias", "sem arquivo", "não cadastrada") */
  detalhe: string;
  /** Onde ver ou corrigir */
  href: string | null;
}

export interface CertidaoAtual { id: string; tipo: string; validoAte: Date | string | null; temArquivo: boolean }

/** A melhor de cada tipo: a que está em dia e tem arquivo; entre elas, a que vale por mais tempo */
export function certidoesDaFatura(atuais: readonly CertidaoAtual[], avisoDias: number, agora = new Date()): (DocumentoDaFatura & { id: string | null })[] {
  return CERTIDOES_DO_PAGAMENTO.map((tipo) => {
    const nome = tipoDocumento(tipo)?.nome ?? tipo;
    const candidatas = atuais.filter((d) => d.tipo === tipo).map((d) => ({ ...d, ...situacaoDocumento(d.validoAte, false, avisoDias, agora) }))
      .sort((a, b) => Number(b.situacao !== "VENCIDO") - Number(a.situacao !== "VENCIDO") || Number(b.temArquivo) - Number(a.temArquivo) || (b.dias ?? Infinity) - (a.dias ?? Infinity));
    const d = candidatas[0], base = { chave: tipo, nome, href: "/documentos-empresa" };
    if (!d) return { ...base, id: null, situacao: "FALTA", detalhe: "não cadastrada" };
    if (d.situacao === "VENCIDO") return { ...base, id: null, situacao: "FALTA", detalhe: textoValidade(d.dias) };
    if (!d.temArquivo) return { ...base, id: null, situacao: "FALTA", detalhe: "sem arquivo" };
    return { ...base, id: d.id, situacao: d.situacao === "VENCENDO" ? "VENCENDO" : "PRONTO", detalhe: textoValidade(d.dias) || "sem data de validade" };
  });
}

/** "5 de 7 prontos": a certidão que está para vencer ainda vale */
export function resumoDosDocumentos(docs: readonly Pick<DocumentoDaFatura, "situacao">[]): { prontos: number; total: number; faltam: number } {
  const faltam = docs.filter((d) => d.situacao === "FALTA").length;
  return { prontos: docs.length - faltam, total: docs.length, faltam };
}
