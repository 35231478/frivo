import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { hrefDadosIbsCbs } from "@/lib/navegacao/configuracoes";

const TEXTO_AVISO_IBSCBS = "Reforma tributária: a partir de janeiro de 2027, a NFS-e pede dois dados novos da empresa (regime do IBS/CBS e código da atividade do Simples Nacional).";

/**
 * O aviso fino no topo (como o do Conta Azul): aparece enquanto faltar algum dado do IBS/CBS e a empresa
 * tiver NFS-e configurada. Some sozinho quando os dois dados são salvos em Configurações › Dados fiscais.
 */
export function AvisoIbsCbs() {
  return (
    <div role="status" data-aviso-ibscbs
      className="flex items-center gap-2 border-b border-atencao/30 bg-atencao-claro px-4 sm:px-6 py-1.5 text-xs text-atencao-texto print:hidden">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{TEXTO_AVISO_IBSCBS}</span>
      <Link href={hrefDadosIbsCbs()} className="shrink-0 font-semibold underline-offset-2 hover:underline" data-aviso-ibscbs-link>Preencher agora</Link>
    </div>
  );
}
