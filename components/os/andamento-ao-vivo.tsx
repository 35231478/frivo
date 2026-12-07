"use client";

/**
 * A19 NO ESCRITÓRIO: o "Em andamento" ao vivo, com o MESMO componente de estado do app
 * (components/tecnico/estado-linha › PontoEstado, só importado): o ponto verde que pulsa e o tempo decorrido ao
 * lado ("Em andamento há 1h12"). O tempo anda sozinho na tela (a cada 30 s), sem recarregar a página.
 * Quem decide se aparece é quem chama (lib/os/andamento-ao-vivo › inicioAoVivo e a chave da empresa).
 */
import { useEffect, useState } from "react";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { TIQUE_AO_VIVO_MS, textoDecorrido } from "@/lib/os/andamento-ao-vivo";

export function AndamentoAoVivo({ desde, className, ...dados }: { desde: string; className?: string } & Record<`data-${string}`, string | undefined>) {
  // O relógio só existe no navegador: o servidor manda sem o tempo e ele entra logo depois (sem diferença na hidratação)
  const [agora, setAgora] = useState<number | null>(null);
  useEffect(() => {
    setAgora(Date.now());
    const t = setInterval(() => setAgora(Date.now()), TIQUE_AO_VIVO_MS);
    return () => clearInterval(t);
  }, [desde]);
  return (
    <PontoEstado tom="em-curso" rotulo="Em andamento" pulsa detalhe={agora === null ? null : textoDecorrido(desde, agora)}
      className={className} {...dados} data-andamento-ao-vivo={desde} />
  );
}
