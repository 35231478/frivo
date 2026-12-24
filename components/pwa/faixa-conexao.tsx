"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { WifiOff } from "lucide-react";
import { EVENTO_CONEXAO, anotarConexao, conferirConexao, semConexaoDesde } from "@/lib/ui/conexao";
import { formatarData } from "@/lib/utils";

/** Conectada, a tela à vista confere a cada minuto; sem conexão, a cada 15 segundos */
export const CONFERIR_CONEXAO_MS = 60_000;
export const TENTAR_CONEXAO_MS = 15_000;

/**
 * Sistema do escritório: a internet caiu com a tela aberta. A faixa diz desde quando (os números da tela são dessa hora) e,
 * quando a conexão volta, os dados se releem sozinhos. Antes a volta recarregava a página inteira e apagava o que a pessoa
 * estava digitando num formulário. O app do técnico NÃO usa: lá a volta do sinal só dispara a sincronização.
 */
export function FaixaConexao() {
  const roteador = useRouter();
  const [desde, setDesde] = useState<number | null>(null);
  useEffect(() => {
    let estava = semConexaoDesde();
    setDesde(estava);
    const aoMudar = () => {
      const agora = semConexaoDesde();
      if (estava !== null && agora === null) roteador.refresh();
      estava = agora;
      setDesde(agora);
    };
    let ultima = Date.now();
    const conferir = () => { ultima = Date.now(); void conferirConexao(); };
    const relogio = setInterval(() => {
      const espera = semConexaoDesde() === null ? CONFERIR_CONEXAO_MS : TENTAR_CONEXAO_MS;
      if (document.visibilityState === "visible" && Date.now() - ultima >= espera - 500) conferir();
    }, TENTAR_CONEXAO_MS);
    const aoCair = () => anotarConexao(false);
    window.addEventListener(EVENTO_CONEXAO, aoMudar);
    window.addEventListener("offline", aoCair);
    window.addEventListener("online", conferir);
    return () => {
      clearInterval(relogio);
      window.removeEventListener(EVENTO_CONEXAO, aoMudar);
      window.removeEventListener("offline", aoCair);
      window.removeEventListener("online", conferir);
    };
  }, [roteador]);

  if (desde === null) return null;
  return (
    <div role="status" data-faixa-conexao className="flex items-center gap-2 border-b border-atencao/40 bg-atencao-claro px-4 py-2 text-sm font-medium text-atencao-texto print:hidden sm:px-6">
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
      <span>Sem conexão desde {formatarData(new Date(desde), "HH:mm")}. Os dados na tela são dessa hora.</span>
    </div>
  );
}
