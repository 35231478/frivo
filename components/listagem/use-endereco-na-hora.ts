"use client";

import { useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Enviados } from "@/lib/ui/texto-na-hora";

const useAntesDePintar = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * O endereço da lista como a pessoa o deixou no último clique. O navegador só troca o endereço depois que a lista nova
 * carrega; sem isto, o segundo filtro marcado antes disso partia do endereço antigo e tirava o primeiro.
 * `sp`: os filtros já com o que foi pedido (terminada a carga, vale o endereço). `mudar`: aplica as mudanças sobre ele e
 * vai para `rota`; o filtro novo volta para a página 1, a não ser com `manterPagina`.
 */
export function useEnderecoNaHora(rota: string) {
  const router = useRouter();
  const daUrl = useSearchParams();
  const [sp, mostrar] = useOptimistic<URLSearchParams>(daUrl);
  const [pendente, startTransition] = useTransition();
  const ultimo = useRef<URLSearchParams>(sp);
  useAntesDePintar(() => { ultimo.current = sp; }, [sp]);

  function ir(novo: URLSearchParams, scroll = false) {
    ultimo.current = novo;
    const qs = novo.toString();
    startTransition(() => { mostrar(novo); router.replace(qs ? `${rota}?${qs}` : rota, { scroll }); });
  }
  function mudar(mudancas: Record<string, string | null>, { manterPagina = false, scroll = false }: { manterPagina?: boolean; scroll?: boolean } = {}) {
    const novo = new URLSearchParams(ultimo.current.toString());
    for (const [k, v] of Object.entries(mudancas)) { if (v) novo.set(k, v); else novo.delete(k); }
    if (!manterPagina && !("pagina" in mudancas)) novo.delete("pagina");
    ir(novo, scroll);
  }
  return { sp, pendente, mudar, ir };
}

const lista = (valor: string) => valor.split(",").filter(Boolean);

/** "a,b,c" da URL com o valor ligado ou desligado (vazio = null: o filtro sai do endereço) */
export function alternarNaLista(valores: string, valor: string): string | null {
  const atual = lista(valores);
  return (atual.includes(valor) ? atual.filter((x) => x !== valor) : [...atual, valor]).join(",") || null;
}

/**
 * O filtro de VÁRIAS ESCOLHAS (valores separados por vírgula, como na URL): a marca aparece no clique e a próxima parte
 * dela, sem esperar a lista carregar. A mudança que vem de fora (Limpar, voltar, filtro lembrado) vale sobre as marcas.
 */
export function useEscolhasNaHora(valor: string, onChange: (v: string | null) => void) {
  const [atual, setAtual] = useState(valor);
  const ultimo = useRef(valor);
  const enviados = useRef(new Enviados()).current;
  useEffect(() => { if (!enviados.ehEco(valor)) { ultimo.current = valor; setAtual(valor); } }, [valor, enviados]);
  useEffect(() => { if (valor === atual) enviados.esquecer(); }, [valor, atual, enviados]);
  const marcados = lista(atual);
  return {
    marcados,
    marcado: (v: string) => marcados.includes(v),
    alternar: (v: string) => {
      const novo = alternarNaLista(ultimo.current, v);
      ultimo.current = novo ?? "";
      enviados.mandar(novo ?? "");
      setAtual(novo ?? "");
      onChange(novo);
    },
  };
}
