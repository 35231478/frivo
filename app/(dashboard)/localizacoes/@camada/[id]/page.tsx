import { Suspense } from "react";
import LocalizacoesPage from "../../page";

/** Local aberto por um link: a lista sem filtros fica por baixo do painel, sem clique nem foco */
export default async function ListaSobLocalizacao({ params }: { params: Promise<{ id: string }> }) {
  if ((await params).id === "nova") return null;
  return (
    <div inert aria-hidden data-lista-sob-localizacao>
      <Suspense fallback={null}>
        <LocalizacoesPage searchParams={Promise.resolve({})} />
      </Suspense>
    </div>
  );
}
