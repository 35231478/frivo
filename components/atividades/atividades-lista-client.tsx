"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck, Download, ListTodo, Pencil, Plus, RefreshCw } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";
import { StatusPill } from "@/components/ui/status-pill";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { InputData } from "@/components/ui/input-data";
import { AvatarStack } from "@/components/ui/avatar-stack";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { GavetaFiltros } from "@/components/listagem/gaveta-filtros";
import { FiltroTextoUrl, inputFiltro, type FiltroDef } from "@/components/listagem/barra-filtros";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { OtimizadorRotas } from "@/components/atividades/otimizador-rotas";
import {
  PARAMS_FILTROS_ATIVIDADES, ROTULO_SITUACAO_ATIVIDADE, SITUACOES_ATIVIDADE, textoAgendamento,
  type LinhaAtividade, type SituacaoAtividadeLista,
} from "@/lib/atividades/lista";

/** O endereço da lista (debaixo do painel da OS o endereço é o da OS: a lista navega sempre para cá) */
export const ROTA_ATIVIDADES = "/atividades";

const AJUDA = "Uma linha por atividade das OS, a mais nova (pelo agendamento) em cima. Clicar na linha só marca; o lápis (Editar) abre a OS por cima da lista e o X volta para cá como estava.";
const AVISO_FILTROS = "A lista mostra todas as atividades das OS que você vê, menos as arquivadas. \"Ver hoje\", no alto, mostra só as agendadas para hoje.";

const TOM_SITUACAO: Record<string, "previsto" | "atencao" | "ok" | "atrasado"> = {
  AGENDADA: "previsto", EM_ANDAMENTO: "atencao", CONCLUIDA: "ok", CANCELADA: "atrasado",
};

const formatar = (d: string, mascara: string) => formatarData(d, mascara);

function Situacao({ a }: { a: LinhaAtividade }) {
  return (
    <span className="inline-flex items-center gap-1" data-situacao-atividade={a.situacao}>
      <StatusPill tom={TOM_SITUACAO[a.situacao] ?? "previsto"} tamanho="sm">{ROTULO_SITUACAO_ATIVIDADE[a.situacao as SituacaoAtividadeLista] ?? a.situacao}</StatusPill>
      {a.arquivada && <span className="pill-previsto text-[11px] px-2" data-arquivada>Arquivada</span>}
    </span>
  );
}

const BOTAO = "inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-primary-200 text-primary-700 hover:bg-primary-50 disabled:opacity-60";

