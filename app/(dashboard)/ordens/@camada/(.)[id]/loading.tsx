import { SkeletonHeader, SkeletonTable } from "@/components/ui/skeleton";
import { CAMADA } from "@/lib/ui/camadas";
import { cn } from "@/lib/utils";

/** Enquanto a OS aberta pela lista carrega, o painel já aparece por cima dela (na mesma camada do painel) */
export default function CarregandoOs() {
  return (
    <div className={cn("fixed inset-0", CAMADA.painelPagina)} data-painel-os-carregando>
      <div className="absolute inset-0 bg-ink/40" aria-hidden />
      <div className="absolute inset-0 md:inset-4 lg:inset-x-6 bg-surface-page md:rounded-card md:shadow-elevated p-4 sm:p-6 space-y-6" role="status" aria-label="Carregando a OS">
        <SkeletonHeader />
        <SkeletonTable linhas={6} colunas={4} />
      </div>
    </div>
  );
}
