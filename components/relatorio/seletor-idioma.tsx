import Link from "next/link";
import { Languages } from "lucide-react";
import { cn } from "@/lib/utils";
import { IDIOMAS_RELATORIO, NOME_IDIOMA, SIGLA_IDIOMA, linkNoIdioma, textosRelatorio, type IdiomaRelatorio } from "@/lib/relatorio-os/idioma";

/**
 * O seletor PT EN ES do alto do relatório, como no Field. Cada sigla é um link para o mesmo relatório no idioma dela
 * (o endereço guarda a escolha, então o link copiado e o PDF saem no mesmo idioma). Não sai na impressão.
 */
export function SeletorIdioma({ base, atual }: { base: string; atual: IdiomaRelatorio }) {
  const t = textosRelatorio(atual);
  return (
    <nav aria-label={t.idioma} className="print:hidden inline-flex items-center gap-1 rounded-lg border border-surface-border bg-white p-0.5" data-seletor-idioma>
      <Languages className="w-4 h-4 text-ink-muted mx-1" aria-hidden />
      {IDIOMAS_RELATORIO.map((i) => (
        <Link
          key={i}
          href={linkNoIdioma(base, i)}
          hrefLang={i}
          title={NOME_IDIOMA[i]}
          aria-current={i === atual ? "true" : undefined}
          replace
          scroll={false}
          className={cn(
            "inline-flex items-center justify-center px-2 py-1 max-md:min-h-[44px] max-md:min-w-[44px] text-xs font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-acento",
            i === atual ? "bg-primary-700 text-white" : "text-ink-muted hover:bg-surface-page hover:text-ink",
          )}
          data-idioma={i}
        >
          {SIGLA_IDIOMA[i]}
        </Link>
      ))}
    </nav>
  );
}
