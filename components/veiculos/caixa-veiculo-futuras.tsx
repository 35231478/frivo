"use client";

import { useEffect, useState } from "react";
import { CaixaOsFuturas } from "@/components/ui/caixa-os-futuras";
import { detalheLevarVeiculo, textoLevarVeiculo, type VeiculoNasFuturas } from "@/lib/veiculos/veiculo-futuras";

/**
 * A pergunta das OS futuras ao trocar o veículo da equipe ou o veículo padrão do colaborador: caixa já marcada, com a
 * quantidade e o veículo que entra. `url` null = o veículo não mudou. `levar` diz se o salvar leva o veículo às OS.
 */
export function useVeiculoNasFuturas(url: string | null) {
  const [dados, setDados] = useState<VeiculoNasFuturas | null>(null);
  const [marcado, setMarcado] = useState(true);
  useEffect(() => {
    setDados(null); setMarcado(true);
    if (!url) return;
    let vivo = true;
    void fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && typeof d?.n === "number" && Array.isArray(d.grupos)) setDados(d); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [url]);
  const caixa = dados?.n ? (
    <CaixaOsFuturas id="veiculo" n={dados.n} marcado={marcado} onChange={setMarcado} texto={() => textoLevarVeiculo(dados)} detalhe={detalheLevarVeiculo(dados)} />
  ) : null;
  return { caixa, levar: !!dados?.n && marcado };
}
