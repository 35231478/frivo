"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Lightbox, type ItemLightbox } from "@/components/ui/lightbox";
import { emLinhas, faixasDeFotos, legendaNaFaixa } from "@/lib/relatorio-os/fotos";
import type { FotoRelatorio } from "@/lib/relatorio-os/dados";

/**
 * AS FOTOS DO RELATÓRIO (teste de campo 05/12, PR R1; revisão do relatório ao cliente, REL-4453) — um componente só
 * para todos os relatórios em tela e impressão.
 *  - Célula PREENCHIDA, sem faixas nas laterais; a foto encosta embaixo, onde fica a marca d'água (data, hora e GPS).
 *    Em pé, retrato 3:4; deitada, 4:3 (DOC-06).
 *  - 3 por linha, no celular, no tablet e no papel, como no Field (23/12; antes, 4 a partir do tablet); a grade
 *    pequena (fotos gerais da OS) 4 e 6.
 *  - Faixas "Antes do serviço" e "Depois do serviço" (com a quantidade) e, por último, as demais; a legenda que só
 *    repete a faixa sai. DOC-05: as faixas seguem nas mesmas linhas, o título em cima da primeira foto de cada uma.
 *  - Impressão: as fotos vão em LINHAS de 3 (6 na pequena), cada linha um bloco que não se parte entre páginas (o
 *    Safari ignora `break-inside` dentro de grade). Na tela, as linhas somem (`contents`) e a grade decide as colunas.
 *    `cabeca` (o cabeçalho de quem chama) vai no mesmo bloco da primeira linha.
 *  - Toque: abre a galeria em tela cheia (components/ui/lightbox) com todas as fotos do grupo, setas, deslizar,
 *    legenda e a faixa (`urlCheia`, senão a própria `url`).
 */
export const SEM_QUEBRA: CSSProperties = { breakInside: "avoid", pageBreakInside: "avoid" };
export const PRESO_AO_SEGUINTE: CSSProperties = { breakAfter: "avoid", pageBreakAfter: "avoid" };
/** Fotos por linha na tela e na impressão */
export const FOTOS_POR_LINHA = 3;
/** Grade pequena (fotos gerais da OS, até 60): 6 por linha, a legenda só na galeria */
export const FOTOS_POR_LINHA_PEQUENA = 6;

/** As colunas na tela (classes inteiras: o Tailwind só gera o que aparece escrito) */
const GRADE = {
  normal: "grid grid-cols-3 gap-2 print:block",
  pequena: "grid grid-cols-4 sm:grid-cols-6 gap-1.5 print:block",
};
/** Na impressão, a largura de cada foto na linha: a coluna descontados os vãos (gap-2 = 0,5rem; gap-1.5 = 0,375rem) */
const LARGURA_IMPRESSAO = { normal: "print:w-[calc((100%-1rem)/3)]", pequena: "print:w-[calc((100%-1.875rem)/6)]" };

/**
 * A foto na célula, preenchida e encostada embaixo (onde fica a marca d'água): em pé, no retrato 3:4; DOC-06: deitada,
 * na célula 4:3 (antes ficava no retrato, com faixas cinzas em cima e embaixo).
 */
function CelulaFoto({ src, alt, rotulo, titulo, onAbrir }: { src: string; alt: string; rotulo: string; titulo?: string; onAbrir: () => void }) {
  const ref = useRef<HTMLImageElement>(null);
  const [deitada, setDeitada] = useState(false);
  const medir = (img: HTMLImageElement | null) => { if (img?.naturalWidth) setDeitada(img.naturalWidth > img.naturalHeight); };
  // A foto que carregou antes da hidratação não dispara o onLoad
  useEffect(() => { if (ref.current?.complete) medir(ref.current); }, []);
  return (
    <button type="button" onClick={onAbrir} aria-label={rotulo} title={titulo}
      className={`flex w-full ${deitada ? "aspect-[4/3]" : "aspect-[3/4]"} overflow-hidden rounded bg-surface-alt focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={ref} src={src} alt={alt} loading="lazy" decoding="async" onLoad={(e) => medir(e.currentTarget)}
        className="w-full h-full object-cover object-bottom" data-deitada={deitada || undefined} />
    </button>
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
  const soUma = faixas.length === 1 && faixas[0].id === "outras";
  const mostraTitulo = !soUma || tituloUnico;
  const itens: ItemLightbox[] = todas.map(({ foto, faixa }, i) => {
    const legenda = legendaNaFaixa(foto);
    const src = foto.urlCheia ?? foto.url;
    return { src, baixar: src, nomeArquivo: `foto-${i + 1}.jpg`, titulo: legenda ?? faixa, detalhes: legenda ? [faixa] : [] };
  });
  // DOC-05: as faixas seguem uma depois da outra nas MESMAS linhas (antes, cada faixa abria uma linha própria e, com 1
  // foto, a linha usava uma coluna só: cerca de uma folha de fotos por equipamento). O título da faixa vai em cima da
  // primeira foto dela; as outras células guardam a mesma altura, para as fotos da linha ficarem alinhadas.
  const celulas = faixas.flatMap((f) => f.fotos.map((foto, k) => ({ foto, faixa: f, primeira: k === 0 })));
  const linhas = emLinhas(celulas.map((c, i) => ({ ...c, i })), porLinha);

  return (
    <div data-fotos>
      <div className={GRADE[tam]}>
        {linhas.map((linha, li) => (
          <div key={li} className={`contents print:block ${li ? "print:mt-2" : ""}`} style={SEM_QUEBRA} data-linha-fotos>
            {li === 0 && cabeca && <div className="col-span-full">{cabeca}</div>}
            <div className={`contents print:flex ${pequena ? "print:gap-1.5" : "print:gap-2"}`}>
              {linha.map(({ foto, faixa, primeira, i }) => {
                const legenda = legendaNaFaixa(foto);
                return (
                  <figure key={i} className={`min-w-0 ${LARGURA_IMPRESSAO[tam]} print:shrink-0`} data-foto={foto.ref ?? i} data-faixa={primeira ? faixa.id : undefined}>
                    {mostraTitulo && (
                      <p className="h-[42px] sm:h-7 print:h-7 flex items-end text-[10px] leading-[14px] font-semibold uppercase tracking-wide text-ink mb-0.5 overflow-hidden" aria-hidden={!primeira || undefined} data-titulo-faixa-linha>
                        {/* Jornada 20/12: no iPhone (3 fotos por linha) "LIMPEZA DA SERPENTINA EVAPORADORA (1)" precisa de 3 linhas e saía "LIMPEZA DA SERPENTINA..." */}
                        {primeira && <span className="line-clamp-3 sm:line-clamp-2 print:line-clamp-2"><span data-titulo-faixa>{faixa.titulo}</span> <span className="text-ink-muted font-normal tabular-nums" data-qtd-faixa>({faixa.fotos.length})</span></span>}
                      </p>
                    )}
                    <CelulaFoto src={foto.url} alt={legenda ?? faixa.titulo} onAbrir={() => setAberta(i)}
                      rotulo={`Abrir foto ${i + 1} de ${total}${legenda ? `: ${legenda}` : ""}`} titulo={pequena && legenda ? legenda : undefined} />
                    {legenda && !pequena && <figcaption className="text-[10px] text-ink-muted text-center py-0.5 px-1 break-words">{legenda}</figcaption>}
                  </figure>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {aberta !== null && <Lightbox itens={itens} indice={aberta} onIndice={setAberta} onFechar={() => setAberta(null)} />}
    </div>
  );
}
