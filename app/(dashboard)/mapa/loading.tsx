import { Skeleton } from "@/components/ui/skeleton";

/** GER-04: o Mapa enquanto lê as posições (mesma grade da tela: mapa e a lista ao lado, ou abaixo no celular) */
export default function Loading() {
  return (
    <div className="space-y-4" data-carregando-mapa>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-28 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Skeleton className="h-[55vh] min-h-[20rem] max-h-[34rem] lg:max-h-none lg:h-[calc(100vh-13rem)] rounded-card" />
        <div className="card-padded space-y-4">
          <Skeleton className="h-4 w-24" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="w-9 h-9 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
