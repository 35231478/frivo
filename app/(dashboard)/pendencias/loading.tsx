import { Skeleton } from "@/components/ui/skeleton";

/** GER-04: Pendências enquanto conta o sino (título, total e as áreas em duas colunas) */
export default function Loading() {
  return (
    <div className="space-y-5" data-carregando-pendencias>
      <div className="space-y-2">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card-padded space-y-4">
            <Skeleton className="h-4 w-32" />
            {Array.from({ length: 3 }).map((_, j) => (
              <div key={j} className="flex items-center gap-3">
                <Skeleton className="w-5 h-5 rounded-full" />
                <Skeleton className="h-4 flex-1" />
                <Skeleton className="h-5 w-8" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
