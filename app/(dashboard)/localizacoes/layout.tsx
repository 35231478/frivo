import type { ReactNode } from "react";
import { MemoriaDaLista } from "@/components/listagem/painel-sobre-lista";

/**
 * A lista de localizações e o local por cima dela, como em Clientes e Equipamentos: aberto pela lista, a ficha entra na
 * `camada` (`@camada/(.)[id]`) e a lista fica montada; aberto por um link, a lista vem por baixo (`@camada/[id]`).
 */
export default function LocalizacoesLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-sob-painel>{children}</div>
      {camada}
      <MemoriaDaLista />
    </>
  );
}
