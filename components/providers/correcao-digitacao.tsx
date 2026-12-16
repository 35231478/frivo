"use client";

import { useEffect } from "react";
import { definirLeitorCorrecao } from "@/lib/texto/normalizar";

/**
 * Diz ao navegador se a empresa logada corrige maiúsculas e minúsculas (Configurações › Preferências, ligada de
 * fábrica). O `Input caixa` e os schemas do formulário leem por lib/texto/normalizar; o layout passa o valor lido a
 * cada navegação, então desligar vale na próxima tela, sem sair e entrar.
 */
export function CorrecaoDigitacao({ ligada }: { ligada: boolean }) {
  useEffect(() => {
    definirLeitorCorrecao(() => ligada);
  }, [ligada]);
  return null;
}
