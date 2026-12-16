import { SkeletonHeader, SkeletonTable } from "@/components/ui/skeleton";

/** GER-04: a lista de Projetos enquanto carrega */
export default function Loading() {
  return (
    <div className="space-y-6" data-carregando-projetos>
      <SkeletonHeader />
      <SkeletonTable linhas={8} colunas={6} />
    </div>
  );
}
