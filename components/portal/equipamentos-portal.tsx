"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, CircleDashed, Snowflake } from "lucide-react";
import { cn } from "@/lib/utils";
import { TabelaPro, type ColunaPro, type LinhaPro } from "@/components/listagem/tabela-pro";
import { CampoBusca, ChipResumo, ListaVazia, SelectFiltro } from "@/components/listagem/listagem-ui";
import { StatusPill } from "@/components/ui/status-pill";
import { FotoEquipamento } from "@/components/portal/foto-equipamento";
import { PortalVazio, diaBR } from "@/components/portal/portal-ui";
import {
  LABEL_SITUACAO_EQUIP, TOM_SITUACAO_EQUIP, agruparPorLocal, contarSituacoes, filtrarEquipamentosPortal, opcoesFiltrosPortal,
  type EquipamentoPortal, type SituacaoEquipPortal,
} from "@/lib/portal/equipamentos";

const TELA = "portal-equipamentos";
const href = (e: EquipamentoPortal) => `/portal/equipamentos/${e.id}`;

const COLUNAS: ColunaPro[] = [
  { id: "foto", titulo: "Foto", semTitulo: true, fixa: true, largura: 52 },
  { id: "nome", titulo: "Equipamento", obrigatoria: true, minimo: 170 },
  { id: "local", titulo: "Local / setor", largura: 150, minimo: 110 },
  { id: "tipo", titulo: "Tipo", largura: 120, minimo: 90 },
  { id: "marca", titulo: "Marca", largura: 95, minimo: 80 },
  { id: "capacidade", titulo: "Capacidade", largura: 105, minimo: 90 },
  // Na tela de 1366 px a tabela inteira cabe sem rolar: a série começa escondida (o contato liga no menu "Colunas";
  // ela vale na busca e aparece no detalhe)
  { id: "serie", titulo: "Nº de série", largura: 120, minimo: 90, oculta: true },
  { id: "ultima", titulo: "Última manutenção", cabecalho: <span title="Última manutenção">Última</span>, largura: 100, minimo: 90 },
  { id: "proxima", titulo: "Próxima prevista", cabecalho: <span title="Próxima manutenção prevista">Próxima</span>, largura: 100, minimo: 90 },
  // A situação fica sempre à vista (presa à direita se a tabela rolar)
  { id: "situacao", titulo: "Situação", largura: 150, minimo: 120, grudada: true },
];

const ICONE_SITUACAO: Record<SituacaoEquipPortal, { icone: typeof CheckCircle2; cor: string }> = {
  ATRASADA: { icone: CalendarClock, cor: "text-atrasado" },
  OCORRENCIA: { icone: AlertTriangle, cor: "text-atencao" },
  EM_DIA: { icone: CheckCircle2, cor: "text-ok" },
  SEM_PROGRAMACAO: { icone: CircleDashed, cor: "text-ink-subtle" },
};

export function Situacao({ e, tamanho = "md" }: { e: Pick<EquipamentoPortal, "situacao">; tamanho?: "sm" | "md" }) {
  return <StatusPill tom={TOM_SITUACAO_EQUIP[e.situacao]} tamanho={tamanho} data-situacao-equipamento={e.situacao}>{LABEL_SITUACAO_EQUIP[e.situacao]}</StatusPill>;
}

/** "12/12/2026" — a data atrasada vai em vermelho (a palavra "Atrasada" está na situação) */
function Proxima({ e }: { e: EquipamentoPortal }) {
  if (!e.proxima) return <span className="text-ink-muted">—</span>;
  return <span className={cn("tabular-nums", e.situacao === "ATRASADA" && "text-atrasado-texto font-medium")}>{diaBR(e.proxima)}</span>;
}

function linha(e: EquipamentoPortal): LinhaPro {
  return {
    id: e.id,
    href: href(e),
    atributos: { "data-equipamento-portal": e.id },
    titulos: { nome: e.nome, local: [e.local, e.setor].filter(Boolean).join(" · ") },
    celulas: {
      foto: <FotoEquipamento src={e.foto} nome={e.nome} />,
      nome: (
        <div className="min-w-0">
          <Link href={href(e)} className="block font-medium text-ink hover:text-acento truncate" data-nome-equipamento>{e.nome}</Link>
          {(e.modelo || e.tag || e.etiqueta) && (
            <p className="text-xs text-ink-muted truncate">{[e.modelo && `Modelo ${e.modelo}`, e.tag && `TAG ${e.tag}`, e.etiqueta && `Etiqueta ${e.etiqueta}`].filter(Boolean).join(" · ")}</p>
          )}
        </div>
      ),
      local: (
        <div className="min-w-0">
          <p className="truncate">{e.local}</p>
          {e.setor && <p className="text-xs text-ink-muted truncate">{e.setor}</p>}
        </div>
      ),
      tipo: <span className="truncate block">{e.tipo}</span>,
      marca: e.marca ?? <span className="text-ink-muted">—</span>,
      capacidade: e.capacidade ? <span className="tabular-nums">{e.capacidade}</span> : <span className="text-ink-muted">—</span>,
      serie: e.numeroSerie ? <span className="font-mono text-xs">{e.numeroSerie}</span> : <span className="text-ink-muted">—</span>,
      ultima: e.ultima ? <span className="tabular-nums">{diaBR(e.ultima)}</span> : <span className="text-ink-muted">—</span>,
      proxima: <Proxima e={e} />,
      situacao: <Situacao e={e} />,
    },
  };
}

