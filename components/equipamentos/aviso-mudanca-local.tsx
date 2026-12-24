"use client";

import { useEffect, useState } from "react";
import { AvisosImpacto } from "@/components/ui/inativar-registro";

/** Outro local ou outro cliente escolhido na edição: diz, antes de salvar, o que acontece com as OS, os planos e as unidades ligadas */
export function AvisoMudancaLocal({ equipamentoId, de, para }: { equipamentoId: string; de: string; para: string }) {
  const [avisos, setAvisos] = useState<string[]>([]);
  useEffect(() => {
    setAvisos([]);
    if (!para || para === de) return;
    const ctrl = new AbortController();
    fetch(`/api/equipamentos/${equipamentoId}/mudanca?unidadeId=${encodeURIComponent(para)}`, { cache: "no-store", signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (Array.isArray(d?.avisos)) setAvisos(d.avisos); })
      .catch(() => { /* sem rede: o salvar diz o que mudou */ });
    return () => ctrl.abort();
  }, [equipamentoId, de, para]);
  return <AvisosImpacto avisos={avisos} titulo="Ao mudar de local:" />;
}
