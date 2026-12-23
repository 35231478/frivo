"use client";

import { useEffect, useReducer } from "react";
import { vigiarPedacos } from "@/lib/navegacao/soltar-troca";

/** Não desenha nada: atualiza a si mesmo quando a tela nova chega, para a troca não ficar presa (lib/navegacao/soltar-troca) */
export function SoltarTrocaDeTela() {
  const [, atualizar] = useReducer((n: number) => n + 1, 0);
  useEffect(() => vigiarPedacos(atualizar), []);
  return null;
}
