"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AREA_CAIXA_MARCAR, CAIXA_MARCAR } from "@/lib/listas/alvo-toque";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { MenuSelecao } from "@/components/listagem/menu-selecao";

/**
 * Seleção de linhas numa lista — a parte que a `TabelaPro` e os cartões do celular precisam: QUAIS
 * ids estão marcados. Dois provedores alimentam este contexto:
 *  - `SelecaoMassaProvider` (components/acoes-massa/selecao): listas com ações em massa (OS,
 *    orçamentos, cadastros), seleção que atravessa páginas e "selecionar todos do filtro";
 *  - `SelecaoLinhasProvider` (aqui): listas sem ações em massa (Contas a Receber/Pagar, NFS-e),
 *    seleção da página — serve ao realce da linha e ao painel "Total dos N selecionados".
 * A `TabelaPro` lê o contexto e pinta a linha marcada (PLANILHA.linhaSelecionada), em qualquer tela.
 */
export const SelecionadosCtx = createContext<ReadonlySet<string> | null>(null);

/** Os ids marcados na lista em volta (null = a lista não tem seleção) */
export const useLinhasSelecionadas = () => useContext(SelecionadosCtx);

export function SelecionadosProvider({ selecionados, children }: { selecionados: ReadonlySet<string>; children: ReactNode }) {
  return <SelecionadosCtx.Provider value={selecionados}>{children}</SelecionadosCtx.Provider>;
}

interface CtxLinhas {
  selecionados: ReadonlySet<string>;
  idsPagina: string[];
  alternar: (id: string, marcar?: boolean) => void;
  alternarPagina: (marcar: boolean) => void;
  limpar: () => void;
  /** false no perfil somente leitura (Contador): a lista não oferece caixas de seleção nem lote */
  ativa: boolean;
}
const SelecaoLinhasCtx = createContext<CtxLinhas | null>(null);

export function useSelecaoLinhas() {
  const c = useContext(SelecaoLinhasCtx);
  if (!c) throw new Error("useSelecaoLinhas fora de SelecaoLinhasProvider");
  return c;
}

/** Se a lista em volta oferece seleção (false no somente leitura): a tela tira a coluna das caixas */
export const useComSelecao = () => useSelecaoLinhas().ativa;

/**
 * Seleção simples da página: marcar/desmarcar uma linha ou a página inteira. Quando a página muda
 * (outros ids: filtro, período, paginação), a seleção zera — assim o que está marcado está sempre
 * na tela, e o painel de totais soma o que o usuário vê.
 * No perfil somente leitura (Contador) não há seleção: a página não tem ids marcáveis e as caixas não aparecem
 * (sem seleção, sem lote; o servidor recusa o lote de qualquer forma).
 */
export function SelecaoLinhasProvider({ idsPagina: idsDaPagina, children }: { idsPagina: string[]; children: ReactNode }) {
  const ativa = !usePermissoes().somenteLeitura;
  const idsPagina = useMemo(() => (ativa ? idsDaPagina : []), [ativa, idsDaPagina]);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const chave = idsPagina.join("|");
  const anterior = useRef(chave);
  useEffect(() => {
    if (anterior.current !== chave) { anterior.current = chave; setSelecionados(new Set()); }
  }, [chave]);

  const alternar = useCallback((id: string, marcar?: boolean) => {
    if (!ativa) return;
    setSelecionados((s) => {
      const n = new Set(s);
      if (marcar ?? !n.has(id)) n.add(id); else n.delete(id);
      return n;
    });
  }, [ativa]);
  const alternarPagina = useCallback((marcar: boolean) => {
    setSelecionados((s) => {
      const n = new Set(s);
      for (const id of idsPagina) { if (marcar) n.add(id); else n.delete(id); }
      return n;
    });
  }, [idsPagina]);
  const limpar = useCallback(() => setSelecionados(new Set()), []);

  const value = useMemo<CtxLinhas>(() => ({ selecionados, idsPagina, alternar, alternarPagina, limpar, ativa }), [selecionados, idsPagina, alternar, alternarPagina, limpar, ativa]);
  return (
    <SelecaoLinhasCtx.Provider value={value}>
      <SelecionadosProvider selecionados={selecionados}>{children}</SelecionadosProvider>
    </SelecaoLinhasCtx.Provider>
  );
}

const clsCheckbox = CAIXA_MARCAR;

/** Caixa de uma linha (mesma cara da seleção em massa). Não deixa o clique "vazar" para a linha/link.
 *  No celular a área de toque é de 44 px (o <label> em volta marca e desmarca), sem mudar a altura da linha. */
export function CheckboxSelecao({ id, rotulo, className, ...resto }: { id: string; rotulo?: string; className?: string } & Record<`data-${string}`, string | undefined>) {
  const { selecionados, alternar, ativa } = useSelecaoLinhas();
  if (!ativa) return null;
  return (
    <label className={cn(AREA_CAIXA_MARCAR, className)} onClick={(e) => e.stopPropagation()} data-area-selecao>
      <input
        type="checkbox" className={clsCheckbox} checked={selecionados.has(id)} data-selecao-linha={id} {...resto}
        aria-label={rotulo ? `Selecionar ${rotulo}` : "Selecionar"}
        onChange={(e) => alternar(id, e.target.checked)}
        onClick={(e) => e.stopPropagation()}
      />
    </label>
  );
}

/** A caixa do cabeçalho com a setinha das opções, como no Field. Aqui a seleção é só da página. */
export function CheckboxSelecaoPaginaComMenu() {
  const { selecionados, idsPagina, alternarPagina, limpar } = useSelecaoLinhas();
  if (idsPagina.length === 0) return null;
  return (
    <MenuSelecao caixa={<CheckboxSelecaoPagina />} opcoes={[
      { id: "pagina", rotulo: `Selecionar esta página (${idsPagina.length})`, onClick: () => alternarPagina(true) },
      { id: "limpar", rotulo: "Limpar seleção", onClick: limpar, desligada: selecionados.size === 0 },
    ]} />
  );
}

/** "Selecionar todos desta página" (indeterminado quando só parte da página está marcada). */
export function CheckboxSelecaoPagina({ className }: { className?: string }) {
  const { selecionados, idsPagina, alternarPagina } = useSelecaoLinhas();
  const marcados = idsPagina.filter((id) => selecionados.has(id)).length;
  const todos = idsPagina.length > 0 && marcados === idsPagina.length;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = marcados > 0 && !todos; }, [marcados, todos]);
  if (idsPagina.length === 0) return null;
  return (
    <label className={AREA_CAIXA_MARCAR} data-area-selecao>
      <input
        ref={ref} type="checkbox" className={cn(clsCheckbox, className)} checked={todos} data-selecao-pagina
        aria-label={todos ? "Desmarcar todos desta página" : "Selecionar todos desta página"}
        title={todos ? "Desmarcar todos desta página" : `Selecionar os ${idsPagina.length} desta página`}
        onChange={(e) => alternarPagina(e.target.checked)}
      />
    </label>
  );
}
