"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { escFechaPainelOs } from "@/lib/os/painel";
import { CAMADA } from "@/lib/ui/camadas";
import { confirmarFecharSemSalvar } from "@/components/ui/proteger-saida";
import { marcarFormularioSalvo } from "@/lib/ui/sair-sem-salvar";
import { cn } from "@/lib/utils";

/**
 * O cadastro aberto POR CIMA DA LISTA (Clientes, como no Field): o mesmo jeito do painel da OS
 * (components/os/ficha/painel-os.tsx), para as listas de cadastro. Aberto pela lista, o registro entra pela rota
 * interceptada (`<lista>/@camada/(.)[id]`) e chega aqui com o modo "sobre-lista": a lista fica montada por baixo e o X
 * volta para ela como estava (o endereço da lista guardado no clique). Aberto por um link, a página vem direto
 * ("direto"), com a lista por baixo, e o X leva à lista.
 */
export type ModoPainelLista = "sobre-lista" | "direto";
const ModoCtx = createContext<ModoPainelLista>("direto");

/** A rota interceptada embrulha a página com este: o painel sabe que a lista está por baixo */
export function SobreLista({ children }: { children: ReactNode }) {
  return <ModoCtx.Provider value="sobre-lista">{children}</ModoCtx.Provider>;
}

/** Uma página fixa da lista (Novo cliente...) chega pela rota interceptada: aparece no lugar da lista, que fica escondida */
export function PaginaFixaNoLugarDaLista({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const anterior = document.querySelector<HTMLElement>("[data-lista-sob-painel]");
    if (anterior) anterior.style.display = "none";
    return () => { if (anterior) anterior.style.display = ""; };
  }, []);
  return <div data-pagina-fixa-lista>{children}</div>;
}

/**
 * Depois de criar um cadastro (cliente, orçamento), abre a ficha dele carregando a página de novo. Pelo router
 * (push/replace e logo depois refresh), a ida para a ficha (rota interceptada pela camada da lista) às vezes era
 * cancelada: sempre que o "Novo" vinha de fora da lista (link direto, Painel, outra tela) e de vez em quando pela
 * própria lista. O cadastro saía salvo, o formulário ficava na tela e um 2º clique duplicava. Carregada de novo, a
 * ficha abre no painel por cima da lista, como aberta por um link.
 */
export function abrirFichaCriada(destino: string, { substituir = false }: { substituir?: boolean } = {}) {
  marcarFormularioSalvo(); // o "Sair sem salvar?" não pergunta ao recarregar
  if (substituir) window.location.replace(destino);
  else window.location.assign(destino);
}

/**
 * O Salvar preso no pé do painel, como no Field: salvar sem rolar até o fim. As margens descontam as do painel (p-4
 * sm:p-6 e a área segura, abaixo) para encostar na borda.
 */
export const RODAPE_DO_PAINEL = "sticky bottom-[calc(-1rem-var(--area-segura-baixo))] sm:bottom-[calc(-1.5rem-var(--area-segura-baixo))] z-20 -mx-4 sm:-mx-6 -mb-[calc(1rem+var(--area-segura-baixo))] sm:-mb-[calc(1.5rem+var(--area-segura-baixo))] px-4 sm:px-6 pt-3 pb-[calc(0.75rem+var(--area-segura-baixo))] bg-white border-t border-surface-border";

/** A rolagem e o endereço da lista no momento do clique que abriu o registro (o X volta para os dois) */
let rolagemDaLista: number | null = null;
let enderecoDaLista: string | null = null;
const areaDeRolagem = () => document.getElementById("conteudo-scroll");

