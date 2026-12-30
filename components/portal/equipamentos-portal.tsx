"use client";

import { useMemo } from "react";
import { partesNovas, partesSemRepetir } from "@/lib/publico/local";
import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, CircleDashed, Snowflake } from "lucide-react";
import { cn } from "@/lib/utils";
import { TabelaPro, type ColunaPro, type LinhaPro } from "@/components/listagem/tabela-pro";
import { CampoBusca, ChipResumo, SelectFiltro } from "@/components/listagem/listagem-ui";
import { PontoEstado } from "@/components/tecnico/estado-linha";
import { FotoEquipamento } from "@/components/portal/foto-equipamento";
import { diaBR } from "@/components/portal/portal-ui";
import { hojeISO } from "@/lib/pmoc";
import { VerMaisLote } from "@/components/ui/em-lotes";
import { cortarGrupos, LOTE, quantosMostrar } from "@/lib/listagem/em-lotes";
import { SeletorDeLocal } from "@/components/portal/seletor-de-local";
import { useFiltroPortal } from "@/components/portal/use-filtro-portal";
import { resumoDoPmoc, textoDaConformidade } from "@/lib/portal/conformidade";
import {
  LABEL_SITUACAO_EQUIP, TOM_SITUACAO_EQUIP, abreviarRotulo, agruparPorLocal, contarSituacoes, filtrarEquipamentosPortal,
  marcaEscondidaPorPadrao, opcoesFiltrosPortal, temProgramacao, textoDoContador,
  type EquipamentoPortal, type SituacaoEquipPortal,
} from "@/lib/portal/equipamentos";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

const TELA = "portal-equipamentos";
const href = (e: EquipamentoPortal) => `/portal/equipamentos/${e.id}`;

/**
 * As colunas da tela (rodada 2): o Equipamento é a elástica e quebra em até 2 linhas; Local e Tipo vêm abreviados com
 * critério (o texto inteiro no tooltip) e também quebram em 2 linhas; a Marca começa escondida quando a maioria não
 * tem marca; sem nenhuma programação no cliente, Situação e Próxima saem (só "Sem programação" em todos não ajuda).
 * Na tela de 1366 px a tabela cabe inteira, sem rolar na horizontal.
 */
export function colunasEquipamentosPortal(o: { marcaOculta: boolean; programacao: boolean }): ColunaPro[] {
  return [
    { id: "foto", titulo: "Foto", semTitulo: true, fixa: true, largura: 52 },
    { id: "nome", titulo: "Equipamento", obrigatoria: true, minimo: 200 },
    { id: "local", titulo: "Local / setor", largura: 170, minimo: 110 },
    { id: "tipo", titulo: "Tipo", largura: 130, minimo: 90 },
    { id: "marca", titulo: "Marca", largura: 100, minimo: 80, oculta: o.marcaOculta },
    { id: "capacidade", titulo: "Capacidade", largura: 105, minimo: 90 },
    // A série começa escondida (o contato liga no menu "Colunas"; ela vale na busca e aparece no detalhe)
    { id: "serie", titulo: "Nº de série", largura: 120, minimo: 90, oculta: true },
    { id: "ultima", titulo: "Última manutenção", cabecalho: <span title="Última manutenção">Última</span>, largura: 100, minimo: 90 },
    ...(o.programacao ? [
      { id: "proxima", titulo: "Próxima prevista", cabecalho: <span title="Próxima manutenção prevista">Próxima</span>, largura: 100, minimo: 90 },
      // A situação fica sempre à vista (presa à direita se a tabela rolar)
      // Rodada 3 (PR 3): cabe "Preventiva de novembro, reagendada para 12/12" em 2 linhas
      { id: "situacao", titulo: "Situação", largura: 190, minimo: 150, grudada: true },
    ] satisfies ColunaPro[] : []),
  ];
}

/** Texto em até 2 linhas, sem cortar no meio da palavra */
const DUAS_LINHAS = "line-clamp-2 break-words [overflow-wrap:anywhere]";