export function AtividadesListaClient({ atividades, total, pagina, porPagina, opcoes }: {
  atividades: LinhaAtividade[]; total: number; pagina: number; porPagina: number;
  opcoes: { clientes: OpcaoBusca[]; colaboradores: OpcaoBusca[] };
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const { pode } = usePermissoes();
  const get = (k: string) => sp.get(k) ?? "";
  const [pendente, startTransition] = useTransition();
  // Clicar na linha só MARCA (como no Field): a marca fica na linha até outro clique
  const [marcada, setMarcada] = useState<string | null>(null);

  function setParams(updates: Record<string, string | null>, manterPagina = false) {
    const novo = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(updates)) { if (v) novo.set(k, v); else novo.delete(k); }
    if (!manterPagina && !("pagina" in updates)) novo.delete("pagina");
    const q = novo.toString();
    startTransition(() => router.replace(q ? `${ROTA_ATIVIDADES}?${q}` : ROTA_ATIVIDADES, { scroll: false }));
  }

  const sortAtual = get("sort") || "agendamento";
  const dirAtual = (get("dir") || (sortAtual === "agendamento" ? "desc" : "asc")) as "asc" | "desc";
  function ordenarPor(campo: string) {
    if (sortAtual === campo) setParams({ dir: dirAtual === "asc" ? "desc" : "asc" });
    else setParams({ sort: campo, dir: campo === "agendamento" ? "desc" : "asc" });
  }

  const hoje = get("hoje") === "1";
  const situacoes = get("situacao");
  const exportUrl = `/api/atividades/export${sp.toString() ? `?${sp.toString()}` : ""}`;
  const chip = (ligado: boolean) => cn("text-xs px-2.5 py-1 rounded-full border transition-colors",
    ligado ? "bg-acento-claro border-acento/40 text-acento font-semibold" : "bg-white border-surface-border text-ink-muted hover:border-acento/40 hover:text-ink");

  const filtros: FiltroDef[] = [
    { id: "numero", label: "Identificador (número da OS)", params: ["numero"], render: () => <FiltroTextoUrl param="numero" navegar={(m) => setParams(m)} placeholder="Número ou parte dele" rotulo="Identificador" /> },
    { id: "clienteId", label: "Cliente", params: ["clienteId"], render: () => <BuscaSelect value={get("clienteId")} onChange={(v) => setParams({ clienteId: v || null })} options={opcoes.clientes} placeholder="Todos" /> },
    { id: "tecnicoId", label: "Colaborador", params: ["tecnicoId"], render: () => <BuscaSelect value={get("tecnicoId")} onChange={(v) => setParams({ tecnicoId: v || null })} options={opcoes.colaboradores} placeholder="Todos" rotulo="Colaborador" /> },
    { id: "situacao", label: "Situação", params: ["situacao"], largo: true, render: () => (
      <div className="flex flex-wrap items-center gap-1.5">
        {SITUACOES_ATIVIDADE.map((s) => (
          <button key={s} type="button" onClick={() => setParams({ situacao: situacoes === s ? null : s })} aria-pressed={situacoes === s} className={chip(situacoes === s)} data-filtro-situacao={s}>
            {ROTULO_SITUACAO_ATIVIDADE[s]}
          </button>
        ))}
      </div>
    ) },
    { id: "agendamento", label: "Data do agendamento", params: ["de", "ate"], render: () => (
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">De<InputData value={get("de")} onChange={(v) => setParams({ de: v || null, hoje: null })} aria-label="Agendada de" /></label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">Até<InputData value={get("ate")} onChange={(v) => setParams({ ate: v || null, hoje: null })} aria-label="Agendada até" /></label>
      </div>
    ) },
    { id: "arquivadas", label: "Arquivadas", params: ["arquivadas"], render: () => (
      <select value={get("arquivadas")} onChange={(e) => setParams({ arquivadas: e.target.value || null })} className={inputFiltro(get("arquivadas"))} aria-label="Arquivadas">
        <option value="">Esconder as arquivadas</option>
        <option value="1">Mostrar também as arquivadas</option>
      </select>
    ) },
  ];
  const ligados = PARAMS_FILTROS_ATIVIDADES.some((k) => get(k) !== "") || hoje;

  const editar = (a: LinhaAtividade, classe?: string) => (
    <Link href={`/ordens/${a.osId}`} prefetch={false} aria-label={`Editar a OS ${a.identificador}`} title="Editar (abre a OS por cima da lista)" data-editar-atividade={a.id}
      className={cn("inline-flex items-center justify-center w-8 h-8 rounded-md border border-primary-200 text-primary-700 hover:bg-primary-50", classe)}>
      <Pencil className="w-3.5 h-3.5" aria-hidden />
    </Link>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 bg-surface-alt rounded-lg"><ListTodo className="w-5 h-5 text-ink-muted" aria-hidden="true" /></div>
          <h1 className="page-title flex items-center gap-1.5">Atividades <Dica texto={AJUDA} rotulo="Atividades" lado="direita" /></h1>
          <span className="pill-previsto font-display tabular-nums" data-total-atividades>{total}</span>
        </div>
        {/* O alto da lista como no Field: Ver hoje, Exportar, Otimizador, Colunas, Filtrar, Atualizar e Nova OS */}
        <div className="flex items-center gap-2 flex-wrap w-full md:w-auto md:justify-end" data-topo-atividades>
          <button type="button" onClick={() => setParams({ hoje: hoje ? null : "1", de: null, ate: null })} aria-pressed={hoje} data-ver-hoje
            title={hoje ? "Voltar a ver todas as atividades" : "Só as atividades agendadas para hoje"}
            className={cn(BOTAO, hoje && "bg-acento-claro border-acento/40 text-acento")}>
            <CalendarCheck className="w-4 h-4" aria-hidden /> Ver hoje
          </button>
          <a href={exportUrl} className={BOTAO} title="Baixar a planilha da lista (com os filtros)" data-exportar-atividades>
            <Download className="w-4 h-4" aria-hidden /> <span className="hidden sm:inline">Exportar</span>
          </a>
          <OtimizadorRotas colaboradores={opcoes.colaboradores} className={BOTAO} />
          <span id="colunas-atividades" className="hidden md:inline-flex" data-slot-colunas />
          <GavetaFiltros tela="atividades" filtros={filtros} navegar={(m) => setParams(m)} aviso={AVISO_FILTROS} paramsExtras={["hoje"]} />
          <button type="button" onClick={() => startTransition(() => router.refresh())} disabled={pendente} data-atualizar-atividades aria-label="Atualizar a lista"
            title={pendente ? "Atualizando…" : "Carregar de novo as atividades (o que a equipe mudou agora)"} className={BOTAO}>
            <RefreshCw className={cn("w-4 h-4", pendente && "animate-spin")} aria-hidden /> <span className="hidden sm:inline">Atualizar</span>
          </button>
          {pode("ordens", "criar") && (
            <Link href="/ordens/nova" className="btn-primary shrink-0" data-nova-os-atividades><Plus className="w-4 h-4" /> Nova OS</Link>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 sm:px-5 py-2.5 border-b border-surface-border text-sm text-ink-muted" data-contador>
          <strong className="text-ink">{total.toLocaleString("pt-BR")}</strong> {total === 1 ? "atividade" : "atividades"}{hoje ? " · hoje" : ""}
        </div>
        <div className={cn("transition-opacity", pendente && "opacity-60")} aria-busy={pendente}>
          {atividades.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
              <p className="text-sm font-medium text-ink">Nenhuma atividade encontrada</p>
              {ligados ? (
                <button type="button" onClick={() => setParams(Object.fromEntries([...PARAMS_FILTROS_ATIVIDADES, "hoje"].map((k) => [k, null])))} className="text-sm font-medium text-acento hover:underline" data-limpar-vazio>Limpar filtros</button>
              ) : (
                <p className="text-xs text-ink-muted">As atividades aparecem aqui quando uma OS é agendada.</p>
              )}
            </div>
          ) : (
            <TabelaPro
              tela="atividades"
              slotColunas="colunas-atividades"
              ordenacao={{ ativa: sortAtual, dir: dirAtual, onOrdenar: ordenarPor }}
              cartoes={
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3" data-cartoes>
                  {atividades.map((a) => (
                    <div key={a.id} role="button" tabIndex={0} onClick={() => setMarcada(marcada === a.id ? null : a.id)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMarcada(marcada === a.id ? null : a.id); } }}
                      aria-pressed={marcada === a.id} data-cartao-atividade={a.id}
                      className={cn("relative bg-white border rounded-card p-4 shadow-card", marcada === a.id ? "border-acento bg-primary-50" : "border-surface-border")}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display font-semibold tabular-nums text-acento">{a.identificador}</p>
                          <p className="text-sm font-medium text-ink truncate">{a.cliente}</p>
                          <p className="text-xs text-ink-muted truncate">{a.localizacao ?? "—"}</p>
                        </div>
                        {editar(a, "shrink-0")}
                      </div>
                      <p className="text-xs text-ink-muted mt-2 tabular-nums">{textoAgendamento(a.agendada, a.semHorario, formatar)}</p>
                    </div>
                  ))}
                </div>
              }
              colunas={[
                { id: "identificador", titulo: "Identificador", largura: 150, ordenar: "identificador", obrigatoria: true },
                { id: "agendamento", titulo: "Data do agendamento", largura: 190, ordenar: "agendamento" },
                { id: "cliente", titulo: "Cliente", ordenar: "cliente", obrigatoria: true, classe: "truncate" },
                { id: "localizacao", titulo: "Localização", largura: 220, classe: "truncate" },
                // Só o Frivo: escondidas por padrão (o Field mostra as quatro acima); ligam em "Colunas"
                { id: "atividade", titulo: "Atividade", largura: 220, oculta: true, classe: "truncate" },
                { id: "tipo", titulo: "Tipo de OS", largura: 160, oculta: true, classe: "truncate" },
                { id: "situacao", titulo: "Situação", largura: 150, oculta: true },
                { id: "colaborador", titulo: "Colaborador", largura: 180, oculta: true, classe: "truncate" },
                { id: "endereco", titulo: "Endereço", largura: 260, oculta: true, classe: "truncate" },
                { id: "editar", titulo: "Editar", fixa: true, largura: 76, alinhar: "direita", classe: "py-0.5" },
              ]}
              linhas={atividades.map((a) => ({
                id: a.id,
                aoAbrir: () => setMarcada(marcada === a.id ? null : a.id),
                classe: marcada === a.id ? PLANILHA.linhaSelecionada : undefined,
                atributos: { "data-marcada": marcada === a.id ? "" : undefined, "aria-current": marcada === a.id ? "true" : undefined },
                titulos: { cliente: a.cliente, localizacao: a.localizacao ?? undefined, atividade: a.titulo, tipo: a.tipo ?? undefined, endereco: a.endereco ?? undefined },
                celulas: {
                  identificador: <span className={cn(PLANILHA.codigo, "text-acento")}>{a.identificador}</span>,
                  agendamento: <span className={cn(PLANILHA.data, !a.agendada && PLANILHA.apagado, "whitespace-nowrap")} data-agendamento>{textoAgendamento(a.agendada, a.semHorario, formatar)}</span>,
                  cliente: <span className={cn(PLANILHA.nome, "truncate")}>{a.cliente}</span>,
                  localizacao: <span className={PLANILHA.apagado}>{a.localizacao ?? "—"}</span>,
                  atividade: <span className={PLANILHA.apagado}>{a.titulo}</span>,
                  tipo: <span className={PLANILHA.apagado}>{a.tipo ?? "—"}</span>,
                  situacao: <Situacao a={a} />,
                  colaborador: a.colaborador
                    ? <span className="inline-flex items-center gap-2 min-w-0"><AvatarStack tecnicos={[{ id: a.id, nome: a.colaborador, avatar: a.colaboradorAvatar }]} size={22} /><span className="truncate">{a.colaborador}</span></span>
                    : <span className={PLANILHA.apagado}>—</span>,
                  endereco: <span className={PLANILHA.apagado}>{a.endereco ?? "—"}</span>,
                  editar: editar(a),
                },
              }))}
            />
          )}
        </div>
        <div className="px-4 sm:px-5 py-3 border-t border-surface-border">
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} rotulo={total === 1 ? "atividade" : "atividades"} onNavegar={setParams} />
        </div>
      </div>
    </div>
  );
}
