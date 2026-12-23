"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Enviados } from "@/lib/ui/texto-na-hora";
import { useFiltrosLembrados } from "@/components/listagem/use-filtros-lembrados";

export type Visao = "lista" | "cards";
const SEM_NAVEGACAO: readonly string[] = [];

/** Espera depois da última tecla antes de buscar no servidor */
export const DEBOUNCE_BUSCA_MS = 300;

function lerStorage(chave: string): string | null {
  try { return window.localStorage.getItem(chave); } catch { return null; }
}
function gravarStorage(chave: string, valor: string) {
  try { window.localStorage.setItem(chave, valor); } catch { /* modo privado etc. */ }
}

/**
 * Estado das listagens com filtro na URL (Equipamentos, Veículos…):
 * - a URL é a fonte da verdade (busca/paginação rodam no servidor);
 * - o último filtro usado volta ao abrir a tela "limpa" (useFiltrosLembrados: por usuário e empresa, no dia);
 * - visão lista/cards é preferência pessoal;
 * - itens por página: a preferência do usuário (lerTamanhoPreferido) vale ao abrir qualquer lista;
 * - busca ao vivo com debounce (sem Enter).
 * `chave` separa o que cada tela guarda (ex.: "equipamentos", "veiculos"); `paramBusca` é o nome do
 * parâmetro da busca na URL ("q" ou, nas listas antigas, "busca").
 * `rota`: o endereço da lista, nas listas com o registro aberto num painel por cima (Orçamentos, Clientes,
 * Equipamentos, Colaboradores). Fora dele, a lista está por baixo do painel e o endereço é o do registro (ex.:
 * `/orcamentos/<id>?aba=historico`): os filtros lembrados param (nem restauram no endereço do registro, nem
 * guardam a `aba` dele como filtro da lista), como a lista de OS.
 */
export function useListagemUrl({ chave, qAtual, paramBusca = "q", lembrarFiltros = true, navegacao = SEM_NAVEGACAO, rota }: {
  chave: string; qAtual: string; paramBusca?: string;
  /** Restaurar o último filtro ao abrir a tela "limpa" (todas as listas; desligue só onde não faz sentido) */
  lembrarFiltros?: boolean;
  /** Parâmetros da tela que não são filtro (ex.: `aba`): useFiltrosLembrados */
  navegacao?: readonly string[];
  /** O endereço da própria lista (ex.: "/orcamentos"), quando o registro abre num painel por cima dela */
  rota?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pendente, startTransition] = useTransition();
  const chaveVisao = `frivo:${chave}:visao`;

  const [visao, setVisao] = useState<Visao>("lista");
  const [busca, setBusca] = useState(qAtual);

  useEffect(() => {
    const v = lerStorage(chaveVisao);
    if (v === "cards" || v === "lista") setVisao(v);
  }, [chaveVisao]);
  function trocarVisao(v: Visao) { setVisao(v); gravarStorage(chaveVisao, v); }

  // Filtros lembrados (por usuário e empresa, no dia) e os itens por página preferidos: o hook único
  // Com o registro aberto por cima (o endereço não é o da lista), param: useFiltrosLembrados › pausado
  const sobPainel = !!rota && pathname !== rota;
  useFiltrosLembrados(chave, lembrarFiltros, navegacao, sobPainel);

  /** Aplica mudanças na URL; por padrão volta para a página 1. */
  function navegar(mudancas: Record<string, string | null>, manterPagina = false) {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(mudancas)) {
      if (v === null || v === "") p.delete(k); else p.set(k, v);
    }
    if (!manterPagina) p.delete("pagina");
    const qs = p.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: !manterPagina ? false : true }));
  }

  // Busca com debounce (servidor)
  const enviados = useRef(new Enviados()).current;
  useEffect(() => {
    const termo = busca.trim();
    if (termo === (enviados.ultimo ?? qAtual)) return;
    const t = setTimeout(() => { enviados.mandar(termo); navegar({ [paramBusca]: termo || null }); }, DEBOUNCE_BUSCA_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca]);
  // A resposta de uma busca que chega com a pessoa ainda digitando (4G) não apaga as letras que vieram depois dela
  useEffect(() => { if (!enviados.ehEco(qAtual)) setBusca(qAtual); }, [qAtual, enviados]);
  useEffect(() => { if (!pendente) enviados.esquecer(); }, [pendente, enviados]);

  function limpar() {
    setBusca("");
    // Limpa os filtros, mas mantém o tamanho de página escolhido e a volta da tela (`voltar`: de onde veio, não é filtro)
    const fica = new URLSearchParams();
    for (const k of ["por", "voltar"]) { const v = sp.get(k); if (v) fica.set(k, v); }
    const qs = fica.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  return { visao, trocarVisao, busca, setBusca, navegar, limpar, pendente };
}

/**
 * Um filtro de lista filtrada NO NAVEGADOR (QR Codes, Checklists preenchidos, Despesas de campo) espelhado na
 * URL: a tela responde na hora (estado) e o valor vai para a URL — e daí para os filtros lembrados
 * (useListagemUrl › useFiltrosLembrados), o mesmo das outras listas. A URL mudando (link do sino, filtro
 * restaurado) atualiza o estado. `vazio`: o valor padrão, que não vai para a URL. `extra`: parâmetros que vão
 * junto (ex.: a `aba` da tela). `ativo = false`: só estado (a lista embutida noutra tela, sem URL própria).
 */
export function useFiltroUrl(param: string, navegar: (m: Record<string, string | null>) => void, { vazio = "", extra, ativo = true }: {
  vazio?: string; extra?: Record<string, string>; ativo?: boolean;
} = {}): [string, (v: string) => void] {
  const sp = useSearchParams();
  const daUrl = ativo ? sp.get(param) || vazio : vazio;
  const [valor, setValor] = useState(daUrl);
  useEffect(() => { if (ativo) setValor(daUrl); }, [daUrl, ativo]);
  const mudar = (v: string) => {
    setValor(v);
    if (ativo) navegar({ [param]: v === vazio ? null : v, ...extra });
  };
  return [valor, mudar];
}
