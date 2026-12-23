import { SkeletonHeader, SkeletonCards, SkeletonTable } from "@/components/ui/skeleton";
import { segurarEsqueleto } from "@/lib/ui/segurar-esqueleto";

export default async function Loading() {
  await segurarEsqueleto();
  return (
    <div className="space-y-6">
      <SkeletonHeader />
      <SkeletonCards quantidade={4} />
      <SkeletonTable linhas={8} colunas={5} />
    </div>
  );
}
