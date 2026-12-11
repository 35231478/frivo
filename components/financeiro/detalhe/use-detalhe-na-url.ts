"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MARCA_DETALHE, PARAM_DETALHE, detalheDoEndereco, enderecoComDetalhe } from "@/lib/financeiro/detalhe-lancamento";

/**
 * A conta aberta no painel "Detalhe do lançamento", guardada no endereço (`?conta=ID`), como no Conta Azul:
 *  - abrir EMPILHA uma entrada no histórico (window.history.pushState: o Next 15 acompanha o useSearchParams sem ir ao
 *    servidor); a lista por baixo não recarrega nem perde nada (período, filtros, busca, página, seleção, rolagem);
 *  - o voltar do navegador (ou do aparelho) fecha o painel: uma entrada só, um nível só;
 *  - Voltar, X e Esc fecham pelo mesmo caminho: se a entrada é a do painel, `history.back()`; se o painel abriu por
 *    um link direto ou por recarregar a página (não há entrada nossa), tira o `?conta=` no lugar (replaceState);
 *  - trocar de conta DENTRO do painel (parcela → lançamento, parcela irmã) troca o endereço no lugar: continua um
 *    nível só, e um voltar fecha o painel.
 * `inicial`: a conta do endereço na primeira pintura, quando a página do servidor leu o `?conta=` (null = nenhuma);
 * sem ele, vale o endereço do navegador. `aceitar`: quem usa só
 * abre as contas que conhece (a aba Cobrança da OS abre só as dela; a lista abre qualquer uma).
 *
 * As camadas (components/ui/camadas) não empilham entrada para o painel: o histórico dele é este. Os modais abertos
 * de dentro dele seguem a regra das camadas.
 */
export function useDetalheNaUrl({ inicial, aceitar, param = PARAM_DETALHE }: {
  inicial?: string | null; aceitar?: (id: string) => boolean; param?: string;
} = {}) {
  const aceitarRef = useRef(aceitar);
  aceitarRef.current = aceitar;
  const filtrar = (v: string | null) => (v && (!aceitarRef.current || aceitarRef.current(v)) ? v : null);
  // Com `inicial` (mesmo null), vale o que o servidor leu; sem, o endereço do navegador (a página não lê o ?conta=)
  const [id, setId] = useState<string | null>(() => filtrar(inicial !== undefined ? inicial : typeof window !== "undefined" ? detalheDoEndereco(window.location.search, param) : null));
  // Esta tela empilhou a entrada do painel. A marca no history.state não basta: o router.refresh() do Next (depois de
  // uma ação) regrava o estado da entrada sem as marcas dos outros
  const empilhou = useRef(false);

  // O voltar/avançar do navegador: o endereço manda
  useEffect(() => {
    const aoVoltar = () => { empilhou.current = false; setId(filtrar(detalheDoEndereco(window.location.search, param))); };
    window.addEventListener("popstate", aoVoltar);
    return () => window.removeEventListener("popstate", aoVoltar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [param]);

  const abrir = useCallback((novo: string) => {
    const h = window.history;
    const url = enderecoComDetalhe(window.location.href, novo, param);
    const marcada = !!(h.state as Record<string, unknown> | null)?.[MARCA_DETALHE];
    try {
      // Já aberto: troca no lugar (um nível só). Fechado: uma entrada nova, marcada como do painel. O estado vai SEM os
      // campos internos do Next (__NA, árvore): assim o Next copia os dele e passa a ler o endereço novo
      // (useSearchParams, router.refresh)
      if (detalheDoEndereco(window.location.search, param)) h.replaceState({ [MARCA_DETALHE]: marcada || empilhou.current }, "", url);
      else { h.pushState({ [MARCA_DETALHE]: true }, "", url); empilhou.current = true; }
    } catch { /* sem histórico: o painel abre do mesmo jeito */ }
    setId(novo);
  }, [param]);

  const fechar = useCallback(() => {
    setId(null);
    if (!detalheDoEndereco(window.location.search, param)) return;
    const h = window.history;
    const nossa = empilhou.current || !!(h.state as Record<string, unknown> | null)?.[MARCA_DETALHE];
    empilhou.current = false;
    try {
      if (nossa) h.back();
      else h.replaceState({}, "", enderecoComDetalhe(window.location.href, null, param));
    } catch { /* sem histórico */ }
  }, [param]);

  return { id, abrir, fechar };
}
