import { SkeletonHeader, SkeletonTable } from "@/components/ui/skeleton";
import { segurarEsqueleto } from "@/lib/ui/segurar-esqueleto";

export default async function Loading() {
  await segurarEsqueleto();
  return (
    <div className="space-y-6">
      <SkeletonHeader />
      <SkeletonTable linhas={10} colunas={6} />
    </div>
  );
}