/** No celular: lista compacta (foto, nome, local, situação e a próxima) */
function Cartoes({ itens }: { itens: EquipamentoPortal[] }) {
  return (
    <ul className="divide-y divide-surface-linha" data-cartoes-equipamentos>
      {itens.map((e) => (
        <li key={e.id}>
          <Link href={href(e)} className="flex items-center gap-3 px-4 py-3 active:bg-surface-page" data-equipamento-portal={e.id}>
            <FotoEquipamento src={e.foto} nome={e.nome} tamanho="md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink truncate" data-nome-equipamento>{e.nome}</p>
              <p className="text-xs text-ink-muted truncate">{[e.setor ?? e.local, e.tipo].filter(Boolean).join(" · ")}</p>
              <div className="mt-1 flex items-center gap-2 flex-wrap">
                <Situacao e={e} tamanho="sm" />
                {e.proxima && <span className="text-[11px] text-ink-muted">Próxima <Proxima e={e} /></span>}
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-ink-subtle shrink-0" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Tabela({ itens, barra }: { itens: EquipamentoPortal[]; barra?: React.ReactNode }) {
  return (
    <TabelaPro
      tela={TELA} preferencia="navegador" colunas={COLUNAS} linhas={itens.map(linha)} barra={barra}
      cartoes={<Cartoes itens={itens} />} atributos={{ "data-tabela-equipamentos-portal": true }}
    />
  );
}

export function EquipamentosPortal({ equipamentos, empresaNome }: { equipamentos: EquipamentoPortal[]; empresaNome: string }) {
  const [busca, setBusca] = useState("");
  const [local, setLocal] = useState("");
  const [tipo, setTipo] = useState("");
  const [situacao, setSituacao] = useState<SituacaoEquipPortal | "">("");
  const [porLocal, setPorLocal] = useState(false);

  const opcoes = useMemo(() => opcoesFiltrosPortal(equipamentos), [equipamentos]);
  const contagem = useMemo(() => contarSituacoes(equipamentos), [equipamentos]);
  const filtrados = useMemo(() => filtrarEquipamentosPortal(equipamentos, { busca, local, tipo, situacao }), [equipamentos, busca, local, tipo, situacao]);
  const grupos = useMemo(() => (porLocal ? agruparPorLocal(filtrados) : null), [porLocal, filtrados]);
  const filtrando = !!(busca || local || tipo || situacao);
  const limpar = () => { setBusca(""); setLocal(""); setTipo(""); setSituacao(""); };

  if (!equipamentos.length) {
    return (
      <div className="bg-white rounded-card border border-surface-border shadow-card">
        <PortalVazio icone={Snowflake} titulo="Nenhum equipamento cadastrado" texto={`Os equipamentos aparecem aqui quando a ${empresaNome} os cadastra.`} />
      </div>
    );
  }

  const contador = <span data-contador-equipamentos>{filtrados.length === equipamentos.length ? `${equipamentos.length} equipamento(s)` : `${filtrados.length} de ${equipamentos.length} equipamento(s)`}</span>;

  return (
    <div className="space-y-4" data-equipamentos-portal>
      {/* Resumo por situação (clicar filtra; clicar de novo solta) */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" data-resumo-situacao>
        {(["ATRASADA", "OCORRENCIA", "EM_DIA", "SEM_PROGRAMACAO"] as const).filter((s) => contagem[s] > 0).map((s) => (
          <ChipResumo key={s} id={s} ativo={situacao === s} onClick={() => setSituacao(situacao === s ? "" : s)}
            icone={ICONE_SITUACAO[s].icone} cor={ICONE_SITUACAO[s].cor} rotulo={LABEL_SITUACAO_EQUIP[s]} valor={contagem[s]} />
        ))}
      </div>

      <div className="bg-white rounded-card border border-surface-border shadow-card overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center gap-2 p-3 border-b border-surface-border">
          <div className="flex-1 min-w-0">
            <CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar por nome, marca, série, local…" rotulo="Pesquisar equipamento" />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {opcoes.locais.length > 1 && <SelectFiltro valor={local} onChange={setLocal} vazio="Todos os locais" rotulo="Local" opcoes={opcoes.locais} className="max-w-[180px]" />}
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
          <ListaVazia mensagem="Nenhum equipamento encontrado" busca={busca || undefined} onLimpar={limpar} />
        ) : grupos ? (
          <div data-grupos-local>
            {grupos.map((g) => (
              <section key={g.localId} data-grupo-local={g.localId}>
                <h2 className="px-4 py-2.5 bg-surface-page border-b border-surface-border text-xs font-semibold text-ink-muted uppercase tracking-wider">
                  {g.local} <span className="font-normal normal-case tracking-normal">· {g.itens.length}</span>
                </h2>
                <Tabela itens={g.itens} />
              </section>
            ))}
          </div>
        ) : (
          <Tabela itens={filtrados} barra={contador} />
        )}
        {filtrando && filtrados.length > 0 && (
          <div className="px-4 py-2 border-t border-surface-border text-xs text-ink-muted flex items-center justify-between">
            {contador}
            <button type="button" onClick={limpar} className="text-acento hover:underline" data-limpar-filtros>Limpar filtros</button>
          </div>
        )}
      </div>
    </div>
  );
}
