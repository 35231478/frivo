import type { ReactNode } from "react";
import { CarregandoLista } from "@/components/layout/carregando-lista";
import { MemoriaDaLista } from "@/components/listagem/painel-sobre-lista";

/**
 * A lista de clientes e o cliente por cima dela (como no Field). `camada` fica por cima ou por baixo de `children`:
 *  - cliente aberto pela lista: `children` continua sendo a lista e `camada` é o painel do cliente (rota interceptada
 *    `@camada/(.)[id]`, e `(.)[id]/editar` para a edição); a lista fica montada, com filtros, página e rolagem;
 *  - cliente aberto por um link: `children` é a ficha (já num painel) e `camada` é a lista por baixo (`@camada/[id]`);
 *  - qualquer outra página de /clientes: `camada` é vazia.
 */
export default function ClientesLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-sob-painel><CarregandoLista>{children}</CarregandoLista></div>
      {camada}
      <MemoriaDaLista />
    </>
  );
}
