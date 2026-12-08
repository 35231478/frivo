"use client";

/**
 * A1 — os grupos ANTES e DEPOIS do equipamento (antes e depois automático), com a contagem e a CORREÇÃO do grupo:
 *  - arrastando a foto de um grupo para o outro (mouse: arrasta direto; toque: segura um instante e arrasta — o toque
 *    curto e o deslize continuam rolando a tela);
 *  - sem arrasto (acessível): tocar na foto abre a folha com "Mover para Depois" / "Mover para Antes".
 * As duas chamam o mesmo `onMover` (a operação `fotoMomento`). A câmera e o "Iniciar limpeza" ficam na tela do
 * equipamento; as regras, em lib/tecnico/camera-antes-depois.
 */
import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";
import { ITEM_MENU_OS } from "@/components/tecnico/os-moldura";
import { FotosDoEquipamento, srcFoto } from "@/components/tecnico/fotos-equipamento";
import { podeMexerNaTela } from "@/lib/tecnico/autoria";
import { MOMENTOS, ROTULO_GRUPO, fotosDoGrupo, outroMomento, rotuloMover, type MomentoFoto } from "@/lib/tecnico/camera-antes-depois";
import type { FotoTela } from "@/lib/tecnico/offline/tipos";

/** Toque: quanto tempo segurar para a foto "soltar" e seguir o dedo; mexer antes disso é rolar a tela */
export const SEGURAR_MS = 300;
/** Mouse: quanto mexer (px) para virar arrasto (menos que isso é um clique) */
const LIMIAR_PX = 6;

/** O grupo sob o ponto (pela caixa de cada grupo na tela); null = fora dos dois */
export function grupoNoPonto(zonas: Partial<Record<MomentoFoto, HTMLElement | null>>, x: number, y: number): MomentoFoto | null {
  for (const m of MOMENTOS) {
    const r = zonas[m]?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return m;
  }
  return null;
}

interface Arrasto { foto: FotoTela; de: MomentoFoto; x: number; y: number }
/** A mesma foto (a tela recria os objetos a cada leitura do aparelho: compara pela chave) */
const mesmaFoto = (a: FotoTela | undefined, b: FotoTela) => !!a && (a.clientId ?? a.id) === (b.clientId ?? b.id);

