"use client";

import { useRef } from "react";
import { Camera, Images, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { avisoKm, lerKm } from "@/lib/veiculos/hodometro";

export interface ValorHodometro { texto: string; foto: string | null; semLeitura: boolean }
export const HODOMETRO_VAZIO: ValorHodometro = { texto: "", foto: null, semLeitura: false };

/** O que falta para enviar; null = pode. A leitura fora da sequência só avisa. */
export function faltaHodometro(v: ValorHodometro): string | null {
  if (v.semLeitura) return null;
  if (!v.texto.trim()) return "Informe a quilometragem do painel.";
  return lerKm(v.texto) === null ? "Quilometragem inválida. Use só números." : null;
}

/**
 * A quilometragem no checklist diário do app: o número do painel, a foto opcional (câmera ou galeria) e o aviso quando é
 * menor que a leitura anterior ou alto demais. O painel sem leitura não prende o colaborador: a caixa libera o envio.
 */
export function CampoHodometro({ valor, onChange, anterior, anteriorDia = null, dia, fotoEnviada = false, reduzirFoto, onErro }: {
  valor: ValorHodometro; onChange: (v: ValorHodometro) => void; anterior: number | null; anteriorDia?: string | null;
  /** O dia da leitura ("2026-12-24") */
  dia: string;
  /** Na correção, a foto já enviada continua */
  fotoEnviada?: boolean; reduzirFoto: (arquivo: File) => Promise<string>; onErro: (m: string) => void;
}) {
  const camera = useRef<HTMLInputElement>(null), galeria = useRef<HTMLInputElement>(null);
  const km = valor.semLeitura ? null : lerKm(valor.texto);
  const aviso = km === null || anterior === null ? null : avisoKm({ km, dia }, { km: anterior, dia: anteriorDia });
  function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    reduzirFoto(arquivo).then((foto) => onChange({ ...valor, foto })).catch(() => onErro("Não foi possível usar esta foto. Tente de novo."));
  }
  const botao = "inline-flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-lg border border-surface-border bg-white text-sm font-semibold text-ink";
  return (
    <div className="bg-white rounded-card border border-surface-border p-4 space-y-3" data-hodometro>
      <label className="block space-y-1">
        <span className="text-sm font-medium text-ink">Quilometragem do painel{!valor.semLeitura && <span className="text-atrasado" aria-hidden>*</span>}</span>
        <Input value={valor.texto} onChange={(e) => onChange({ ...valor, texto: e.target.value })} inputMode="numeric" autoComplete="off" maxLength={12}
          disabled={valor.semLeitura} placeholder={anterior != null ? `Anterior: ${anterior.toLocaleString("pt-BR")}` : "Ex.: 45.230"} aria-describedby={aviso ? "aviso-hodometro" : undefined} data-hodometro-km />
      </label>
      {aviso && <p id="aviso-hodometro" role="status" className="text-sm text-atencao-texto bg-atencao-claro rounded-lg px-3 py-2" data-hodometro-aviso>{aviso} Confira o número.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <input ref={camera} type="file" accept="image/*" capture="environment" onChange={escolher} className="hidden" aria-label="Tirar foto do painel" />
        <input ref={galeria} type="file" accept="image/*" onChange={escolher} className="hidden" aria-label="Escolher foto do painel" data-hodometro-arquivo />
        {valor.foto ? (
          <span className="relative inline-block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={valor.foto} alt="Foto do painel" className="w-20 h-20 rounded-lg object-cover border border-surface-border" data-hodometro-foto />
            <button type="button" onClick={() => onChange({ ...valor, foto: null })} aria-label="Excluir a foto do painel"
              className="absolute -top-3 -right-3 inline-flex items-center justify-center w-11 h-11 text-atrasado"><X className="w-5 h-5 rounded-full bg-white border border-surface-border p-0.5" aria-hidden /></button>
          </span>
        ) : (
          <>
            <button type="button" onClick={() => camera.current?.click()} className={botao}><Camera className="w-4 h-4" aria-hidden /> {fotoEnviada ? "Trocar foto" : "Foto do painel"}</button>
            <button type="button" onClick={() => galeria.current?.click()} className={botao}><Images className="w-4 h-4" aria-hidden /> Galeria</button>
            <span className="text-xs text-ink-muted">{fotoEnviada ? "Foto já enviada" : "Opcional"}</span>
          </>
        )}
      </div>
      <label className="flex items-center gap-2 min-h-[44px] text-sm text-ink">
        <input type="checkbox" checked={valor.semLeitura} onChange={(e) => onChange({ ...valor, semLeitura: e.target.checked })} className="w-5 h-5 accent-acento" data-hodometro-sem-leitura />
        Painel sem leitura
      </label>
    </div>
  );
}
