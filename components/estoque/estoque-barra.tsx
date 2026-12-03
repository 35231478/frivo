"use client";

import { BarraFiltros } from "@/components/listagem/barra-filtros";
import { BuscaUrl, FiltroCheckUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { CampoBusca, type Opcao } from "@/components/listagem/listagem-ui";

/**
 * A barra enxuta da tela Estoque (padrão da casa): busca por produto + "Mais filtros" (situação, uso, inativos). A busca
 * acha pelo nome, descrição, código (número), código de origem e local (lib/estoque/servidor › whereEstoque).
 */
export function BarraEstoque({ situacoes, usos }: { situacoes: Opcao[]; usos: Opcao[] }) {
  const { navegar } = useListaUrl();
  return (
    <BarraFiltros
      busca={<BuscaUrl lista="estoque" placeholder="Pesquisar produto, código ou local" rotulo="Pesquisar produtos no estoque (nome, código, código de origem ou local)" />}
      paramBusca="busca" navegar={navegar}
      filtros={[
        { id: "situacao", label: "Situação", params: ["situacao"], render: () => <FiltroSelectUrl param="situacao" vazio="Todas as situações" opcoes={situacoes} rotulo="Situação" className="w-full" /> },
        { id: "uso", label: "Uso", params: ["uso"], render: () => <FiltroSelectUrl param="uso" vazio="Material e Peça" opcoes={usos} rotulo="Uso" className="w-full" /> },
        { id: "inativos", label: "Inativos", params: ["inativos"], render: () => <FiltroCheckUrl param="inativos" rotulo="Mostrar inativos" /> },
      ]}
    />
  );
}

/** O período do extrato (pela DATA da movimentação; padrão: todo o período) + os filtros de tipo/origem. */
export function BarraExtrato({ periodo, tipos, origens }: { periodo: PeriodoTela; tipos: Opcao[]; origens: Opcao[] }) {
  const { navegar, busca, setBusca, pendente } = useListaUrl();
  return (
    <BarraFiltros
      periodo={<BarraPeriodo rotulo="Movimentação" periodo={periodo} navegar={navegar} permitirTodos dica="Pela data em que a movimentação foi lançada." />}
      busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar na observação (NF, motivo…)" rotulo="Pesquisar movimentações" carregando={pendente} />}
      paramBusca="busca" navegar={navegar}
      filtros={[
        { id: "tipo", label: "Tipo", params: ["tipo"], render: () => <FiltroSelectUrl param="tipo" vazio="Todos os tipos" opcoes={tipos} rotulo="Tipo" className="w-full" /> },
        { id: "origem", label: "Origem", params: ["origem"], render: () => <FiltroSelectUrl param="origem" vazio="Todas as origens" opcoes={origens} rotulo="Origem" className="w-full" /> },
      ]}
    />
  );
}
