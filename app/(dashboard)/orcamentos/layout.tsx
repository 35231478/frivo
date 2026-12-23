import type { ReactNode } from "react";
import { CarregandoLista } from "@/components/layout/carregando-lista";
import { MemoriaDaRolagem } from "@/components/os/ficha/painel-os";

/**
 * A lista de Orçamentos e o orçamento por cima dela (Field, op05/op06), como a lista de OS:
 *  - aberto pela lista: `children` continua sendo a lista (com chips, página e rolagem) e `camada` é o painel do
 *    orçamento (rota interceptada `@camada/(.)[id]`); o X volta para ela;
 *  - aberto por um link: `children` é a página do orçamento (já num painel) e `camada` é a lista por baixo;
 *  - qualquer outra página de /orcamentos (Novo, Editar): `camada` é vazia.
 */
export default function OrcamentosLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-orcamentos-sob-painel><CarregandoLista>{children}</CarregandoLista></div>
      {camada}
      <MemoriaDaRolagem />
    </>
  );
}
