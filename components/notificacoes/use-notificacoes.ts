"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EVENTO_NAO_LIDAS, atualizarSino } from "@/lib/ui/sino";
import { paginaVazia, type AbaNotificacoes, type PaginaNotificacoes } from "@/lib/notificacoes/regras";

const gravar = (corpo: unknown) => fetch("/api/notificacoes", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), keepalive: true,
}).then((r) => { if (!r.ok) throw new Error(String(r.status)); });

/**
 * As notificações de uma aba: carrega, busca mais e marca. A marca aparece na hora; se a gravação falhar, a lista é relida
 * e o erro fica na tela.
 */
export function useNotificacoes(aba: AbaNotificacoes, inicial?: PaginaNotificacoes) {
  const [pagina, setPagina] = useState<PaginaNotificacoes | null>(inicial ?? null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregandoMais, setCarregandoMais] = useState(false);
  // Só a última leitura vale: trocar de aba no meio de uma não mostra a lista da outra
  const vez = useRef(0);
  const primeira = useRef(!!inicial);

  const ler = useCallback(async (depoisDe?: string) => {
    const r = await fetch(`/api/notificacoes?aba=${aba}${depoisDe ? `&depoisDe=${encodeURIComponent(depoisDe)}` : ""}`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    return (Array.isArray(d?.itens) ? d : paginaVazia()) as PaginaNotificacoes;
  }, [aba]);

  const recarregar = useCallback(async () => {
    const minha = ++vez.current;
    try {
      const d = await ler();
      if (minha === vez.current) { setPagina(d); setErro(null); }
    } catch { if (minha === vez.current) setErro("Não foi possível carregar as notificações. Tente de novo."); }
  }, [ler]);

  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    setPagina(null);
    void recarregar();
  }, [recarregar]);

  // Chegou aviso (ou outra pessoa resolveu um) com a lista aberta: relê o começo e mantém o que já foi carregado abaixo
  const porLer = useRef<number | null>(null);
  porLer.current = pagina?.naoLidas ?? null;
  useEffect(() => {
    const aoContar = async (e: Event) => {
      if (porLer.current === null || (e as CustomEvent<number>).detail === porLer.current) return;
      const minha = vez.current;
      try {
        const d = await ler();
        if (minha !== vez.current) return;
        setPagina((p) => {
          if (!p) return d;
          const corte = d.itens.at(-1);
          // Do que estava carregado fica só o que vem depois do começo relido
          const resto = corte ? p.itens.slice(p.itens.findIndex((i) => i.id === corte.id) + 1).filter((i) => !d.itens.some((x) => x.id === i.id)) : [];
          const temResto = !!corte && p.itens.some((i) => i.id === corte.id) && resto.length > 0;
          return temResto ? { ...d, itens: [...d.itens, ...resto], temMais: p.temMais } : d;
        });
      } catch { /* sem rede: a próxima leitura do sino tenta de novo */ }
    };
    window.addEventListener(EVENTO_NAO_LIDAS, aoContar);
    return () => window.removeEventListener(EVENTO_NAO_LIDAS, aoContar);
  }, [ler]);

  const carregarMais = async () => {
    const ultima = pagina?.itens.at(-1);
    if (!ultima || carregandoMais) return;
    const minha = vez.current;
    setCarregandoMais(true);
    try {
      const d = await ler(ultima.id);
      if (minha === vez.current) setPagina((p) => (p ? { ...d, itens: [...p.itens, ...d.itens.filter((i) => !p.itens.some((x) => x.id === i.id))] } : d));
    } catch { setErro("Não foi possível carregar as notificações. Tente de novo."); }
    finally { setCarregandoMais(false); }
  };

  const depoisDeGravar = (p: Promise<void>) => p.then(() => { setErro(null); atualizarSino(); })
    .catch(async () => { await recarregar(); setErro("Não foi possível salvar. Tente de novo."); });

  const marcar = (id: string, m: { lida?: boolean; favorita?: boolean }) => {
    setPagina((p) => {
      const antes = p?.itens.find((i) => i.id === id);
      if (!p || !antes) return p;
      const depois = { ...antes, ...m };
      return {
        ...p, itens: p.itens.map((i) => (i.id === id ? depois : i)),
        naoLidas: Math.max(0, p.naoLidas + Number(!depois.lida) - Number(!antes.lida)),
        favoritas: Math.max(0, p.favoritas + Number(depois.favorita) - Number(antes.favorita)),
      };
    });
    void depoisDeGravar(gravar({ id, ...m }));
  };
  const marcarTodas = () => {
    setPagina((p) => (p ? { ...p, naoLidas: 0, itens: p.itens.map((i) => ({ ...i, lida: true })) } : p));
    void depoisDeGravar(gravar({ todas: true }));
  };
  return { pagina, erro, carregandoMais, recarregar, carregarMais, marcar, marcarTodas };
}
