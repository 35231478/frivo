import { Suspense } from "react";
import ColaboradoresPage from "../../../page";

/**
 * Colaborador aberto por um link: a ficha vem num painel (children) e, por baixo dele, a lista de colaboradores sem
 * filtros, que não recebe clique nem foco. O X do painel leva à lista.
 */
export default function ListaSobColaborador() {
  return (
    <div inert aria-hidden data-lista-sob-colaborador>
      <Suspense fallback={null}>
        <ColaboradoresPage searchParams={Promise.resolve({})} />
      </Suspense>
    </div>
  );
}
