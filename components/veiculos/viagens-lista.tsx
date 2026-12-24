"use client";

import { Dica } from "@/components/ui/dica";
import { useSearchParams } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { horaBR } from "@/lib/fuso";
import { PLANILHA } from "@/lib/planilha";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import type { PeriodoTela } from "@/lib/periodo";
import { textoDuracao } from "@/lib/viagens/duracao";
import type { Viagem } from "@/lib/viagens/lista-server";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { CabecalhoLista, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ConteudoUrl, ListaUrl, PaginacaoUrl, useListaUrl } from "@/components/listagem/lista-url";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { SelectFiltro } from "@/components/listagem/listagem-ui";
import { SemResultado } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

const Traco = () => <span className="text-ink-subtle">—</span>;

function Topo({ total, periodo, veiculos, exportar }: { exportar: boolean; total: number; periodo: PeriodoTela; veiculos: { valor: string; nome: string }[] }) {
  const { navegar, limpar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const veiculo = sp.get("veiculo") ?? "";
  const filtros: FiltroDef[] = [{
    id: "veiculo", label: "Veículo", params: ["veiculo"], etiqueta: () => `Veículo: ${veiculos.find((v) => v.valor === veiculo)?.nome ?? "não encontrado"}`,
    render: () => <SelectFiltro rotulo="Veículo" valor={veiculo} onChange={(v) => navegar({ veiculo: v || null })} vazio="Todos os veículos" className="w-full max-w-none"
      opcoes={veiculos.map((v) => ({ value: v.valor, label: v.nome }))} />,
  }];
  return (
    <>
      <CabecalhoLista titulo="Histórico de viagens" total={total} carregando={pendente} filtros={<BotaoFiltros tela="viagens" filtros={filtros} navegar={navegar} />}
        maisAcoes={exportar && total > 0 && <MaisAcoes acoes={[{ id: "exportar", rotulo: "Exportar para o Excel", icone: FileSpreadsheet, href: `/api/veiculos/viagens/exportar?${sp.toString()}`, download: true, dados: { "data-exportar-viagens": true } }]} />}
        ajuda={<Dica rotulo="Histórico de viagens" lado="direita" texto="Os deslocamentos registrados no app: a saída é o toque em A caminho; a chegada, o Cheguei ou o início do serviço." />} />
      <BarraPeriodo periodo={periodo} navegar={navegar} rotulo="Saída" />
      <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} />
    </>
  );
}

/** Frota › Histórico de viagens: um deslocamento por linha, do mais recente para o mais antigo */
export function ViagensLista({ viagens, total, pagina, porPagina, veiculos, periodo, limite = null, exportar = false }: {
  /** Relatórios › Exportar */
  exportar?: boolean;
  /** O período passou do limite da tela: só as mais recentes aparecem */
  limite?: number | null;
  viagens: Viagem[]; total: number; pagina: number; porPagina: number; veiculos: { valor: string; nome: string }[]; periodo: PeriodoTela;
}) {
  return (
    <ListaUrl chave="viagens" qAtual="">
      <div className="space-y-3" data-pagina-viagens>
        <Topo exportar={exportar} total={total} periodo={periodo} veiculos={veiculos} />
        {limite && <p className="text-sm text-atencao-texto" data-limite-viagens>{`Limite de ${limite.toLocaleString("pt-BR")} viagens. Reduza o período.`}</p>}
        <div className="card overflow-hidden">
          <ConteudoUrl>
            {viagens.length === 0 ? <SemResultado periodo frase="Nenhuma viagem no período." data-lista-vazia /> : (
              <>
                <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
                  {viagens.map((v) => (
                    <li key={v.id}>
                      <LinkSePode prefetch={false} href={`/ordens/${v.osId}`} className="block px-4 py-3" data-cartao={v.id}>
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="font-semibold text-ink truncate">{v.veiculo ?? "Sem veículo"}</span>
                          <span className="text-xs text-ink-muted tabular-nums shrink-0">{formatarData(v.saida)}</span>
                        </span>
                        <span className="block text-sm text-ink-muted truncate">{v.os} · {v.cliente}</span>
                        <span className="block text-xs text-ink-muted">
                          {[v.tecnico, `${horaBR(v.saida)} às ${v.chegada ? horaBR(v.chegada) : "—"}`, v.minutos !== null ? textoDuracao(v.minutos) : null].filter(Boolean).join(" · ")}
                        </span>
                      </LinkSePode>
                    </li>
                  ))}
                </ul>
                <TabelaPro tela="viagens" atributos={{ "data-tabela-viagens": true }}
                  colunas={[
                    { id: "veiculo", titulo: "Veículo", obrigatoria: true, minimo: 180 },
                    { id: "tecnico", titulo: "Colaborador", largura: 170, classe: "truncate" },
                    { id: "os", titulo: "OS", largura: 120 },
                    { id: "cliente", titulo: "Cliente", minimo: 180, classe: "truncate" },
                    { id: "destino", titulo: "Destino", largura: 170, classe: "truncate" },
                    { id: "data", titulo: "Data", largura: 100 },
                    { id: "saida", titulo: "Saída", largura: 76 },
                    { id: "chegada", titulo: "Chegada", largura: 84 },
                    { id: "duracao", titulo: "Duração", largura: 100 },
                  ]}
                  linhas={viagens.map((v) => ({
                    id: v.id, href: `/ordens/${v.osId}`, atributos: { "data-viagem": v.id }, titulos: { cliente: v.cliente, destino: v.destino ?? undefined },
                    celulas: {
                      veiculo: v.veiculo ? <span className={cn(PLANILHA.nome, "truncate")}>{v.veiculo}</span> : <span className="text-ink-subtle">Sem veículo</span>,
                      tecnico: v.tecnico ? <span className={PLANILHA.apagado}>{v.tecnico}</span> : <Traco />,
                      os: <LinkSePode prefetch={false} href={`/ordens/${v.osId}`} className={cn(PLANILHA.apagado, "tabular-nums hover:text-primary-600 hover:underline")}>{v.os}</LinkSePode>,
                      cliente: <span className={PLANILHA.apagado}>{v.cliente}</span>,
                      destino: v.destino ? <span className={PLANILHA.apagado}>{v.destino}</span> : <Traco />,
                      data: <span className={PLANILHA.data}>{formatarData(v.saida)}</span>,
                      saida: <span className={PLANILHA.data}>{horaBR(v.saida)}</span>,
                      chegada: v.chegada ? <span className={PLANILHA.data}>{horaBR(v.chegada)}</span> : <Traco />,
                      duracao: v.minutos !== null ? <span className={PLANILHA.data}>{textoDuracao(v.minutos)}</span> : <Traco />,
                    },
                  }))} />
              </>
            )}
          </ConteudoUrl>
          <div className="px-4 py-3 border-t border-surface-border">
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="viagens" estilo="field" padrao={TAMANHO_OPERACIONAL} />
          </div>
        </div>
      </div>
    </ListaUrl>
  );
}
