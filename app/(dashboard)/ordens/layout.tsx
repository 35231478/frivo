import type { ReactNode } from "react";
import { MemoriaDaRolagem } from "@/components/os/ficha/painel-os";

/**
 * A lista de OS e a OS por cima dela (Field, parte 1b). `camada` é o que fica por cima ou por baixo de `children`:
 *  - OS aberta pela lista: `children` continua sendo a lista e `camada` é o painel da OS (rota interceptada
 *    `@camada/(.)[id]`); a lista fica montada, com filtros, página e rolagem;
 *  - OS aberta por um link: `children` é a página da OS (já num painel) e `camada` é a lista por baixo
 *    (`@camada/[id]`);
 *  - qualquer outra página de /ordens: `camada` é vazia.
 */
export default function OrdensLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-sob-painel>{children}</div>
      {camada}
      <MemoriaDaRolagem />
    </>
  );
}
