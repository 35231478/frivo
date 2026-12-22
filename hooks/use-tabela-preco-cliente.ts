"use client";

import { useEffect, useState } from "react";
import type { TabelaPrecoCliente } from "@/components/orcamento/itens-tabela";

/**
 * A tabela de preço do cliente escolhido (GET /api/clientes/{id}/tabela-preco), num lugar só para o orçamento, a
 * medição, a OS e o contrato. Trocar o cliente (ou o contrato) busca de novo; sem cliente, nada.
 *  - `contratoId`: o documento é de um contrato (OS, medição); a tabela do contrato vale no lugar da do cliente;
 *  - `tabela`: a tabela que VALE (ativa, publicada, na vigência), com o preço dos itens dela e os da regra
 *    automática, ou null;
 *  - `inativa`: há uma tabela ligada que não vale hoje (inativa, rascunho ou fora da vigência): valem os preços
 *    padrão e a tela mostra `inativa.aviso`;
 *  - `tabelaId`: a tabela LIGADA ao cliente, valendo ou não — é ela que decide quais itens "exclusivos" o cliente vê
 *    (lib/precos/catalogo-cliente). null = cliente sem tabela = só o catálogo geral.
 */
export function useTabelaPrecoCliente(clienteId: string | null | undefined, contratoId?: string | null) {
  const [tabela, setTabela] = useState<TabelaPrecoCliente | null>(null);
  const [inativa, setInativa] = useState<{ id: string; nome: string; aviso?: string } | null>(null);
  const [tabelaDoCliente, setTabelaDoCliente] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    // Sem cliente: nada. Trocando de cliente, a tabela anterior fica até a resposta (como sempre foi no orçamento)
    if (!clienteId) { setTabela(null); setInativa(null); setTabelaDoCliente(undefined); return; }
    let vivo = true;
    const q = contratoId ? `?contratoId=${encodeURIComponent(contratoId)}` : "";
    fetch(`/api/clientes/${encodeURIComponent(clienteId)}/tabela-preco${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!vivo) return;
        setTabela(d && d.itens ? d : null);
        setInativa(d?.vinculadaInativa ?? null);
        setTabelaDoCliente(d && "tabelaDoClienteId" in d ? (d.tabelaDoClienteId ?? null) : undefined);
      })
      .catch(() => { if (vivo) { setTabela(null); setInativa(null); setTabelaDoCliente(undefined); } });
    return () => { vivo = false; };
  }, [clienteId, contratoId]);
  return { tabela, inativa, tabelaId: tabelaDoCliente !== undefined ? tabelaDoCliente : (tabela?.id ?? inativa?.id ?? null) };
}
