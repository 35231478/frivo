"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Lightbox, type ItemLightbox } from "@/components/ui/lightbox";
import { emLinhas, faixasDeFotos, legendaNaFaixa } from "@/lib/relatorio-os/fotos";
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";

/**
 * AS FOTOS DO RELATÓRIO (teste de campo 05/12, PR R1; revisão do relatório ao cliente, REL-4453) — um componente só
 * para todos os relatórios em tela e impressão.
 *  - Célula em RETRATO (3:4) PREENCHIDA, sem faixas nas laterais; a foto encosta embaixo, onde fica a marca d'água
 *    (data, hora e GPS). A foto deitada fica inteira, na proporção dela.
 *  - 3 por linha no celular e 4 a partir do tablet; a grade pequena (fotos gerais da OS) 4 e 6.
 *  - Faixas "Antes do serviço" e "Depois do serviço" (com a quantidade) e, por último, as demais; a legenda que só
 *    repete a faixa sai.
 *  - Impressão: as fotos vão em LINHAS de 4 (6 na pequena), cada linha um bloco que não se parte entre páginas (o
 *    Safari ignora `break-inside` dentro de grade). Na tela, as linhas somem (`contents`) e a grade decide as colunas.
 *    O título da faixa e `cabeca` (o cabeçalho de quem chama) vão no mesmo bloco da primeira linha.
 *  - Toque: abre a galeria em tela cheia (components/ui/lightbox) com todas as fotos do grupo, setas, deslizar,
 *    legenda e a faixa (`urlCheia`, senão a própria `url`).
 */
export const SEM_QUEBRA: CSSProperties = { breakInside: "avoid", pageBreakInside: "avoid" };
export const PRESO_AO_SEGUINTE: CSSProperties = { breakAfter: "avoid", pageBreakAfter: "avoid" };
/** Fotos por linha na impressão (e a partir do tablet) */
export const FOTOS_POR_LINHA = 4;
/** Grade pequena (fotos gerais da OS, até 60): 6 por linha, a legenda só na galeria */
export const FOTOS_POR_LINHA_PEQUENA = 6;

/** As colunas na tela (classes inteiras: o Tailwind só gera o que aparece escrito) */
const GRADE = {
  normal: "grid grid-cols-3 sm:grid-cols-4 gap-2 print:block",
  pequena: "grid grid-cols-4 sm:grid-cols-6 gap-1.5 print:block",
};
/** Na impressão, a largura de cada foto na linha: a coluna descontados os vãos (gap-2 = 0,5rem; gap-1.5 = 0,375rem) */
const LARGURA_IMPRESSAO = { normal: "print:w-[calc((100%-1.5rem)/4)]", pequena: "print:w-[calc((100%-1.875rem)/6)]" };

/** A foto na célula: em pé, preenche o retrato 3:4 (encostada embaixo); deitada, inteira na proporção dela */
function CelulaFoto({ src, alt }: { src: string; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const [deitada, setDeitada] = useState(false);
  const medir = (img: HTMLImageElement | null) => { if (img?.naturalWidth) setDeitada(img.naturalWidth > img.naturalHeight); };
  // A foto que carregou antes da hidratação não dispara o onLoad
  useEffect(() => { if (ref.current?.complete) medir(ref.current); }, []);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={ref} src={src} alt={alt} loading="lazy" decoding="async" onLoad={(e) => medir(e.currentTarget)}
      className={deitada ? "w-full h-auto" : "w-full h-full object-cover object-bottom"} data-deitada={deitada || undefined} />
  );
}

export function FotosRelatorio({ fotos, cabeca, tituloUnico = true, pequena = false }: {
  fotos: FotoRelatorio[];
  /** Vai no primeiro bloco, junto da primeira linha (ex.: o cabeçalho do equipamento) */
  cabeca?: ReactNode;
  /** Com uma faixa só, sem antes nem depois ("Fotos"): mostra o título? (a seção que já se chama "Fotos" não repete) */
  tituloUnico?: boolean;
  /** Grade pequena (a miniatura leve do link), a legenda só na galeria */
  pequena?: boolean;
}) {
  const porLinha = pequena ? FOTOS_POR_LINHA_PEQUENA : FOTOS_POR_LINHA;
  const tam = pequena ? "pequena" : "normal";
  const [aberta, setAberta] = useState<number | null>(null);
  const faixas = faixasDeFotos(fotos);
  // A ordem da galeria é a ordem da tela (faixa por faixa)
  const todas = faixas.flatMap((f) => f.fotos.map((foto) => ({ foto, faixa: f.titulo })));
  const total = todas.length;

  if (!total) return cabeca ? <div style={SEM_QUEBRA}>{cabeca}</div> : null;
  let n = 0;
  const soUma = faixas.length === 1 && faixas[0].id === "outras";
  const itens: ItemLightbox[] = todas.map(({ foto, faixa }, i) => {
    const legenda = legendaNaFaixa(foto);
    const src = foto.urlCheia ?? foto.url;
    return { src, baixar: src, nomeArquivo: `foto-${i + 1}.jpg`, titulo: legenda ?? faixa, detalhes: legenda ? [faixa] : [] };
  });

  return (
    <div className="space-y-3" data-fotos>
      {faixas.map((f, fi) => {
        const linhas = emLinhas(f.fotos, porLinha);
        const mostraTitulo = !soUma || tituloUnico;
        const titulo = mostraTitulo && (
          <p className="col-span-full text-xs font-semibold uppercase tracking-wide text-ink mb-1" style={PRESO_AO_SEGUINTE}>
            <span data-titulo-faixa>{f.titulo}</span> <span className="text-ink-muted font-normal tabular-nums" data-qtd-faixa>({f.fotos.length})</span>
          </p>
        );
        return (
          <div key={f.id} className={GRADE[tam]} data-faixa={f.id}>
            {linhas.map((linha, li) => (
              <div key={li} className={`contents print:block ${li ? "print:mt-2" : ""}`} style={SEM_QUEBRA} data-linha-fotos>
                {li === 0 && fi === 0 && cabeca && <div className="col-span-full">{cabeca}</div>}
                {li === 0 && titulo}
                <div className={`contents print:flex ${pequena ? "print:gap-1.5" : "print:gap-2"}`}>
                  {linha.map((foto) => {
                    const i = n++;
                    const legenda = legendaNaFaixa(foto);
                    return (
                      <figure key={i} className={`min-w-0 ${LARGURA_IMPRESSAO[tam]} print:shrink-0`} data-foto={foto.ref ?? i}>
                        <button type="button" onClick={() => setAberta(i)} aria-label={`Abrir foto ${i + 1} de ${total}${legenda ? `: ${legenda}` : ""}`}
                          title={pequena && legenda ? legenda : undefined}
                          className="flex items-center w-full aspect-[3/4] overflow-hidden rounded bg-surface-alt focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500">
                          <CelulaFoto src={foto.url} alt={legenda ?? f.titulo} />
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

      {aberta !== null && <Lightbox itens={itens} indice={aberta} onIndice={setAberta} onFechar={() => setAberta(null)} />}
    </div>
  );
}
