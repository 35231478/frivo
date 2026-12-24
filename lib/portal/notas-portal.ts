/**
 * PC2-18: as notas fiscais no portal (Faturas). O cliente vê a NFS-e que a empresa emitiu para ele, com o PDF
 * e o XML. Só a nota autorizada (ou cancelada depois) em PRODUÇÃO: a de homologação é teste, sem valor fiscal.
 * Os arquivos vêm do PlugNotas pelo nosso servidor (o token nunca vai para o navegador).
 */
import { numeroFatura } from "@/lib/faturamento/fatura";
import { rotuloDaOs } from "@/lib/os/rotulo";

/** As notas que o cliente vê: autorizada ou cancelada depois de autorizada (as duas têm PDF e XML) */
export const STATUS_NOTA_PORTAL = ["CONCLUIDO", "CANCELADO"] as const;
/** Só a nota de produção: a de homologação é teste */
export const AMBIENTE_NOTA_PORTAL = "PRODUCAO";
/** Quantas notas a seção mostra (as mais recentes) */
export const NOTAS_NO_PORTAL = 24;

export const TITULO_NOTAS = "Notas fiscais";
export const VAZIO_NOTAS = "Nenhuma nota fiscal emitida.";
export const MSG_NOTA_SEM_PERMISSAO = "Sem permissão para ver as notas fiscais. Fale com a empresa.";
export const MSG_NOTA_NAO_ENCONTRADA = "Nota fiscal não encontrada. Atualize a página.";
export const MSG_NOTA_SEM_RESPOSTA = "Não foi possível carregar o arquivo da nota agora. Tente de novo em instantes.";

export type TipoArquivoNota = "pdf" | "xml";

/** O tipo pedido na URL: só "xml" é XML; o resto é o PDF */
export const tipoDoArquivo = (v: string | null | undefined): TipoArquivoNota => (v === "xml" ? "xml" : "pdf");

/** O link do PDF ou do XML no portal */
export const linkArquivoNota = (id: string, tipo: TipoArquivoNota) => `/api/portal/notas-fiscais/${encodeURIComponent(id)}/arquivo?tipo=${tipo}`;

/** O nome do arquivo baixado: "nfse-123.pdf" */
export const nomeArquivoNota = (numero: string | null, id: string, tipo: TipoArquivoNota) =>
  `nfse-${(numero ?? id).replace(/[^\w.-]+/g, "")}.${tipo}`;

export interface NotaDoPortal {
  id: string;
  numero: string | null;
  status: string;
  autorizadaEm: Date | null;
  criadoEm: Date;
  valorServicos: unknown;
  medicao?: { numero: string } | null;
  ordemServico?: { numero: string } | null;
}

export interface LinhaNota {
  id: string;
  titulo: string;
  apoio: string;
  /** Data da autorização (ou do envio, se faltar) */
  data: Date;
  valor: number;
  /** Só a cancelada leva selo (tom do StatusPill) */
  situacao: { texto: string; tom: "previsto" } | null;
  pdf: string;
  xml: string;
}

/** "NFS-e 123" (sem número ainda: só "NFS-e") */
export const tituloDaNota = (numero: string | null) => (numero?.trim() ? `NFS-e ${numero.trim()}` : "NFS-e");

/** De onde a nota saiu, na língua do cliente: "Fatura 21" ou "OS 1234" */
export function referenciaDaNota(n: Pick<NotaDoPortal, "medicao" | "ordemServico">): string | null {
  if (n.medicao?.numero) return `Fatura ${numeroFatura(n.medicao.numero)}`;
  if (n.ordemServico?.numero) return rotuloDaOs(n.ordemServico.numero);
  return null;
}

export function linhasDeNotas(notas: readonly NotaDoPortal[], formatarData: (d: Date) => string): LinhaNota[] {
  return notas.map((n) => {
    const data = n.autorizadaEm ?? n.criadoEm;
    const ref = referenciaDaNota(n);
    return {
      id: n.id,
      titulo: tituloDaNota(n.numero),
      apoio: [`Emitida em ${formatarData(data)}`, ref].filter(Boolean).join(" · "),
      data,
      valor: Number(n.valorServicos),
      situacao: n.status === "CANCELADO" ? { texto: "Cancelada", tom: "previsto" } : null,
      pdf: linkArquivoNota(n.id, "pdf"),
      xml: linkArquivoNota(n.id, "xml"),
    };
  });
}
