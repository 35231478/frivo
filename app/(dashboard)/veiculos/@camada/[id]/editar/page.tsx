import { Suspense } from "react";
import VeiculosPage from "../../../page";

/**
 * Veículo aberto por um link: a ficha vem num painel (children) e, por baixo dele, a lista de veículos sem filtros,
 * que não recebe clique nem foco. O X do painel leva à lista.
 */
export default function ListaSobVeiculo() {
  return (
    <div inert aria-hidden data-lista-sob-veiculo>
      <Suspense fallback={null}>
        <VeiculosPage searchParams={Promise.resolve({})} />
      </Suspense>
    </div>
  );
}
