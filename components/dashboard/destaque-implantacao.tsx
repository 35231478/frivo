import Link from "next/link";
import { HREF_IMPLANTACAO, type Progresso } from "@/lib/implantacao/etapas";

/**
 * Destaque da Implantação no painel, enquanto não chega a 100% (só para quem configura a empresa).
 * Uma faixa só, sem ocupar bloco: o quanto falta e a próxima etapa. Em 100%, some daqui.
 * 16/12 (padrão Conta Azul): cartão branco, sem ícone ilustrativo; o texto diz o progresso e o link leva à próxima etapa.
 */
export function DestaqueImplantacao({ progresso }: { progresso: Progresso }) {
  return (
    <Link href={HREF_IMPLANTACAO} data-implantacao-destaque={progresso.pct}
      className="group flex items-center gap-5 rounded-card border border-surface-border bg-white shadow-card px-5 py-3.5 hover:border-acento/50 transition-colors">
      <span className="min-w-0 flex-1 space-y-2">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm text-ink-muted">
          <span className="font-semibold text-ink mr-1">Implantação</span>
          <span>{progresso.feitas} de {progresso.total} etapas concluídas</span>
          {progresso.proxima && <><span aria-hidden>·</span><span>Próxima: <span className="text-ink">{progresso.proxima.titulo}</span></span></>}
        </span>
        <span className="flex items-center gap-3">
          <span className="block h-1.5 flex-1 rounded-full bg-surface-linha overflow-hidden" aria-hidden>
            <span className="block h-full rounded-full bg-acento" style={{ width: `${progresso.pct}%` }} />
          </span>
          <span className="text-xs font-medium tabular-nums text-ink-muted shrink-0">{progresso.pct}%</span>
        </span>
      </span>
      <span className="text-sm font-medium text-acento group-hover:underline shrink-0">Continuar implantação</span>
    </Link>
  );
}
