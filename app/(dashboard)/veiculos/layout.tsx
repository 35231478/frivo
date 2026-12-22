import type { ReactNode } from "react";
import { MemoriaDaLista } from "@/components/listagem/painel-sobre-lista";

/**
 * A lista de veículos e o veículo por cima dela (como no Field e como em Colaboradores). `camada` fica por cima ou
 * por baixo de `children`:
 *  - veículo aberto pela lista: `children` continua sendo a lista e `camada` é a ficha no painel (rota interceptada
 *    `@camada/(.)[id]/editar`); a lista fica montada, com filtros, página e rolagem;
 *  - veículo aberto por um link (sino, aviso): `children` é a ficha (já num painel) e `camada` é a lista por baixo
 *    (`@camada/[id]/editar`);
 *  - qualquer outra página de /veiculos (novo, checklist): `camada` é vazia.
 */
export default function VeiculosLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-sob-painel>{children}</div>
      {camada}
      <MemoriaDaLista />
    </>
  );
}
