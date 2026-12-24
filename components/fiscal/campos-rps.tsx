"use client";

import { useEffect, useState } from "react";
import { InputData } from "@/components/ui/input-data";
import { Dica } from "@/components/ui/dica";
import { CampoNota } from "@/components/fiscal/nota-layout";
import { erroRpsDaNota, rotuloSerieRps, serieDaEmissao, type NumeracaoRps, type RpsDaNota } from "@/lib/nfse/numeracao-rps";
import { chaveHojeBR } from "@/lib/fuso";
import { cn, formatarData } from "@/lib/utils";

/** O que a pessoa digitou: o número em texto (null = não mexeu, vale o próximo do emissor) e a data */
export interface RpsDigitado { numero: string | null; data: string }
export const rpsInicial = (): RpsDigitado => ({ numero: null, data: chaveHojeBR() });
/** O que vai no pedido da emissão: só o que a pessoa mudou (sem nada mudado, a nota sai como sempre saiu) */
export function rpsParaEnviar(r: RpsDigitado): RpsDaNota | undefined {
  const saida: RpsDaNota = { ...(r.data !== chaveHojeBR() ? { data: r.data } : {}), ...(r.numero !== null ? { numero: r.numero ? Number(r.numero) : NaN } : {}) };
  return Object.keys(saida).length ? saida : undefined;
}
export const erroDoRps = (r: RpsDigitado) => erroRpsDaNota(r.data ? rpsParaEnviar(r) : { data: "" }, chaveHojeBR());

const DICA_NUMERO = "O número do envio à prefeitura (DPS no Padrão Nacional); o da NFS-e vem dela. Já vem o próximo do emissor. Mudar aqui muda a sequência das próximas notas.";
const DICA_DATA = "Vem com hoje. A prefeitura aceita data anterior só dentro do prazo dela; fora dele, recusa a nota. A emissão continua sendo do dia do envio.";
const NO_EMISSOR = "Dado pelo emissor";
const CAMPO = "h-9 w-full rounded-lg border px-3 text-sm tabular-nums focus:outline-none focus:border-acento focus:ring-4 focus:ring-acento/15";

/**
 * RPS, Série e Data do RPS, no começo do editor da nota, como no Conta Azul. O número e a série são lidos do emissor
 * (nada fica guardado no Frivo). Emissor sem resposta, sem série ou com mais de uma: o número é o que ele der.
 */
export function CamposRps({ valor, onChange, somenteVer }: { valor: RpsDigitado; onChange: (r: RpsDigitado) => void; somenteVer: boolean }) {
  const [numeracao, setNumeracao] = useState<(NumeracaoRps & { nacional?: boolean }) | null>(null);
  const [lido, setLido] = useState(false);
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const r = await Promise.resolve(fetch("/api/fiscal/numeracao", { cache: "no-store" })).catch(() => null);
      const d = r?.ok ? await r.json().catch(() => null) : null;
      if (!vivo) return;
      if (Array.isArray(d?.series)) setNumeracao(d);
      setLido(true);
    })();
    return () => { vivo = false; };
  }, []);

  const serie = numeracao ? serieDaEmissao(numeracao) : null;
  const sigla = numeracao?.nacional ? "DPS" : "RPS";
  const erro = erroDoRps(valor);
  const abaixo = serie && valor.numero && !erro && Number(valor.numero) < serie.numero;
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-campos-rps>
      {serie && !somenteVer ? (
        <div className="min-w-0">
          <label htmlFor="rps-numero" className="flex items-center gap-1 text-xs text-ink-muted mb-1">{sigla}<span className="text-atrasado">*</span> <Dica rotulo={sigla} texto={DICA_NUMERO} /></label>
          <input id="rps-numero" inputMode="numeric" autoComplete="off" value={valor.numero ?? String(serie.numero)} data-rps-numero
            onChange={(e) => { const n = e.target.value.replace(/\D/g, ""); onChange({ ...valor, numero: n === String(serie.numero) ? null : n }); }}
            aria-invalid={erro?.campo === "numero" || undefined} className={cn(CAMPO, erro?.campo === "numero" ? "border-atrasado" : "border-surface-border")} />
          {erro?.campo === "numero" ? <p className="text-xs text-atrasado-texto mt-1" data-erro-rps="numero">{erro.erro}</p>
            : abaixo && <p className="text-xs text-atencao-texto mt-1" data-rps-abaixo>Abaixo do próximo ({serie.numero}). A prefeitura recusa número já usado.</p>}
        </div>
      ) : <CampoNota rotulo={sigla} data-rps-numero-lido>{serie ? serie.numero : lido ? NO_EMISSOR : "…"}</CampoNota>}
      <CampoNota rotulo="Série" data-rps-serie>{serie ? rotuloSerieRps(serie.serie) : lido ? NO_EMISSOR : "…"}</CampoNota>
      {somenteVer ? <CampoNota rotulo={`Data do ${sigla}`}>{formatarData(valor.data)}</CampoNota> : (
        <div className="min-w-0" data-rps-data>
          <span className="flex items-center gap-1 text-xs text-ink-muted mb-1">Data do {sigla}<span className="text-atrasado">*</span> <Dica rotulo={`Data do ${sigla}`} texto={DICA_DATA} /></span>
          <InputData value={valor.data} onChange={(data) => onChange({ ...valor, data })} aria-label={`Data do ${sigla}`} />
          {erro?.campo === "data" && <p className="text-xs text-atrasado-texto mt-1" data-erro-rps="data">{erro.erro}</p>}
        </div>
      )}
    </div>
  );
}
