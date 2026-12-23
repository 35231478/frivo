"use client";

import { useCallback, useEffect, useState } from "react";
import { BuscaSelect } from "@/components/ui/busca-select";
import type { OpcaoCliente } from "@/lib/clientes/opcoes";

/**
 * O filtro Cliente das listas (velocidade, 23/12): a lista de clientes vem quando o painel Filtros abre, não dentro da
 * página (lib/clientes/opcoes-server). Enquanto ela não chega, o já escolhido continua com o nome; sem resposta, o
 * filtro diz isso e oferece tentar de novo.
 */
let pedido: { em: number; p: Promise<OpcaoCliente[]> } | null = null;
/** Abrir e fechar o painel, ou trocar de lista, não baixa de novo o que acabou de vir */
const VALE_MS = 60_000;

export function buscarOpcoesDeClientes(): Promise<OpcaoCliente[]> {
  if (pedido && Date.now() - pedido.em < VALE_MS) return pedido.p;
  const p = fetch("/api/clientes/opcoes", { cache: "no-store" }).then(async (r) => {
    const lista: unknown = r.ok ? await r.json() : null;
    if (!Array.isArray(lista)) throw new Error(`clientes ${r.status}`);
    return lista as OpcaoCliente[];
  });
  const este = { em: Date.now(), p };
  pedido = este;
  p.catch(() => { if (pedido === este) pedido = null; });
  return p;
}

export function useOpcoesDeClientes(escolhidos: OpcaoCliente[], ligado = true) {
  const [lista, setLista] = useState<OpcaoCliente[] | null>(null);
  const [erro, setErro] = useState(false);
  const carregar = useCallback(() => {
    setErro(false);
    let vivo = true;
    buscarOpcoesDeClientes().then((l) => { if (vivo) setLista(l); }, () => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, []);
  useEffect(() => (ligado ? carregar() : undefined), [ligado, carregar]);
  return { opcoes: lista ?? escolhidos, carregando: ligado && !lista && !erro, erro, tentar: carregar };
}

export function ErroDosClientes({ tentar }: { tentar: () => void }) {
  return (
    <p className="text-xs text-ink-muted" role="alert" data-erro-clientes>
      Os clientes não carregaram.{" "}
      <button type="button" onClick={() => { tentar(); }} className="font-semibold text-primary-700 underline">Tentar de novo</button>
    </p>
  );
}

/** Um cliente só (OS e Contratos): o seletor com busca da casa */
export function FiltroCliente({ valor, onChange, escolhidos, vazio = "Todos", param, className }: {
  valor: string; onChange: (v: string) => void;
  /** O cliente que veio no endereço, com o nome */
  escolhidos: OpcaoCliente[]; vazio?: string; param?: string; className?: string;
}) {
  const { opcoes, carregando, erro, tentar } = useOpcoesDeClientes(escolhidos);
  return (
    <div className="space-y-1">
      <BuscaSelect value={valor} onChange={onChange} options={opcoes} carregando={carregando} placeholder={vazio} rotulo="Cliente" className={className}
        atributos={param ? { "data-filtro": param } : undefined} />
      {erro && <ErroDosClientes tentar={tentar} />}
    </div>
  );
}
