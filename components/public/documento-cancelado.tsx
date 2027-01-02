import { FileClock, FileX } from "lucide-react";
import { AvisoDoLink } from "@/components/public/aviso-do-link";
import type { EmpresaDoLink } from "@/lib/publico/empresa-do-link";
import { textoCancelado, textoEmRevisao, type DocumentoDoLink } from "@/lib/publico/textos-do-link";

/**
 * SEG-12: o link público de um documento CANCELADO (orçamento, medição, relatório da OS, pedido de compra, aceite)
 * mostra só isto. Nenhum dado do documento (cliente, CNPJ, endereço, valores); a empresa e o contato dela, como a
 * prévia do link já mostra.
 */
export function DocumentoCancelado({ empresa }: { empresa: EmpresaDoLink | null }) {
  return <AvisoDoLink icone={<FileX className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />} {...textoCancelado(empresa?.nome)} empresa={empresa} data-documento-cancelado />;
}

/** O desconto do orçamento espera aprovação (lib/orcamentos/aprovacao-desconto): o link e o PDF não mostram nada dele */
export function OrcamentoEmRevisao({ empresa }: { empresa: EmpresaDoLink | null }) {
  return <AvisoDoLink icone={<FileClock className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />} {...textoEmRevisao(empresa?.nome)} empresa={empresa} data-orcamento-em-revisao />;
}

/** O documento em rascunho (lib/publico/rascunho-server): quem não é da empresa vê só isto */
export function DocumentoEmRevisao({ empresa, tipo }: { empresa: EmpresaDoLink | null; tipo: DocumentoDoLink }) {
  return <AvisoDoLink icone={<FileClock className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />} {...textoEmRevisao(empresa?.nome, tipo)} empresa={empresa} data-documento-em-revisao />;
}
