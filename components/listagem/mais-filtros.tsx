"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCaberNaTela } from "@/components/ui/caber-na-tela";
import { registrarVoltar } from "@/components/ui/camadas";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { filtroLigado } from "@/components/listagem/filtros-lista";
import { useLugarDosCampos } from "@/components/listagem/cabecalho-lista";

type Navegar = (m: Record<string, string | null>) => void;

/** O nome da etiqueta (FiltrosAplicados) pede ao MaisFiltros da tela que abra ou feche o campo; sem id, fecha todos */
const EVENTO_CAMPO = "frivo:campo-do-filtro";
export const alternarCampoDoFiltro = (id: string | null) => window.dispatchEvent(new CustomEvent(EVENTO_CAMPO, { detail: id }));

/**
 * O estado de "Mais filtros" (Financeiro, Vendas, Compras, Estoque, Clientes e os cadastros), um só para as duas
 * montagens: a BarraFiltros (com período) e o MaisFiltros do CabecalhoLista. Escolher um nome no menu abre o campo, a
 * escolha vale na hora e, com valor, o campo fecha e fica a etiqueta com ×.
 */
export function useMenuFiltros(filtros: FiltroDef[], navegar: Navegar) {
  const sp = useSearchParams();
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const ligado = (f: FiltroDef) => filtroLigado(f, sp);

  // Escolheu o valor, o campo fecha (fica a etiqueta). O de dois campos (de/até), o largo e o texto em digitação ficam
  const valorDe = (f: FiltroDef) => f.params.map((k) => sp.get(k) ?? "").join("|");
  const valores = filtros.map((f) => `${f.id}=${valorDe(f)}`).join("&");
  const antes = useRef<Record<string, string> | null>(null);
  useEffect(() => {
    const agora = Object.fromEntries(filtros.map((f) => [f.id, valorDe(f)]));
    const velhos = antes.current;
    antes.current = agora;
    if (!velhos) return;
    const digitando = document.activeElement?.closest("input[data-filtro]")?.closest("[data-filtro-caixa]")?.getAttribute("data-filtro-caixa");
    const prontos = filtros.filter((f) => f.params.length === 1 && !f.largo && f.id !== digitando && agora[f.id] && agora[f.id] !== velhos[f.id]).map((f) => f.id);
    if (prontos.length) setEscolhidos((e) => e.filter((id) => !prontos.includes(id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valores]);

  const fechar = (id: string) => setEscolhidos((e) => e.filter((x) => x !== id));
  return {
    ligado,
    /** Os que têm valor no endereço */
    ligados: filtros.filter(ligado),
    /** Os marcados no menu: com valor ou com o campo aberto */
    marcados: filtros.filter((f) => ligado(f) || escolhidos.includes(f.id)),
    /** Os campos abertos embaixo, na ordem do menu */
    abertos: filtros.filter((f) => escolhidos.includes(f.id)),
    abrir: (id: string) => setEscolhidos((e) => (e.includes(id) ? e : [...e, id])),
    fechar,
    fecharTodos: () => setEscolhidos([]),
    alternar: (id: string) => setEscolhidos((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id])),
    tirar: (f: FiltroDef) => {
      fechar(f.id);
      if (ligado(f)) navegar(Object.fromEntries(f.params.map((k) => [k, null])));
    },
  };
}
export type MenuFiltros = ReturnType<typeof useMenuFiltros>;

/** O botão "Mais filtros" e o MENU com os nomes dos filtros, como no Conta Azul */
export function BotaoMaisFiltros({ filtros, menu, ativos }: {
  filtros: FiltroDef[];
  menu: MenuFiltros;
  /** O número no botão (padrão: os filtros com valor) */
  ativos?: number;
}) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  useCaberNaTela(lista, aberto, true);
  useEffect(() => {
    if (!aberto) return;
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    // O voltar do Android fecha só a lista, como no menu de ações (antes saía da tela); no computador não está ligado
    const soltarVoltar = registrarVoltar({ fechar: () => setAberto(false) });
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); soltarVoltar(); };
  }, [aberto]);
  const n = ativos ?? menu.ligados.length;
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="menu" aria-expanded={aberto} data-mais-filtros
        className={cn("inline-flex items-center gap-2 h-9 max-lg:min-h-11 px-3 sm:px-4 rounded-lg text-sm font-semibold border transition-colors whitespace-nowrap",
          aberto || n ? "bg-primary-50 border-primary-200 text-primary-700" : "bg-white border-surface-border text-primary-700 hover:bg-primary-50")}
      >
        Mais filtros
        {n > 0 && <span className="text-[10px] font-bold bg-primary-500 text-white rounded-full min-w-4 h-4 px-1 flex items-center justify-center" data-filtros-ativos>{n}</span>}
        <ChevronDown className={cn("w-4 h-4 transition-transform", aberto && "rotate-180")} aria-hidden />
      </button>
      {aberto && (
        // No celular a lista abre presa embaixo, logo acima da barra de baixo (Início, OS...): solta abaixo do botão ela
        // passava da tela e os últimos filtros ("Mostrar cancelados") ficavam sob a barra. Do sm para cima, embaixo
        // do botão, dentro da tela (useCaberNaTela).
        <ul ref={lista} role="menu" aria-label="Mais filtros" className="absolute z-40 left-0 sm:left-auto sm:right-0 mt-1 w-64 max-h-[70vh] overflow-y-auto bg-white border border-surface-border rounded-lg shadow-elevated py-1 max-sm:fixed max-sm:inset-x-3 max-sm:w-auto max-sm:mt-0 max-sm:bottom-[calc(4.5rem+var(--area-segura-baixo))] max-sm:max-h-[55dvh]" data-menu-filtros>
          {filtros.map((f) => {
            const v = menu.marcados.includes(f);
            return (
              <li key={f.id} role="none">
                <button type="button" role="menuitem" onClick={() => { setAberto(false); menu.abrir(f.id); }} data-filtro-opcao={f.id}
                  className={cn("w-full flex items-center justify-between gap-2 px-4 py-2.5 max-lg:min-h-11 text-sm text-left hover:bg-surface-alt", v ? "text-primary-700 font-semibold" : "text-ink")}>
                  {f.label}
                  {v && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Os campos escolhidos no menu, cada um com o nome e o ×; a escolha vale na hora */
export function CamposDosFiltros({ menu, className }: { menu: MenuFiltros; className?: string }) {
  if (!menu.abertos.length) return null;
  return (
    <div className={cn("grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3", className)} data-painel-filtros>
      {menu.abertos.map((f) => {
        const ligado = menu.ligado(f);
        return (
          <div key={f.id} className={cn("flex flex-col gap-1 min-w-0", f.largo && "sm:col-span-2 lg:col-span-4")} data-filtro-caixa={f.id} data-filtro-ativo={ligado || undefined}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">{f.label}</span>
              <button type="button" data-fechar-filtro={f.id}
                // Com valor, o × do campo só fecha: quem tira o filtro é o × da etiqueta
                {...(ligado
                  ? { onClick: () => menu.fechar(f.id), "aria-label": `Fechar o campo ${f.label}`, title: "Fechar" }
                  : { onClick: () => menu.tirar(f), "aria-label": `Tirar o filtro ${f.label}`, title: "Tirar este filtro" })}
                className="alvo-44 text-ink-subtle hover:text-ink rounded p-0.5"><X className="w-3.5 h-3.5" /></button>
            </div>
            {f.render()}
          </div>
        );
      })}
    </div>
  );
}

/** O filtro único da tela: fica à vista, com o nome, e vale na hora (sem botão nem menu) */
export function FiltroUnico({ filtro, comRotulo, className }: { filtro: FiltroDef; comRotulo?: boolean; className?: string }) {
  return (
    <div role="group" aria-label={filtro.label} className={cn("flex flex-col gap-1 min-w-0", className)} data-filtro-unico={filtro.id}>
      {comRotulo && <span className="text-xs font-medium text-ink-muted">{filtro.label}</span>}
      {filtro.render()}
    </div>
  );
}

/**
 * "Mais filtros" ao lado da busca do CabecalhoLista (`maisFiltros`), nas listas sem barra de período: o menu com os
 * nomes; o campo escolhido abre embaixo da linha. As etiquetas são do FiltrosAplicados (`comMenu`), logo abaixo. Com um
 * filtro só, ele fica à vista (no celular, embaixo da busca, para nenhum dos dois ficar cortado) e o botão não existe. No operacional o jeito é outro, o do Field: BotaoFiltros.
 */
export function MaisFiltros({ filtros, navegar }: { filtros: FiltroDef[]; navegar: Navegar }): ReactNode {
  const lugar = useLugarDosCampos();
  const menu = useMenuFiltros(filtros, navegar);
  const { alternar, fecharTodos } = menu;
  useEffect(() => {
    const ouvir = (e: Event) => { const id = (e as CustomEvent<string | null>).detail; if (id) alternar(id); else fecharTodos(); };
    window.addEventListener(EVENTO_CAMPO, ouvir);
    return () => window.removeEventListener(EVENTO_CAMPO, ouvir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!filtros.length) return null;
  if (filtros.length === 1) return <FiltroUnico filtro={filtros[0]} className="w-full sm:w-48" />;
  const campos = menu.abertos.length > 0 && <CamposDosFiltros menu={menu} className="card p-3 sm:p-4" />;
  return (
    <>
      <BotaoMaisFiltros filtros={filtros} menu={menu} />
      {campos && (lugar ? createPortal(campos, lugar) : campos)}
    </>
  );
}
