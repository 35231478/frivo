"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { TAMANHO_PADRAO } from "@/lib/listagem";
import { chaveHojeBR } from "@/lib/fuso";
import { abriuLimpa, chaveFiltrosLembrados, comNavegacao, filtroDeHoje, lembrado, semOPadrao, usadaHoje } from "@/lib/listagem/filtros-lembrados";
import { chaveLocalFiltros, queryDoAbrirCom } from "@/lib/preferencias";
import { lerTamanhoPreferido } from "@/components/listagem/listagem-ui";

function lerStorage(chave: string): string | null {
  try { return window.localStorage.getItem(chave); } catch { return null; }
}
function gravarStorage(chave: string, valor: string) {
  try { window.localStorage.setItem(chave, valor); } catch { /* modo privado, cota cheia: segue sem lembrar */ }
}

const SEM_PADRAO: Readonly<Record<string, string>> = {};

/**
 * FILTROS LEMBRADOS — o hook único de todas as listas com filtro na URL (useListagemUrl, que serve o
 * <ListaUrl> das listas do servidor, e a lista de OS, que monta a própria URL). Regra em
 * lib/listagem/filtros-lembrados: por usuário e empresa, no navegador, vale no mesmo dia de Brasília, e a
 * URL com parâmetros vence.
 *
 * Ao abrir limpa: restaura o filtro de hoje e aplica os itens por página preferidos (se a URL não disser
 * outro) — numa troca só de URL. A cada mudança de URL, guarda. Sem sessão (fora do painel), não lembra.
 * `navegacao`: parâmetros da TELA, não filtro (ex.: `aba`, quando cada aba tem os seus filtros): não contam para
 * "abriu limpa", não são guardados e ficam como estão ao restaurar.
 * `pausado`: a lista está montada, mas o endereço não é o dela (a lista de OS por baixo do painel da OS, Field
 * parte 1b): não restaura nem grava, senão o endereço da OS (ex.: `?aba=anexos`) viraria filtro lembrado.
 * `padrao`: o que o link da tela já traz com o valor de sempre (o ano de hoje num relatório): conta como tela limpa, e só
 * se guarda o valor diferente. `semTamanho`: a tela não usa os itens por página das listas.
 */
export function useFiltrosLembrados(
  tela: string, ativo = true, navegacao: readonly string[] = [], pausado = false,
  { padrao = SEM_PADRAO, semTamanho = false }: { padrao?: Readonly<Record<string, string>>; semTamanho?: boolean } = {},
) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  // Quem e em qual empresa: o provedor do painel (sem ele — fora do painel, em testes — o hook só não lembra)
  const { usuarioId, empresaId } = usePermissoes();
  const chave = ativo && usuarioId && empresaId ? chaveFiltrosLembrados(empresaId, usuarioId, tela) : null;
  const restaurou = useRef(false);
  const restaurando = useRef(false);
  const escolhas = semOPadrao(sp.toString(), padrao);

  useEffect(() => {
    if (pausado || restaurou.current) return;
    restaurou.current = true;
    let p = new URLSearchParams(sp.toString());
    let mudou = false;
    if (chave && abriuLimpa(escolhas, navegacao)) {
      const guardado = lerStorage(chave);
      // No começo do dia, a lista abre com o filtro salvo que a pessoa escolheu ("Abrir com", na gaveta Filtros)
      const salvo = filtroDeHoje(guardado, chaveHojeBR())
        ?? (usadaHoje(guardado, chaveHojeBR()) ? null : queryDoAbrirCom(lerStorage(chaveLocalFiltros(tela, usuarioId))));
      if (salvo) { p = new URLSearchParams(comNavegacao(salvo, sp.toString(), navegacao)); mudou = true; }
    }
    // Itens por página: a preferência lembrada (se nem a URL nem o filtro lembrado disserem outro)
    const pref = lerTamanhoPreferido();
    if (!semTamanho && !p.has("por") && pref && pref !== TAMANHO_PADRAO) { p.set("por", String(pref)); mudou = true; }
    if (mudou) {
      restaurando.current = true;
      router.replace(`${pathname}?${p}`, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp, pathname, router, chave, pausado]);

  useEffect(() => {
    if (!chave || pausado) return;
    // Enquanto restaura, não grava por cima a URL ainda vazia
    if (restaurando.current) {
      if (abriuLimpa(escolhas, navegacao)) return;
      restaurando.current = false;
    }
    gravarStorage(chave, lembrado(escolhas, chaveHojeBR(), navegacao));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp, chave, pausado]);
}
