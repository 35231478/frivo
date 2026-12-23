import type { ReactNode } from "react";
import { CarregandoLista } from "@/components/layout/carregando-lista";
import { MemoriaDaLista } from "@/components/listagem/painel-sobre-lista";

/**
 * A lista de colaboradores e o colaborador por cima dela (como no Field). `camada` fica por cima ou por baixo de
 * `children`:
 *  - colaborador aberto pela lista: `children` continua sendo a lista e `camada` é a ficha no painel (rota
 *    interceptada `@camada/(.)[id]/editar`); a lista fica montada, com filtros, página e rolagem;
 *  - colaborador aberto por um link: `children` é a ficha (já num painel) e `camada` é a lista por baixo
 *    (`@camada/[id]/editar`);
 *  - qualquer outra página de /colaboradores: `camada` é vazia.
 */
export default function ColaboradoresLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-sob-painel><CarregandoLista>{children}</CarregandoLista></div>
      {camada}
      <MemoriaDaLista />
    </>
  );
}
