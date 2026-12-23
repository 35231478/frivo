"use client";

import { useCallback, useEffect, useState } from "react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { chaveFiltros, lerFiltrosFavoritos } from "@/lib/preferencias";

/**
 * Os filtros favoritos da pessoa nesta lista (a estrela): o navegador responde na hora e o servidor vem por trás
 * (a mesma rota das preferências das tabelas, chave "filtros:<tela>"); cada mudança grava nos dois.
 */
export function useFiltrosFavoritos(tela: string) {
  const { usuarioId } = usePermissoes();
  const chave = chaveFiltros(tela);
  const local = usuarioId ? `frivo:${chave}:${usuarioId}` : `frivo:${chave}`;
  const [favoritos, setFavoritos] = useState<string[]>([]);
  useEffect(() => {
    try { const raw = localStorage.getItem(local); if (raw) setFavoritos(lerFiltrosFavoritos(JSON.parse(raw)).favoritos); } catch { /* sem storage */ }
    let vivo = true;
    fetch(`/api/preferencias/${chave}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j: { valor?: unknown } | null) => {
      if (!vivo || !j?.valor) return;
      const f = lerFiltrosFavoritos(j.valor).favoritos;
      setFavoritos(f);
      try { localStorage.setItem(local, JSON.stringify({ favoritos: f })); } catch { /* sem storage */ }
    }).catch(() => {});
    return () => { vivo = false; };
  }, [chave, local]);
  const alternar = useCallback((id: string) => {
    setFavoritos((atual) => {
      const prox = atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id];
      try { localStorage.setItem(local, JSON.stringify({ favoritos: prox })); } catch { /* sem storage */ }
      fetch(`/api/preferencias/${chave}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ favoritos: prox }) }).catch(() => {});
      return prox;
    });
  }, [chave, local]);
  return { favoritos, alternar };
}
