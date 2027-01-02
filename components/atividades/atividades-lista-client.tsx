"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarCheck, CalendarClock, ChevronLeft, ChevronRight, Clock3, Eye, FileSpreadsheet, Pencil, Route } from "lucide-react";
import { cn, formatarData } from "@/lib/utils";
import { PLANILHA } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";
import { useEnderecoNaHora } from "@/components/listagem/use-endereco-na-hora";
import { StatusPill } from "@/components/ui/status-pill";
import { ROTULO_PENDENCIA_ATIVIDADE, ehPendenciaAtividade } from "@/lib/atividades/pendencias";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { InputData } from "@/components/ui/input-data";
import { AvatarStack } from "@/components/ui/avatar-stack";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { chaveHojeBR } from "@/lib/fuso";
import { somarDia } from "@/lib/linha-do-tempo/regras";
import { FiltroTextoUrl, inputFiltro, type FiltroDef } from "@/components/listagem/barra-filtros";
import { FiltroEscolhas } from "@/components/listagem/filtro-escolhas";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BarraDaLista, BotaoFiltros, FiltrosAplicados, type EtiquetaFiltro } from "@/components/listagem/filtros-lista";
import { OtimizadorRotas } from "@/components/atividades/otimizador-rotas";
import { JanelaRemarcarVisita, LoteAtividades } from "@/components/atividades/lote-atividades";
import { CheckboxSelecao, CheckboxSelecaoPaginaComMenu, SelecaoLinhasProvider } from "@/components/listagem/selecao-linhas";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import {
  PARAMS_FILTROS_ATIVIDADES, diaDaLista, ordemAtividades, ROTULO_SITUACAO_ATIVIDADE, SITUACOES_ATIVIDADE, textoAgendamento,
  type LinhaAtividade, type SituacaoAtividadeLista,
} from "@/lib/atividades/lista";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { JanelaConfirmacao } from "@/components/visitas/janela-confirmacao";
import { SeloConfirmacao } from "@/components/visitas/selo-confirmacao";
import { ROTULO_CONFIRMACAO, SITUACOES_CONFIRMACAO, textoDosIndicados } from "@/lib/visitas/confirmacao";
import { EtapaDaObra } from "@/components/projetos/etapa-da-obra";
import { etiquetaDeOpcao, etiquetaDeCadastro } from "@/lib/listagem/etiqueta-filtro";
import { soAtivos } from "@/lib/listagem/ativo-ou-escolhido";

/** O endereço da lista (debaixo do painel da OS o endereço é o da OS: a lista navega sempre para cá) */
const ROTA_ATIVIDADES = "/atividades";

const AJUDA = "Uma linha por atividade das OS, a mais nova (pelo agendamento) em cima. Clicar na linha (ou no lápis) abre a OS por cima da lista; o X volta para cá como estava.";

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

const dataCurta = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d);
const etiquetaPeriodo = (de: string, ate: string) =>
  de && ate ? `Agendada de ${dataCurta(de)} a ${dataCurta(ate)}` : de ? `Agendada a partir de ${dataCurta(de)}` : `Agendada até ${dataCurta(ate)}`;

/**
 * A busca do cabeçalho, geral como no Field: número da OS, cliente, localização, serviço ou colaborador. Digitar espera um
 * instante e vai para a URL; com o campo em foco, a URL não sobrescreve o que está sendo digitado. O número
 * da OS sozinho é o filtro Identificador.
 */
