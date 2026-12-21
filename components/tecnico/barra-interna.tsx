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
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { IndicadorSync } from "@/components/tecnico/indicador-sync";
import { IndicadorLocalizacao } from "@/components/tecnico/indicador-localizacao";
import { aoRolar, posicaoDaRolagem } from "@/components/tecnico/rolagem";
import { ProvedorRotulosNaBarra } from "@/components/tecnico/rotulo-barra";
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

/** O menor espaço que vale para o tipo ("Lim…"); com menos, a barra mostra só o nº da OS (QA-43) */
export const MIN_TIPO_PX = 40;
/** A largura do " · " (o separador que sai junto com o tipo) */
const PONTO_PX = 12;

/**
 * QA-43: no equipamento, com o ícone de localização e o "Mais ações" na barra, o tipo era cortado até sumir e a barra
 * mostrava " · OS-1274". Com menos de MIN_TIPO_PX para o tipo, sai o tipo e o ponto: fica "OS-1274". `largura` é o meio
 * da barra; `fim`, o pedaço final como está desenhado (com o ponto, se o tipo aparece). Sem medida (0), o tipo fica.
 */
export function cabeOTipo(largura: number, fim: number, comPonto: boolean): boolean {
  if (!largura) return true;
  return largura - fim - (comPonto ? 0 : PONTO_PX) >= MIN_TIPO_PX;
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

export function BarraInterna({ voltar, titulo, direita, tituloFixo, rotulos, ...dados }: {
  voltar: { rotulo: string; onClick: () => void };
  /** "Tipo de OS · OS-0000" (aparece ao rolar) */ titulo: string;
  /** O chat da OS (o ícone com o contador) */ direita?: React.ReactNode;
  /**
   * O título sempre à vista (a tela não tem um topo com ele em letra grande, ex.: o cadastro de equipamento). G10: a OS
   * também (o técnico perdia de vista em qual OS estava; ficavam só os ícones)
   */
  tituloFixo?: boolean;
  /** G10: os ícones com um rótulo curto embaixo (components/tecnico/rotulo-barra) */ rotulos?: boolean;
} & Record<`data-${string}`, string | boolean | undefined>) {
  const lugar = useContext(LugarDaBarra);
  const rolou = useRolou() || !!tituloFixo;
  const partes = partesDoTitulo(titulo);
  const meio = useRef<HTMLParagraphElement>(null);
  const fim = useRef<HTMLSpanElement>(null);
  const [cabe, setCabe] = useState(true);
  useEffect(() => {
    const p = meio.current;
    if (!p || partes.length < 2) return;
    // O pedaço final é lido a cada medida (sem o tipo, ele é outro elemento)
    const medir = () => setCabe((antes) => cabeOTipo(p.clientWidth, fim.current?.offsetWidth ?? 0, antes));
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ob = new ResizeObserver(medir);
    ob.observe(p);
    return () => ob.disconnect();
  }, [titulo, partes.length]);
  const pedacos = partes.length > 1 && !cabe ? [partes[1].replace(/^ · /, "")] : partes;
  const conteudo = (
    <ProvedorRotulosNaBarra value={!!rotulos}>
    <div className="flex items-center gap-1 h-12 px-1 max-w-2xl mx-auto" data-barra-interna data-rotulos={rotulos || undefined}>
      <button type="button" onClick={voltar.onClick} aria-label={`Voltar para ${voltar.rotulo}`} title={voltar.rotulo}
        className="shrink-0 inline-flex items-center justify-center rounded-full text-primary-700 active:bg-surface-alt touch-target" data-voltar-barra {...dados}>
        <ArrowLeft className="w-6 h-6" aria-hidden />
      </button>
      {/* Varredura g1-24: a 390 px, "Manutenção Preventiva · OS-DEMO-V1" cortava no tipo e o nº da OS nunca aparecia. O
          corte cai no tipo (antes do último "·"); o nº da OS fica sempre à vista */}
      <p ref={meio} className={cn("min-w-0 flex-1 flex justify-center text-sm font-semibold text-ink whitespace-nowrap transition-opacity", rolou ? "opacity-100" : "opacity-0")}
        aria-hidden={!rolou} data-titulo-barra data-visivel={rolou || undefined} data-sem-tipo={pedacos.length < partes.length || undefined} title={titulo}>
        {pedacos.map((p, i) => (
          <span key={i} ref={i === pedacos.length - 1 ? fim : undefined} className={i === 0 ? "min-w-0 truncate" : "shrink-0 whitespace-pre"}>{p}</span>
        ))}
      </p>
      {lugar && <IndicadorLocalizacao />}
      {lugar && <IndicadorSync estado={lugar.estado} onClick={lugar.onSync} compacto />}
      {direita}
    </div>
    </ProvedorRotulosNaBarra>
  );
  if (lugar?.slot) return createPortal(conteudo, lugar.slot);
  // Fora da casca: no alto da própria tela, fixa ao rolar
  return <div className="sticky top-0 z-30 -mx-4 -mt-4 mb-0 bg-white border-b border-surface-border">{conteudo}</div>;
}
