import type { ReactNode } from "react";
import { MemoriaDaRolagem } from "@/components/os/ficha/painel-os";

/**
 * As Atividades do dia e a OS por cima delas, como em Atividades (app/(dashboard)/atividades/layout.tsx): tocar na visita
 * navega para /ordens/<id>, que a rota interceptada `@camada/(..)ordens/[id]` mostra num painel; o X volta para o dia.
 */
export default function AtividadesDoDiaLayout({ children, camada }: { children: ReactNode; camada: ReactNode }) {
  return (
    <>
      <div className="contents" data-lista-sob-painel>{children}</div>
      {camada}
      <MemoriaDaRolagem />
    </>
  );
}
