import { Skeleton } from "@/components/ui/skeleton";

/** O esqueleto da Visão geral: o topo, as duas faixas de números e a linha dos três painéis */
export default function Loading() {
  return (
    <div className="max-w-6xl mx-auto space-y-7">
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-9 w-56" />
      </div>
      {Array.from({ length: 2 }).map((_, i) => (
        <div key={i} className="space-y-3">
          <Skeleton className="h-4 w-28" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, j) => <Skeleton key={j} className="h-28" />)}
          </div>
        </div>
      ))}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-72" />)}
      </div>
    </div>
  );
}
