"use client";

import { useSearchParams } from "next/navigation";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { BarraFiltros, filtroCancelados, textoEtiqueta } from "@/components/listagem/barra-filtros";
import { BuscaUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { FILTRO_AGUARDANDO_PEDIDO } from "@/lib/pedido-cliente/where";
import { DICA_FILTRO_AGUARDANDO } from "@/lib/pedido-cliente/regra";
import type { Opcao } from "@/components/listagem/listagem-ui";
import { FILTRO_SEM_NOTA } from "@/lib/nfse/nota";

/** "Sem nota de serviço": a mesma condição do card "Em aberto" da central de notas (auditoria 05/12, F10) */
const OPCOES_NOTA: Opcao[] = [{ value: FILTRO_SEM_NOTA, label: "Sem nota de serviço" }];

/**
 * Medições (Faturas) na barra enxuta do padrão da casa: período pela DATA DE CRIAÇÃO (por padrão
 * todo o período), busca e "Mais filtros" (status, tipo, cliente). A lista é do servidor: isto só
 * mexe na URL.
 */
export function FiltrosMedicoes({ periodo, opcoes, resumoPedido = null }: {
  /** `origens`: vazio = a empresa não tem obra (o filtro Origem não aparece) */
  periodo: PeriodoTela; opcoes: { status: Opcao[]; tipos: Opcao[]; clientes: Opcao[]; origens?: Opcao[] };
  /** O filtro rápido "Aguardando pedido" (contagem e R$); null = a empresa não tem cliente que exige pedido */
  resumoPedido?: { quantidade: number; total: number } | null;
}) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const nome = (param: string, opcoesDele: Opcao[]) => opcoesDele.find((o) => o.value === sp.get(param))?.label;
  return (
    <BarraFiltros enxuta
      periodo={<BarraPeriodo rotulo="Criação" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data de criação da fatura." />}
      busca={<BuscaUrl lista="medicoes" placeholder="Pesquisar" rotulo="Pesquisar faturas" />}
      paramBusca="busca" navegar={navegar}
      rapidos={resumoPedido ? [{ param: "pedido", valor: FILTRO_AGUARDANDO_PEDIDO, rotulo: "Aguardando pedido", quantidade: resumoPedido.quantidade, total: resumoPedido.total, dica: DICA_FILTRO_AGUARDANDO }] : []}
      filtros={[
        { id: "status", label: "Situação", params: ["status"], etiqueta: () => textoEtiqueta("Situação", nome("status", opcoes.status)), render: () => <FiltroSelectUrl param="status" vazio="Todas as situações" opcoes={opcoes.status} rotulo="Situação" className="w-full" /> },
        { id: "tipo", label: "Tipo", params: ["tipo"], etiqueta: () => textoEtiqueta("Tipo", nome("tipo", opcoes.tipos)), render: () => <FiltroSelectUrl param="tipo" vazio="Todos os tipos" opcoes={opcoes.tipos} rotulo="Tipo" className="w-full" /> },
        ...(opcoes.origens?.length ? [{ id: "origem", label: "Origem", params: ["origem"], etiqueta: () => textoEtiqueta("Origem", nome("origem", opcoes.origens!)), render: () => <FiltroSelectUrl param="origem" vazio="Todas as origens" opcoes={opcoes.origens!} rotulo="Origem" className="w-full" /> }] : []),
        { id: "nota", label: "Nota fiscal", params: ["nota"], etiqueta: () => textoEtiqueta("Nota fiscal", nome("nota", OPCOES_NOTA)), render: () => <FiltroSelectUrl param="nota" vazio="Com ou sem nota" opcoes={OPCOES_NOTA} rotulo="Nota fiscal" className="w-full" /> },
        { id: "clienteId", label: "Cliente", params: ["clienteId"], etiqueta: () => textoEtiqueta("Cliente", nome("clienteId", opcoes.clientes)), render: () => <FiltroSelectUrl param="clienteId" vazio="Todos os clientes" opcoes={opcoes.clientes} rotulo="Cliente" className="w-full" /> },
        filtroCancelados(navegar, "Mostrar canceladas"),
      ]}
    />
  );
}
