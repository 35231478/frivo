"use client";

import { useEffect } from "react";
import { algoDigitado } from "@/lib/ui/algo-digitado";

/**
 * Sistema do escritório: quando a conexão volta, recarrega a página para mostrar os dados atuais
 * (antes era o `reloadOnOnline` do PWA, global). O app do técnico NÃO usa: lá a volta do sinal só
 * dispara a sincronização — recarregar no meio de uma foto ou observação atrapalharia.
 * Com algo digitado e ainda não salvo, também não recarrega: a página ficaria nova e o formulário, vazio.
 */
export function RecarregarAoVoltar() {
  useEffect(() => {
    const recarregar = () => { if (!algoDigitado()) window.location.reload(); };
    window.addEventListener("online", recarregar);
    return () => window.removeEventListener("online", recarregar);
  }, []);
  return null;
}
