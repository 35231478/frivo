"use client";

import { useEffect, useState } from "react";
import { HORA_PADRAO_AGENDA_FABRICA } from "@/lib/calendario/hora-padrao";

/**
 * Agenda (anotação do Edione, 07/12): a hora que o campo da hora traz ao escolher o dia, a da empresa
 * (GET /api/configuracoes/agenda). Uma leitura por carregamento da página; sem resposta, a de fábrica.
 */
let emCache: Promise<string> | null = null;

function carregar(): Promise<string> {
  emCache ??= fetch("/api/configuracoes/agenda")
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (typeof d?.horaPadrao === "string" ? d.horaPadrao : HORA_PADRAO_AGENDA_FABRICA))
    .catch(() => { emCache = null; return HORA_PADRAO_AGENDA_FABRICA; });
  return emCache;
}

/** `ativo` = false adia a leitura (o formulário ainda fechado não busca nada). */
export function useHoraPadraoAgenda(ativo = true): string {
  const [hora, setHora] = useState(HORA_PADRAO_AGENDA_FABRICA);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    carregar().then((h) => { if (vivo) setHora(h); });
    return () => { vivo = false; };
  }, [ativo]);
  return hora;
}