/** No layout da lista: guarda a rolagem e o endereço a cada clique ou tecla, antes de navegar (só com a lista à vista) */
export function MemoriaDaLista() {
  useEffect(() => {
    const guardar = () => {
      if (document.querySelector("[data-painel-sobre-lista]") || document.querySelector("[data-pagina-fixa-lista]")) return;
      const r = areaDeRolagem();
      if (r) rolagemDaLista = r.scrollTop;
      enderecoDaLista = window.location.pathname + window.location.search;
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

/** Para onde o X leva: a lista como estava (guardada no clique) ou, sem ela, a lista sem filtros */
export function destinoDoX(rotaLista: string, guardado: string | null): string {
  return guardado && (guardado === rotaLista || guardado.startsWith(`${rotaLista}?`)) ? guardado : rotaLista;
}

interface Ctx { fechar: () => void }
const PainelCtx = createContext<Ctx | null>(null);
/** O cabeçalho do registro usa para trocar a seta de voltar pelo X (null fora do painel) */
export const usePainelSobreLista = () => useContext(PainelCtx);

export function PainelSobreLista({ titulo, rotaLista, children }: { titulo: string; rotaLista: string; children: ReactNode }) {
  const modo = useContext(ModoCtx);
  const router = useRouter();
  const painelRef = useRef<HTMLDivElement>(null);
  const raizRef = useRef<HTMLDivElement>(null);
  const fechar = useCallback(() => {
    const ir = () => router.push(destinoDoX(rotaLista, modo === "sobre-lista" ? enderecoDaLista : null), { scroll: false });
    // Editando com alterações (o aviso de sair sem salvar só pega links): o X e o Esc perguntam antes de fechar
    const pergunta = confirmarFecharSemSalvar(painelRef.current);
    if (!pergunta) return ir();
    void pergunta.then((ok) => { if (ok) ir(); });
  }, [modo, router, rotaLista]);

  useLayoutEffect(() => {
    const rolagem = areaDeRolagem();
    if (modo === "sobre-lista") devolverRolagem();
    const fundo = modo === "sobre-lista" ? document.querySelector<HTMLElement>("[data-lista-sob-painel]") : null;
    const antes = rolagem?.style.overflowY ?? "";
    if (rolagem) rolagem.style.overflowY = "hidden";
    fundo?.setAttribute("inert", "");
    // Imprimir a ficha não leva a lista de baixo junto
    fundo?.classList.add("print:hidden");
    const p = painelRef.current;
    if (p && !p.contains(document.activeElement)) p.focus({ preventScroll: true });
    // Um painel por vez: a edição aberta por cima da ficha (link direto) esconde a ficha enquanto está aberta
    const debaixo = [...document.querySelectorAll<HTMLElement>("[data-painel-sobre-lista]")].filter((el) => el !== raizRef.current);
    for (const el of debaixo) el.style.display = "none";
    return () => {
      for (const el of debaixo) el.style.display = "";
      if (rolagem) rolagem.style.overflowY = antes;
      fundo?.removeAttribute("inert");
      fundo?.classList.remove("print:hidden");
      if (modo === "sobre-lista") devolverRolagem();
    };
  }, [modo]);

  // Esc fecha, como o X, quando nada mais quer o Esc (a mesma regra do painel da OS)
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const alvo = e.target as HTMLElement | null;
      const painel = painelRef.current;
      const outrasCamadas = [...document.querySelectorAll<HTMLElement>("[role=dialog], [role=alertdialog], [role=menu], [role=listbox]")]
        .filter((el) => el !== painel && el.getClientRects().length > 0).length;
      if (escFechaPainelOs({ jaTratado: e.defaultPrevented, digitando: !!alvo?.closest?.("input, textarea, select, [contenteditable=true]"), outrasCamadas })) {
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
      <div ref={raizRef} className={cn("fixed inset-0 print:static print:z-auto", CAMADA.painelPagina)} data-painel-sobre-lista={modo}>
        <div className="absolute inset-0 bg-ink/40 print:hidden" aria-hidden data-fundo-painel-lista />
        {/* Como no Field: o painel encosta à direita e deixa a lista à vista na esquerda (no celular, a tela toda).
            App instalado no iPhone: o X e o título da ficha (OS, orçamento) não ficam sob o relógio, nem o fim dela sob a
            barra de início; no computador as duas áreas valem 0 e o espaço é o de antes. Na impressão, sem espaço (!). */}
        <div ref={painelRef} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1}
          className="absolute inset-y-0 right-0 w-full lg:w-[min(1240px,calc(100%-14rem))] overflow-y-auto overscroll-contain bg-surface-page shadow-elevated p-4 sm:p-6 pt-[calc(1rem+var(--area-segura-topo))] sm:pt-[calc(1.5rem+var(--area-segura-topo))] pb-[calc(1rem+var(--area-segura-baixo))] sm:pb-[calc(1.5rem+var(--area-segura-baixo))] outline-none print:static print:w-auto print:overflow-visible print:!p-0 print:shadow-none"
          data-painel-lista-conteudo>
          {children}
        </div>
      </div>
    </PainelCtx.Provider>
  );
}
