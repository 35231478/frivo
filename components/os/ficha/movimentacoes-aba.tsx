"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, PackageCheck, Search, ShoppingCart, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatarDataHora } from "@/lib/utils";
import { formatarQtd } from "@/lib/estoque/regras";
import {
  FILTROS_MOVIMENTACAO, ROTULO_FILTRO_MOVIMENTACAO, contarPorFiltro, filtrarMovimentacoes, filtroInicial,
  type FiltroMovimentacao, type LinhaMovimentacao,
} from "@/lib/os/movimentacoes";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";

/**
 * OS IGUAL AO FIELD: a aba MOVIMENTAÇÕES. No alto, "Filtrar por" (Depósito ou Inventário) e a busca; embaixo, uma linha
 * por movimentação de estoque da OS (o produto, o que aconteceu, a quantidade, onde, quem e quando); sem nada, o vazio
 * do Field com o 0. A regra das linhas: lib/os/movimentacoes.
 *
 * Frivo, à direita do alto: "Conferir materiais" e "Solicitar compra". Cada um abre, logo abaixo da lista, o bloco
 * recolhido dele (a conferência, a separação e o material de campo; os pedidos de compra). `versao` recarrega a lista
 * quando a separação, o uso ou a devolução mudam.
 */
export function MovimentacoesAba({ osId, versao = 0, conferir, solicitarCompra }: {
  osId: string; versao?: number;
  /** null: o botão não aparece (sem a permissão) */
  conferir: (() => void) | null;
  solicitarCompra: (() => void) | null;
}) {
  const [linhas, setLinhas] = useState<LinhaMovimentacao[] | null>(null);
  const [erro, setErro] = useState(false);
  const [filtro, setFiltro] = useState<FiltroMovimentacao | null>(null);
  const [busca, setBusca] = useState("");
  const [tentativa, setTentativa] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState<number>(TAMANHO_OPERACIONAL);

  useEffect(() => {
    let vivo = true;
    setErro(false);
    fetch(`/api/ordens/${osId}/movimentacoes`, { cache: "no-store" })
      .then(async (r) => (r.ok ? (await r.json())?.movimentacoes : Promise.reject(new Error(String(r.status)))))
      .then((l: LinhaMovimentacao[]) => {
        if (!vivo) return;
        const lista = Array.isArray(l) ? l : [];
        setLinhas(lista);
        setFiltro((f) => f ?? filtroInicial(lista));
      }, () => { if (vivo) { setErro(true); setLinhas((x) => x ?? []); } });
    return () => { vivo = false; };
  }, [osId, versao, tentativa]);

  const atual = filtro ?? "deposito";
  const contagem = useMemo(() => contarPorFiltro(linhas ?? []), [linhas]);
  const visiveis = useMemo(() => filtrarMovimentacoes(linhas ?? [], atual, busca), [linhas, atual, busca]);
  // Mudou o filtro, a busca ou a lista encurtou: a página nunca passa da última
  const naPagina = Math.min(pagina, Math.max(1, Math.ceil(visiveis.length / porPagina)));
  const daPagina = visiveis.slice((naPagina - 1) * porPagina, naPagina * porPagina);

  return (
    <section className="space-y-4" data-aba-movimentacoes>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-ink-muted min-w-0">
          <span className="shrink-0">Filtrar por:</span>
          <select value={atual} onChange={(e) => { setFiltro(e.target.value as FiltroMovimentacao); setPagina(1); }} aria-label="Filtrar movimentações" data-filtro-movimentacoes
            className="min-w-0 bg-transparent text-sm font-semibold text-acento rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-acento cursor-pointer">
            {FILTROS_MOVIMENTACAO.map((f) => <option key={f} value={f}>{ROTULO_FILTRO_MOVIMENTACAO[f]} ({contagem[f]})</option>)}
          </select>
        </label>
        <div className="relative w-full sm:w-64 sm:ml-2 order-last sm:order-none">
          <Search className="w-4 h-4 text-ink-subtle absolute left-3 top-1/2 -translate-y-1/2" aria-hidden />
          <Input value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} placeholder="Pesquisar produto" aria-label="Pesquisar nas movimentações" className="pl-9" data-busca-movimentacoes />
        </div>
        {/* Frivo: no lugar dos botões do alto; cada um abre o bloco dele, logo abaixo */}
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          {conferir && (
            <Button type="button" size="sm" variant="outline" onClick={conferir} data-conferir-materiais-aba>
              <PackageCheck className="w-4 h-4" aria-hidden /> Conferir materiais
            </Button>
          )}
          {solicitarCompra && (
            <Button type="button" size="sm" variant="outline" onClick={solicitarCompra} data-solicitar-compra-aba>
              <ShoppingCart className="w-4 h-4" aria-hidden /> Solicitar compra
            </Button>
          )}
        </div>
      </div>

      {linhas === null ? (
        <p className="text-sm text-ink-muted py-6 text-center" aria-busy="true">Carregando as movimentações…</p>
      ) : erro ? (
        <ErroAoCarregar oque="as movimentações" onTentar={() => setTentativa((t) => t + 1)} data-erro-movimentacoes />
      ) : visiveis.length === 0 ? (
        linhas.length
          ? <SemResultado busca={busca.trim()} onLimpar={() => { setBusca(""); setFiltro(filtroInicial(linhas)); }} data-movimentacoes-vazio />
          : <PrimeiraVez zero frase="Nenhuma movimentação registrada." texto="O que sair do estoque ou voltar para ele por esta OS aparece aqui." data-movimentacoes-vazio />
      ) : (
        <>
        <ul className="divide-y divide-surface-linha border border-surface-border rounded-lg overflow-hidden" data-lista-movimentacoes>
          {daPagina.map((l) => {
            const Icone = l.onde === "inventario" ? Truck : l.quantidade > 0 ? ArrowDownLeft : ArrowUpRight;
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 bg-white text-sm" data-movimentacao={l.onde}>
                <span className="w-9 h-9 rounded-full bg-surface-page border border-surface-border flex items-center justify-center shrink-0" aria-hidden>
                  <Icone className="w-4 h-4 text-ink-muted" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink sm:truncate">{l.codigo != null && <span className="text-ink-muted tabular-nums">{l.codigo} · </span>}{l.produto}</p>
                  <p className="text-xs text-ink-muted sm:truncate">{l.acao} · {l.local}{l.usuario ? ` · ${l.usuario}` : ""}</p>
                </div>
                <div className="text-right shrink-0 ml-auto">
                  <p className="font-semibold text-ink tabular-nums" data-quantidade-movimentacao>
                    {l.quantidade > 0 ? "+" : l.quantidade < 0 ? "−" : ""}{formatarQtd(Math.abs(l.quantidade))} {l.unidade}
                  </p>
                  <p className="text-xs text-ink-muted tabular-nums">{formatarDataHora(l.data)}</p>
                </div>
              </li>
            );
          })}
        </ul>
        <Paginacao estilo="field" total={visiveis.length} pagina={naPagina} porPagina={porPagina} padrao={TAMANHO_OPERACIONAL}
          onNavegar={(m) => {
            if ("por" in m) { setPorPagina(Number(m.por) || TAMANHO_OPERACIONAL); setPagina(1); } else setPagina(Number(m.pagina) || 1);
          }} />
        </>
      )}
    </section>
  );
}