const ICONE_SITUACAO: Record<SituacaoEquipPortal, { icone: typeof CheckCircle2; cor: string }> = {
  A_AGENDAR: { icone: CalendarClock, cor: "text-atencao" },
  REAGENDADA: { icone: CalendarClock, cor: "text-atencao" },
  OCORRENCIA: { icone: AlertTriangle, cor: "text-atencao" },
  EM_DIA: { icone: CheckCircle2, cor: "text-ok" },
  SEM_PROGRAMACAO: { icone: CircleDashed, cor: "text-ink-subtle" },
};

/**
 * A situação: o ponto de estado e o rótulo, nunca o vermelho de atrasada (rodada 3, PR 3). Fora do mês de competência,
 * o texto diz qual preventiva e o que houve ("Preventiva de novembro, reagendada para 12/12"; "A agendar" com
 * "Preventiva de novembro" embaixo) e o motivo quando a causa é do cliente. "Sem programação" não aparece (não ajuda o
 * cliente): a tela mostra a última manutenção.
 */
export function Situacao({ e, hoje, tamanho = "md" }: { e: Pick<EquipamentoPortal, "situacao" | "pmoc">; hoje: string; tamanho?: "sm" | "md" }) {
  if (e.situacao === "SEM_PROGRAMACAO") return null;
  const doPmoc = e.pmoc && e.pmoc.estado === e.situacao ? e.pmoc : null;
  const texto = doPmoc ? textoDaConformidade(doPmoc, hoje) : { principal: LABEL_SITUACAO_EQUIP[e.situacao], apoio: null };
  return (
    <span className="inline-flex flex-col min-w-0 leading-snug" data-situacao-equipamento={e.situacao}>
      <PontoEstado tom={TOM_SITUACAO_EQUIP[e.situacao]} rotulo={texto.principal} className={cn("items-start [&>[data-ponto-estado]]:mt-1.5", tamanho === "sm" ? "text-xs" : "text-sm")} />
      {texto.apoio && <span className="text-xs text-ink-muted pl-3.5" data-situacao-apoio>{texto.apoio}</span>}
      {doPmoc?.motivo && <span className="text-xs text-ink-muted pl-3.5" data-situacao-motivo>{doPmoc.motivo}</span>}
    </span>
  );
}

/** "12/12/2026"; no PMOC, sem data que ainda vem: "A agendar" (sem cor: a cor está na situação) */
function Proxima({ e }: { e: EquipamentoPortal }) {
  if (!e.proxima) return <span className="text-ink-muted">{e.pmoc ? "A agendar" : "—"}</span>;
  return <span className="tabular-nums">{diaBR(e.proxima)}</span>;
}

/** O topo da lista: "PMOC em dia 8 de 16" e a próxima preventiva. Só com equipamento no PMOC */
export function ResumoPmoc({ equipamentos }: { equipamentos: readonly Pick<EquipamentoPortal, "pmoc">[] }) {
  const r = resumoDoPmoc(equipamentos);
  if (!r.total) return null;
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-2" data-resumo-pmoc>
      <div>
        <dt className="text-xs text-ink-muted">PMOC em dia</dt>
        <dd className="text-lg font-semibold text-ink tabular-nums" data-pmoc-em-dia>{r.emDia} de {r.total}</dd>
      </div>
      <div>
        <dt className="text-xs text-ink-muted">Próxima preventiva</dt>
        <dd className="text-lg font-semibold text-ink tabular-nums" data-proxima-preventiva>{r.proxima ? diaBR(r.proxima) : "A agendar"}</dd>
      </div>
    </dl>
  );
}