function BuscaAtividades({ navegar }: { navegar: (m: Record<string, string | null>) => void }) {
  const sp = useSearchParams();
  const naUrl = sp.get("busca") ?? "";
  const [valor, setValor] = useState(naUrl);
  useEffect(() => {
    if (document.activeElement?.closest("[data-busca-lista]")) return;
    setValor(naUrl);
  }, [naUrl]);
  useEffect(() => {
    if (valor.trim() === naUrl) return;
    const t = setTimeout(() => navegar({ busca: valor.trim() || null }), DEBOUNCE_BUSCA_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return <CampoBusca valor={valor} onChange={setValor} placeholder="Pesquisar atividades" rotulo="Pesquisar atividades" />;
}

/** "Ver hoje" na faixa da tabela: liga só as atividades agendadas para hoje (o mesmo `hoje=1` de antes) */
function VerHoje({ ligado, onClick }: { ligado: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={ligado} data-ver-hoje
      title={ligado ? "Voltar a ver todas as atividades" : "Só as atividades agendadas para hoje"}
      className={cn("shrink-0 inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs transition-colors whitespace-nowrap",
        ligado ? "bg-primary-50 text-primary-700 ring-1 ring-primary-200" : "text-ink-muted hover:bg-surface-alt hover:text-ink")}>
      <CalendarCheck className="w-3.5 h-3.5" aria-hidden /> Ver hoje
    </button>
  );
}

/**
 * Lote 9: "Passou do horário" ao lado do "Ver hoje": as visitas de hoje com a hora marcada já passada e sem início,
 * para remarcar ou trocar o técnico na hora (lib/despacho/regras › condPassouDoHorario)
 */
function PassouHorario({ ligado, onClick }: { ligado: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={ligado} data-passou-horario
      title={ligado ? "Voltar a ver todas as atividades" : "Hoje, com a hora marcada já passada e sem início"}
      className={cn("shrink-0 inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs transition-colors whitespace-nowrap",
        ligado ? "bg-atencao-claro text-atencao-texto ring-1 ring-atencao/40" : "text-ink-muted hover:bg-surface-alt hover:text-ink")}>
      <Clock3 className="w-3.5 h-3.5" aria-hidden /> Passou do horário
    </button>
  );
}

export function AtividadesListaClient({ atividades, total, pagina, porPagina, opcoes }: {
  atividades: LinhaAtividade[]; total: number; pagina: number; porPagina: number;
  opcoes: { clientes: OpcaoBusca[]; colaboradores: OpcaoBusca[]; tiposOs?: OpcaoBusca[]; projetos?: OpcaoBusca[] };
}) {
  const router = useRouter();
  const { sp, pendente, mudar } = useEnderecoNaHora(ROTA_ATIVIDADES);
  const { pode } = usePermissoes();
  const get = (k: string) => sp.get(k) ?? "";
  const [otimizador, setOtimizador] = useState(false);
  // A confirmação da visita: as visitas da janela aberta e a que vai ser remarcada com os dias do cliente
  const [confirmar, setConfirmar] = useState<LinhaAtividade[] | null>(null);
  const [remarcar, setRemarcar] = useState<LinhaAtividade | null>(null);

  const setParams = (updates: Record<string, string | null>, manterPagina = false) => mudar(updates, { manterPagina });

  const { sort: sortAtual, dir: dirAtual } = ordemAtividades(Object.fromEntries(sp));
  function ordenarPor(campo: string) {
    if (sortAtual === campo) setParams({ dir: dirAtual === "asc" ? "desc" : "asc" });
    else setParams({ sort: campo, dir: campo === "agendamento" ? "desc" : "asc" });
  }

  const hoje = get("hoje") === "1";
  const situacoes = get("situacao");
  const confirmacao = get("confirmacao");
  const exportUrl = `/api/atividades/export${sp.toString() ? `?${sp.toString()}` : ""}`;
  const chip = (ligado: boolean) => cn("text-xs px-2.5 py-1 rounded-full border transition-colors",
    ligado ? "bg-acento-claro border-acento/40 text-acento font-semibold" : "bg-white border-surface-border text-ink-muted hover:border-acento/40 hover:text-ink");

  const filtros: FiltroDef[] = [
    { id: "numero", label: "Identificador", params: ["numero"], etiqueta: () => `Identificador: ${get("numero")}`, render: () => <FiltroTextoUrl param="numero" navegar={(m) => setParams(m)} placeholder="O número da OS ou parte dele" rotulo="Identificador" /> },
    { id: "descricao", label: "Descrição", params: ["descricao"], etiqueta: () => `Descrição: ${get("descricao")}`, render: () => <FiltroTextoUrl param="descricao" navegar={(m) => setParams(m)} placeholder="Um trecho da descrição da OS" rotulo="Descrição" /> },
    { id: "tipoOsId", label: "Tipo de OS", params: ["tipoOsId"], etiqueta: () => etiquetaDeCadastro("Tipo de OS", get("tipoOsId"), opcoes.tiposOs ?? []),
      render: () => <FiltroEscolhas opcoes={opcoes.tiposOs ?? []} valor={get("tipoOsId")} onChange={(v) => setParams({ tipoOsId: v })} rotulo="Tipo de OS" /> },
    { id: "clienteId", label: "Cliente", params: ["clienteId"], etiqueta: () => etiquetaDeCadastro("Cliente", get("clienteId"), opcoes.clientes), render: () => <BuscaSelect value={get("clienteId")} onChange={(v) => setParams({ clienteId: v || null })} options={opcoes.clientes} placeholder="Todos" /> },
    // D-58: as visitas de uma obra
    ...(opcoes.projetos?.length || get("projetoId") ? [{ id: "projetoId", label: "Obra", params: ["projetoId"], etiqueta: () => etiquetaDeCadastro("Obra", get("projetoId"), opcoes.projetos ?? []), render: () => <BuscaSelect value={get("projetoId")} onChange={(v) => setParams({ projetoId: v || null })} options={opcoes.projetos ?? []} placeholder="Todas" /> }] : []),
    { id: "tecnicoId", label: "Colaborador", params: ["tecnicoId"], etiqueta: () => etiquetaDeCadastro("Colaborador", get("tecnicoId"), opcoes.colaboradores), render: () => <BuscaSelect value={get("tecnicoId")} onChange={(v) => setParams({ tecnicoId: v || null })} options={opcoes.colaboradores} placeholder="Todos" rotulo="Colaborador" /> },
    { id: "situacao", label: "Situação", params: ["situacao"], largo: true, etiqueta: () => etiquetaDeOpcao("Situação", situacoes, ROTULO_SITUACAO_ATIVIDADE), render: () => (
      <div className="flex flex-wrap items-center gap-1.5">
        {SITUACOES_ATIVIDADE.map((s) => (
          <button key={s} type="button" onClick={() => setParams({ situacao: situacoes === s ? null : s })} aria-pressed={situacoes === s} className={chip(situacoes === s)} data-filtro-situacao={s}>
            {ROTULO_SITUACAO_ATIVIDADE[s]}
          </button>
        ))}
      </div>
    ) },
    { id: "confirmacao", label: "Confirmação", params: ["confirmacao"], largo: true, etiqueta: () => etiquetaDeOpcao("Confirmação", confirmacao, ROTULO_CONFIRMACAO), render: () => (
      <div className="flex flex-wrap items-center gap-1.5">
        {SITUACOES_CONFIRMACAO.map((s) => (
          <button key={s} type="button" onClick={() => setParams({ confirmacao: confirmacao === s ? null : s })} aria-pressed={confirmacao === s} className={chip(confirmacao === s)} data-filtro-confirmacao={s}>
            {ROTULO_CONFIRMACAO[s]}
          </button>
        ))}
      </div>
    ) },
    { id: "agendamento", label: "Data do agendamento", params: ["de", "ate"], etiqueta: () => etiquetaPeriodo(get("de"), get("ate")), render: () => (
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">De<InputData value={get("de")} onChange={(v) => setParams({ de: v || null, hoje: null })} aria-label="Agendada de" /></label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">Até<InputData value={get("ate")} onChange={(v) => setParams({ ate: v || null, hoje: null })} aria-label="Agendada até" /></label>
      </div>
    ) },
    { id: "arquivadas", label: "Arquivadas", params: ["arquivadas"], etiqueta: () => "Com as arquivadas", render: () => (
      <select value={get("arquivadas")} onChange={(e) => setParams({ arquivadas: e.target.value || null })} className={inputFiltro(get("arquivadas"))} aria-label="Arquivadas">
        <option value="">Esconder as arquivadas</option>
        <option value="1">Mostrar também as arquivadas</option>
      </select>
    ) },
  ];
  // "Atrasadas": chega pelo "Precisa da sua atenção" do Painel (lib/atividades/lista › condAtividadeAtrasada)
  const atrasadas = get("atrasadas") === "1";
  const passouHorario = get("passouHorario") === "1";
  // Um item das Pendências: a lista só com as visitas dele
  const pendencia = get("pendencia");
  const ligados = PARAMS_FILTROS_ATIVIDADES.some((k) => get(k) !== "") || hoje || atrasadas || passouHorario || ehPendenciaAtividade(pendencia);
  // "Limpar filtros" tira tudo, menos a busca (o texto fica no campo)
  const limparFiltros = () => setParams(Object.fromEntries([...PARAMS_FILTROS_ATIVIDADES.filter((k) => k !== "busca"), "hoje", "atrasadas", "passouHorario", "pendencia"].map((k) => [k, null])));
  const etiquetasExtras: EtiquetaFiltro[] = [
    ...(hoje ? [{ id: "hoje", texto: "Agendadas hoje", remover: () => setParams({ hoje: null }) }] : []),
    ...(atrasadas ? [{ id: "atrasadas", texto: "Atrasadas", remover: () => setParams({ atrasadas: null }) }] : []),
    ...(ehPendenciaAtividade(pendencia) ? [{ id: "pendencia", texto: ROTULO_PENDENCIA_ATIVIDADE[pendencia], remover: () => setParams({ pendencia: null }) }] : []),
    ...(passouHorario ? [{ id: "passouHorario", texto: "Passou do horário", remover: () => setParams({ passouHorario: null }) }] : []),
  ];
  // As atividades de um dia (como no Field): o dia à vista, com o anterior e o próximo a um clique
  const hojeChave = chaveHojeBR();
  const dia = diaDaLista(Object.fromEntries(sp), hojeChave);
  const irParaODia = (d: string) => setParams(d === hojeChave ? { hoje: "1", de: null, ate: null } : { hoje: null, de: d, ate: d });
  const amanha = somarDia(hojeChave, 1);
  const verHoje = (
    <span className="inline-flex flex-wrap items-center gap-1">
      <VerHoje ligado={hoje} onClick={() => setParams({ hoje: hoje ? null : "1", de: null, ate: null })} />
      <button type="button" onClick={() => (dia === amanha ? setParams({ de: null, ate: null }) : irParaODia(amanha))} aria-pressed={dia === amanha} data-ver-amanha
        title={dia === amanha ? "Voltar a ver todas as atividades" : "As visitas de amanhã e a confirmação de cada uma"}
        className={cn("shrink-0 inline-flex items-center gap-1.5 h-7 px-2 rounded-md text-xs transition-colors whitespace-nowrap",
          dia === amanha ? "bg-primary-50 text-primary-700 ring-1 ring-primary-200" : "text-ink-muted hover:bg-surface-alt hover:text-ink")}>
        <CalendarClock className="w-3.5 h-3.5" aria-hidden /> Amanhã
      </button>
      {dia && (
        <span className="inline-flex items-center gap-0.5 text-xs tabular-nums text-ink" data-dia-da-lista={dia}>
          <button type="button" onClick={() => irParaODia(somarDia(dia, -1))} aria-label="Dia anterior" title="Dia anterior" className="p-1.5 rounded-md hover:bg-surface-alt" data-dia-anterior><ChevronLeft className="w-4 h-4" aria-hidden /></button>
          {dataCurta(dia)}
          <button type="button" onClick={() => irParaODia(somarDia(dia, 1))} aria-label="Próximo dia" title="Próximo dia" className="p-1.5 rounded-md hover:bg-surface-alt" data-dia-seguinte><ChevronRight className="w-4 h-4" aria-hidden /></button>
        </span>
      )}
      <PassouHorario ligado={passouHorario} onClick={() => setParams({ passouHorario: passouHorario ? null : "1" })} />
    </span>
  );

  const acoes: AcaoLista[] = [
    { id: "exportar", rotulo: "Exportar para o Excel", icone: FileSpreadsheet, href: exportUrl, download: true, dados: { "data-exportar-atividades": "" } },
  ];
  // Como no Field, o Otimizador fica no alto da lista: um clique (no Mais ações eram dois)
  const botaoOtimizador = (
    <button type="button" onClick={() => setOtimizador(true)} data-otimizador title="Otimizador de rotas" aria-label="Otimizador de rotas"
      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold border bg-white border-surface-border text-ink hover:bg-surface-alt">
      <Route className="w-4 h-4" aria-hidden /><span className="hidden sm:inline">Otimizador</span>
    </button>
  );

  // O lápis abre direto em Editar atividade (técnico, data); sem `ordens.editar`, vira "Abrir" a OS, como o toque na linha
  const podeEditar = pode("ordens", "editar");
  const hrefOs = (a: LinhaAtividade) => `/ordens/${a.osId}`;
  const editar = (a: LinhaAtividade, classe?: string) => (
    <Link href={podeEditar ? `${hrefOs(a)}?visita=${a.id}` : hrefOs(a)} prefetch={false} aria-label={`${podeEditar ? "Editar" : "Abrir"} a ${podeEditar ? "visita da " : ""}OS ${a.identificador}`} title={podeEditar ? "Editar a visita" : "Abrir a OS"} data-editar-atividade={a.id}
      onClick={(e) => e.stopPropagation()}
      className={cn("inline-flex items-center justify-center w-8 h-8 max-lg:w-11 max-lg:h-11 rounded-md border border-primary-200 text-primary-700 hover:bg-primary-50", classe)}>
      {podeEditar ? <Pencil className="w-3.5 h-3.5" aria-hidden /> : <Eye className="w-3.5 h-3.5" aria-hidden />}
    </Link>
  );

  // Lote 9: marcar visitas para "Remarcar" ou "Trocar técnico" (components/atividades/lote-atividades), com ordens › editar
  const comLote = podeEditar;
  // A confirmação aparece no dia aberto (de hoje em diante) e com o filtro ligado; fora disso, a coluna não aparece
  const verConfirmacao = (!!dia && dia >= hojeChave) || !!confirmacao;
  const selo = (a: LinhaAtividade) => {
    if (!a.confirmacao) return null;
    const dica = a.confirmacao.situacao === "OUTRO_DIA" ? textoDosIndicados(a.confirmacao) ?? undefined : undefined;
    return podeEditar
      ? <button type="button" onClick={(e) => { e.stopPropagation(); e.preventDefault(); setConfirmar([a]); }} onKeyDown={(e) => e.stopPropagation()} title={dica ? `Dias indicados: ${dica}` : "Abrir a confirmação da visita"} data-abrir-confirmacao={a.id}
          className="inline-flex items-center max-lg:min-h-11 rounded-full hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-acento"><SeloConfirmacao c={a.confirmacao} /></button>
      : <span title={dica}><SeloConfirmacao c={a.confirmacao} /></span>;
  };
  return (
    <SelecaoLinhasProvider idsPagina={comLote ? atividades.map((a) => a.id) : []}>
    <div className="space-y-3">
      {comLote && <LoteAtividades linhas={atividades} colaboradores={soAtivos(opcoes.colaboradores)} tecnicoDoFiltro={get("tecnicoId")} onPedirConfirmacao={setConfirmar} />}
      {confirmar && <JanelaConfirmacao linhas={confirmar} onFechar={() => setConfirmar(null)} onRemarcar={(l) => { setConfirmar(null); setRemarcar(l); }} />}
      {remarcar && <JanelaRemarcarVisita linha={remarcar} onFechar={() => setRemarcar(null)} />}
      <CabecalhoLista
        titulo="Atividades" ajuda={<Dica texto={AJUDA} rotulo="Atividades" lado="direita" />} total={total} carregando={pendente}
        busca={<BuscaAtividades navegar={(m) => setParams(m)} />}
        filtros={<>{botaoOtimizador}<BotaoFiltros tela="atividades" filtros={filtros} navegar={(m) => setParams(m)} paramsExtras={["hoje", "atrasadas", "passouHorario"]} /></>}
        maisAcoes={<MaisAcoes acoes={acoes} />}
        novo={pode("ordens", "criar") ? <BotaoNovo rotulo="Nova OS" href="/ordens/nova" dados={{ "data-nova-os-atividades": "" }} /> : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={(m) => setParams(m)} extras={etiquetasExtras} onLimpar={limparFiltros} />
      <OtimizadorRotas colaboradores={soAtivos(opcoes.colaboradores)} aberto={otimizador} onFechar={() => setOtimizador(false)} diaInicial={dia ?? undefined} />

      <div className="card overflow-hidden">
        <div className={cn("transition-opacity", pendente && "opacity-60")} aria-busy={pendente}>
          {atividades.length === 0 ? (
            <>
            <BarraDaLista esquerda={verHoje} />
            {ligados
              ? <SemResultado onLimpar={() => setParams(Object.fromEntries([...PARAMS_FILTROS_ATIVIDADES, "hoje", "atrasadas", "passouHorario", "pendencia"].map((k) => [k, null])))} />
              : <PrimeiraVez frase="Nenhuma atividade agendada." texto="As atividades aparecem aqui quando uma OS é agendada." acao={pode("ordens", "criar") && <AcaoVazio rotulo="Nova OS" href="/ordens/nova" />} />}
            </>
          ) : (
            <>
            <BarraDaLista esquerda={verHoje} className="md:hidden" />
            <TabelaPro
              tela="atividades"
              larguraReal
              barra={verHoje}
              ordenacao={{ ativa: sortAtual, dir: dirAtual, onOrdenar: ordenarPor }}
              cartoes={
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3" data-cartoes>
                  {atividades.map((a) => (
                    <div key={a.id} role="link" tabIndex={0} onClick={() => router.push(hrefOs(a))}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(hrefOs(a)); } }}
                      aria-label={`Abrir a OS ${a.identificador}`} data-cartao-atividade={a.id}
                      className="relative bg-white border border-surface-border rounded-card p-4 shadow-card cursor-pointer hover:border-acento">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display font-semibold tabular-nums text-acento">{a.identificador}</p>
                          <p className="text-sm font-medium text-ink truncate">{a.cliente}</p>
                          <p className="text-xs text-ink-muted truncate">{a.localizacao ?? "—"}</p>
                          {a.obra && <EtapaDaObra obra={a.obra} />}
                          {dia && a.endereco && <p className="text-xs text-ink-muted break-words" data-endereco-dia>{a.endereco}</p>}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {comLote && <CheckboxSelecao id={a.id} rotulo={`a visita da OS ${a.identificador}`} />}
                          {editar(a, "shrink-0")}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap mt-2">
                        <Situacao a={a} />
                        {(verConfirmacao || a.confirmacao?.situacao !== "A_PEDIR") && selo(a)}
                        <p className="text-xs text-ink-muted tabular-nums">{textoAgendamento(a.agendada, a.semHorario, formatar, a.duracaoMin)}</p>
                      </div>
                      <div className="flex items-center gap-2 mt-2 min-w-0 text-xs text-ink-muted" data-colaborador-cartao>
                        {a.colaborador
                          ? <><AvatarStack tecnicos={[{ id: a.id, nome: a.colaborador, avatar: a.colaboradorAvatar }]} size={24} /><span className="truncate">{a.colaborador}</span></>
                          : "Sem técnico"}
                      </div>
                    </div>
                  ))}
                </div>
              }
              // A soma cabe em 1366 com a barra de rolagem do navegador (1239 px): sem rolar para o lado por poucos pixels.
              // Com a Confirmação à vista, Cliente e Localização cedem o lugar dela
              colunas={[
                ...(comLote ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 56, cabecalho: <CheckboxSelecaoPaginaComMenu />, classe: "pl-3" }] : []),
                { id: "identificador", titulo: "Identificador", largura: 130, ordenar: "identificador", obrigatoria: true },
                { id: "agendamento", titulo: "Data do agendamento", largura: 208, ordenar: "agendamento" },
                { id: "cliente", titulo: "Cliente", largura: verConfirmacao ? 190 : 260, cresce: true, ordenar: "cliente", obrigatoria: true },
                { id: "localizacao", titulo: "Localização", largura: verConfirmacao ? 150 : 200 },
                // Quem distribui o dia precisa ver em que pé está e com quem: à vista (no Field, na rolagem para o lado)
                { id: "situacao", titulo: "Situação", largura: 130 },
                ...(verConfirmacao ? [{ id: "confirmacao", titulo: "Confirmação", largura: 130 }] : []),
                { id: "colaborador", titulo: "Colaborador", largura: 180 },
                // Escondidas por padrão; ligam em "Colunas"
                { id: "atividade", titulo: "Atividade", largura: 220, oculta: true, classe: "truncate" },
                { id: "descricao", titulo: "Descrição", largura: 260, oculta: true, classe: "truncate" },
                { id: "tipo", titulo: "Tipo de OS", largura: 160, oculta: true, classe: "truncate" },
                { id: "endereco", titulo: "Endereço", largura: 260, oculta: true, classe: "truncate" },
                { id: "editar", titulo: pode("ordens", "editar") ? "Editar" : "Abrir", fixa: true, grudada: true, largura: 64, alinhar: "direita", classe: "py-0.5" },
              ]}
              linhas={atividades.map((a) => ({
                id: a.id,
                // A linha abre a OS (por cima da lista, como o lápis); Ctrl ou o meio do mouse abrem em outra aba
                href: hrefOs(a),
                titulos: { cliente: a.cliente, localizacao: a.localizacao ?? undefined, colaborador: a.colaborador ?? undefined, atividade: a.titulo, descricao: a.descricao ?? undefined, tipo: a.tipo ?? undefined, endereco: a.endereco ?? undefined },
                celulas: {
                  sel: <CheckboxSelecao id={a.id} rotulo={`a visita da OS ${a.identificador}`} />,
                  identificador: <span className={cn(PLANILHA.codigo, "text-acento")}>{a.identificador}</span>,
                  agendamento: <span className={cn(PLANILHA.data, !a.agendada && PLANILHA.apagado, "whitespace-nowrap")} data-agendamento>{textoAgendamento(a.agendada, a.semHorario, formatar, a.duracaoMin)}</span>,
                  cliente: <span className="block min-w-0"><span className={cn(PLANILHA.nome, "line-clamp-2 break-words")}>{a.cliente}</span>{a.obra && <EtapaDaObra obra={a.obra} />}</span>,
                  localizacao: (
                    <span className={cn(PLANILHA.apagado, "block")}>
                      <span className="line-clamp-2 break-words">{a.localizacao ?? "—"}</span>
                      {/* No dia aberto, o endereço junto do local, como nas Atividades do dia do Field: é a visita que alguém vai fazer */}
                      {dia && a.endereco && <span className="block text-[11px] leading-4 text-ink-muted line-clamp-2 break-words" title={a.endereco} data-endereco-dia>{a.endereco}</span>}
                    </span>
                  ),
                  atividade: <span className={PLANILHA.apagado}>{a.titulo}</span>,
                  descricao: <span className={PLANILHA.apagado}>{a.descricao ?? "—"}</span>,
                  tipo: <span className={PLANILHA.apagado}>{a.tipo ?? "—"}</span>,
                  situacao: <Situacao a={a} />,
                  confirmacao: selo(a) ?? <span className={PLANILHA.apagado}>—</span>,
                  colaborador: a.colaborador
                    ? <span className="inline-flex items-center gap-2 min-w-0"><AvatarStack tecnicos={[{ id: a.id, nome: a.colaborador, avatar: a.colaboradorAvatar }]} size={22} className="shrink-0" /><span className="line-clamp-2 break-words">{a.colaborador}</span></span>
                    : <span className={PLANILHA.apagado}>—</span>,
                  endereco: <span className={PLANILHA.apagado}>{a.endereco ?? "—"}</span>,
                  editar: editar(a),
                },
              }))}
            />
            </>
          )}
        </div>
        <div className="px-4 sm:px-5 py-3 border-t border-surface-border">
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} rotulo={total === 1 ? "atividade" : "atividades"} onNavegar={setParams} estilo="field" padrao={TAMANHO_OPERACIONAL} />
        </div>
      </div>
    </div>
    </SelecaoLinhasProvider>
  );
}
