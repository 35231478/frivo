"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Sparkles } from "lucide-react";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { ContadoresLista, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { MaisFiltros } from "@/components/listagem/mais-filtros";
import { FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { etiquetaDeOpcao } from "@/lib/listagem/etiqueta-filtro";

type Opcao = { value: string; label: string };

/**
 * O ALTO DOS LEADS DO SITE (o cabeçalho padrão das listas): título com o ⓘ e total; à direita Filtros (Status, com
 * etiqueta). Sem status na URL, "Todos" (sem os descartados).
 */
export function TopoListaLeads({ total, ajuda, status }: { total: number; ajuda?: ReactNode; status: Opcao[] }) {
  const { navegar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const filtros: FiltroDef[] = [
    {
      id: "status", label: "Situação", params: ["status"], etiqueta: () => etiquetaDeOpcao("Situação", sp.get("status"), status),
      render: () => <FiltroSelectUrl param="status" vazio="Todos" rotulo="Situação" className="w-full" opcoes={status} />,
    },
  ];
  return (
    <>
      <CabecalhoLista
        titulo="Leads do site" ajuda={ajuda} total={total} carregando={pendente}
        maisFiltros={<MaisFiltros filtros={filtros} navegar={navegar} />}
      />
      <FiltrosAplicados comMenu filtros={filtros} navegar={navegar} />
    </>
  );
}

/** O contador "N novos em 24h" na faixa da lista (o mesmo que o sino conta): tocar filtra por eles; de novo, tira */
export function ContadorLeadsNovos({ novos }: { novos: number }) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const ativo = sp.get("status") === "novos";
  return (
    <ContadoresLista contadores={[{
      id: "novos", rotulo: novos === 1 ? "novo em 24h" : "novos em 24h", valor: novos, ativo, icone: Sparkles, cor: "text-success-600",
      onClick: () => navegar({ status: ativo ? null : "novos" }),
    }]} />
  );
}
