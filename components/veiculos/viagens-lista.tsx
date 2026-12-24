"use client";

import { Dica } from "@/components/ui/dica";
import { useSearchParams } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { horaBR } from "@/lib/fuso";
import { formatarDistancia } from "@/lib/geo";
import { textoKm } from "@/lib/veiculos/hodometro";
import { PEDE_CONFERENCIA, ROTULO_CONFERENCIA } from "@/lib/viagens/conferencia";
import type { LinhaConferencia } from "@/lib/viagens/conferencia-server";
import { AbasEmBloco } from "@/components/listagem/abas-em-bloco";
import { PLANILHA } from "@/lib/planilha";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import type { PeriodoTela } from "@/lib/periodo";
import { textoDuracao } from "@/lib/viagens/duracao";
import type { Viagem } from "@/lib/viagens/lista-server";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { BotoesTopo, CabecalhoLista, MaisAcoes, type BotaoDoTopo } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { FiltroEscolhas } from "@/components/listagem/filtro-escolhas";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ConteudoUrl, ListaUrl, PaginacaoUrl, useListaUrl } from "@/components/listagem/lista-url";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { SelectFiltro } from "@/components/listagem/listagem-ui";
import { SemResultado } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

const Traco = () => <span className="text-ink-subtle">—</span>;

type OpcaoFiltro = { valor: string; nome: string };
interface FiltrosViagens { veiculos: OpcaoFiltro[]; colaboradores: OpcaoFiltro[]; clientes: OpcaoFiltro[] }

function Topo({ total, periodo, veiculos, colaboradores = [], clientes = [], exportar, aba }: { /** Sem o hodômetro (ou sem ver todas as OS), não há abas */ aba?: "viagens" | "hodometro"; veiculos: OpcaoFiltro[]; colaboradores?: OpcaoFiltro[]; clientes?: OpcaoFiltro[]; exportar: boolean; total: number; periodo: PeriodoTela }) {
  const { navegar, limpar, pendente } = useListaUrl();
  const sp = useSearchParams();
  const valor = (k: string) => sp.get(k) ?? "";
  const opcoes = (l: OpcaoFiltro[]) => l.map((x) => ({ value: x.valor, label: x.nome }));
  const nomes = (l: OpcaoFiltro[], k: string) => valor(k).split(",").filter(Boolean).map((v) => l.find((x) => x.valor === v)?.nome ?? "não encontrado").join(", ");
  const unico = (id: string, label: string, vazio: string, l: OpcaoFiltro[]): FiltroDef => ({
    id, label, params: [id], etiqueta: () => `${label}: ${nomes(l, id)}`,
    render: () => <SelectFiltro rotulo={label} valor={valor(id)} onChange={(v) => navegar({ [id]: v || null })} vazio={vazio} className="w-full max-w-none" opcoes={opcoes(l)} />,
  });
  const filtros: FiltroDef[] = [
    unico("veiculo", "Veículo", "Todos os veículos", veiculos),
    // A conferência é por veículo: os outros filtros ficam só na lista de viagens
    ...(aba === "hodometro" ? [] : [{ id: "colaborador", label: "Colaboradores", params: ["colaborador"], etiqueta: () => `Colaboradores: ${nomes(colaboradores, "colaborador")}`,
      render: () => <FiltroEscolhas rotulo="Colaboradores" opcoes={opcoes(colaboradores)} valor={valor("colaborador")} onChange={(v) => navegar({ colaborador: v })} /> },
    unico("cliente", "Cliente", "Todos os clientes", clientes)]),
  ];
  const acoes: BotaoDoTopo[] = exportar && total > 0 ? [{ id: "exportar", rotulo: "Exportar para o Excel", icone: FileSpreadsheet, href: `/api/veiculos/viagens/exportar?${sp.toString()}`, download: true, dados: { "data-exportar-viagens": true } }] : [];
  return (
    <>
      <CabecalhoLista titulo="Histórico de viagens" total={total} carregando={pendente} filtros={<BotaoFiltros tela="viagens" filtros={filtros} navegar={navegar} />}
        maisAcoes={<><BotoesTopo botoes={acoes} /><MaisAcoes acoes={[]} soCelular={acoes} /></>}
        ajuda={<Dica rotulo="Histórico de viagens" lado="direita" texto="Os deslocamentos registrados no app: a saída é o toque em A caminho; a chegada, o Cheguei ou o início do serviço. A distância é estimada pela linha reta entre os endereços, com acréscimo de 30% pelas ruas." />} />
      <BarraPeriodo periodo={periodo} navegar={navegar} rotulo="Saída" />
      <FiltrosAplicados filtros={filtros} navegar={navegar} onLimpar={limpar} />
      {aba && <AbasEmBloco className="max-w-sm" rotulo="Viagens ou hodômetro" valor={aba} onChange={(id) => navegar(id === "hodometro" ? { ver: id, colaborador: null, cliente: null, pagina: null } : { ver: null, pagina: null })}
        abas={[{ id: "viagens", label: "Viagens" }, { id: "hodometro", label: "Conferência do hodômetro" }]} />}
    </>
  );
}

