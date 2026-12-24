import type { ReactNode } from "react";
import { MemoriaDaRolagem } from "@/components/os/ficha/painel-os";

/**
 * As Solicitações e a OS por cima delas, como em Atividades (app/(dashboard)/atividades/layout.tsx): "Abrir a OS"
 * navega para /ordens/<id>, que a rota interceptada `@camada/(..)ordens/[id]` mostra num painel; o X volta para a solicitação.
 */
export default function SolicitacoesLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-sob-painel>{children}</div>
      {camada}
      <MemoriaDaRolagem />
    </>
  );
}
