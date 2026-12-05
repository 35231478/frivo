"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { emLinhas, faixasDeFotos, legendaNaFaixa } from "@/lib/relatorio-os/fotos";
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";

/**
 * AS FOTOS DO RELATÓRIO (teste de campo 05/12, PR R1) — um componente só para todos os relatórios em tela e impressão.
 *  - Foto INTEIRA: moldura 4:3 com `object-contain` no fundo neutro do tema (foto em pé não perde nada).
 *  - Faixas "Antes do serviço", "Depois do serviço" e, por último, as demais; a legenda que só repete a faixa sai.
 *  - Impressão: as fotos vão em LINHAS de 3, cada linha um bloco que não se parte entre páginas (o Safari ignora
 *    `break-inside` dentro de grade). O título da faixa vai no mesmo bloco da primeira linha (nunca sozinho no fim da
 *    página), e `cabeca` (o cabeçalho de quem chama) entra nesse bloco também.
 *  - Toque: abre a foto cheia (`urlCheia`, senão a própria `url`) no visualizador, com Esc, setas, legenda e faixa.
 */
export const SEM_QUEBRA: CSSProperties = { breakInside: "avoid", pageBreakInside: "avoid" };
export const PRESO_AO_SEGUINTE: CSSProperties = { breakAfter: "avoid", pageBreakAfter: "avoid" };
export const FOTOS_POR_LINHA = 3;
/** Grade pequena (fotos gerais da OS, até 60): 6 por linha, a legenda só no visualizador */
export const FOTOS_POR_LINHA_PEQUENA = 6;

type Aberta = { foto: FotoRelatorio; faixa: string };

/** A moldura de cada foto: a largura da coluna descontados os vãos (gap-2 = 0,5rem; gap-1.5 = 0,375rem) */
const LARGURA = { 3: "w-[calc((100%-1rem)/3)]", 6: "w-[calc((100%-1.875rem)/6)]" } as const;

export function FotosRelatorio({ fotos, cabeca, tituloUnico = true, pequena = false }: {
  fotos: FotoRelatorio[];
  /** Vai no primeiro bloco, junto da primeira linha (ex.: o cabeçalho do equipamento) */
  cabeca?: ReactNode;
  /** Com uma faixa só, sem antes nem depois ("Fotos"): mostra o título? (a seção que já se chama "Fotos" não repete) */
  tituloUnico?: boolean;
  /** Grade pequena: 6 por linha (a miniatura leve do link), a legenda ao ampliar no toque */
  pequena?: boolean;
}) {
  const porLinha = pequena ? FOTOS_POR_LINHA_PEQUENA : FOTOS_POR_LINHA;
  const [aberta, setAberta] = useState<number | null>(null);
  const faixas = faixasDeFotos(fotos);
  // A ordem de navegação do visualizador é a ordem da tela (faixa por faixa)
  const todas: Aberta[] = faixas.flatMap((f) => f.fotos.map((foto) => ({ foto, faixa: f.titulo })));
  const total = todas.length;
  const ir = (d: number) => setAberta((i) => (i === null ? i : (i + d + total) % total));

  useEffect(() => {
    if (aberta === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") { e.preventDefault(); ir(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); ir(-1); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberta === null, total]);

  if (!total) return cabeca ? <div style={SEM_QUEBRA}>{cabeca}</div> : null;
  let n = 0;
  const atual = aberta === null ? null : todas[aberta];
  const soUma = faixas.length === 1 && faixas[0].id === "outras";

  return (
    <div className="space-y-2" data-fotos>
      {faixas.map((f, fi) => {
        const linhas = emLinhas(f.fotos, porLinha);
        const titulo = (!soUma || tituloUnico) && (
          <p className="text-[11px] font-semibold text-ink-muted mb-1" style={PRESO_AO_SEGUINTE} data-titulo-faixa>{f.titulo}</p>
        );
        return (
          <div key={f.id} data-faixa={f.id}>
            {linhas.map((linha, li) => (
              <div key={li} className={li ? (pequena ? "mt-1.5" : "mt-2") : undefined} style={SEM_QUEBRA} data-linha-fotos>
                {li === 0 && fi === 0 && cabeca}
                {li === 0 && titulo}
                <div className={pequena ? "flex gap-1.5" : "flex gap-2"}>
                  {linha.map((foto) => {
                    const i = n++;
                    const legenda = legendaNaFaixa(foto);
                    return (
                      <figure key={i} className={`${LARGURA[porLinha]} shrink-0 border border-surface-border rounded overflow-hidden bg-white`} data-foto={foto.ref ?? i}>
                        <button type="button" onClick={() => setAberta(i)} aria-label={`Abrir foto ${i + 1} de ${total}${legenda ? `: ${legenda}` : ""}`}
                          title={pequena && legenda ? legenda : undefined}
                          className="block w-full aspect-[4/3] bg-surface-alt focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={foto.url} alt={legenda ?? f.titulo} className="w-full h-full object-contain" decoding="async" />
                        </button>
                        {legenda && !pequena && <figcaption className="text-[10px] text-ink-muted text-center py-0.5 px-1 break-words">{legenda}</figcaption>}
                      </figure>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        );
      })}

      <Modal aberto={!!atual} onFechar={() => setAberta(null)} titulo={atual ? `${atual.faixa} · ${aberta! + 1} de ${total}` : ""} tamanho="xl">
        {atual && (
          <div className="space-y-3" data-visualizador-foto>
            <div className="bg-surface-alt rounded flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={atual.foto.urlCheia ?? atual.foto.url} alt={legendaNaFaixa(atual.foto) ?? atual.faixa} className="max-w-full max-h-[70vh] object-contain" data-foto-cheia />
            </div>
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={() => ir(-1)} disabled={total < 2} aria-label="Foto anterior" data-foto-anterior
                className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-lg border border-surface-border text-sm font-semibold text-ink disabled:opacity-40">
                <ChevronLeft className="w-4 h-4" aria-hidden /> Anterior
              </button>
              <p className="text-sm text-ink text-center min-w-0 break-words" data-legenda-visualizador>{legendaNaFaixa(atual.foto) ?? ""}</p>
              <button type="button" onClick={() => ir(1)} disabled={total < 2} aria-label="Próxima foto" data-foto-proxima
                className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-lg border border-surface-border text-sm font-semibold text-ink disabled:opacity-40">
                Próxima <ChevronRight className="w-4 h-4" aria-hidden />
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
