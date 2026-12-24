"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ROTA_LISTA_OS, escFechaPainelOs, fecharPainelOs, origemDaOs, type ModoPainelOs } from "@/lib/os/painel";
import { devolverAoChegar, enderecoAtual, origemDaTela, type Origem } from "@/components/ui/memoria-da-origem";
import { CAMADA } from "@/lib/ui/camadas";
import { cn } from "@/lib/utils";
import { sairDaEdicao } from "@/components/os/ficha/edicao-aberta";

/**
 * O painel da OS por cima da lista (Field, parte 1b). A OS aberta pela lista entra pela rota interceptada
 * (`ordens/@camada/(.)[id]`) e chega aqui com o modo "sobre-lista": a lista continua montada por baixo, com filtros,
 * página e rolagem, e o X volta para ela no histórico. Quem chega por um link (WhatsApp, e-mail, aviso) carrega a
 * página da OS direto ("direto"): a lista vem por baixo pela mesma camada e o X leva à lista. Aberta de outra tela
 * (Início, Linha do tempo, Mapa...), também é "direto", e o X volta para essa tela, no endereço e na rolagem do clique.
 */
const ModoCtx = createContext<ModoPainelOs>("direto");

/** A rota interceptada embrulha a página da OS com este: o painel sabe que a lista está por baixo */
export function OsSobreLista({ children }: { children: ReactNode }) {
  return <ModoCtx.Provider value="sobre-lista">{children}</ModoCtx.Provider>;
}

/**
 * Uma página fixa de /ordens (Nova OS, Etapas com prazo...) navegada de dentro de /ordens chega pela rota
 * interceptada (o Next intercepta todo /ordens/<algo>): ela aparece no lugar do que estava na tela, que fica
 * escondido enquanto ela está aberta.
 */
export function PaginaFixaNoLugar({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    // Pelo estilo, não pelo atributo hidden: o invólucro é display: contents, que venceria o hidden
    const anterior = document.querySelector<HTMLElement>("[data-lista-sob-painel]");
    if (anterior) anterior.style.display = "none";
    return () => { if (anterior) anterior.style.display = ""; };
  }, []);
  return <div data-pagina-fixa-ordens>{children}</div>;
}

/**
 * A rolagem da lista no momento do clique que abriu a OS. Ao navegar, o Next pode rolar a página antes de o painel
 * aparecer; o painel devolve a lista a esta posição ao abrir e ao fechar.
 */
let rolagemDaLista: number | null = null;
const areaDeRolagem = () => document.getElementById("conteudo-scroll");

/** Na lista de OS (app/(dashboard)/ordens/layout.tsx): guarda a rolagem a cada clique ou tecla, antes de navegar */
export function MemoriaDaRolagem() {
  useEffect(() => {
    const guardar = () => {
      if (document.querySelector("[data-painel-os]")) return;
      const r = areaDeRolagem();
      if (r) rolagemDaLista = r.scrollTop;
    };
    document.addEventListener("pointerdown", guardar, true);
    document.addEventListener("keydown", guardar, true);
    return () => {
      document.removeEventListener("pointerdown", guardar, true);
      document.removeEventListener("keydown", guardar, true);
    };
  }, []);
  return null;
}

function devolverRolagem() {
  const r = areaDeRolagem();
  const alvo = rolagemDaLista;
  if (!r || alvo === null) return;
  r.scrollTop = alvo;
  requestAnimationFrame(() => { r.scrollTop = alvo; });
}

/** A tela de onde a OS aberta "direto" veio (null: por um link) */
let veioDe: Origem | null = null;

interface PainelCtx { fechar: () => void }
const PainelCtx = createContext<PainelCtx | null>(null);
/** O cabeçalho da OS usa para trocar a seta de voltar pelo X (null fora do painel) */
export const usePainelOs = () => useContext(PainelCtx);

