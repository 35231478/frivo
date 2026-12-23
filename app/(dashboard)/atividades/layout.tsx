import type { ReactNode } from "react";
import { CarregandoLista } from "@/components/layout/carregando-lista";
import { MemoriaDaRolagem } from "@/components/os/ficha/painel-os";

/**
 * As Atividades e a OS por cima delas (Field, op01/op02), como a lista de OS (app/(dashboard)/ordens/layout.tsx):
 * o Editar navega para /ordens/<id>, que a rota interceptada `@camada/(..)ordens/[id]` mostra num painel por cima;
 * `children` continua sendo a lista, montada, com filtros, página, rolagem e a linha marcada. O X volta para ela.
 */
export default function AtividadesLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-sob-painel><CarregandoLista>{children}</CarregandoLista></div>
      {camada}
      <MemoriaDaRolagem />
    </>
  );
}
