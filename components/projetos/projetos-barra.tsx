"use client";

import { BarraFiltros } from "@/components/listagem/barra-filtros";
import { BuscaUrl, FiltroCheckUrl, FiltroDataUrl, FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import type { Opcao } from "@/components/listagem/listagem-ui";

/**
 * A barra da lista de Projetos (padrão da casa): busca, os filtros rápidos "Atrasadas" e "Com alerta" com a contagem, e
 * o resto em "Mais filtros" (situação, responsável, período, medição, inativos). Os parâmetros da URL são os de sempre
 * (lib/projetos/regras › lerFiltrosProjetos).
 */
export function BarraProjetos({ situacoes, responsaveis, atrasadas, comAlerta }: {
  situacoes: Opcao[]; responsaveis: Opcao[]; atrasadas: number; comAlerta: number;
}) {
  const { navegar } = useListaUrl();
  return (
    <BarraFiltros
      compacto
      busca={<BuscaUrl lista="projetos" placeholder="Pesquisar por número, título, cliente ou local" rotulo="Pesquisar projetos" />}
      paramBusca="busca" navegar={navegar}
      rapidos={[
        { param: "atrasadas", valor: "1", rotulo: "Atrasadas", quantidade: atrasadas, dica: "Em andamento com o prazo final antes de hoje." },
        { param: "alerta", valor: "1", rotulo: "Com alerta", quantidade: comAlerta, dica: "Atraso, medição, material, custo, pendência vencida ou garantia." },
      ]}
      filtros={[
        { id: "situacao", label: "Situação", params: ["situacao"], render: () => <FiltroSelectUrl param="situacao" vazio="Todas as situações" opcoes={situacoes} rotulo="Situação" className="w-full" /> },
        { id: "responsavel", label: "Responsável", params: ["responsavel"], render: () => <FiltroSelectUrl param="responsavel" vazio="Todos os responsáveis" opcoes={responsaveis} rotulo="Responsável" className="w-full" /> },
        {
          id: "periodo", label: "Período", params: ["de", "ate"], render: () => (
            <div className="flex items-center gap-1.5" data-filtro-periodo>
              <FiltroDataUrl param="de" titulo="Período: de" />
              <span className="text-xs text-ink-muted">a</span>
              <FiltroDataUrl param="ate" titulo="Período: até" />
            </div>
          ),
        },
        {
          id: "medicao", label: "Medição", params: ["medicao"], render: () => (
            <FiltroSelectUrl param="medicao" vazio="Todas as medições" rotulo="Medição" className="w-full"
              opcoes={[{ value: "emitir", label: "A emitir" }, { value: "aguardando", label: "Aguardando aprovação" }]} />
          ),
        },
        { id: "inativos", label: "Inativos", params: ["inativos"], render: () => <FiltroCheckUrl param="inativos" rotulo="Mostrar inativos" /> },
      ]}
    />
  );
}
