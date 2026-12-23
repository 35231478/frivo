import type { ReactNode } from "react";
import { CarregandoLista } from "@/components/layout/carregando-lista";
import { MemoriaDaLista } from "@/components/listagem/painel-sobre-lista";

/**
 * A lista de equipamentos e o equipamento por cima dela (como no Field). `camada` fica por cima ou por baixo de
 * `children`:
 *  - equipamento aberto pela lista: `children` continua sendo a lista e `camada` é o painel do equipamento (rota
 *    interceptada `@camada/(.)[id]`, e `(.)[id]/editar` para a edição); a lista fica montada, com filtros e rolagem;
 *  - equipamento aberto por um link (o QR Code, por exemplo): `children` é a ficha (já num painel) e `camada` é a lista
 *    por baixo (`@camada/[id]`);
 *  - qualquer outra página de /equipamentos: `camada` é vazia.
 */
export default function EquipamentosLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-sob-painel><CarregandoLista>{children}</CarregandoLista></div>
      {camada}
      <MemoriaDaLista />
    </>
  );
}
