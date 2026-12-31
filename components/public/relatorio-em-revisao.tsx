import { Clock } from "lucide-react";
import { AvisoDoLink } from "@/components/public/aviso-do-link";
import type { EmpresaDoLink } from "@/lib/publico/empresa-do-link";
import { textoRelatorioEmRevisao } from "@/lib/publico/textos-do-link";

/** O link do relatório que ainda espera a assinatura do responsável técnico: nenhum dado do serviço, só a empresa */
export function RelatorioEmRevisao({ empresa }: { empresa: EmpresaDoLink | null }) {
  return <AvisoDoLink icone={<Clock className="w-12 h-12 text-ink-subtle mb-4" aria-hidden />} {...textoRelatorioEmRevisao(empresa?.nome)} empresa={empresa} data-relatorio-em-revisao />;
}
