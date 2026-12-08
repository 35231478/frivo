import { Skeleton, SkeletonCards } from "@/components/ui/skeleton";

/** GER-04: o Projeto enquanto carrega (cabeçalho, abas e os números da obra) */
export default function Loading() {
  return (
    <div className="max-w-6xl mx-auto space-y-6" data-carregando-projeto>
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-72 max-w-full" />
      </div>
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-24 shrink-0 rounded-lg" />
        ))}
      </div>
      <SkeletonCards quantidade={4} />
      <div className="card-padded space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-4 w-full" />
        ))}
      </div>
    </div>
  );
}
