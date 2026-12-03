"use client";

import { useEffect, useState } from "react";
import type { TabelaPrecoCliente } from "@/components/orcamento/itens-tabela";

/**
 * A tabela de preço do cliente escolhido (GET /api/clientes/{id}/tabela-preco), num lugar só para o orçamento, a
 * medição, a OS e o contrato. Trocar o cliente busca de novo; sem cliente, nada.
 *  - `tabela`: a tabela ATIVA (dá o preço dos itens dela), ou null;
 *  - `inativa`: o cliente está ligado a uma tabela inativa (valem os preços padrão; a tela avisa);
 *  - `tabelaId`: a tabela LIGADA ao cliente, ativa ou não — é ela que decide quais itens "exclusivos" o cliente vê
 *    (lib/precos/catalogo-cliente). null = cliente sem tabela = só o catálogo geral.
 */
export function useTabelaPrecoCliente(clienteId: string | null | undefined) {
  const [tabela, setTabela] = useState<TabelaPrecoCliente | null>(null);
  const [inativa, setInativa] = useState<{ id: string; nome: string } | null>(null);
  useEffect(() => {
    // Sem cliente: nada. Trocando de cliente, a tabela anterior fica até a resposta (como sempre foi no orçamento)
    if (!clienteId) { setTabela(null); setInativa(null); return; }
    let vivo = true;
    fetch(`/api/clientes/${encodeURIComponent(clienteId)}/tabela-preco`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo) { setTabela(d && d.itens ? d : null); setInativa(d?.vinculadaInativa ?? null); } })
      .catch(() => { if (vivo) { setTabela(null); setInativa(null); } });
    return () => { vivo = false; };
  }, [clienteId]);
  return { tabela, inativa, tabelaId: tabela?.id ?? inativa?.id ?? null };
}
