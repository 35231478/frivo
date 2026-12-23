"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, Headset, Timer, Users } from "lucide-react";
import type { FiltroDef } from "@/components/listagem/barra-filtros";
import { CabecalhoLista, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { FiltroSelectUrl, useListaUrl } from "@/components/listagem/lista-url";
import { TabelaPro, type ColunaPro } from "@/components/listagem/tabela-pro";
import type { Opcao } from "@/components/listagem/listagem-ui";
import { Dica } from "@/components/ui/dica";
import { acoesDeExportar } from "@/components/relatorios/exportar-da-tela";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { PLANILHA } from "@/lib/planilha";
import { cn, formatarData } from "@/lib/utils";
import {
  AJUDA_PRAZO, ESTADOS, LEGENDA_ESTADO, NOTA_CAUSA_CLIENTE, PRAZOS, ROTULO_ESTADO, ROTULO_PRAZO,
  ehPausa, linhaPausada, medidos, textoDaContagem, textoPercentual,
  type Contagem, type EstadoCumprimento, type LinhaCumprimento, type PrazoRelatado, type ResumoCumprimento,
} from "@/lib/prazos/cumprimento";

/**
 * A cor diz o estado; a palavra, sozinha, já basta (a cor reforça, não substitui).
 * "Causa do cliente" NÃO usa o tom de atraso: não é a equipe que está em falta ali, e pintar de
 * vermelho um prazo que o contrato tira da conta contaria a história errada ao cliente.
 */
const PILULA: Record<EstadoCumprimento, string> = {
  CUMPRIDO: "pill-ok", DESCUMPRIDO: "pill-atrasado", CAUSA_CLIENTE: "pill-acento", SEM_REGISTRO: "pill-previsto",
};
const ICONE: Record<PrazoRelatado, typeof Headset> = { comparecer: Headset, resolver: Users, execucao: Timer };

/**
 * O estado de um prazo na célula; sem estado, um traço (o contrato não promete, ou ainda corre).
 * Na pausa, o motivo vem junto — quem lê a linha não precisa abrir a OS para saber por quê.
 */
function Selo({ estado, motivo }: { estado: EstadoCumprimento | null; motivo?: string }) {
  if (!estado) return <span className={PLANILHA.apagado}>—</span>;
  const pausa = ehPausa(estado);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5">
      <span className={cn(PILULA[estado], "text-[11px] px-2")} data-estado={estado}>{ROTULO_ESTADO[estado]}</span>
      {pausa && motivo && <span className="text-[11px] text-ink-muted" data-motivo-pausa>· {motivo}</span>}
    </span>
  );
}

/** Um prazo prometido, com o percentual grande e o que ficou de fora logo abaixo. */
function QuadroPrazo({ prazo, contagem }: { prazo: PrazoRelatado; contagem: Contagem }) {
  const Icone = ICONE[prazo];
  const semMedida = medidos(contagem) === 0;
  return (
    <div className="card p-4" data-quadro-prazo={prazo}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-ink-muted truncate">{ROTULO_PRAZO[prazo]}</p>
        <div className="flex items-center gap-1 shrink-0">
          <Icone className="w-4 h-4 text-ink-subtle" aria-hidden />
          <Dica texto={AJUDA_PRAZO[prazo]} rotulo={ROTULO_PRAZO[prazo]} lado="esquerda" />
        </div>
      </div>
      <p className={cn("text-2xl font-bold mt-1 tabular-nums leading-tight", semMedida ? "text-ink-subtle" : "text-ink")} data-percentual>
        {textoPercentual(contagem)}
      </p>
      <p className="text-[11px] text-ink-subtle mt-0.5" data-detalhe>{textoDaContagem(contagem)}</p>
    </div>
  );
}

const COLUNAS: ColunaPro[] = [
  { id: "numero", titulo: "Nº", largura: 120, obrigatoria: true },
  { id: "cliente", titulo: "Cliente", largura: 220, classe: "truncate" },
  { id: "contrato", titulo: "Contrato", largura: 120, oculta: true },
  { id: "abertura", titulo: "Abertura", largura: 110 },
  { id: "comparecer", titulo: "Comparecer", largura: 150 },
  { id: "resolver", titulo: "Resolver", largura: 150 },
  { id: "execucao", titulo: "Prazo de execução", largura: 170 },
];