export function GruposAntesDepois({ fotos, onMover, onRemover, onLegenda }: {
  fotos: FotoTela[];
  /** Mover de grupo; ausente = só leitura (atividade encerrada) */
  onMover?: (f: FotoTela, para: MomentoFoto) => void;
  onRemover?: (f: FotoTela) => void;
  onLegenda?: (f: FotoTela, legenda: string) => void;
}) {
  const zonas = useRef<Partial<Record<MomentoFoto, HTMLElement | null>>>({});
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const [alvo, setAlvo] = useState<MomentoFoto | null>(null);
  const [menu, setMenu] = useState<{ foto: FotoTela; de: MomentoFoto } | null>(null);
  // O gesto em andamento (fora do estado: os ouvintes da janela leem o valor de agora)
  const gesto = useRef<{ foto: FotoTela; de: MomentoFoto; x0: number; y0: number; ativo: boolean; tipo: string; timer: number | null } | null>(null);
  const engolirClique = useRef(false);
  const moverRef = useRef(onMover);
  moverRef.current = onMover;

  useEffect(() => {
    const fim = () => {
      const g = gesto.current;
      if (g?.timer) window.clearTimeout(g.timer);
      gesto.current = null;
      setArrasto(null); setAlvo(null);
    };
    const aoMover = (ev: PointerEvent) => {
      const g = gesto.current;
      if (!g) return;
      if (!g.ativo) {
        const longe = Math.hypot(ev.clientX - g.x0, ev.clientY - g.y0);
        // Mouse: mexeu, arrasta. Toque: mexeu antes de soltar a foto = está rolando a tela (não é arrasto)
        if (g.tipo === "mouse" && longe >= LIMIAR_PX) g.ativo = true;
        else { if (g.tipo !== "mouse" && longe > 10) fim(); return; }
      }
      setArrasto({ foto: g.foto, de: g.de, x: ev.clientX, y: ev.clientY });
      setAlvo(grupoNoPonto(zonas.current, ev.clientX, ev.clientY));
    };
    const aoSoltar = (ev: PointerEvent) => {
      const g = gesto.current;
      if (!g) return;
      if (g.ativo) {
        engolirClique.current = true;
        const para = grupoNoPonto(zonas.current, ev.clientX, ev.clientY);
        if (para && para !== g.de) moverRef.current?.(g.foto, para);
      }
      fim();
    };
    // Com a foto "solta" no dedo, a tela não rola (o toque passa a ser o arrasto)
    const segurarRolagem = (ev: TouchEvent) => { if (gesto.current?.ativo) ev.preventDefault(); };
    window.addEventListener("pointermove", aoMover);
    window.addEventListener("pointerup", aoSoltar);
    window.addEventListener("pointercancel", fim);
    document.addEventListener("touchmove", segurarRolagem, { passive: false });
    return () => {
      window.removeEventListener("pointermove", aoMover);
      window.removeEventListener("pointerup", aoSoltar);
      window.removeEventListener("pointercancel", fim);
      document.removeEventListener("touchmove", segurarRolagem);
      fim();
    };
  }, []);

  function apertar(ev: React.PointerEvent, foto: FotoTela, de: MomentoFoto) {
    engolirClique.current = false;
    if (!onMover || (ev.pointerType === "mouse" && ev.button !== 0)) return;
    const g = { foto, de, x0: ev.clientX, y0: ev.clientY, ativo: false, tipo: ev.pointerType || "mouse", timer: null as number | null };
    if (g.tipo !== "mouse") {
      // Toque: segurou parado, a foto solta e passa a seguir o dedo
      g.timer = window.setTimeout(() => {
        if (gesto.current !== g) return;
        g.ativo = true;
        setArrasto({ foto, de, x: g.x0, y: g.y0 });
        setAlvo(de);
      }, SEGURAR_MS);
    }
    gesto.current = g;
  }

  const sobreFoto = (de: MomentoFoto) => (f: FotoTela, i: number) => (onMover && podeMexerNaTela(f) ? (
    <button type="button" aria-label={`Foto ${i + 1} de ${ROTULO_GRUPO[de]}: mover para ${ROTULO_GRUPO[outroMomento(de)]}`} aria-haspopup="dialog"
      data-foto-grupo={de} data-arrastando={mesmaFoto(arrasto?.foto, f) || undefined}
      onPointerDown={(ev) => apertar(ev, f, de)}
      onClick={() => { if (engolirClique.current) { engolirClique.current = false; return; } setMenu({ foto: f, de }); }}
      onContextMenu={(ev) => ev.preventDefault()}
      className={cn("absolute top-0 left-0 !mt-0 w-20 h-20 rounded-lg select-none [-webkit-touch-callout:none]", mesmaFoto(arrasto?.foto, f) && "bg-white/60")} />
  ) : null);

  return (
    <div className="space-y-3" data-grupos-antes-depois data-arrastando={arrasto ? arrasto.de : undefined}>
      {MOMENTOS.map((m) => {
        const doGrupo = fotosDoGrupo(fotos, m);
        return (
          <section key={m} ref={(el) => { zonas.current[m] = el; }} data-grupo-fotos={m} data-alvo={(arrasto && alvo === m) || undefined}
            aria-label={`Fotos ${ROTULO_GRUPO[m].toLowerCase()}`}
            className={cn("-mx-2 px-2 py-1 space-y-1 rounded-card transition-colors", arrasto && "bg-surface-alt", arrasto && alvo === m && alvo !== arrasto.de && "bg-primary-50 ring-2 ring-primary-400")}>
            <h2 className="text-sm font-bold text-ink flex items-baseline gap-2">
              {/* g3-51: com 0, só o título (o "Sem fotos" logo abaixo já diz); o número só quando há foto */}
              {ROTULO_GRUPO[m]}{doGrupo.length > 0 && <>{" "}<span className="font-semibold text-ink-muted tabular-nums" data-contagem-grupo={m}>{doGrupo.length}</span></>}
            </h2>
            {doGrupo.length
              ? <FotosDoEquipamento fotos={doGrupo} onRemover={onRemover} onLegenda={onLegenda} sobreFoto={sobreFoto(m)} />
              : <p className="min-h-[56px] flex items-center text-sm text-ink-muted" data-grupo-vazio={m}>Sem fotos</p>}
          </section>
        );
      })}

      {/* A foto que segue o dedo (ou o mouse) durante o arrasto */}
      {arrasto && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={srcFoto(arrasto.foto)} alt="" aria-hidden data-foto-no-dedo
          className="fixed z-50 w-16 h-16 rounded-lg object-cover border-2 border-white shadow-elevated pointer-events-none"
          style={{ left: arrasto.x - 32, top: arrasto.y - 40 }} />
      )}

      {menu && onMover && (
        <Modal aberto folha titulo={`Foto ${ROTULO_GRUPO[menu.de].toLowerCase()}`} onFechar={() => setMenu(null)}>
          <div className="space-y-3" data-menu-foto>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={srcFoto(menu.foto)} alt={`Foto ${ROTULO_GRUPO[menu.de].toLowerCase()}`} className="w-full max-h-[50vh] rounded-card object-contain bg-surface-alt" />
            <button type="button" className={ITEM_MENU_OS} data-mover-foto={outroMomento(menu.de)}
              onClick={() => { const { foto, de } = menu; setMenu(null); onMover(foto, outroMomento(de)); }}>
              <ArrowLeftRight className="w-5 h-5 text-ink-muted" aria-hidden /> {rotuloMover(outroMomento(menu.de))}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
