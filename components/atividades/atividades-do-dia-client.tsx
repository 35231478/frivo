"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Route, UserX } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";
import { InputData } from "@/components/ui/input-data";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { AvatarStack } from "@/components/ui/avatar-stack";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { FiltroTextoUrl, type FiltroDef } from "@/components/listagem/barra-filtros";
import { FiltroEscolhas } from "@/components/listagem/filtro-escolhas";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { BOTAO_SECUNDARIO, BotaoNovo, CabecalhoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { CheckboxSelecao, CheckboxSelecaoPaginaComMenu, SelecaoLinhasProvider } from "@/components/listagem/selecao-linhas";
import { OtimizadorRotas } from "@/components/atividades/otimizador-rotas";
import { LoteAtividades } from "@/components/atividades/lote-atividades";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { instanteBR } from "@/lib/fuso";
import { EtapaDaObra } from "@/components/projetos/etapa-da-obra";
import { PARAMS_FILTROS_DIA, SITUACOES_DO_DIA, lerSituacaoDoDia, type VisitaDoDia } from "@/lib/atividades/dia";
import { hrefCalendarioDia, textoConcluidas } from "@/lib/dashboard/operacao-dia";
import { COR_SITUACAO, ROTULO_SITUACAO, type Situacao } from "@/lib/operacao/situacao";
import { somarDia } from "@/lib/linha-do-tempo/regras";

/** O endereço da lista (debaixo do painel da OS o endereço é o da OS: a lista navega sempre para cá) */
const ROTA = "/atividades-do-dia";
const AJUDA = "As visitas do dia, da primeira para a última. O toque na visita abre a OS por cima da lista.";

const rotuloDe = (opcoes: OpcaoBusca[], v: string) => opcoes.find((o) => o.value === v)?.label ?? v;
/** Os nomes de um filtro de várias escolhas (os valores vêm separados por vírgula) */
const rotulosDe = (opcoes: OpcaoBusca[], valor: string) => valor.split(",").filter(Boolean).map((v) => rotuloDe(opcoes, v)).join(", ");
const diaDaSemana = (dia: string) => formatarData(`${dia}T12:00:00-03:00`, "EEEE");

/** "08:30 até 09:30", como no Field; a visita em curso desde outro dia diz desde quando */
export function horarioDaVisita(v: Pick<VisitaDoDia, "agendada" | "semHorario" | "duracaoMin" | "desde">): string {
  if (v.desde) return `Desde ${v.desde}`;
  if (!v.agendada || v.semHorario) return "Sem horário";
  const inicio = formatarData(v.agendada, "HH:mm");
  if (!v.duracaoMin) return inicio;
  const fim = new Date(Date.parse(v.agendada) + v.duracaoMin * 60_000).toISOString();
  return `${inicio} até ${formatarData(fim, "HH:mm")}`;
}

function SeloSituacao({ s }: { s: Situacao }) {
  return (
    <span className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-surface-alt px-2 py-0.5 text-[11px] font-medium text-ink" data-situacao={s}>
      <span aria-hidden className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: COR_SITUACAO[s].borda }} />
      {ROTULO_SITUACAO[s]}
    </span>
  );
}