function linha(e: EquipamentoPortal, hoje: string): LinhaPro {
  const local = abreviarRotulo(e.local);
  const tipo = abreviarRotulo(e.tipo, 18);
  return {
    id: e.id,
    href: href(e),
    atributos: { "data-equipamento-portal": e.id },
    // O texto inteiro no tooltip (o que aparece pode estar abreviado ou quebrado em 2 linhas)
    titulos: { nome: e.nome, local: partesSemRepetir([e.local, e.setor]).join(" › "), tipo: e.tipo, marca: e.marca ?? undefined },
    celulas: {
      foto: <FotoEquipamento src={e.foto} nome={e.nome} />,
      nome: (
        <div className="min-w-0">
          <Link href={href(e)} className={cn("font-medium text-ink hover:text-acento leading-snug", DUAS_LINHAS)} data-nome-equipamento>{e.nome}</Link>
          {(e.modelo || e.tag || e.etiqueta) && (
            <p className="text-xs text-ink-muted truncate">{[e.modelo && `Modelo ${e.modelo}`, e.tag && `TAG ${e.tag}`, e.etiqueta && `Etiqueta ${e.etiqueta}`].filter(Boolean).join(" · ")}</p>
          )}
        </div>
      ),
      local: (
        <div className="min-w-0">
          <p className={cn("leading-snug", DUAS_LINHAS)} data-local-equipamento>{local}</p>
          {e.setor && partesNovas([e.local], [e.setor]).length > 0 && <p className="text-xs text-ink-muted truncate">{e.setor}</p>}
        </div>
      ),
      tipo: <span className={cn("leading-snug", DUAS_LINHAS)} data-tipo-equipamento>{tipo}</span>,
      marca: e.marca ? <span className={cn("leading-snug", DUAS_LINHAS)}>{e.marca}</span> : <span className="text-ink-muted">—</span>,
      capacidade: e.capacidade ? <span className="tabular-nums">{e.capacidade}</span> : <span className="text-ink-muted">—</span>,
      serie: e.numeroSerie ? <span className="font-mono text-xs">{e.numeroSerie}</span> : <span className="text-ink-muted">—</span>,
      ultima: e.ultima ? <span className="tabular-nums">{diaBR(e.ultima)}</span> : <span className="text-ink-muted">—</span>,
      proxima: <Proxima e={e} />,
      situacao: e.situacao === "SEM_PROGRAMACAO" ? <span className="text-ink-muted" title="Sem manutenção prevista">—</span> : <Situacao e={e} hoje={hoje} />,
    },
  };
}

/**
 * No celular: lista compacta (foto, nome, local, situação e a próxima). `comLocal`: com mais de um local na lista, o nome do
 * local vem numa linha própria (a rede com 12 lojas via "Cassete salão" 12 vezes, sem saber de qual loja era cada um).
 */
function Cartoes({ itens, hoje, comLocal }: { itens: EquipamentoPortal[]; hoje: string; comLocal: boolean }) {
  return (
    <ul className="divide-y divide-surface-linha" data-cartoes-equipamentos>
      {itens.map((e) => {
        // O local já dito na linha dele não se repete ao lado do tipo
        const lugar = comLocal ? partesNovas([e.local], [e.setor])[0] : e.setor ?? e.local;
        return (
        <li key={e.id}>
          <Link href={href(e)} className="flex items-center gap-3 px-4 py-3 active:bg-surface-page" data-equipamento-portal={e.id}>
            <FotoEquipamento src={e.foto} nome={e.nome} tamanho="md" />
            <div className="min-w-0 flex-1">
              {/* Jornada 20/12: sem nome cadastrado, o nome é "Split Hi-Wall (parede) Gree — 9.000 BTU/h" e no iPhone cortava
                  na capacidade ("Gree — 9...."): os equipamentos de uma escola ficavam todos iguais. Agora quebra em 2 linhas */}
              <p className="text-sm font-medium text-ink line-clamp-2 break-words" data-nome-equipamento>{e.nome}</p>
              {comLocal && <p className="text-xs font-medium text-ink break-words" data-loja-cartao>{e.local}</p>}
              {/* o local e, ao lado, o tipo em cinza mais claro, sem "·" (padrão visual); o tipo não se repete quando o nome
                  já começa por ele, e a sala não some no corte. Decisão 9: quando o nome é a sala, o aparelho no lugar do tipo */}
              <p className="text-xs break-words" data-local-tipo-cartao>
                <span className="text-ink-muted">{lugar}</span>
                {e.aparelho ? <>{lugar ? " " : null}<span className="text-ink-subtle" data-aparelho-cartao>{e.aparelho}</span></>
                  : e.tipo && !e.nome.startsWith(e.tipo) && <>{lugar ? " " : null}<span className="text-ink-subtle">{e.tipo}</span></>}
              </p>
              <div className="mt-1 flex items-start gap-x-3 gap-y-1 flex-wrap">
                <Situacao e={e} hoje={hoje} tamanho="sm" />
                {/* sem data, a linha não aparece (nada de "Última manutenção —") */}
                {e.proxima ? <span className="text-[11px] text-ink-muted leading-5">Próxima <Proxima e={e} /></span>
                  : e.ultima ? <span className="text-[11px] text-ink-muted" data-ultima-cartao>Última manutenção {diaBR(e.ultima)}</span> : null}
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
          </Link>
        </li>
        );
      })}
    </ul>
  );
}

