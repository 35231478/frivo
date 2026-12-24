import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";

interface PageHeaderProps {
  title: string;
  description?: string;
  /** Explicação da tela no ⓘ ao lado do título (Princípio 7) */
  dica?: ReactNode;
  backHref: string;
  actions?: ReactNode;
  /** As ações são só um botão de ícone (o ⋮): no celular ficam na linha do título, sem abrir uma linha vazia */
  acaoCurta?: boolean;
}

export function PageHeader({ title, description, dica, backHref, actions, acaoCurta }: PageHeaderProps) {
  return (
    // No celular as ações descem para a linha de baixo, à direita, em vez de passar da borda (o título leva a linha
    // inteira); no computador, quando cabem, ficam na mesma linha como antes
    <div className={cn("flex items-start justify-between mb-6 gap-x-4 gap-y-3", acaoCurta ? "flex-nowrap sm:flex-wrap" : "flex-wrap")}>
      <div className="flex items-start gap-3 min-w-0">
        <Link
          href={backHref}
          aria-label="Voltar"
          data-voltar
          className="alvo-44 mt-1 p-2 rounded-lg text-ink-muted hover:text-acento hover:bg-white transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="font-display text-2xl font-bold text-ink tracking-tight">
            {title}
            {dica && <Dica texto={dica} rotulo={title} className="ml-1.5" lado="direita" />}
          </h1>
          {description && <p className="text-sm text-ink-muted mt-1">{description}</p>}
        </div>
      </div>
      {actions && <div data-acoes-cabecalho className={cn("flex flex-wrap items-center justify-end gap-2 sm:shrink-0", acaoCurta ? "max-sm:shrink-0" : "max-sm:w-full")}>{actions}</div>}
    </div>
  );
}
