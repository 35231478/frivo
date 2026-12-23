"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { MSG_IMAGEM_INVALIDA } from "@/lib/chat/imagem-conversa-cliente";
import { AJUSTE_INICIAL, arrastarLogo, recorteDaLogo, saidaDaLogo, semRecorte, ZOOM_MAXIMO, type AjusteLogo, type FormatoLogo } from "@/lib/empresa/recorte-logo";
import { cn } from "@/lib/utils";

const FORMATOS: { id: FormatoLogo; rotulo: string }[] = [{ id: "original", rotulo: "Original" }, { id: "quadrado", rotulo: "Quadrado" }];
const PASSO_TECLA = 12;
/** O mesmo limite de PUT /api/empresa/logo */
const LIMITE_LOGO = 2 * 1024 * 1024;

/**
 * Recortar e posicionar a logo antes de gravar: formato, aproximação e arrastar (mouse, dedo ou setas). Nada é enviado
 * antes do Salvar. A saída é PNG, para manter o fundo transparente.
 */
export function RecortarLogo({ arquivo, salvando, onCancelar, onSalvar }: { arquivo: File | null; salvando: boolean; onCancelar: () => void; onSalvar: (imagem: File) => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [erro, setErro] = useState("");
  const [a, setA] = useState<AjusteLogo>(AJUSTE_INICIAL);
  const tela = useRef<HTMLCanvasElement>(null);
  const ponto = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setImg(null); setErro(""); setA(AJUSTE_INICIAL);
    if (!arquivo) return;
    const url = URL.createObjectURL(arquivo);
    const i = new Image();
    let vivo = true;
    i.onload = () => { if (!vivo) return; if (i.naturalWidth) setImg(i); else setErro(MSG_IMAGEM_INVALIDA); };
    i.onerror = () => { if (vivo) setErro(MSG_IMAGEM_INVALIDA); };
    i.src = url;
    return () => { vivo = false; URL.revokeObjectURL(url); };
  }, [arquivo]);

  const r = img ? recorteDaLogo(img.naturalWidth, img.naturalHeight, a) : null;
  useEffect(() => {
    const c = tela.current;
    if (!c || !img || !r) return;
    const s = saidaDaLogo(r);
    c.width = s.w; c.height = s.h;
    c.getContext("2d")?.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, s.w, s.h);
  });

  const mover = (dx: number, dy: number) => {
    if (img) setA((v) => arrastarLogo(img.naturalWidth, img.naturalHeight, v, dx, dy, tela.current?.clientWidth ?? 1));
  };
  function salvar() {
    if (!arquivo || !img) return;
    if (semRecorte(img.naturalWidth, img.naturalHeight, a)) { onSalvar(arquivo); return; }
    // Foto recortada em PNG pode passar do limite: nesse caso, sai em JPEG
    const entregar = (b: Blob | null, nome: string) => (b ? onSalvar(new File([b], nome, { type: b.type })) : setErro(MSG_IMAGEM_INVALIDA));
    tela.current?.toBlob((png) => {
      if (png && png.size <= LIMITE_LOGO) entregar(png, "logo.png");
      else tela.current?.toBlob((jpg) => entregar(jpg, "logo.jpg"), "image/jpeg", 0.9);
    }, "image/png");
  }

  return (
    <Modal aberto={!!arquivo} onFechar={onCancelar} titulo="Recortar a logo">
      <div className="space-y-4" data-recortar-logo>
        {erro ? <p role="alert" className="text-sm text-atrasado-texto">{erro}</p> : (
          <>
            <div className="flex items-center justify-center h-64 rounded-lg border border-surface-border bg-surface-alt p-3">
              {img && (
                <canvas ref={tela} tabIndex={0} role="img" aria-label="Recorte da logo: as setas movem a imagem" data-quadro-logo
                  className="max-w-full max-h-full bg-white border border-surface-border cursor-move touch-none focus:outline-none focus:ring-4 focus:ring-primary-500/20"
                  onPointerDown={(e) => { ponto.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
                  onPointerMove={(e) => { const p = ponto.current; if (!p) return; mover(e.clientX - p.x, e.clientY - p.y); ponto.current = { x: e.clientX, y: e.clientY }; }}
                  onPointerUp={() => { ponto.current = null; }} onPointerCancel={() => { ponto.current = null; }}
                  onKeyDown={(e) => {
                    const d = ({ ArrowLeft: [PASSO_TECLA, 0], ArrowRight: [-PASSO_TECLA, 0], ArrowUp: [0, PASSO_TECLA], ArrowDown: [0, -PASSO_TECLA] } as Record<string, [number, number]>)[e.key];
                    if (d) { e.preventDefault(); mover(d[0], d[1]); }
                  }} />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <div role="radiogroup" aria-label="Formato" className="inline-flex rounded-lg border border-surface-border overflow-hidden">
                {FORMATOS.map((f) => (
                  <button key={f.id} type="button" role="radio" aria-checked={a.formato === f.id} data-formato-logo={f.id}
                    onClick={() => setA((v) => ({ ...v, formato: f.id }))}
                    className={cn("px-3 min-h-9 text-sm", a.formato === f.id ? "bg-primary-50 text-primary-700 font-semibold" : "bg-white text-ink-muted hover:text-ink")}>{f.rotulo}</button>
                ))}
              </div>
              <label className="flex items-center gap-3 text-sm text-ink flex-1 min-w-[12rem]">
                Aproximar
                <input type="range" min={1} max={ZOOM_MAXIMO} step={0.05} value={a.zoom} onChange={(e) => setA((v) => ({ ...v, zoom: Number(e.target.value) }))}
                  className="flex-1 accent-primary-600" data-zoom-logo data-sem-aviso />
              </label>
            </div>
          </>
        )}
        <div className="flex justify-between gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onCancelar} disabled={salvando}>Cancelar</Button>
          <Button type="button" onClick={salvar} loading={salvando} disabled={!img || !!erro} data-salvar-logo>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}