/** Frota › Histórico de viagens: um deslocamento por linha, do mais recente para o mais antigo */
export function ViagensLista({ viagens, total, pagina, porPagina, veiculos, colaboradores, clientes, periodo, limite = null, exportar = false, conferencia = false }: {
  /** Mostra a aba da conferência */ conferencia?: boolean;
  /** Relatórios › Exportar */
  exportar?: boolean;
  /** O período passou do limite da tela: só as mais recentes aparecem */
  limite?: number | null;
  viagens: Viagem[]; total: number; pagina: number; porPagina: number; periodo: PeriodoTela;
} & FiltrosViagens) {
  return (
    <ListaUrl chave="viagens" qAtual="">
      <div className="space-y-3" data-pagina-viagens>
        <Topo exportar={exportar} total={total} periodo={periodo} veiculos={veiculos} colaboradores={colaboradores} clientes={clientes} aba={conferencia ? "viagens" : undefined} />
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
                        {(v.km !== null || v.noCliente !== null) && <span className="block text-xs text-ink-muted" data-distancia-e-tempo>
                          {[v.km !== null ? `Distância ${formatarDistancia(v.km)}` : null, v.noCliente !== null ? `No cliente ${textoDuracao(v.noCliente)}` : null].filter(Boolean).join(" · ")}
                        </span>}
                      </LinkSePode>
                    </li>
                  ))}
                </ul>
                <TabelaPro tela="viagens" atributos={{ "data-tabela-viagens": true }}
                  colunas={[
                    { id: "veiculo", titulo: "Veículo", obrigatoria: true, minimo: 180, classe: "truncate" },
                    { id: "tecnico", titulo: "Colaborador", largura: 170, classe: "truncate" },
                    { id: "os", titulo: "OS", largura: 120 },
                    { id: "cliente", titulo: "Cliente", minimo: 180, classe: "truncate" },
                    { id: "destino", titulo: "Destino", largura: 170, classe: "truncate" },
                    { id: "data", titulo: "Data", largura: 100 },
                    { id: "saida", titulo: "Saída", largura: 76 },
                    { id: "chegada", titulo: "Chegada", largura: 84 },
                    { id: "duracao", titulo: "Duração", largura: 100 },
                    { id: "distancia", titulo: "Distância", largura: 96 },
                    { id: "noCliente", titulo: "No cliente", largura: 100 },
                  ]}
                  linhas={viagens.map((v) => ({
                    id: v.id, href: `/ordens/${v.osId}`, atributos: { "data-viagem": v.id }, titulos: { cliente: v.cliente, destino: v.destino ?? undefined },
                    celulas: {
                      veiculo: v.veiculo ? <span className={PLANILHA.nome} title={v.veiculo}>{v.veiculo}</span> : <span className="text-ink-subtle">Sem veículo</span>,
                      tecnico: v.tecnico ? <span className={PLANILHA.apagado}>{v.tecnico}</span> : <Traco />,
                      os: <LinkSePode prefetch={false} href={`/ordens/${v.osId}`} className={cn(PLANILHA.apagado, "tabular-nums hover:text-primary-600 hover:underline")}>{v.os}</LinkSePode>,
                      cliente: <span className={PLANILHA.apagado}>{v.cliente}</span>,
                      destino: v.destino ? <span className={PLANILHA.apagado}>{v.destino}</span> : <Traco />,
                      data: <span className={PLANILHA.data}>{formatarData(v.saida)}</span>,
                      saida: <span className={PLANILHA.data}>{horaBR(v.saida)}</span>,
                      chegada: v.chegada ? <span className={PLANILHA.data}>{horaBR(v.chegada)}</span> : <Traco />,
                      duracao: v.minutos !== null ? <span className={PLANILHA.data}>{textoDuracao(v.minutos)}</span> : <Traco />,
                      distancia: v.km !== null ? <span className={PLANILHA.data}>{formatarDistancia(v.km)}</span> : <Traco />,
                      noCliente: v.noCliente !== null ? <span className={PLANILHA.data}>{textoDuracao(v.noCliente)}</span> : <Traco />,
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

const AJUDA_CONFERENCIA = "Entre uma leitura do hodômetro e a seguinte: a distância estimada das viagens, com a saída e a volta à empresa, e o que o painel andou. Diferença de até 15 km ou metade do estimado confere.";
const comSinal = (km: number) => `${km > 0 ? "+" : ""}${textoKm(km)}`;
const diasDoTrecho = (l: LinhaConferencia) => (l.ate ? `${formatarData(l.de)} a ${formatarData(l.ate)}` : `Desde ${formatarData(l.de)}`);
const Situacao = ({ l }: { l: LinhaConferencia }) => <span className={cn("text-sm", PEDE_CONFERENCIA.includes(l.situacao) ? "font-medium text-atrasado-texto" : l.situacao === "CONFERE" ? "text-ok-texto" : "text-ink-muted")} data-situacao-hodometro={l.situacao}>{ROTULO_CONFERENCIA[l.situacao]}</span>;

/** Histórico de viagens › Conferência do hodômetro: um trecho entre duas leituras por linha */
export function ConferenciaHodometro({ linhas, total, pagina, porPagina, conferir, veiculos, periodo }: {
  linhas: LinhaConferencia[]; total: number; pagina: number; porPagina: number; /** Trechos com diferença */ conferir: number;
  veiculos: { valor: string; nome: string }[]; periodo: PeriodoTela;
}) {
  return (
    <ListaUrl chave="viagens-hodometro" qAtual="">
      <div className="space-y-3" data-pagina-conferencia-hodometro>
        <Topo exportar={false} total={total} periodo={periodo} veiculos={veiculos} aba="hodometro" />
        <p className="flex items-center gap-1 text-sm text-ink" data-trechos-a-conferir={conferir}>
          {conferir ? `${conferir} ${conferir === 1 ? "trecho a conferir" : "trechos a conferir"}` : "Nenhum trecho a conferir"} <Dica rotulo="Conferência do hodômetro" lado="direita" texto={AJUDA_CONFERENCIA} />
        </p>
        <div className="card overflow-hidden">
          <ConteudoUrl>
            {linhas.length === 0 ? <SemResultado periodo frase="Nenhuma leitura do hodômetro no período." data-lista-vazia /> : (
              <>
                <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
                  {linhas.map((l) => (
                    <li key={l.id} className="px-4 py-3" data-cartao={l.id}>
                      <span className="block font-semibold text-ink truncate">{l.veiculo}</span>
                      <span className="block text-xs text-ink-muted">{diasDoTrecho(l)}</span>
                      {l.hodometro !== null && <span className="block text-sm text-ink-muted">{`Viagens ${l.viagens} · Estimado ${textoKm(l.estimado)} · Hodômetro ${textoKm(l.hodometro)}`}</span>}
                      <Situacao l={l} />{l.diferenca !== null && <span className="text-sm text-ink-muted tabular-nums"> · {comSinal(l.diferenca)}</span>}
                    </li>
                  ))}
                </ul>
                <TabelaPro tela="viagens-hodometro" atributos={{ "data-tabela-conferencia": true }}
                  colunas={[
                    { id: "veiculo", titulo: "Veículo", obrigatoria: true, minimo: 180, classe: "truncate" },
                    { id: "dias", titulo: "Leituras", largura: 200 },
                    { id: "viagens", titulo: "Viagens", largura: 88 },
                    { id: "noCliente", titulo: "No cliente", largura: 110 },
                    { id: "estimado", titulo: "Estimado", largura: 110 },
                    { id: "hodometro", titulo: "Hodômetro", largura: 110 },
                    { id: "diferenca", titulo: "Diferença", largura: 110 },
                    { id: "situacao", titulo: "Conferência", largura: 220 },
                  ]}
                  linhas={linhas.map((l) => ({
                    id: l.id, atributos: { "data-trecho-hodometro": l.id },
                    celulas: {
                      veiculo: <span className={cn(PLANILHA.nome, "truncate")}>{l.veiculo}</span>,
                      dias: <span className={PLANILHA.data}>{diasDoTrecho(l)}</span>,
                      viagens: l.hodometro !== null ? <span className={PLANILHA.data}>{l.viagens}</span> : <Traco />,
                      noCliente: l.noCliente ? <span className={PLANILHA.data}>{textoDuracao(l.noCliente)}</span> : <Traco />,
                      estimado: l.hodometro !== null ? <span className={PLANILHA.data}>{textoKm(l.estimado)}</span> : <Traco />,
                      hodometro: l.hodometro !== null ? <span className={PLANILHA.data}>{textoKm(l.hodometro)}</span> : <Traco />,
                      diferenca: l.diferenca !== null ? <span className={PLANILHA.data}>{comSinal(l.diferenca)}</span> : <Traco />,
                      situacao: <Situacao l={l} />,
                    },
                  }))} />
              </>
            )}
          </ConteudoUrl>
          <div className="px-4 py-3 border-t border-surface-border">
            <PaginacaoUrl total={total} pagina={pagina} porPagina={porPagina} rotulo="trechos" estilo="field" padrao={TAMANHO_OPERACIONAL} />
          </div>
        </div>
      </div>
    </ListaUrl>
  );
}
