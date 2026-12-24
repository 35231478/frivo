import { Clock } from "lucide-react";
import { AvisoDoLink } from "@/components/public/aviso-do-link";
import type { EmpresaDoLink } from "@/lib/publico/empresa-do-link";
import { textoLinkVencido } from "@/lib/publico/textos-do-link";

/**
 * SEG-12: o link público que passou de 180 dias desde o último envio (lib/publico/validade). Nenhum dado do documento
 * nem do cliente; a empresa e o contato dela, para a pessoa saber a quem pedir. A empresa reenvia e o link volta a abrir.
 */
export function LinkVencido({ empresa }: { empresa: EmpresaDoLink | null }) {
  return <AvisoDoLink icone={<Clock className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />} {...textoLinkVencido(empresa?.nome)} empresa={empresa} data-link-vencido />;
}
