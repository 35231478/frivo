"use client";

import { useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { Lightbox } from "@/components/ui/lightbox";
import type { Camada } from "@/lib/ui/camadas";
import { cn } from "@/lib/utils";

/**
 * ANOTAÇÕES INTERNAS — as peças da IMAGEM ANEXADA (Anotações 02/12), usadas pelo balão, pelo pin e pela lista:
 * a fileira de miniaturas que amplia no visualizador de fotos do sistema (`Lightbox`) e o botão "Anexar imagem".
 * Mora em components/anotacoes: só o chunk da ferramenta (e a página /anotacoes, guardada no servidor) a alcançam.
 */

export interface MiniaturaAnotacao {
  /** id da imagem salva, ou a chave local de uma imagem ainda no rascunho */
  id: string;
  src: string;
  nome: string;
}

export function MiniaturasAnotacao({ itens, onRemover, camada, rotuloRemover = "Tirar a imagem" }: {
  itens: MiniaturaAnotacao[];
  onRemover?: (id: string) => void;
  /** a camada do visualizador ampliado (dentro da ferramenta, acima dela) */
  camada?: Camada;
  rotuloRemover?: string;
}) {
  const [indice, setIndice] = useState<number | null>(null);
  if (!itens.length) return null;
  return (
    <>
      <ul className="flex flex-wrap gap-1.5" data-anotacao-miniaturas>
        {itens.map((m, i) => (
          <li key={m.id} className="relative">
            <button
              type="button" onClick={() => setIndice(i)} data-anotacao-miniatura={m.id}
              title={`Ampliar ${m.nome}`} aria-label={`Ampliar a imagem ${m.nome}`}
              className="block w-12 h-12 rounded-md overflow-hidden border border-surface-border bg-surface-page hover:border-acento/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-acento"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.src} alt="" className="w-full h-full object-cover" loading="lazy" />
            </button>
            {onRemover && (
              <button
                type="button" onClick={() => onRemover(m.id)} data-anotacao-remover-imagem={m.id}
                title={rotuloRemover} aria-label={`${rotuloRemover}: ${m.nome}`}
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-ink text-white flex items-center justify-center shadow-sm hover:bg-atrasado"
              >
                <X className="w-2.5 h-2.5" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
      {indice !== null && itens[indice] && (
        <Lightbox
          itens={itens.map((m) => ({ src: m.src, baixar: m.src, nomeArquivo: m.nome, titulo: m.nome }))}
          indice={indice} onIndice={setIndice} onFechar={() => setIndice(null)} camada={camada}
        />
      )}
    </>
  );
}

/** O botão "Anexar imagem" com o seletor de arquivo escondido (várias de uma vez; o que passar do limite é avisado). */
export function BotaoAnexarImagem({ onArquivos, desabilitado, ocupado, compacto, className }: {
  onArquivos: (arquivos: File[]) => void;
  desabilitado?: boolean;
  ocupado?: boolean;
  /** só o ícone (na linha da lista) */
  compacto?: boolean;
  className?: string;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={entrada} type="file" accept="image/png,image/jpeg,image/webp,image/*" multiple hidden data-anotacoes-arquivo
        onChange={(e) => { const lista = [...(e.target.files ?? [])]; e.target.value = ""; if (lista.length) onArquivos(lista); }}
      />
      <button
        type="button" onClick={() => entrada.current?.click()} disabled={desabilitado || ocupado} data-anotacoes-anexar
        title="Anexar imagem: arquivo do computador, foto do celular (ou cole com Ctrl+V)" aria-label="Anexar imagem"
        className={cn(
          compacto
            ? "inline-flex items-center rounded p-1.5 text-ink-muted hover:text-ink hover:bg-surface-page disabled:opacity-50"
            // Anotações 03/12: botão de verdade (borda, cor de ação), não um link cinza — o dono não achava
            : "inline-flex items-center gap-1.5 rounded-md border border-primary-200 bg-primary-50 px-2.5 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 disabled:opacity-50",
          className,
        )}
      >
        <ImagePlus className="w-4 h-4" aria-hidden />
        {!compacto && (ocupado ? "Anexando…" : "Anexar imagem")}
      </button>
    </>
  );
}