/** A visita, na ordem do Field: número, cliente e situação; tipo de OS, local e endereço; descrição; quem vai e a hora */
function Visita({ v, comLote }: { v: VisitaDoDia; comLote: boolean }) {
  return (
    <li className="flex items-stretch border-b border-surface-linha last:border-b-0 hover:bg-surface-alt/60" data-visita={v.id}>
      {comLote && <div className="shrink-0 w-12 flex items-center justify-center border-r border-surface-linha"><CheckboxSelecao id={v.id} rotulo={`a visita da OS ${v.identificador}`} /></div>}
      <Link href={`/ordens/${v.osId}`} prefetch={false} aria-label={`Abrir a OS ${v.identificador}, ${v.cliente}`} className="min-w-0 flex-1 px-4 py-3 space-y-1.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <span className="min-w-0 break-words"><span className="tabular-nums text-ink-muted">{v.identificador}</span> <span className="text-ink-muted">-</span> <span className="font-semibold text-ink">{v.cliente}</span></span>
          <SeloSituacao s={v.situacaoDia} />
          {v.arquivada && <span className="pill-previsto text-[11px] px-2" data-arquivada>Arquivada</span>}
        </span>
        <span className="block text-sm break-words">
          <span className="font-medium text-ink" data-servico>{v.tipo ?? v.titulo}</span>
          {v.localizacao && <><span className="mx-2 text-surface-border" aria-hidden>|</span><span className="font-medium text-ink">{v.localizacao}</span></>}
          {v.endereco && <span className="text-ink-muted" data-endereco> - {v.endereco}</span>}
        </span>
        {v.obra && <EtapaDaObra obra={v.obra} />}
        {v.descricao && <span className="block text-sm text-ink-muted break-words line-clamp-2" data-descricao>{v.descricao}</span>}
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-quem-e-quando>
          {v.executores.length
            ? <><AvatarStack tecnicos={v.executores.map((e) => ({ id: e.id, nome: e.nome, avatar: e.foto }))} size={24} className="shrink-0" />
              <span className="font-medium text-ink">{v.executores[0].nome}{v.executores.length > 1 && ` e mais ${v.executores.length - 1}`}</span></>
            : <span className="inline-flex items-center gap-1.5 text-atencao-texto" data-sem-colaborador><UserX className="w-4 h-4" aria-hidden /> Sem colaborador</span>}
          <span className="max-sm:hidden text-surface-border" aria-hidden>|</span>
          <span className="tabular-nums text-ink-muted" data-horario>{horarioDaVisita(v)}</span>
        </span>
      </Link>
    </li>
  );
}

export interface ResumoDoDia { concluidas: number; total: number; noDia: number; contagem: { situacao: Situacao; quantidade: number }[] }

