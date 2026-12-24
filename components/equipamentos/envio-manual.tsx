"use client";

import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enviarManualDaTela, novoEnvio, problemaDoArquivo, type Andamento, type EnvioDeManual } from "@/lib/manuais/enviar";
import type { ManualEnviado } from "@/lib/manuais/servidor";

/** O envio do manual nas duas telas (Equipamentos › Manuais e o app): o andamento, o erro e continuar de onde parou */
export function useEnvioDeManual(aoEnviar: (r: ManualEnviado) => void | Promise<void>) {
  const guardado = useRef<EnvioDeManual | null>(null);
  const [andamento, setAndamento] = useState<Andamento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [podeTentar, setPodeTentar] = useState(false);

  async function rodar() {
    const e = guardado.current;
    if (!e || andamento !== null) return;
    setErro(null); setPodeTentar(false); setAndamento(0);
    const r = await enviarManualDaTela(e, setAndamento);
    setAndamento(null);
    if (!r.ok) { setErro(r.erro); setPodeTentar(r.tentar); if (!r.tentar) guardado.current = null; return; }
    guardado.current = null;
    await aoEnviar(r.dados);
  }
  async function enviar(arquivo: File, marca: string, modelo: string) {
    if (andamento !== null) return;
    guardado.current = null; setPodeTentar(false);
    const problema = await problemaDoArquivo(arquivo);
    if (problema) { setErro(problema); return; }
    guardado.current = novoEnvio(arquivo, marca, modelo);
    await rodar();
  }
  return {
    enviar, tentarDeNovo: rodar, andamento, erro, podeTentar, enviando: andamento !== null,
    /** Outro arquivo escolhido, ou um campo que falta: o envio parado sai */
    avisar: (m: string | null) => { guardado.current = null; setPodeTentar(false); setErro(m); },
  };
}

/** A barra enquanto o arquivo sobe e a leitura depois; no erro, o motivo e "Tentar de novo" quando adianta */
export function AndamentoDoManual({ envio }: { envio: ReturnType<typeof useEnvioDeManual> }) {
  const { andamento, erro, podeTentar } = envio;
  if (andamento !== null) {
    const lendo = andamento === "lendo";
    return (
      <div role="status" data-manual-andamento={lendo ? "lendo" : "enviando"}>
        <p className="text-sm text-ink">{lendo ? "Arquivo enviado. Lendo as páginas…" : `Enviando: ${andamento}%`}</p>
        <div className="mt-1 h-2 rounded-full bg-surface-alt overflow-hidden" role="progressbar" aria-label="Envio do manual" aria-valuemin={0} aria-valuemax={100} aria-valuenow={lendo ? 100 : andamento}>
          <div className={`h-full bg-acento transition-all ${lendo ? "animate-pulse" : ""}`} style={{ width: `${lendo ? 100 : andamento}%` }} />
        </div>
      </div>
    );
  }
  if (!erro) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="text-sm text-atrasado-texto" role="alert" data-manual-erro>{erro}</p>
      {podeTentar && (
        <Button type="button" variant="secondary" size="sm" onClick={() => void envio.tentarDeNovo()} data-manual-tentar>
          <RefreshCw className="w-4 h-4" aria-hidden /> Tentar de novo
        </Button>
      )}
    </div>
  );
}
