"use client";

import { useEffect } from "react";
import { ajustarFolhas } from "@/lib/documentos/folhas-impressao";

/** Mede o documento ao abrir a página: quem imprime pelo navegador (Ctrl+P) também leva a última folha ajustada */
export function AjusteFolhas() {
  useEffect(() => { void ajustarFolhas(); }, []);
  return null;
}