export function AtividadesDoDiaClient({ visitas, total, pagina, porPagina, opcoes, resumo, dia, hoje, verAgenda }: {
  visitas: VisitaDoDia[]; total: number; pagina: number; porPagina: number;
  opcoes: { clientes: OpcaoBusca[]; colaboradores: OpcaoBusca[]; tiposOs: OpcaoBusca[]; projetos?: OpcaoBusca[] };
  resumo: ResumoDoDia; dia: string; hoje: string; verAgenda: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const { pode } = usePermissoes();
  const get = (k: string) => sp.get(k) ?? "";
  const [pendente, startTransition] = useTransition();
  const [otimizador, setOtimizador] = useState(false);

  function setParams(updates: Record<string, string | null>) {
    const novo = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(updates)) { if (v) novo.set(k, v); else novo.delete(k); }
    if (!("pagina" in updates)) novo.delete("pagina");
    const q = novo.toString();
    startTransition(() => router.replace(q ? `${ROTA}?${q}` : ROTA, { scroll: false }));
  }
  const irParaODia = (d: string) => setParams({ dia: d === hoje ? null : d });

  const situacao = lerSituacaoDoDia(get("situacao"));
  const escolherSituacao = (s: Situacao) => setParams({ situacao: situacao === s ? null : s });
  const escolha = (ligado: boolean) => cn("inline-flex items-center gap-1.5 text-xs px-2.5 py-1 max-md:py-2 rounded-full border transition-colors",
    ligado ? "bg-acento-claro border-acento/40 text-acento font-semibold" : "bg-white border-surface-border text-ink hover:border-acento/40");
  const texto = (id: string, label: string, dica: string): FiltroDef => ({
    id, label, params: [id], etiqueta: () => `${label}: ${get(id)}`, render: () => <FiltroTextoUrl param={id} navegar={setParams} placeholder={dica} rotulo={label} />,
  });
  const lista = (id: string, label: string, itens: OpcaoBusca[]): FiltroDef => ({
    id, label, params: [id], etiqueta: () => `${label}: ${rotuloDe(itens, get(id))}`,
    render: () => <BuscaSelect value={get(id)} onChange={(v) => setParams({ [id]: v || null })} options={itens} placeholder="Todos" />,
  });
  const filtros: FiltroDef[] = [
    texto("numero", "Identificador", "O número da OS ou parte dele"),
    texto("descricao", "Descrição", "Um trecho da descrição da OS"),
    { id: "tipoOsId", label: "Tipo de OS", params: ["tipoOsId"], etiqueta: () => `Tipo de OS: ${rotulosDe(opcoes.tiposOs, get("tipoOsId"))}`,
      render: () => <FiltroEscolhas opcoes={opcoes.tiposOs} valor={get("tipoOsId")} onChange={(v) => setParams({ tipoOsId: v })} rotulo="Tipo de OS" /> },
    lista("clienteId", "Cliente", opcoes.clientes),
    lista("tecnicoId", "Colaborador", opcoes.colaboradores),
    ...(opcoes.projetos?.length || get("projetoId") ? [lista("projetoId", "Obra", opcoes.projetos ?? [])] : []),
    { id: "situacao", label: "Situação", params: ["situacao"], largo: true, etiqueta: () => `Situação: ${situacao ? ROTULO_SITUACAO[situacao] : get("situacao")}`, render: () => (
      <div className="flex flex-wrap items-center gap-1.5">
        {SITUACOES_DO_DIA.map((s) => <button key={s} type="button" onClick={() => escolherSituacao(s)} aria-pressed={situacao === s} className={escolha(situacao === s)} data-filtro-situacao={s}>{ROTULO_SITUACAO[s]}</button>)}
      </div>
    ) },
  ];
  const limpar = () => setParams(Object.fromEntries(PARAMS_FILTROS_DIA.map((k) => [k, null])));
  const filtrado = PARAMS_FILTROS_DIA.some((k) => get(k) !== "");

  const comLote = pode("ordens", "editar");
  const podeCriar = pode("ordens", "criar");
  // A OS nova já sai para o dia aberto, às 08:00 (como no Mapa)
  const [ano, mes, d] = dia.split("-").map(Number);
  const novaOs = `/ordens/nova?${new URLSearchParams({ agendarPara: instanteBR(ano, mes - 1, d, 8, 0).toISOString() })}`;
  const seta = "p-1.5 max-md:p-2 rounded-lg border border-surface-border bg-white hover:bg-surface-alt";
  const concluidas = textoConcluidas(resumo);

  return (
    <SelecaoLinhasProvider idsPagina={comLote ? visitas.map((v) => v.id) : []}>
      <div className="space-y-3" data-pagina-atividades-do-dia>
        {comLote && <LoteAtividades linhas={visitas} colaboradores={opcoes.colaboradores} tecnicoDoFiltro={get("tecnicoId")} />}
        <CabecalhoLista
          titulo="Atividades do dia" ajuda={<Dica texto={AJUDA} rotulo="Atividades do dia" lado="direita" />} total={total} carregando={pendente}
          filtros={<>
            <button type="button" onClick={() => setOtimizador(true)} data-otimizador title="Otimizador de rotas" aria-label="Otimizador de rotas" className={BOTAO_SECUNDARIO}>
              <Route className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">Otimizador</span>
            </button>
            {verAgenda && (
              <Link href={hrefCalendarioDia(dia)} title="Ver na agenda" aria-label="Ver na agenda" data-ver-agenda className={BOTAO_SECUNDARIO}>
                <CalendarDays className="w-4 h-4" aria-hidden /><span className="hidden lg:inline">Ver na agenda</span>
              </Link>
            )}
            <BotaoFiltros tela="atividades-do-dia" filtros={filtros} navegar={setParams} />
          </>}
          novo={podeCriar ? <BotaoNovo rotulo="Nova OS" href={novaOs} dados={{ "data-nova-os-dia": "" }} /> : null}
        />
        <FiltrosAplicados filtros={filtros} navegar={setParams} onLimpar={limpar} />
        <OtimizadorRotas colaboradores={opcoes.colaboradores} aberto={otimizador} onFechar={() => setOtimizador(false)} diaInicial={dia} />

        <div className="card overflow-hidden">
          {/* O dia no meio, como no Field, com o anterior e o próximo a um toque */}
          <div className="flex items-center border-b border-surface-border min-h-[52px]" data-dia={dia}>
            {comLote && visitas.length > 0 && <div className="shrink-0 w-12 flex items-center justify-center"><CheckboxSelecaoPaginaComMenu /></div>}
            <div className="flex-1 min-w-0 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-2 py-2">
              <button type="button" onClick={() => irParaODia(somarDia(dia, -1))} aria-label="Dia anterior" title="Dia anterior" className={seta} data-dia-anterior><ChevronLeft className="w-4 h-4" aria-hidden /></button>
              <InputData value={dia} aria-label="Dia" className="w-36" onChange={(iso) => { if (/^\d{4}-\d{2}-\d{2}$/.test(iso) && iso !== dia) irParaODia(iso); }} />
              <button type="button" onClick={() => irParaODia(somarDia(dia, 1))} aria-label="Próximo dia" title="Próximo dia" className={seta} data-dia-seguinte><ChevronRight className="w-4 h-4" aria-hidden /></button>
              <span className="text-sm text-ink-muted max-sm:hidden" data-dia-da-semana>{diaDaSemana(dia)}</span>
              {dia !== hoje && <button type="button" onClick={() => irParaODia(hoje)} className="px-3 py-1.5 max-md:py-2 rounded-lg border border-surface-border bg-white text-sm font-semibold text-ink hover:bg-surface-alt" data-hoje>Hoje</button>}
            </div>
          </div>

          {/* O resumo do dia inteiro; tocar na situação filtra a lista */}
          {resumo.noDia > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 border-b border-surface-border bg-surface-alt/40" data-resumo-dia>
              <span className="text-sm text-ink" data-concluidas>{concluidas}</span>
              <span className="h-2 w-40 max-sm:w-full rounded-full bg-surface-border overflow-hidden flex" role="img" aria-label={concluidas} data-barra-dia>
                {resumo.contagem.filter((c) => c.quantidade > 0).map((c) => <span key={c.situacao} style={{ width: `${(c.quantidade / resumo.noDia) * 100}%`, background: COR_SITUACAO[c.situacao].borda }} />)}
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                {resumo.contagem.filter((c) => c.quantidade > 0 || c.situacao === situacao).map((c) => (
                  <button key={c.situacao} type="button" onClick={() => escolherSituacao(c.situacao)} aria-pressed={situacao === c.situacao} className={escolha(situacao === c.situacao)} data-situacao-contagem={c.situacao}>
                    <span aria-hidden className="w-2 h-2 rounded-full shrink-0" style={{ background: COR_SITUACAO[c.situacao].borda }} />
                    {ROTULO_SITUACAO[c.situacao]} <span className="tabular-nums">{c.quantidade}</span>
                  </button>
                ))}
              </span>
            </div>
          )}

          <div className={cn("transition-opacity", pendente && "opacity-60")} aria-busy={pendente}>
            {visitas.length > 0 ? <ul data-lista-dia>{visitas.map((v) => <Visita key={v.id} v={v} comLote={comLote} />)}</ul>
              : filtrado && resumo.noDia > 0 ? <SemResultado onLimpar={limpar} />
                : <PrimeiraVez frase="Nenhuma atividade neste dia." acao={podeCriar && <AcaoVazio rotulo="Nova OS" href={novaOs} />} />}
          </div>
          {total > 0 && (
            <div className="px-4 sm:px-5 py-3 border-t border-surface-border">
              <Paginacao total={total} pagina={pagina} porPagina={porPagina} rotulo={total === 1 ? "atividade" : "atividades"} onNavegar={setParams} estilo="field" padrao={TAMANHO_OPERACIONAL} />
            </div>
          )}
        </div>
      </div>
    </SelecaoLinhasProvider>
  );
}
