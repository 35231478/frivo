"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  MARCA_DETALHE, PARAM_DETALHE, PARAM_PAINEL, detalheDoEndereco, ehPainel, enderecoComDetalhe, type PainelEmpilhado,
} from "@/lib/financeiro/detalhe-lancamento";
import { marcarVoltando } from "@/components/financeiro/detalhe/depois-do-voltar";

/** Marca no history.state da entrada que o painel de cima (Informar, Editar) empilhou */
const MARCA_PAINEL = "frivoPainel";
const marcaDetalhe = () => !!(window.history.state as Record<string, unknown> | null)?.[MARCA_DETALHE];
const painelDoEndereco = (search: string): PainelEmpilhado | null => { const v = detalheDoEndereco(search, PARAM_PAINEL); return ehPainel(v) ? v : null; };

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
 *
 * PR B — os níveis empilhados, como no Conta Azul: por cima do detalhe abre o "Informar recebimento" ou o "Editar
 * lançamento" (`&painel=receber|editar`). `abrirPainel` empilha mais uma entrada; `fecharPainel` (Cancelar, Voltar,
 * Esc, o voltar do navegador) volta UM nível, para o detalhe. `abrirComPainel` abre direto da lista (o ⋮ › Informar
 * recebimento): uma entrada só com os dois, e fechar o painel volta para a lista.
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
  const [painel, setPainel] = useState<PainelEmpilhado | null>(() => (typeof window !== "undefined" && id ? painelDoEndereco(window.location.search) : null));
  const empilhouPainel = useRef(false);
  // A conta aberta, para o nível de cima levar o `conta` junto (o detalhe pode ter aberto pelo `inicial`, lido pelo
  // servidor, sem o parâmetro no endereço do navegador)
  const idRef = useRef(id);
  idRef.current = id;

  // Clique dentro do sistema: a tela monta antes de o Next trocar o endereço, e o `&painel=` só se lê depois da montagem
  useEffect(() => {
    if (idRef.current) setPainel((p) => p ?? painelDoEndereco(window.location.search));
  }, []);

  // O voltar/avançar do navegador: o endereço manda
  useEffect(() => {
    const aoVoltar = () => {
      empilhou.current = false; empilhouPainel.current = false;
      const novo = filtrar(detalheDoEndereco(window.location.search, param));
      setId(novo);
      setPainel(novo ? painelDoEndereco(window.location.search) : null);
    };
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
    setId(null); setPainel(null);
    if (!detalheDoEndereco(window.location.search, param)) return;
    const h = window.history;
    const nossa = empilhou.current || !!(h.state as Record<string, unknown> | null)?.[MARCA_DETALHE];
    empilhou.current = false; empilhouPainel.current = false;
    try {
      if (nossa) { marcarVoltando(); h.back(); }
      else h.replaceState({}, "", enderecoComDetalhe(enderecoComDetalhe(window.location.href, null, param), null, PARAM_PAINEL));
    } catch { /* sem histórico */ }
  }, [param]);

  /** Abre o painel de cima (Informar, Editar) por cima do detalhe aberto: mais uma entrada no histórico */
  const abrirPainel = useCallback((novo: PainelEmpilhado) => {
    const h = window.history;
    try {
      // O detalhe abriu pelo `inicial` (lido pelo servidor) sem o `conta` no endereço do navegador: a entrada de baixo
      // passa a dizer qual conta está aberta, para o voltar de um nível cair no detalhe (e não na lista)
      if (idRef.current && !detalheDoEndereco(window.location.search, param)) {
        h.replaceState({ [MARCA_DETALHE]: marcaDetalhe() }, "", enderecoComDetalhe(window.location.href, idRef.current, param));
      }
    } catch { /* sem histórico */ }
    const url = enderecoComDetalhe(window.location.href, novo, PARAM_PAINEL);
    try {
      // Sem os campos internos do Next no estado (o mesmo cuidado do `abrir`): só as nossas marcas
      if (painelDoEndereco(window.location.search)) h.replaceState({ [MARCA_DETALHE]: marcaDetalhe(), [MARCA_PAINEL]: true }, "", url);
      else { h.pushState({ [MARCA_PAINEL]: true }, "", url); empilhouPainel.current = true; }
    } catch { /* sem histórico */ }
    setPainel(novo);
  }, [param]);

  /** Da lista, direto no painel de cima (⋮ › Informar recebimento): uma entrada só; fechar o painel volta à lista */
  const abrirComPainel = useCallback((conta: string, novo: PainelEmpilhado) => {
    // Com a conta já aberta no detalhe: é só mais um nível
    if (detalheDoEndereco(window.location.search, param) === conta) { abrirPainel(novo); return; }
    const h = window.history;
    const url = enderecoComDetalhe(enderecoComDetalhe(window.location.href, conta, param), novo, PARAM_PAINEL);
    try { h.pushState({ [MARCA_DETALHE]: true, [MARCA_PAINEL]: true }, "", url); empilhou.current = true; empilhouPainel.current = true; } catch { /* sem histórico */ }
    setId(conta); setPainel(novo);
  }, [param, abrirPainel]);

  /** Volta UM nível: do painel de cima para o detalhe (ou, se ele abriu direto da lista, para a lista) */
  const fecharPainel = useCallback(() => {
    setPainel(null);
    if (!painelDoEndereco(window.location.search)) return;
    const h = window.history;
    const nossa = empilhouPainel.current || !!(h.state as Record<string, unknown> | null)?.[MARCA_PAINEL];
    empilhouPainel.current = false;
    try {
      if (nossa) { marcarVoltando(); h.back(); }
      else h.replaceState({ [MARCA_DETALHE]: marcaDetalhe() }, "", enderecoComDetalhe(window.location.href, null, PARAM_PAINEL));
    } catch { /* sem histórico */ }
  }, []);

  return { id, abrir, fechar, painel, abrirPainel, abrirComPainel, fecharPainel };
}
