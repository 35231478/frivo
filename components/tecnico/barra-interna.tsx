"use client";

/**
 * T1 (19) — a BARRA FINA fixa no topo das telas internas (OS, equipamento e o checklist dele): voltar à esquerda, o
 * chat da OS à direita (com a sincronização e a localização em ícone ao lado) e, depois de rolar, o meio mostra
 * "Tipo de OS · OS-0000". Ela substitui o cabeçalho "Frivo · Técnico / Sincronizado" nessas telas (a marca fica só nas
 * telas da barra de baixo).
 *
 * A casca do app (components/tecnico/app-tecnico) dá o lugar da barra dentro do cabeçalho fixo dela (o mesmo que mede
 * `--tec-topo`); a tela desenha a barra ali (portal), com os dados e as ações dela. Fora da casca (ex.: testes de uma
 * tela sozinha), a barra fica no alto da própria tela.
 */
import { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { IndicadorSync } from "@/components/tecnico/indicador-sync";
import { IndicadorLocalizacao } from "@/components/tecnico/indicador-localizacao";
import { aoRolar, posicaoDaRolagem } from "@/components/tecnico/rolagem";
import type { EstadoSync } from "@/lib/tecnico/offline/motor";

interface Lugar { slot: HTMLElement | null; estado: EstadoSync; onSync: () => void }
const LugarDaBarra = createContext<Lugar | null>(null);
export const ProvedorBarraInterna = LugarDaBarra.Provider;
/** O lugar da barra que a casca deu (null fora da casca) */
export const useLugarDaBarra = () => useContext(LugarDaBarra);

/** O texto do meio da barra: "Preventiva · OS-0412" (sem tipo, só o nº da OS) */
export function tituloDaBarra(tipo: string | null | undefined, osNumero: string): string {
  const t = (tipo ?? "").trim();
  return t ? `${t} · ${osNumero}` : osNumero;
}

/** O título em duas partes: o que pode ser cortado (o tipo) e o fim que fica sempre inteiro (" · OS-0412") */
export function partesDoTitulo(titulo: string): string[] {
  const i = titulo.lastIndexOf(" · ");
  return i > 0 ? [titulo.slice(0, i), titulo.slice(i)] : [titulo];
}

/** A partir de quanto rolado o meio da barra mostra o título (o topo da tela, com o tipo em letra grande, já saiu) */
export const ROLAGEM_TITULO = 64;

/** A página já rolou além de `limite`? (acompanha a rolagem) */
export function useRolou(limite = ROLAGEM_TITULO): boolean {
  const [rolou, setRolou] = useState(false);
  useEffect(() => {
    const ver = () => setRolou(posicaoDaRolagem() > limite);
    ver();
    return aoRolar(ver);
  }, [limite]);
  return rolou;
}

export function BarraInterna({ voltar, titulo, direita, tituloFixo, ...dados }: {
  voltar: { rotulo: string; onClick: () => void };
  /** "Tipo de OS · OS-0000" (aparece ao rolar) */ titulo: string;
  /** O chat da OS (o ícone com o contador) */ direita?: React.ReactNode;
  /** O título sempre à vista (a tela não tem um topo com ele em letra grande, ex.: o cadastro de equipamento) */ tituloFixo?: boolean;
} & Record<`data-${string}`, string | boolean | undefined>) {
  const lugar = useContext(LugarDaBarra);
  const rolou = useRolou() || !!tituloFixo;
  const conteudo = (
    <div className="flex items-center gap-1 h-12 px-1 max-w-2xl mx-auto" data-barra-interna>
      <button type="button" onClick={voltar.onClick} aria-label={`Voltar para ${voltar.rotulo}`} title={voltar.rotulo}
        className="shrink-0 inline-flex items-center justify-center rounded-full text-primary-700 active:bg-surface-alt touch-target" data-voltar-barra {...dados}>
        <ArrowLeft className="w-6 h-6" aria-hidden />
      </button>
      {/* Varredura g1-24: a 390 px, "Manutenção Preventiva · OS-DEMO-V1" cortava no tipo e o nº da OS nunca aparecia. O
          corte cai no tipo (antes do último "·"); o nº da OS fica sempre à vista */}
      <p className={cn("min-w-0 flex-1 flex justify-center text-sm font-semibold text-ink whitespace-nowrap transition-opacity", rolou ? "opacity-100" : "opacity-0")}
        aria-hidden={!rolou} data-titulo-barra data-visivel={rolou || undefined} title={titulo}>
        {partesDoTitulo(titulo).map((p, i) => <span key={i} className={i === 0 ? "min-w-0 truncate" : "shrink-0 whitespace-pre"}>{p}</span>)}
      </p>
      {lugar && <IndicadorLocalizacao />}
      {lugar && <IndicadorSync estado={lugar.estado} onClick={lugar.onSync} compacto />}
      {direita}
    </div>
  );
  if (lugar?.slot) return createPortal(conteudo, lugar.slot);
  // Fora da casca: no alto da própria tela, fixa ao rolar
  return <div className="sticky top-0 z-30 -mx-4 -mt-4 mb-0 bg-white border-b border-surface-border">{conteudo}</div>;
}