function Tabela({ itens, barra, colunas, hoje, comLocal = false }: { itens: EquipamentoPortal[]; barra?: React.ReactNode; colunas: ColunaPro[]; hoje: string; comLocal?: boolean }) {
  return (
    <TabelaPro
      tela={TELA} preferencia="navegador" colunas={colunas} linhas={itens.map((e) => linha(e, hoje))} barra={barra}
      cartoes={<Cartoes itens={itens} hoje={hoje} comLocal={comLocal} />} atributos={{ "data-tabela-equipamentos-portal": true }}
    />
  );
}

/** `hoje` ("AAAA-MM-DD", o dia em Brasília) vem do servidor: o ano da competência só aparece quando não é o de hoje */
const FILTRO_PADRAO = { q: "", local: "", tipo: "", situacao: "", agrupar: "", lotes: "" };
export type FiltroEquipamentos = Partial<typeof FILTRO_PADRAO>;

export function EquipamentosPortal({ equipamentos, empresaNome, hoje = hojeISO(), inicial = {} }: {
  equipamentos: EquipamentoPortal[]; empresaNome: string; hoje?: string;
  /** O filtro da URL (?q=&local=&tipo=&situacao=&agrupar=1&lotes=2) */
  inicial?: FiltroEquipamentos;
}) {
  // PC-26: o filtro fica na URL e volta ao sair do detalhe do equipamento
  const filtro = useFiltroPortal("equipamentos", inicial, FILTRO_PADRAO);
  const { q: busca, local, tipo } = filtro.valores;
  const situacao = filtro.valores.situacao as SituacaoEquipPortal | "";
  const porLocal = filtro.valores.agrupar === "1";
  // Cliente com 200 equipamentos: 25 por vez. O tanto aberto vai na URL (voltar do detalhe devolve a mesma lista) e
  // volta ao começo quando o filtro muda
  const lotes = Math.min(40, Math.max(1, Number.parseInt(filtro.valores.lotes, 10) || 1));
  const filtrar = <K extends keyof typeof FILTRO_PADRAO>(k: K, v: string) => { filtro.definir(k, v); filtro.definir("lotes", ""); };
  const setBusca = (v: string) => filtrar("q", v);
  const setLocal = (v: string) => filtrar("local", v);
  const setTipo = (v: string) => filtrar("tipo", v);
  const setSituacao = (v: SituacaoEquipPortal | "") => filtrar("situacao", v);
  const setPorLocal = (v: boolean) => filtrar("agrupar", v ? "1" : "");

  const opcoes = useMemo(() => opcoesFiltrosPortal(equipamentos), [equipamentos]);
  const contagem = useMemo(() => contarSituacoes(equipamentos), [equipamentos]);
  const programacao = useMemo(() => temProgramacao(equipamentos), [equipamentos]);
  const colunas = useMemo(
    () => colunasEquipamentosPortal({ marcaOculta: marcaEscondidaPorPadrao(equipamentos), programacao }),
    [equipamentos, programacao],
  );
  const filtrados = useMemo(() => filtrarEquipamentosPortal(equipamentos, { busca, local, tipo, situacao }), [equipamentos, busca, local, tipo, situacao]);
  const mostrados = quantosMostrar(filtrados.length, lotes);
  const grupos = useMemo(() => (porLocal ? cortarGrupos(agruparPorLocal(filtrados), mostrados) : null), [porLocal, filtrados, mostrados]);
  const filtrando = !!(busca || local || tipo || situacao);
  const limpar = () => filtro.limpar();

  if (!equipamentos.length) {
    return (
      <div className="bg-white rounded-card border border-surface-border shadow-card">
        <PrimeiraVez icone={Snowflake} frase="Nenhum equipamento cadastrado." texto={`Os equipamentos aparecem aqui quando a ${empresaNome} os cadastra.`} />
      </div>
    );
  }

  const contador = <span data-contador-equipamentos>{textoDoContador(filtrados.length, equipamentos.length)}</span>;
  // PC-13: com uma situação só, o atalho é igual ao total e não filtra nada (não aparece)
  const situacoesNoResumo = programacao ? (["A_AGENDAR", "REAGENDADA", "OCORRENCIA", "EM_DIA"] as const).filter((s) => contagem[s] > 0) : [];

  return (
    <div className="space-y-4" data-equipamentos-portal>
      <ResumoPmoc equipamentos={equipamentos} />
      {/* Resumo por situação (clicar filtra; clicar de novo solta) */}
      {/* quebra em mais de uma linha no celular (rolando para o lado, o terceiro chip ficava cortado) */}
      {situacoesNoResumo.length > 1 && (
        <div className="flex flex-wrap gap-2" data-resumo-situacao>
          {/* "Sem programação" não entra no resumo (não ajuda o cliente); sem programação nenhuma, não há resumo */}
          {situacoesNoResumo.map((s) => (
            <ChipResumo key={s} id={s} ativo={situacao === s} onClick={() => setSituacao(situacao === s ? "" : s)}
              icone={ICONE_SITUACAO[s].icone} cor={ICONE_SITUACAO[s].cor} rotulo={LABEL_SITUACAO_EQUIP[s]} valor={contagem[s]} />
          ))}
        </div>
      )}

      <div className="bg-white rounded-card border border-surface-border shadow-card overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center gap-2 p-3 border-b border-surface-border">
          <div className="flex-1 min-w-0">
            <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar por nome, marca, série, local…" rotulo="Pesquisar equipamento" />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {opcoes.locais.length > 1 && <SeletorDeLocal valor={local} onChange={setLocal} locais={opcoes.locais} className="max-w-[180px]" />}
            {opcoes.tipos.length > 1 && <SelectFiltro valor={tipo} onChange={setTipo} vazio="Todos os tipos" rotulo="Tipo" opcoes={opcoes.tipos} className="max-w-[180px]" />}
            {opcoes.locais.length > 1 && (
              <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer select-none px-1" data-agrupar-local>
                <input type="checkbox" checked={porLocal} onChange={(ev) => setPorLocal(ev.target.checked)} className="w-4 h-4 rounded border-surface-border accent-acento" />
                Agrupar por local
              </label>
            )}
          </div>
        </div>

        {!filtrados.length ? (
          <SemResultado busca={busca} onLimpar={limpar} />
        ) : grupos ? (
          <div data-grupos-local>
            {grupos.map((g) => (
              <section key={g.localId} data-grupo-local={g.localId}>
                <h2 className="px-4 py-2.5 bg-surface-page border-b border-surface-border text-xs font-semibold text-ink-muted uppercase tracking-wider">
                  {g.local} <span className="font-normal normal-case tracking-normal tabular-nums">{g.total}</span>
                </h2>
                <Tabela itens={g.itens} colunas={colunas} hoje={hoje} />
              </section>
            ))}
          </div>
        ) : (
          <Tabela itens={filtrados.slice(0, mostrados)} barra={contador} colunas={colunas} hoje={hoje} comLocal={opcoes.locais.length > 1 && !local} />
        )}
        <VerMaisLote mostrados={mostrados} total={filtrados.length} tamanho={LOTE} mais={() => filtro.definir("lotes", String(lotes + 1))} className="px-4 py-3 border-t border-surface-border" />
        {filtrando && filtrados.length > 0 && (
          <div className="px-4 py-2 border-t border-surface-border text-xs text-ink-muted flex items-center justify-between">
            {/* PC-12: na tabela o contador já está na faixa de cima; aqui só no celular e no agrupado (sem a faixa) */}
            <span className={grupos ? undefined : "md:invisible"}>{contador}</span>
            <button type="button" onClick={limpar} className="text-acento hover:underline" data-limpar-filtros>Limpar filtros</button>
          </div>
        )}
      </div>
    </div>
  );
}
