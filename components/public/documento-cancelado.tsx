import { FileX } from "lucide-react";
import { AvisoDoLink } from "@/components/public/aviso-do-link";
import type { EmpresaDoLink } from "@/lib/publico/empresa-do-link";
import { textoCancelado } from "@/lib/publico/textos-do-link";

/**
 * SEG-12: o link público de um documento CANCELADO (orçamento, medição, relatório da OS, pedido de compra, aceite)
 * mostra só isto. Nenhum dado do documento (cliente, CNPJ, endereço, valores); a empresa e o contato dela, como a
 * prévia do link já mostra.
 */
export function DocumentoCancelado({ empresa }: { empresa: EmpresaDoLink | null }) {
  return <AvisoDoLink icone={<FileX className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />} {...textoCancelado(empresa?.nome)} empresa={empresa} data-documento-cancelado />;
}
