import { SkeletonHeader, SkeletonTable } from "@/components/ui/skeleton";
import { CAMADA } from "@/lib/ui/camadas";
import { cn } from "@/lib/utils";

/** Enquanto o equipamento aberto pela lista carrega, o painel já aparece por cima dela */
export default function CarregandoEquipamento() {
  return (
    <div className={cn("fixed inset-0", CAMADA.painelPagina)} data-painel-lista-carregando>
      <div className="absolute inset-0 bg-ink/40" aria-hidden />
      <div className="absolute inset-y-0 right-0 w-full lg:w-[min(1240px,calc(100%-14rem))] bg-surface-page shadow-elevated p-4 sm:p-6 space-y-6" role="status" aria-label="Carregando o equipamento">
        <SkeletonHeader />
        <SkeletonTable linhas={6} colunas={4} />
      </div>
    </div>
  );
}