export function PainelOs({ titulo, children }: { titulo: string; children: ReactNode }) {
  const modo = useContext(ModoCtx);
  const router = useRouter();
  const painelRef = useRef<HTMLDivElement>(null);
  // Com uma edição não salva dentro (Editar atividade), o X e o Esc perguntam antes
  const fechar = useCallback(() => sairDaEdicao(() => {
    if (fecharPainelOs(modo) === "voltar") router.back();
    else if (veioDe) { devolverAoChegar(veioDe); router.push(veioDe.url, { scroll: false }); }
    else router.push(ROTA_LISTA_OS);
  }), [modo, router]);

  useEffect(() => {
    if (modo === "direto") veioDe = origemDaOs(origemDaTela(enderecoAtual()), veioDe);
  }, [modo]);

  // A lista por baixo não rola nem recebe foco enquanto o painel está aberto; ao fechar, está onde estava
  useLayoutEffect(() => {
    const rolagem = areaDeRolagem();
    if (modo === "sobre-lista") devolverRolagem();
    const fundo = modo === "sobre-lista" ? document.querySelector<HTMLElement>("[data-lista-sob-painel]") : null;
    const antes = rolagem?.style.overflowY ?? "";
    if (rolagem) rolagem.style.overflowY = "hidden";
    fundo?.setAttribute("inert", "");
    const p = painelRef.current;
    if (p && !p.contains(document.activeElement)) p.focus({ preventScroll: true });
    return () => {
      if (rolagem) rolagem.style.overflowY = antes;
      fundo?.removeAttribute("inert");
      if (modo === "sobre-lista") devolverRolagem();
    };
  }, [modo]);

  // Esc fecha a OS, como as outras janelas. Não fecha se outra camada está por cima (janela, gaveta, painel do
  // lançamento, menu aberto), se alguém já tratou o Esc ou se a pessoa está digitando (a regra: escFechaPainelOs)
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const alvo = e.target as HTMLElement | null;
      const painel = painelRef.current;
      const outrasCamadas = [...document.querySelectorAll<HTMLElement>("[role=dialog], [role=alertdialog], [role=menu], [role=listbox]")]
        .filter((el) => el !== painel && el.getClientRects().length > 0).length;
      // Nova atividade aberta: o Esc com o foco num botão do formulário fechava a OS inteira e perdia o preenchido
      const preenchendo = !!painel?.querySelector("[data-form-nova-atividade]");
      if (escFechaPainelOs({ jaTratado: e.defaultPrevented, digitando: preenchendo || !!alvo?.closest?.("input, textarea, select, [contenteditable=true]"), outrasCamadas })) {
        e.preventDefault();
        fechar();
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [fechar]);

  const valor = useMemo(() => ({ fechar }), [fechar]);
  return (
    <PainelCtx.Provider value={valor}>
      <div className={cn("fixed inset-0 print:static print:z-auto", CAMADA.painelPagina)} data-painel-os={modo}>
        <div className="absolute inset-0 bg-ink/40 print:hidden" aria-hidden data-fundo-painel-os />
        {/* O painel rola sozinho (o cabeçalho da OS fica preso no alto dele). As margens repetem as do <main>
            (p-4 sm:p-6), que o cabeçalho desconta para encostar nas bordas. App instalado no iPhone: soma a área segura
            no topo (o X e o número da OS saem de baixo do relógio) e no fim (o "Salvar e continuar" sai de baixo da barra
            de início); no computador as duas valem 0. Na impressão, sem espaço (!) */}
        <div ref={painelRef} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1}
          className="absolute inset-0 md:inset-4 lg:inset-x-6 overflow-y-auto overscroll-contain bg-surface-page md:rounded-card md:shadow-elevated p-4 sm:p-6 pt-[calc(1rem+var(--area-segura-topo))] sm:pt-[calc(1.5rem+var(--area-segura-topo))] pb-[calc(1rem+var(--area-segura-baixo))] sm:pb-[calc(1.5rem+var(--area-segura-baixo))] outline-none print:static print:overflow-visible print:!p-0 print:shadow-none"
          data-painel-os-conteudo>
          {children}
        </div>
      </div>
    </PainelCtx.Provider>
  );
}
