"use client";

import { useEffect, useRef, useState } from "react";
import SignatureCanvas from "react-signature-canvas";
import { Eraser, Loader2, PenLine, RefreshCw } from "lucide-react";
import { CARTAO, LEGENDA } from "@/components/tecnico/grade";
import { toast } from "@/components/ui/avisos";
import { buscarComPrazo } from "@/lib/tecnico/buscar-com-prazo";
import { exportarAssinatura, useAssinaturaPreservada } from "@/lib/assinatura-quadro";
import { MSG_ASSINATURA_TECNICO as MSG_MINHA_ASSINATURA } from "@/lib/colaborador/assinatura";
import { neutro } from "@/lib/ui/tokens";
import { cn } from "@/lib/utils";

const URL_ASSINATURA = "/api/tecnico/assinatura";
const LEGENDA_ASSINATURA = "Vai no relatório, em “Executado por”.";
/** g4-35: o salvar é só com sinal (nada vai para a fila); o desenho fica no quadro para tentar de novo */
export const MSG_SEM_SINAL_ASSINATURA = "Sem sinal. Tente de novo quando o sinal voltar.";
/** g4-36: o mesmo "Sem sinal" do resto do app */
export const MSG_SEM_SINAL_VER_ASSINATURA = "Sem sinal.";

/**
 * g4-35: o desenho ainda não salvo (sem sinal, ou o técnico saiu da tela antes de salvar) fica na memória do app e
 * volta ao quadro quando a tela abre de novo. Salvou: some. Recarregar o app limpa (a assinatura nunca foi enviada).
 */
let rascunhoAssinatura: unknown[] | null = null;
/** Os testes limpam o rascunho entre um caso e outro */
export function esquecerRascunhoAssinatura() { rascunhoAssinatura = null; }

/**
 * T2 (22) — Perfil › "Minha assinatura": o colaborador desenha a assinatura UMA vez (e refaz quando quiser). É a mesma
 * da ficha do escritório e do "Executado por" (R1): cada gravação vira uma linha nova do histórico. A conclusão da OS
 * não pede a assinatura dele; o aceite do cliente continua como é.
 */
export function MinhaAssinatura({ onSalva }: {
  /** A13: o primeiro acesso guiado acompanha (a assinatura salva marca o passo como feito) */
  onSalva?: () => void;
} = {}) {
  const [estado, setEstado] = useState<{ carregando: boolean; erro: boolean; atual: string | null }>({ carregando: true, erro: false, atual: null });
  const [tentativa, setTentativa] = useState(0);
  const [refazendo, setRefazendo] = useState(false);
  useEffect(() => {
    let vivo = true;
    setEstado({ carregando: true, erro: false, atual: null });
    buscarComPrazo(URL_ASSINATURA, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { assinatura: string | null }) => { if (vivo) setEstado({ carregando: false, erro: false, atual: d.assinatura }); })
      .catch(() => { if (vivo) setEstado({ carregando: false, erro: true, atual: null }); });
    return () => { vivo = false; };
  }, [tentativa]);

  if (estado.carregando) return <section className={cn(CARTAO, "p-4")}><Loader2 className="w-4 h-4 animate-spin text-ink-subtle" aria-label="Carregando" /></section>;
  if (estado.erro) {
    return (
      <section className={cn(CARTAO, "p-4 space-y-1")} data-minha-assinatura-erro>
        <p className="text-sm text-ink-muted">{MSG_SEM_SINAL_VER_ASSINATURA}</p>
        <button type="button" onClick={() => setTentativa((n) => n + 1)} className="-ml-1 text-sm font-semibold text-primary-700 inline-flex items-center gap-1 px-1 touch-target">
          <RefreshCw className="w-4 h-4" aria-hidden /> Tentar de novo
        </button>
      </section>
    );
  }
  if (estado.atual && !refazendo) {
    return (
      <section className={cn(CARTAO, "p-4 space-y-3")} data-minha-assinatura>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={estado.atual} alt="Minha assinatura" className="max-h-32 max-w-full mx-auto" data-assinatura-atual />
        <p className={LEGENDA}>{LEGENDA_ASSINATURA}</p>
        <button type="button" onClick={() => setRefazendo(true)} data-refazer-assinatura
          className="w-full rounded-card border border-surface-border bg-white text-ink min-h-[48px] py-3 text-base font-semibold inline-flex items-center justify-center gap-2 touch-target">
          <PenLine className="w-5 h-5" aria-hidden /> Refazer
        </button>
      </section>
    );
  }
  return (
    <QuadroMinhaAssinatura onCancelar={estado.atual ? () => setRefazendo(false) : undefined}
      onSalva={(assinatura) => { setEstado({ carregando: false, erro: false, atual: assinatura }); setRefazendo(false); onSalva?.(); }} />
  );
}