/**
 * CUMPRIMENTO DE PRAZOS — o relatório do período. A lista e as contas vêm do servidor (as regras
 * únicas de lib/prazos/cumprimento); aqui só se escolhe o período e o recorte, e se lê.
 *
 * Os quatro estados estão na tabela, no resumo e na legenda. Os dois que ficam FORA do percentual
 * são ditos em voz alta, nunca escondidos: o "sem registro", porque é ele que o gestor usa para
 * cobrar o uso do "Cheguei"; a "causa do cliente", porque tirar um prazo da conta sem mostrar o
 * motivo seria pedir confiança no escuro.
 */
export function CumprimentoClient({ periodo, resumo, linhas, semPrazo, opcoes, podeExportar, urlPdf, ajuda }: {
  periodo: PeriodoTela;
  resumo: ResumoCumprimento;
  linhas: LinhaCumprimento[];
  semPrazo: number;
  opcoes: { clientes: Opcao[]; contratos: Opcao[] };
  podeExportar: boolean;
  /** A mesma URL da tela, só que em PDF: o papel é o retrato do que está aqui */
  urlPdf: string;
  /** O texto do ⓘ do título (vem da página) */
  ajuda?: string;
}) {
  const { navegar } = useListaUrl();
  const { pode } = usePermissoes();
  // A permissão vem do servidor (a tela é dele), mas o botão respeita o provedor como todas as outras
  const exportar = podeExportar && pode("relatorios", "exportar");
  const sp = useSearchParams();
  const rotulo = (ops: Opcao[], v: string | null) => ops.find((o) => o.value === v)?.label ?? v ?? "";
  const filtros: FiltroDef[] = [
    { id: "clienteId", label: "Cliente", params: ["clienteId"], etiqueta: () => `Cliente: ${rotulo(opcoes.clientes, sp.get("clienteId"))}`, render: () => <FiltroSelectUrl param="clienteId" vazio="Todos os clientes" opcoes={opcoes.clientes} rotulo="Cliente" className="w-full" /> },
    { id: "contratoId", label: "Contrato", params: ["contratoId"], etiqueta: () => `Contrato: ${rotulo(opcoes.contratos, sp.get("contratoId"))}`, render: () => <FiltroSelectUrl param="contratoId" vazio="Todos os contratos" opcoes={opcoes.contratos} rotulo="Contrato" className="w-full" /> },
  ];

  return (
    <>
      <CabecalhoLista
        titulo="Cumprimento de prazos" ajuda={ajuda ? <Dica texto={ajuda} rotulo="Cumprimento de prazos" lado="direita" /> : null} total={linhas.length}
        filtros={<BotaoFiltros tela="cumprimento-prazos" filtros={filtros} navegar={navegar} />}
        maisAcoes={exportar ? <MaisAcoes acoes={[{ id: "pdf", rotulo: "PDF do cliente", icone: Download, href: urlPdf, dados: { "data-baixar-pdf": "" } }, ...acoesDeExportar("cumprimento-prazos", sp, ["xlsx", "csv"])]} /> : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />
      <div className="mt-2" data-barra-periodo>
        <BarraPeriodo rotulo="Abertura" periodo={periodo} navegar={navegar} permitirTodos dica="Pela abertura do chamado; sem chamado, pela abertura da OS." />
      </div>

      {/* O número do período e, ao lado, cada prazo prometido */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-2 mt-3" data-resumo-cumprimento>
        <div className="card p-4 bg-acento-claro/40 border-acento/20" data-quadro-prazo="geral">
          <p className="text-[11px] text-ink-muted">Cumprimento no período</p>
          <p className={cn("text-3xl font-bold mt-1 tabular-nums leading-tight", medidos(resumo.geral) === 0 ? "text-ink-subtle" : "text-acento")} data-percentual>
            {textoPercentual(resumo.geral)}
          </p>
          <p className="text-[11px] text-ink-subtle mt-0.5" data-detalhe>{textoDaContagem(resumo.geral)}</p>
        </div>
        {PRAZOS.map((p) => <QuadroPrazo key={p} prazo={p} contagem={resumo[p]} />)}
      </div>

      {/* A legenda curta: o que cada palavra quer dizer, e por que o "sem registro" não entra na conta */}
      <div className="card p-4 mt-3" data-legenda-cumprimento>
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
          {ESTADOS.map((e) => (
            <p key={e} className="text-xs text-ink-muted flex items-start gap-2 max-w-xl" data-legenda={e}>
              <span className={cn(PILULA[e], "text-[11px] px-2 shrink-0")}>{ROTULO_ESTADO[e]}</span>
              <span>{LEGENDA_ESTADO[e]}</span>
            </p>
          ))}
        </div>
      </div>

      {linhas.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 py-12 text-center mt-3" data-lista-vazia>
          <p className="text-sm font-medium text-ink">Nenhum prazo a relatar no período</p>
          <p className="text-xs text-ink-muted">
            {semPrazo > 0
              ? `${semPrazo === 1 ? "A OS aberta" : `As ${semPrazo} OS abertas`} no período ainda não ${semPrazo === 1 ? "tem" : "têm"} prazo decidido: sem prazo definido, ou com o prazo ainda correndo.`
              : "Nenhuma OS ou chamado foi aberto neste período."}
          </p>
        </div>
      ) : (
        <div className="mt-3">
          <TabelaPro
            tela="cumprimento-prazos"
            colunas={COLUNAS}
            atributos={{ "data-tabela-cumprimento": "1" }}
            barra={<span className="text-sm text-ink-muted" data-contador>{linhas.length === 1 ? "1 chamado" : `${linhas.length} chamados`}{semPrazo > 0 && ` · ${semPrazo} sem prazo a relatar`}</span>}
            linhas={linhas.map((l) => ({
              id: l.id,
              atributos: { "data-linha-cumprimento": l.numero },
              celulas: {
                numero: <Link prefetch={false} href={`/ordens/${l.id}`} className={cn(PLANILHA.codigo, "text-acento hover:underline")}>{l.numero}</Link>,
                cliente: <span className={PLANILHA.nome}>{l.clienteNome}</span>,
                contrato: l.contratoNumero ? <span className={PLANILHA.apagado}>{l.contratoNumero}</span> : <span className={PLANILHA.apagado}>—</span>,
                abertura: <span className={PLANILHA.data}>{formatarData(l.abertura)}</span>,
                comparecer: <Selo estado={l.comparecer} motivo={l.motivo} />,
                resolver: <Selo estado={l.resolver} motivo={l.motivo} />,
                execucao: (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <Selo estado={l.execucao} motivo={l.motivo} />
                    {/* a justificativa sem causa do cliente não pausa nada: continua descumprida, e o selo diz só isso */}
                    {l.justificativa && !linhaPausada(l) && <span className="pill-previsto text-[11px] px-2" data-atraso-justificado>Justificado</span>}
                  </span>
                ),
              },
              titulos: { cliente: l.clienteNome },
            }))}
            cartoes={
              <div className="p-3 grid grid-cols-1 gap-2">
                {linhas.map((l) => (
                  <div key={l.id} className="card p-3" data-cartao-cumprimento={l.numero}>
                    <div className="flex items-center justify-between gap-2">
                      <Link prefetch={false} href={`/ordens/${l.id}`} className={cn(PLANILHA.codigo, "text-acento hover:underline")}>{l.numero}</Link>
                      <span className={cn(PLANILHA.data, "text-xs")}>{formatarData(l.abertura)}</span>
                    </div>
                    <p className="text-sm text-ink mt-0.5 truncate">{l.clienteNome}</p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
                      {PRAZOS.map((p) => {
                        const estado = l[p];
                        if (!estado) return null;
                        return (
                          <span key={p} className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
                            {ROTULO_PRAZO[p]} <Selo estado={estado} />
                          </span>
                        );
                      })}
                    </div>
                    {/* no celular o motivo da pausa vem numa linha só, embaixo: a largura não comporta repetir */}
                    {linhaPausada(l) && l.motivo && (
                      <p className="text-[11px] text-ink-muted mt-1.5" data-motivo-pausa-cartao>
                        {ROTULO_ESTADO.CAUSA_CLIENTE} · {l.motivo}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            }
          />
        </div>
      )}

      {resumo.geral.causaCliente > 0 && (
        <p className="text-xs text-ink-muted mt-1" data-nota-causa-cliente>{NOTA_CAUSA_CLIENTE}</p>
      )}
    </>
  );
}