function QuadroMinhaAssinatura({ onSalva, onCancelar }: { onSalva: (assinatura: string) => void; onCancelar?: () => void }) {
  const quadro = useRef<SignatureCanvas | null>(null);
  useAssinaturaPreservada(quadro);
  const [vazio, setVazio] = useState(rascunhoAssinatura === null);
  // g4-35: volta o desenho não salvo; ao sair da tela, guarda o que estiver no quadro (salvo: nada a guardar)
  const salvou = useRef(false);
  useEffect(() => {
    const q = quadro.current;
    if (q && rascunhoAssinatura?.length) {
      try { q.fromData(rascunhoAssinatura as ReturnType<SignatureCanvas["toData"]>); } catch { rascunhoAssinatura = null; setVazio(true); }
    }
    return () => {
      try { if (q) rascunhoAssinatura = salvou.current || q.isEmpty() ? null : q.toData(); } catch { /* quadro já desmontado */ }
    };
  }, []);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function salvar() {
    const q = quadro.current;
    if (!q || q.isEmpty()) { setErro(MSG_MINHA_ASSINATURA); return; }
    setGravando(true); setErro(null);
    try {
      const assinatura = exportarAssinatura(q);
      const r = await fetch(URL_ASSINATURA, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assinatura }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErro(d?.erro ?? MSG_MINHA_ASSINATURA); return; }
      salvou.current = true;
      rascunhoAssinatura = null;
      toast("Assinatura salva.");
      onSalva(assinatura);
    } catch {
      setErro(MSG_SEM_SINAL_ASSINATURA);
    } finally { setGravando(false); }
  }
  return (
    <section className={cn(CARTAO, "p-4 space-y-3")} data-quadro-minha-assinatura>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-ink">Assine com o dedo</span>
        <button type="button" onClick={() => { quadro.current?.clear(); setVazio(true); }} className="text-sm text-ink-muted inline-flex items-center gap-1 min-h-[44px]" data-limpar-minha-assinatura>
          <Eraser className="w-4 h-4" aria-hidden /> Limpar
        </button>
      </div>
      <div className="rounded-lg border border-surface-border overflow-hidden touch-none">
        <SignatureCanvas ref={quadro} clearOnResize={false} penColor={neutro.texto} onEnd={() => { setVazio(false); setErro(null); }}
          canvasProps={{ className: "w-full h-44 bg-white", "aria-label": "Quadro da minha assinatura" } as React.CanvasHTMLAttributes<HTMLCanvasElement>} />
      </div>
      <p className={LEGENDA}>{LEGENDA_ASSINATURA}</p>
      {erro && <p role="alert" className="text-sm text-atrasado" data-erro-minha-assinatura>{erro}</p>}
      <div className={cn("grid gap-2", onCancelar ? "grid-cols-2" : "grid-cols-1")}>
        {onCancelar && (
          <button type="button" onClick={() => { quadro.current?.clear(); onCancelar(); }} disabled={gravando} className="rounded-card border border-surface-border bg-white text-ink min-h-[48px] py-3 text-base font-semibold touch-target">Cancelar</button>
        )}
        <button type="button" onClick={salvar} disabled={gravando || vazio} data-salvar-minha-assinatura
          className="rounded-card bg-primary-600 text-white min-h-[48px] py-3 text-base font-bold disabled:opacity-40 touch-target">Salvar assinatura</button>
      </div>
    </section>
  );
}
