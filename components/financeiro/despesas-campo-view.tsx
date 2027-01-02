"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useFiltroUrl, useListagemUrl } from "@/components/listagem/use-listagem-url";
import Link from "next/link";
import { AlertTriangle, Check, Clock3, FastForward, FileSpreadsheet, Image as ImageIcon, Info, Loader2, MapPin, Pencil, ScrollText, Tags, Trash2, Undo2, X } from "lucide-react";
import { cn, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { AbasDaTela, type AbaDaTela } from "@/components/layout/abas-da-tela";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { BarraFiltros, FiltroBusca, FiltroTextoUrl, inputFiltro, textoEtiqueta, type FiltroDef } from "@/components/listagem/barra-filtros";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { FaixaResumo } from "@/components/listagem/faixa-resumo";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { lerPeriodo, periodoTela } from "@/lib/periodo";
import { lerPaginacao, paramsDe } from "@/lib/listagem";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { InputData } from "@/components/ui/input-data";
import { Lightbox } from "@/components/ui/lightbox";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { atualizarSino } from "@/lib/ui/sino";
import { chaveHojeBR } from "@/lib/fuso";
import {
  CATEGORIAS_DESPESA, PAGAMENTO_ESCRITORIO, lerValor,
  type CategoriaDespesa, type MapaCategorias, type StatusDespesa,
} from "@/lib/tecnico/despesas";
import { semSinalDeAtencao } from "@/lib/reembolso/sinais";
import { ROTULO_QUANDO, type QuandoTipo } from "@/lib/reembolso/config";
import { lerLitros, litrosParaCampo, pedeLitros, pedeVeiculo, textoLitros } from "@/lib/execucao/veiculo-despesa";
import { CamposVeiculoDespesa, litrosErrados, useVeiculosDaDespesa } from "@/components/veiculos/campos-veiculo-despesa";
import { gruposDoSeletor, previaDespesaEmpresa, type ContaDaEmpresa } from "@/lib/financeiro/despesa-campo-conta";
import type { DespesaEscritorio, DespesaExcluida, SituacoesDespesas } from "@/lib/execucao/despesas";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";

type Filtro = StatusDespesa | "TODAS" | "EXCLUIDAS";
/** FIN-90: as situações viram os cards de cima (o padrão das listas do Financeiro), com a quantidade e o valor */
const CARDS: { id: Exclude<Filtro, "EXCLUIDAS">; nome: string; cor: string }[] = [
  { id: "PENDENTE", nome: "A aprovar", cor: "text-atencao-texto" },
  { id: "APROVADA", nome: "Aprovadas", cor: "text-ok-texto" },
  { id: "RECUSADA", nome: "Recusadas", cor: "text-atrasado-texto" },
  { id: "TODAS", nome: "Todas", cor: "text-acento" },
];
// D7: o colaborador exclui pelo app enquanto não houve decisão; aqui fica o que ela era (filtro rápido ao lado de "Mais filtros")
const FILTROS: Filtro[] = [...CARDS.map((c) => c.id), "EXCLUIDAS"];
/** Os parâmetros que a lista manda para a rota (o resto da URL é da tela) */
const PARAMS_CONSULTA = ["colaborador", "os", "categoria", "sinal", "reembolso", "mes", "periodo", "de", "ate", "ref", "pagina", "por"];
const TOM: Record<StatusDespesa, TomStatus> = { PENDENTE: "atencao", APROVADA: "ok", RECUSADA: "atrasado" };
const ROTULO: Record<StatusDespesa, string> = { PENDENTE: "A aprovar", APROVADA: "Aprovada", RECUSADA: "Recusada" };
const ROTULO_REEMBOLSO: Record<string, string> = { "a-pagar": "A pagar", pago: "Pago" };
const TIPO_REEMBOLSO: Record<string, string> = { AGRUPADO: "com as outras do colaborador", ANTECIPADO: "antecipado", AVULSO: "conta própria" };
const dataBR = (dia: string) => dia.split("-").reverse().join("/");
interface Categorias { mapa: MapaCategorias; ativas: { id: string; nome: string }[]; efetivas: Record<CategoriaDespesa, string | null> }
const comSinal = (d: DespesaEscritorio) => !semSinalDeAtencao(d.contexto?.sinais ?? []);
/** O reembolso ainda pode ser antecipado: aprovado do bolso, com a conta nova ainda não paga */
const podeAntecipar = (d: DespesaEscritorio) => d.status === "APROVADA" && d.pagamento === "PROPRIO" && !!d.reembolso && d.reembolso.status === "PENDENTE";

/**
 * Financeiro › Despesas de campo: o que o técnico lançou pelo app, com a foto do cupom e o CONTEXTO para decidir sem
 * abrir outras telas (OS, cliente, a atividade naquele dia, onde o colaborador estava, os sinais de atenção). Aprovar a
 * do bolso põe o reembolso na conta a pagar do colaborador (a do grupo, no dia da regra da empresa); a paga pela empresa
 * vira conta a pagar JÁ PAGA na conta ou no cartão que pagou (decisão de 12/12), ligada à despesa. Recusar pede o
 * motivo. Aprovar/recusar em massa só as sem sinal (a paga pela empresa, só com a conta sugerida).
 */
export function DespesasCampoView({ podeDecidir, podeGerir = podeDecidir, verFinanceiro = true, podeAnteciparReembolso = false, abas = [] }: {
  /** Aprovar e recusar */
  podeDecidir: boolean;
  /** Corrigir, reabrir, desaprovar, excluir, categorias e política (Financeiro › Fluxo de caixa) */
  podeGerir?: boolean;
  /** Vê o financeiro: a planilha, as categorias e os links para a conta a pagar */
  verFinanceiro?: boolean;
  podeAnteciparReembolso?: boolean; abas?: AbaDaTela[];
}) {
  // A situação e os filtros vão para a URL e são lembrados ao voltar (o mesmo das outras listas); padrão: a aprovar
  const { navegar } = useListagemUrl({ chave: "despesas-campo", qAtual: "" });
  const sp = useSearchParams();
  const [situacao, setSituacao] = useFiltroUrl("situacao", navegar, { vazio: "PENDENTE" });
  const filtro: Filtro = FILTROS.includes(situacao as Filtro) ? (situacao as Filtro) : "PENDENTE";
  const setFiltro = (f: Filtro) => setSituacao(f);
  // FIN-90: o período é o da barra de período (dia da despesa; padrão: todo o período, para nada a aprovar ficar escondido)
  const periodo = useMemo(() => periodoTela(lerPeriodo(paramsDe(sp), new Date(), { permitirTodos: true, padrao: "todos" })), [sp]);
  const { pagina, porPagina } = lerPaginacao(paramsDe(sp));
  const colaborador = sp.get("colaborador") ?? "";
  const reembolso = sp.get("reembolso") ?? "";
  const categoria = sp.get("categoria") ?? "";
  const sinal = sp.get("sinal") ?? "";
  const [lista, setLista] = useState<DespesaEscritorio[] | null>(null);
  const [total, setTotal] = useState(0);
  const [situacoes, setSituacoes] = useState<SituacoesDespesas | null>(null);
  const [qtdExcluidas, setQtdExcluidas] = useState(0);
  const [excluidas, setExcluidas] = useState<DespesaExcluida[]>([]);
  const [cats, setCats] = useState<Categorias | null>(null);
  const [colaboradores, setColaboradores] = useState<{ id: string; nome: string }[]>([]);
  const [cupom, setCupom] = useState<DespesaEscritorio | null>(null);
  const [aberta, setAberta] = useState<DespesaEscritorio | null>(null);
  const [aprovando, setAprovando] = useState<DespesaEscritorio | null>(null);
  const [recusando, setRecusando] = useState<DespesaEscritorio | null>(null);
  const [corrigindo, setCorrigindo] = useState<DespesaEscritorio | null>(null);
  const [antecipando, setAntecipando] = useState<DespesaEscritorio | null>(null);
  const [desaprovando, setDesaprovando] = useState<DespesaEscritorio | null>(null);
  const [excluindo, setExcluindo] = useState<DespesaEscritorio | null>(null);
  const [mapaAberto, setMapaAberto] = useState(false);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [recusaEmMassa, setRecusaEmMassa] = useState(false);
  const [emMassa, setEmMassa] = useState(false);

  const consulta = useMemo(() => {
    const q = new URLSearchParams({ status: filtro });
    for (const k of PARAMS_CONSULTA) { const v = sp.get(k); if (v) q.set(k, v); }
    return q.toString();
  }, [filtro, sp]);

  // Erro de leitura: mensagem e "Tentar de novo" (antes virava lista vazia, "Nenhuma despesa esperando aprovação")
  const [erroLista, setErroLista] = useState<string | null>(null);
  const carregar = useCallback(async () => {
    setLista(null); setMarcadas(new Set()); setErroLista(null);
    try {
      const r = await fetch(`/api/despesas-campo?${consulta}`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) { setErroLista((j && typeof j.erro === "string" && j.erro) || "Não foi possível carregar as despesas. Tente de novo."); return; }
      setExcluidas(j.excluidas ?? []);
      if (j.situacoes) setSituacoes(j.situacoes);
      if (typeof j.qtdExcluidas === "number") setQtdExcluidas(j.qtdExcluidas);
      setTotal(j.total ?? (j.despesas ?? []).length);
      setLista(j.despesas ?? []);
    } catch { setErroLista("Sem conexão. Tente de novo."); }
  }, [consulta]);
  const carregarCats = useCallback(async () => {
    // Sem categorias a tela segue (a aprovação usa a regra da empresa); a queda de rede não vira erro solto
    try {
      const r = await fetch("/api/despesas-campo/categorias", { cache: "no-store" });
      if (r.ok) setCats(await r.json());
    } catch { /* segue sem a lista de categorias */ }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { if (verFinanceiro) void carregarCats(); }, [carregarCats, verFinanceiro]);
  useEffect(() => {
    fetch("/api/tecnicos").then((r) => (r.ok ? r.json() : [])).then((d) => setColaboradores(Array.isArray(d) ? d.map((t: { id: string; nome: string }) => ({ id: t.id, nome: t.nome })) : [])).catch(() => {});
  }, []);
  const decidiu = () => { setAberta(null); void carregar(); atualizarSino(); };

  // CE-20: a recusada por engano volta para "A aprovar"
  async function reabrir(d: DespesaEscritorio) {
    if (!(await confirmar({ titulo: "Reabrir a despesa?", mensagem: `${d.colaborador} · ${d.categoriaNome} · ${formatarMoeda(d.valor)}. Volta para "A aprovar".`, confirmarTexto: "Reabrir" }))) return;
    const erro = await enviar(`/api/despesas-campo/${d.id}/reabrir`, {});
    if (erro) { toast(erro, "erro"); return; }
    toast("Despesa reaberta."); decidiu();
  }

  const elegiveis = (lista ?? []).filter((d) => d.status === "PENDENTE" && !comSinal(d) && !d.propria);
  const marcar = (id: string, v: boolean) => setMarcadas((m) => { const n = new Set(m); if (v) n.add(id); else n.delete(id); return n; });

  async function decidirEmMassa(acao: "aprovar" | "recusar", motivo?: string) {
    setEmMassa(true);
    try {
      const r = await fetch("/api/despesas-campo/lote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...marcadas], acao, ...(motivo && { motivo }) }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) { toast(j?.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
      const feitas = j.feitas.length, puladas = j.puladas.length;
      toast(`${feitas} ${acao === "aprovar" ? (feitas === 1 ? "aprovada" : "aprovadas") : (feitas === 1 ? "recusada" : "recusadas")}${puladas ? ` · ${puladas} ficaram de fora (${j.puladas[0].motivo})` : ""}.`, puladas ? "info" : undefined);
      setRecusaEmMassa(false);
      decidiu();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setEmMassa(false); }
  }

  const filtrosAtivos = !!(colaborador || sp.get("os") || categoria || sinal || reembolso || periodo.tipo !== "todos");
  // FIN-90: a barra das outras listas (período, número da OS, Mais filtros) e as situações como cards
  const filtrosMenu: FiltroDef[] = [
    { id: "colaborador", label: "Colaborador", params: ["colaborador"], etiqueta: () => textoEtiqueta("Colaborador", colaboradores.find((c) => c.id === colaborador)?.nome), render: () => (
      <FiltroBusca valor={colaborador} onChange={(v) => navegar({ colaborador: v || null })} rotulo="Colaborador" vazio="Todos" param="colaborador"
        opcoes={colaboradores.map((c) => ({ value: c.id, label: c.nome }))} />
    ) },
    { id: "categoria", label: "Categoria", params: ["categoria"], etiqueta: () => textoEtiqueta("Categoria", CATEGORIAS_DESPESA.find((c) => c.id === categoria)?.nome), render: () => (
      <select value={categoria} onChange={(e) => navegar({ categoria: e.target.value || null })} aria-label="Categoria" className={inputFiltro(categoria)} data-filtro="categoria">
        <option value="">Todas</option>
        {CATEGORIAS_DESPESA.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </select>
    ) },
    // FIN-93: "Todas / Com alerta / Sem alerta"
    { id: "sinal", label: "Alerta", params: ["sinal"], etiqueta: () => textoEtiqueta("Alerta", sinal === "com" ? "Com alerta" : sinal === "sem" ? "Sem alerta" : null), render: () => (
      <select value={sinal} onChange={(e) => navegar({ sinal: e.target.value || null })} aria-label="Alerta" className={inputFiltro(sinal)} data-filtro="sinal">
        <option value="">Todas</option>
        <option value="com">Com alerta</option>
        <option value="sem">Sem alerta</option>
      </select>
    ) },
    // Os dois lados dos Reembolsos do Field: "A pagar" e "Histórico de pagamentos". Só a aprovada tem reembolso
    { id: "reembolso", label: "Reembolso", params: ["reembolso"], etiqueta: () => textoEtiqueta("Reembolso", ROTULO_REEMBOLSO[reembolso]), render: () => (
      <select value={reembolso} onChange={(e) => navegar({ reembolso: e.target.value || null, ...(e.target.value && { situacao: "APROVADA" }) })} aria-label="Reembolso" className={inputFiltro(reembolso)} data-filtro="reembolso">
        <option value="">Todos</option>
        {Object.entries(ROTULO_REEMBOLSO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    ) },
  ];
  // A situação responde na hora (estado + URL, useFiltroUrl), também pelo filtro rápido e pelo "Limpar filtros" da barra
  // (só a situação: pelo estado; junto com outros parâmetros, uma navegação só, e o estado segue a URL)
  const navegarBarra = (m: Record<string, string | null>) => {
    const { situacao: s, pagina: _pagina, ...resto } = m;
    if (s !== undefined && !Object.keys(resto).length) setFiltro((s ?? "PENDENTE") as Filtro);
    else navegar(m);
  };
  const rapidoExcluidas = { param: "situacao", valor: "EXCLUIDAS", rotulo: "Excluídas", quantidade: qtdExcluidas, dica: "As que o colaborador excluiu pelo app antes da decisão e as que o escritório excluiu, nos últimos 90 dias." };
  return (
    <div data-tela="despesas-campo" className="space-y-3">
      <PageHeader title="Despesas de campo" backHref={verFinanceiro ? "/financeiro" : "/pendencias"} acaoCurta
        dica="Aprovada, a despesa paga pelo colaborador vira reembolso na conta a pagar dele; a paga pela empresa vira conta a pagar já paga. Despesa com alerta fica fora da aprovação em massa."
        // FIN-91 e FIN-93: os dois atalhos num ⋮ (no celular alargavam a página), cada um com o seu ícone
        // VF-20: o Exportar leva o recorte da tela inteiro (não só a página); quem só visualiza também exporta
        actions={verFinanceiro && (
          <MenuAcoes rotulo="Mais opções" dadosGatilho={{ "data-menu-despesas": "" }}>
            {() => (
              <>
                {filtro !== "EXCLUIDAS" && <ItemMenu id="exportar" icone={FileSpreadsheet} href={`/api/despesas-campo/exportar?${consulta}`} download>Exportar planilha</ItemMenu>}
                {podeGerir && <ItemMenu id="politica" icone={ScrollText} href="/configuracoes?aba=financeiras&secao=despesas-reembolso">Política e reembolso</ItemMenu>}
                {podeGerir && <ItemMenu id="categorias" icone={Tags} onClick={() => setMapaAberto(true)}>Categorias</ItemMenu>}
              </>
            )}
          </MenuAcoes>
        )} />
      {/* Junção de 16/12: Despesas de campo é aba de Contas a pagar */}
      <AbasDaTela abas={abas} />

      <PainelDaLista>
      {filtro === "EXCLUIDAS" ? (
        <BarraFiltros compacto enxuta busca={null} navegar={navegarBarra} rapidos={[rapidoExcluidas]} />
      ) : (
        <BarraFiltros compacto enxuta navegar={navegarBarra} filtros={filtrosMenu} paramBusca="os" rapidos={[rapidoExcluidas]}
          periodo={<BarraPeriodo periodo={periodo} navegar={navegar} permitirTodos rotulo="Data da despesa" />}
          busca={<FiltroTextoUrl param="os" navegar={navegar} placeholder="Pesquisar" rotulo="Pesquisar OS, colaborador ou descrição no período selecionado" />} />
      )}

      {situacoes && (
        <FaixaResumo quantidadeNoRotulo unidade={["despesa", "despesas"]} ativo={filtro} onEscolher={(id) => setFiltro(filtro === id && id !== "TODAS" ? "TODAS" : id as Filtro)}
          itens={CARDS.map((c) => ({
            id: c.id, rotulo: c.nome, cor: c.cor, q: situacoes[c.id].q, v: situacoes[c.id].v,
            dica: c.id === "PENDENTE" && situacoes.aReembolsar > 0 ? `${formatarMoeda(situacoes.aReembolsar)} de reembolso.` : undefined,
          }))} />
      )}

      {podeDecidir && filtro === "PENDENTE" && elegiveis.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2" data-barra-massa>
          <label className="flex items-center gap-2 text-sm min-h-[44px]">
            <input type="checkbox" checked={marcadas.size > 0 && marcadas.size === elegiveis.length} aria-label="Marcar todas as sem alerta"
              onChange={(e) => setMarcadas(e.target.checked ? new Set(elegiveis.map((d) => d.id)) : new Set())} data-marcar-todas />
            {marcadas.size ? `${marcadas.size} ${marcadas.size === 1 ? "marcada" : "marcadas"}` : `Marcar ${elegiveis.length === 1 ? "a despesa" : `as ${elegiveis.length}`} sem alerta${total > (lista?.length ?? 0) ? " desta página" : ""}`}
          </label>
          {marcadas.size > 0 && (
            <div className="ml-auto flex gap-2">
              <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setRecusaEmMassa(true)} disabled={emMassa} data-recusar-massa><X className="w-4 h-4" /> Recusar</Button>
              <Button size="sm" className="min-h-[44px]" onClick={() => void decidirEmMassa("aprovar")} loading={emMassa} data-aprovar-massa><Check className="w-4 h-4" /> Aprovar</Button>
            </div>
          )}
        </div>
      )}

      {erroLista && (
        <div><ErroAoCarregar oque="as despesas" motivo={erroLista} onTentar={() => void carregar()} data-despesas-erro /></div>
      )}
      {lista === null && !erroLista && <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-ink-subtle" /></div>}
      {lista && filtro === "EXCLUIDAS" && (excluidas.length ? (
        <ul className="divide-y divide-surface-border" data-excluidas>
          {excluidas.map((x, i) => (
            <li key={`${x.id}-${i}`} className="px-4 py-3 space-y-1" data-despesa-excluida={x.id}>
              <p className="font-semibold text-ink">{x.colaborador}</p>
              <p className="text-sm text-ink-muted">{x.detalhes}</p>
              <p className="text-xs text-ink-subtle" data-excluida-por>{x.porEscritorio
                ? `Excluída pelo escritório${x.quem ? ` (${x.quem})` : ""} em ${formatarDataHora(x.em)}`
                : `Excluída pelo colaborador no app em ${formatarDataHora(x.em)}`}</p>
            </li>
          ))}
        </ul>
      ) : <PrimeiraVez frase="Nenhuma despesa excluída nos últimos 90 dias." data-vazio />)}
      {lista && !lista.length && filtro !== "EXCLUIDAS" && (
        filtrosAtivos
          ? <SemResultado frase={filtro === "APROVADA" && reembolso === "a-pagar" ? "Nenhum reembolso a pagar." : filtro === "APROVADA" && reembolso === "pago" ? "Nenhum reembolso pago." : "Nenhuma despesa com estes filtros."} onLimpar={() => navegar(Object.fromEntries(["periodo", "ref", "de", "ate", "os", "colaborador", "categoria", "sinal", "reembolso"].map((k) => [k, null])))} data-vazio />
          : <PrimeiraVez frase={filtro === "PENDENTE" ? "Nenhuma despesa esperando aprovação." : "Nenhuma despesa."} data-vazio />
      )}
      {lista && lista.length > 0 && (
        <ul className="divide-y divide-surface-border">
          {lista.map((d) => {
            const c = d.contexto;
            const elegivel = podeDecidir && d.status === "PENDENTE" && !comSinal(d) && !d.propria;
            return (
              <li key={d.id} className={cn("px-4 py-3 flex flex-wrap sm:flex-nowrap items-start gap-3", comSinal(d) && d.status === "PENDENTE" && "bg-atencao-claro/40")}
                data-despesa-campo={d.id} data-status={d.status} data-com-sinal={comSinal(d) ? "sim" : "nao"}>
                {podeDecidir && d.status === "PENDENTE" && !d.propria && (
                  <label className="-m-2.5 flex min-h-[44px] min-w-[44px] shrink-0 self-start items-start justify-center pt-2.5" data-alvo-marcar>
                    <input type="checkbox" className="w-5 h-5" disabled={!elegivel} checked={marcadas.has(d.id)} onChange={(e) => marcar(d.id, e.target.checked)}
                      aria-label={elegivel ? `Marcar a despesa de ${d.colaborador}` : "Com alerta: decida esta sozinha"} title={elegivel ? undefined : "Com alerta: decida esta sozinha"} data-marcar={d.id} />
                  </label>
                )}
                <div className="flex-1 min-w-0 space-y-1" data-dados-despesa>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{d.colaborador}</span>
                    {c && <span className="text-xs text-ink-muted">{c.colaborador.equipe}</span>}
                    <span className="text-ink-muted">·</span>
                    <span className="text-ink">{d.categoriaNome}</span>
                    <StatusPill tom={TOM[d.status]} tamanho="sm">{ROTULO[d.status]}</StatusPill>
                    {(d.correcoes ?? []).length > 0 && <StatusPill tom="atencao" tamanho="sm" data-corrigida>Corrigida pelo colaborador</StatusPill>}
                    {(d.correcoesEscritorio ?? []).length > 0 && <StatusPill tom="acento" tamanho="sm" data-corrigida-escritorio>Corrigida pelo escritório</StatusPill>}
                  </div>
                  <p className="text-sm text-ink-muted">
                    {dataBR(d.data)} · {PAGAMENTO_ESCRITORIO[d.pagamento]}
                    {d.os && <> · <LinkSePode href={`/ordens/${d.os.id}`} className="text-acento hover:underline" data-os-despesa>{d.os.numero}</LinkSePode></>}
                    {c?.os && <> · {c.os.cliente}{c.os.cidade ? ` (${c.os.cidade})` : ""}</>}
                    {d.descricao && <> · {d.descricao}</>}
                  </p>
                  {c && (
                    <p className="text-xs text-ink-muted flex items-center gap-1" data-momento><Clock3 className="w-3.5 h-3.5" aria-hidden /> {c.momento}{c.distancia ? ` · ${c.distancia}` : ""}</p>
                  )}
                  {!!c?.sinais.length && (
                    <ul className="flex flex-wrap gap-1.5" data-sinais>
                      {c.sinais.map((x) => (
                        <li key={x.id} title={x.detalhe} data-sinal={x.id}
                          className="inline-flex items-center gap-1 rounded-full bg-atencao-claro px-2 py-0.5 text-xs font-medium text-atencao-texto">
                          <AlertTriangle className="w-3 h-3" aria-hidden /> {x.texto}
                        </li>
                      ))}
                    </ul>
                  )}
                  {d.pagamento === "PROPRIO" && c?.semDadosPagamento && (
                    <p className="text-xs text-atrasado-texto" data-sem-dados-pagamento>Sem dados de pagamento: a conta fica incompleta.</p>
                  )}
                  {podeDecidir && d.propria && d.status === "PENDENTE" && <p className="text-xs text-ink-muted" data-despesa-propria>Despesa própria: a aprovação é de outra pessoa.</p>}
                  {d.status === "RECUSADA" && d.motivoRecusa && <p className="text-sm text-atrasado-texto" data-motivo>Motivo: {d.motivoRecusa}</p>}
                  {d.status !== "PENDENTE" && d.decididoEm && (
                    <p className="text-xs text-ink-subtle">{d.status === "APROVADA" ? "Aprovada" : "Recusada"}{d.decididoPor ? ` por ${d.decididoPor}` : ""} em {formatarDataHora(d.decididoEm)}</p>
                  )}
                  {d.reembolso && (
                    <LinkConta id={d.reembolso.id} abre={verFinanceiro}>
                      Reembolso: {d.reembolso.numero}{d.reembolso.dia ? ` · ${d.reembolso.status === "PAGO_TOTAL" ? "pago" : `vence ${dataBR(d.reembolso.dia)}`}` : ""}{d.reembolso.tipo ? ` (${TIPO_REEMBOLSO[d.reembolso.tipo] ?? ""})` : ""}
                    </LinkConta>
                  )}
                  {!d.reembolso && d.contaPagar && (
                    <LinkConta id={d.contaPagar.id} abre={verFinanceiro}>
                      {d.pagamento === "EMPRESA"
                        ? <>Conta a pagar: {d.contaPagar.numero} · {d.contaPagar.status === "PAGO_TOTAL" ? "paga" : d.contaPagar.status === "CANCELADO" ? "cancelada" : "em aberto"}{d.contaQuePagou ? ` em ${d.contaQuePagou}` : ""}</>
                        : <>Reembolso: {d.contaPagar.numero}</>}
                    </LinkConta>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:justify-end">
                  <span className="text-lg font-bold text-ink tabular-nums mr-auto sm:mr-2" data-valor>{formatarMoeda(d.valor)}</span>
                  <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setAberta(d)} aria-label="Ver detalhes" data-ver-detalhes>
                    <Info className="w-4 h-4" /> Detalhes
                  </Button>
                  <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setCupom(d)} aria-label="Ver cupom" data-ver-cupom disabled={c ? !c.temFoto : false}>
                    <ImageIcon className="w-4 h-4" /> Cupom
                  </Button>
                  {podeDecidir && d.status === "PENDENTE" && (
                    <>
                      <Button variant="secondary" size="sm" className="min-h-[44px] max-sm:flex-1" onClick={() => setRecusando(d)} data-recusar><X className="w-4 h-4" /> Recusar</Button>
                      {!d.propria && <Button size="sm" className="min-h-[44px] max-sm:flex-1" onClick={() => setAprovando(d)} data-aprovar><Check className="w-4 h-4" /> Aprovar</Button>}
                    </>
                  )}
                  {podeGerir && d.status === "RECUSADA" && (
                    <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => void reabrir(d)} data-reabrir-despesa><Undo2 className="w-4 h-4" /> Reabrir</Button>
                  )}
                  {podeAnteciparReembolso && podeAntecipar(d) && d.reembolso?.tipo !== "ANTECIPADO" && (
                    <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setAntecipando(d)} data-antecipar><FastForward className="w-4 h-4" /> Antecipar</Button>
                  )}
                  {podeGerir && d.status === "APROVADA" && (
                    <Button variant="secondary" size="sm" className="min-h-[44px]" onClick={() => setDesaprovando(d)} data-desaprovar><Undo2 className="w-4 h-4" /> Desaprovar</Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {/* FIN-92: paginada no servidor (antes parava em 500, sem aviso) */}
      {lista && filtro !== "EXCLUIDAS" && <div className="px-4 py-3 empty:hidden"><Paginacao total={total} pagina={pagina} porPagina={porPagina} onNavegar={navegar} rotulo={total === 1 ? "despesa" : "despesas"} /></div>}
      </PainelDaLista>

      {aberta && (
        <DetalhesDespesa d={aberta} onFechar={() => setAberta(null)} onCupom={() => setCupom(aberta)} podeDecidir={podeDecidir} podeGerir={podeGerir} verFinanceiro={verFinanceiro}
          podeAntecipar={podeAnteciparReembolso && podeAntecipar(aberta) && aberta.reembolso?.tipo !== "ANTECIPADO"}
          onAprovar={() => setAprovando(aberta)} onRecusar={() => setRecusando(aberta)} onAntecipar={() => setAntecipando(aberta)}
          onDesaprovar={() => setDesaprovando(aberta)} onReabrir={() => void reabrir(aberta)} onExcluir={() => setExcluindo(aberta)} onCorrigir={() => setCorrigindo(aberta)} />
      )}
      {cupom && (
        <Lightbox indice={0} onIndice={() => {}} onFechar={() => setCupom(null)}
          itens={[{
            src: `/api/despesas-campo/${cupom.id}/foto`, baixar: `/api/despesas-campo/${cupom.id}/foto`, nomeArquivo: `cupom-${cupom.data}.jpg`,
            titulo: `${cupom.categoriaNome} · ${formatarMoeda(cupom.valor)}`, detalhes: [cupom.colaborador, dataBR(cupom.data), cupom.os?.numero],
          }]} />
      )}
      {aprovando && <ModalAprovar d={aprovando} cats={cats} verFinanceiro={verFinanceiro} podeAntecipar={podeAnteciparReembolso} onFechar={() => setAprovando(null)} onFeito={() => { setAprovando(null); decidiu(); }} />}
      {corrigindo && <ModalCorrigir d={corrigindo} onFechar={() => setCorrigindo(null)} onFeito={() => { setCorrigindo(null); decidiu(); }} />}
      {recusando && <ModalRecusar d={recusando} onFechar={() => setRecusando(null)} onFeito={() => { setRecusando(null); decidiu(); }} />}
      {antecipando && <ModalAntecipar d={antecipando} onFechar={() => setAntecipando(null)} onFeito={() => { setAntecipando(null); decidiu(); }} />}
      {desaprovando && <ModalDesfazer acao="desaprovar" d={desaprovando} onFechar={() => setDesaprovando(null)} onFeito={() => { setDesaprovando(null); setAberta(null); decidiu(); }} />}
      {excluindo && <ModalDesfazer acao="excluir" d={excluindo} onFechar={() => setExcluindo(null)} onFeito={() => { setExcluindo(null); setAberta(null); decidiu(); }} />}
      {recusaEmMassa && <ModalRecusarMassa total={marcadas.size} salvando={emMassa} onFechar={() => setRecusaEmMassa(false)} onRecusar={(m) => void decidirEmMassa("recusar", m)} />}
      {mapaAberto && cats && <ModalCategorias cats={cats} onFechar={() => setMapaAberto(false)} onSalvo={() => { setMapaAberto(false); void carregarCats(); }} />}
    </div>
  );
}

/** A gaveta da despesa: tudo para decidir sem abrir outras telas — a foto grande, a OS, a atividade naquele dia, onde
 *  o colaborador estava, os sinais, as correções (D7), a antecipação e para onde vai o reembolso. */
/** O número da conta a pagar: link para quem vê o financeiro, texto para quem só aprova a despesa */
function LinkConta({ id, abre, naLinha = false, children }: { id: string; abre: boolean; naLinha?: boolean; children: React.ReactNode }) {
  const cls = naLinha ? "" : "inline-block text-sm";
  const dados = naLinha ? {} : { "data-conta-reembolso": "" };
  return abre
    ? <Link href={`/financeiro/contas-pagar/${id}`} className={`${cls} text-acento hover:underline`.trim()} {...dados}>{children}</Link>
    : <span className={cls || undefined} {...dados}>{children}</span>;
}

function DetalhesDespesa({ d, onFechar, onCupom, podeDecidir, podeGerir, verFinanceiro, podeAntecipar, onAprovar, onRecusar, onAntecipar, onDesaprovar, onReabrir, onExcluir, onCorrigir }: {
  d: DespesaEscritorio; onFechar: () => void; onCupom: () => void; podeDecidir: boolean; podeGerir: boolean; verFinanceiro: boolean; podeAntecipar: boolean;
  onAprovar: () => void; onRecusar: () => void; onAntecipar: () => void; onDesaprovar: () => void; onReabrir: () => void; onExcluir: () => void; onCorrigir: () => void;
}) {
  const podeDesaprovar = podeGerir && d.status === "APROVADA";
  const c = d.contexto;
  const linha = (rotulo: string, valor: React.ReactNode, attr?: string) => (
    <div className="flex gap-3 py-1.5" data-linha={attr}><dt className="w-36 shrink-0 text-sm text-ink-muted">{rotulo}</dt><dd className="text-sm text-ink min-w-0">{valor}</dd></div>
  );
  return (
    <Drawer aberto onFechar={onFechar} titulo={`${d.colaborador} · ${d.categoriaNome} · ${formatarMoeda(d.valor)}`}
      rodape={podeGerir || podeAntecipar || (podeDecidir && d.status === "PENDENTE") ? (
        <div className="flex w-full flex-wrap justify-end gap-2">
          {/* O escritório exclui (qualquer situação, com motivo); aprovada, a conta gerada é desfeita */}
          {podeGerir && <Button variant="secondary" className="mr-auto" onClick={onExcluir} data-gaveta-excluir><Trash2 className="w-4 h-4" /> Excluir</Button>}
          {podeGerir && d.podeCorrigir && <Button variant="secondary" onClick={onCorrigir} data-gaveta-corrigir><Pencil className="w-4 h-4" /> Corrigir</Button>}
          {podeDecidir && d.status === "PENDENTE" && (
            <>
              <Button variant="secondary" onClick={onRecusar} data-gaveta-recusar><X className="w-4 h-4" /> Recusar</Button>
              {!d.propria && <Button onClick={onAprovar} data-gaveta-aprovar><Check className="w-4 h-4" /> Aprovar</Button>}
            </>
          )}
          {podeGerir && d.status === "RECUSADA" && <Button variant="secondary" onClick={onReabrir} data-gaveta-reabrir><Undo2 className="w-4 h-4" /> Reabrir</Button>}
          {podeDesaprovar && <Button variant="secondary" onClick={onDesaprovar} data-gaveta-desaprovar><Undo2 className="w-4 h-4" /> Desaprovar</Button>}
          {podeAntecipar && <Button variant="secondary" onClick={onAntecipar} data-gaveta-antecipar><FastForward className="w-4 h-4" /> Antecipar este reembolso</Button>}
        </div>
      ) : undefined}>
      <div className="space-y-4" data-gaveta-despesa={d.id}>
        {c?.temFoto !== false ? (
          <button type="button" onClick={onCupom} className="block w-full rounded-lg border border-surface-border overflow-hidden bg-surface-alt" aria-label="Ampliar o cupom" data-cupom-grande>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/despesas-campo/${d.id}/foto`} alt={`Cupom: ${d.categoriaNome}, ${formatarMoeda(d.valor)}`} className="w-full max-h-[420px] object-contain" />
          </button>
        ) : <p className="rounded-lg bg-atencao-claro px-3 py-2 text-sm text-atencao-texto">Despesa sem a foto do cupom.</p>}

        {!!c?.sinais.length && (
          <section data-gaveta-sinais>
            <h3 className="text-sm font-semibold text-ink mb-1">Alertas</h3>
            <ul className="space-y-1">
              {c.sinais.map((x) => <li key={x.id} className="text-sm text-atencao-texto flex gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /><span><strong>{x.texto}.</strong> {x.detalhe}</span></li>)}
            </ul>
          </section>
        )}

        <dl className="divide-y divide-surface-border">
          {linha("Colaborador", <>{d.colaborador}{c ? ` · ${c.colaborador.equipe}` : ""}</>)}
          {linha("Despesa", <>{d.categoriaNome} · {formatarMoeda(d.valor)} · {dataBR(d.data)}</>)}
          {d.litros != null && linha("Litros", <>{textoLitros(d.litros)} · {formatarMoeda(d.valor / d.litros)} por litro</>, "litros")}
          {d.veiculo && linha("Veículo", <Link href={`/veiculos/${d.veiculo.id}/editar`} className="text-acento hover:underline">{d.veiculo.placa}</Link>, "veiculo")}
          {linha("Quem pagou", <>{PAGAMENTO_ESCRITORIO[d.pagamento]}{d.pagamento === "EMPRESA" && d.meio && MEIO_DO_APP[d.meio] ? ` · ${MEIO_DO_APP[d.meio]}` : ""}{d.pagamento === "EMPRESA" && d.contaQuePagou ? ` · ${d.contaQuePagou}` : ""}</>, "quem-pagou")}
          {d.descricao && linha("Descrição", d.descricao)}
          {linha("OS", c?.os ? <><LinkSePode href={`/ordens/${c.os.id}`} className="text-acento hover:underline">{c.os.numero}</LinkSePode> · {c.os.cliente}{c.os.unidade ? ` · ${c.os.unidade}` : ""}{c.os.cidade ? ` (${c.os.cidade})` : ""}{c.os.contrato ? ` · contrato ${c.os.contrato}` : ""}</> : "Sem OS", "os")}
          {c?.atividade && linha("Atividade", <>{c.atividade.titulo} · {c.atividade.status === "CONCLUIDA" ? "concluída" : c.atividade.status === "EM_ANDAMENTO" ? "em andamento" : c.atividade.status.toLowerCase()}
            {c.atividade.iniciadaEm ? ` · início ${formatarDataHora(c.atividade.iniciadaEm)}` : ""}{c.atividade.concluidaEm ? ` · fim ${formatarDataHora(c.atividade.concluidaEm)}` : ""}
            {c.atividade.pausas ? ` · ${c.atividade.pausas} ${c.atividade.pausas === 1 ? "pausa" : "pausas"}` : ""}</>, "atividade")}
          {c && linha("Onde estava", <><span className="flex items-center gap-1"><Clock3 className="w-3.5 h-3.5" aria-hidden /> Lançada em {formatarDataHora(c.lancadaEm)}: {c.momento}</span>
            {c.distancia && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" aria-hidden /> {c.distancia} (posição do app na hora)</span>}</>, "onde")}
          {d.pagamento === "PROPRIO" && c && linha("Reembolso para", <span className={c.semDadosPagamento ? "text-atrasado-texto" : undefined}>{c.destino}</span>, "destino")}
          {d.reembolso && linha("Conta a pagar", <LinkConta id={d.reembolso.id} abre={verFinanceiro} naLinha>{d.reembolso.numero}{d.reembolso.dia ? ` · vence ${dataBR(d.reembolso.dia)}` : ""}{d.reembolso.tipo ? ` · ${TIPO_REEMBOLSO[d.reembolso.tipo] ?? ""}` : ""}</LinkConta>)}
          {!d.reembolso && d.pagamento === "EMPRESA" && d.contaPagar && linha("Conta a pagar", <LinkConta id={d.contaPagar.id} abre={verFinanceiro} naLinha>{d.contaPagar.numero} · {d.contaPagar.status === "PAGO_TOTAL" ? "paga" : d.contaPagar.status === "CANCELADO" ? "cancelada" : "em aberto"}{d.contaQuePagou ? ` em ${d.contaQuePagou}` : ""}</LinkConta>, "conta-empresa")}
          {d.antecipacao && linha("Antecipado", <>{formatarDataHora(d.antecipacao.em)}{d.antecipacao.motivo ? `: ${d.antecipacao.motivo}` : ""}</>, "antecipacao")}
          {d.status !== "PENDENTE" && d.decididoEm && linha(d.status === "APROVADA" ? "Aprovada" : "Recusada", <>{d.decididoPor ? `${d.decididoPor} · ` : ""}{formatarDataHora(d.decididoEm)}{d.motivoRecusa ? ` · ${d.motivoRecusa}` : ""}</>)}
        </dl>

        {(d.correcoes ?? []).length > 0 && (
          <section data-correcoes>
            <h3 className="text-sm font-semibold text-ink mb-1">Corrigida pelo colaborador</h3>
            <ul className="text-sm text-ink-muted space-y-1">
              {d.correcoes.map((x) => <li key={x.em}>{formatarDataHora(x.em)}: {x.detalhes}</li>)}
            </ul>
          </section>
        )}
        {(d.correcoesEscritorio ?? []).length > 0 && (
          <section data-correcoes-escritorio>
            <h3 className="text-sm font-semibold text-ink mb-1">Corrigida pelo escritório</h3>
            <ul className="text-sm text-ink-muted space-y-1">
              {d.correcoesEscritorio.map((x) => <li key={x.em}>{formatarDataHora(x.em)}{x.quem ? `, ${x.quem}` : ""}: {x.detalhes}</li>)}
            </ul>
          </section>
        )}
      </div>
    </Drawer>
  );
}

/** Envia e devolve a mensagem de erro (null = deu certo). Sem conexão também vira mensagem: o botão não fica preso. */
export async function enviar(url: string, corpo: unknown, method = "POST"): Promise<string | null> {
  try {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    if (r.ok) return null;
    return (await r.json().catch(() => null))?.erro ?? "Não foi possível salvar. Tente de novo.";
  } catch { return "Sem conexão. Tente de novo."; }
}

interface Previa { quando: QuandoTipo; dia: string; agrupa: boolean; destino: string; semDadosPagamento: boolean; grupo: { id: string; numero: string; valor: number; despesas: number } | null }
/** Pela empresa: as contas e os cartões para escolher quem pagou, e os centros de custo da conta já paga */
interface PreviaEmpresa { dia: string; meio: string | null; contas: ContaDaEmpresa[]; sugerida: string | null; centros: { id: string; nome: string }[]; centroPadrao: string | null }
const MEIO_DO_APP: Record<string, string> = { CARTAO: "cartão da empresa", DINHEIRO: "dinheiro da empresa" };

function ModalAprovar({ d, cats, verFinanceiro, podeAntecipar, onFechar, onFeito }: { d: DespesaEscritorio; cats: Categorias | null; verFinanceiro: boolean; podeAntecipar: boolean; onFechar: () => void; onFeito: () => void }) {
  const doBolso = d.pagamento === "PROPRIO";
  const [categoriaId, setCategoriaId] = useState(cats?.efetivas[d.categoria] ?? "");
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [empresa, setEmpresa] = useState<PreviaEmpresa | null>(null);
  const [contaId, setContaId] = useState("");
  const [centroId, setCentroId] = useState("");
  const [antecipar, setAntecipar] = useState(false);
  const [dia, setDia] = useState(chaveHojeBR());
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  // Prévia que falha não fica em "Calculando…" para sempre: avisa e a aprovação segue a regra da empresa
  const [previaFalhou, setPreviaFalhou] = useState(false);
  useEffect(() => {
    setPreviaFalhou(false);
    fetch(`/api/despesas-campo/${d.id}/previa`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.empresa) { setEmpresa(j.empresa); setContaId(j.empresa.sugerida ?? ""); setCentroId(j.empresa.centroPadrao ?? ""); }
        else if (j?.dia) setPrevia(j);
        else setPreviaFalhou(true);
      })
      .catch(() => setPreviaFalhou(true));
  }, [d.id]);
  const contaPropria = antecipar || (previa ? !previa.agrupa : false);
  const contaEscolhida = empresa?.contas.find((c) => c.id === contaId) ?? null;
  async function aprovar() {
    if (antecipar && motivo.trim().length < 3) { toast("Diga o motivo da antecipação.", "erro"); return; }
    if (!doBolso && !contaId) { toast("Escolha a conta ou o cartão que pagou.", "erro"); return; }
    setSalvando(true);
    const corpo = doBolso
      ? { ...(contaPropria && categoriaId && { categoriaId }), ...(antecipar && { antecipar: { dia, motivo: motivo.trim() } }) }
      : { contaBancariaId: contaId, ...(categoriaId && { categoriaId }), centroCustoId: centroId || null };
    const erro = await enviar(`/api/despesas-campo/${d.id}/aprovar`, corpo);
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast(!doBolso ? `Aprovada. A conta a pagar foi criada como paga em ${contaEscolhida?.nome ?? "a conta escolhida"}.` : antecipar ? `Aprovada. Reembolso antecipado para ${dataBR(dia)}.` : previa ? `Aprovada. Reembolso em ${dataBR(previa.dia)}${previa.agrupa ? " (com as outras do colaborador)" : ""}.` : "Aprovada.");
    onFeito();
  }
  return (
    <Modal aberto titulo="Aprovar despesa" onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" data-modal-aprovar>
        <p className="text-sm text-ink">{d.colaborador} · {d.categoriaNome} · <span className="font-semibold">{formatarMoeda(d.valor)}</span></p>
        {!!d.contexto?.sinais.length && (
          <p className="text-sm rounded-lg bg-atencao-claro px-3 py-2 text-atencao-texto" data-aprovar-sinais>
            {d.contexto.sinais.map((x) => x.texto).join(" · ")}
          </p>
        )}
        {doBolso ? (
          <>
            <div className="rounded-lg border border-surface-border px-3 py-2 text-sm space-y-1" data-previa-reembolso>
              {previa && antecipar ? (
                <p className="text-ink">Reembolso antecipado{dia ? <> para <strong>{dataBR(dia)}</strong></> : null}.</p>
              ) : previa ? (
                <>
                  <p className="text-ink">{ROTULO_QUANDO[previa.quando]}: reembolso em <strong>{dataBR(previa.dia)}</strong>
                    {previa.agrupa && (previa.grupo
                      ? <>, na conta {previa.grupo.numero} ({previa.grupo.despesas} {previa.grupo.despesas === 1 ? "despesa" : "despesas"}, {formatarMoeda(previa.grupo.valor)})</>
                      : <>, numa conta nova do colaborador</>)}.</p>
                  <p className={previa.semDadosPagamento ? "text-atrasado-texto" : "text-ink-muted"} data-previa-destino>
                    {previa.semDadosPagamento ? "Sem dados de pagamento: a conta fica incompleta (cadastre o PIX ou a conta na ficha do colaborador)." : previa.destino}
                  </p>
                </>
              ) : previaFalhou
                ? <p className="text-atencao-texto" data-previa-falhou>Não foi possível calcular o dia do reembolso agora. A aprovação segue a regra de reembolso da empresa.</p>
                : <p className="text-ink-muted">Calculando o dia do reembolso…</p>}
            </div>
            {contaPropria && verFinanceiro && (
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-ink">Categoria financeira</span>
                <Select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} aria-label="Categoria financeira" data-categoria-financeira>
                  <option value="">{d.categoriaNome} (nova)</option>
                  {cats?.ativas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </Select>
              </label>
            )}
            {podeAntecipar && (
              <div className="space-y-2" data-antecipar-na-aprovacao>
                <label className="flex items-center gap-2 text-sm font-medium text-ink min-h-[44px]">
                  <input type="checkbox" checked={antecipar} onChange={(e) => setAntecipar(e.target.checked)} data-marcar-antecipar /> Antecipar este reembolso
                </label>
                {antecipar && (
                  <>
                    <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Pagar em</span>
                      <InputData value={dia} onChange={setDia} aria-label="Data do reembolso antecipado" />
                    </label>
                    <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Motivo</span>
                      <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={2} aria-label="Motivo da antecipação" data-motivo-antecipar />
                    </label>
                  </>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-3" data-aprovar-empresa>
            {empresa ? (
              <>
                {empresa.meio && MEIO_DO_APP[empresa.meio] && <p className="text-sm text-ink-muted" data-meio-do-app>O técnico marcou: pagou com {MEIO_DO_APP[empresa.meio]}.</p>}
                {empresa.contas.length ? (
                  <label className="block space-y-1">
                    <span className="text-sm font-semibold text-ink">Conta ou cartão que pagou<span className="text-atrasado ml-0.5" aria-hidden>*</span></span>
                    <Select value={contaId} onChange={(e) => setContaId(e.target.value)} aria-label="Conta ou cartão que pagou" data-conta-que-pagou>
                      <option value="">Escolha…</option>
                      {gruposDoSeletor(empresa.contas).map((g) => (
                        <optgroup key={g.rotulo} label={g.rotulo}>{g.contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>
                      ))}
                    </Select>
                  </label>
                ) : (
                  <p className="text-sm text-atrasado-texto" data-sem-contas>Nenhuma conta financeira ativa. {verFinanceiro ? <>Cadastre o caixa, a conta ou o cartão em <Link href="/financeiro/contas-financeiras" className="text-acento hover:underline">Contas financeiras</Link>.</> : "Peça ao financeiro para cadastrar a conta ou o cartão."}</p>
                )}
                {verFinanceiro && (
                  <label className="block space-y-1">
                    <span className="text-sm font-semibold text-ink">Categoria financeira</span>
                    <Select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} aria-label="Categoria financeira" data-categoria-financeira>
                      <option value="">{d.categoriaNome} (nova)</option>
                      {cats?.ativas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </Select>
                  </label>
                )}
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-ink">Centro de custo</span>
                  <Select value={centroId} onChange={(e) => setCentroId(e.target.value)} aria-label="Centro de custo" data-centro-custo>
                    <option value="">Sem centro de custo</option>
                    {empresa.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                  </Select>
                </label>
                <p className="text-sm rounded-lg border border-surface-border px-3 py-2 text-ink" data-previa-empresa>
                  {previaDespesaEmpresa(contaEscolhida, empresa.dia)} {d.os ? `O custo da ${d.os.numero} e a conta são o mesmo registro.` : ""}
                </p>
              </>
            ) : previaFalhou
              ? <p className="text-sm text-atencao-texto" data-previa-falhou>Não foi possível carregar as contas agora. Feche e abra de novo.</p>
              : <p className="text-sm text-ink-muted">Carregando as contas…</p>}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={aprovar} loading={salvando} disabled={(antecipar && motivo.trim().length < 3) || (!doBolso && !contaId)} data-confirmar-aprovar>Aprovar</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Antecipar o reembolso de uma aprovada (a conta ainda não paga): sai do grupo para uma conta própria. */
function ModalAntecipar({ d, onFechar, onFeito }: { d: DespesaEscritorio; onFechar: () => void; onFeito: () => void }) {
  const [dia, setDia] = useState(chaveHojeBR());
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const ok = motivo.trim().length >= 3 && !!dia;
  async function antecipar() {
    setSalvando(true);
    const erro = await enviar(`/api/despesas-campo/${d.id}/antecipar`, { dia, motivo: motivo.trim() });
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast(`Reembolso antecipado para ${dataBR(dia)}. O colaborador vê no app.`);
    onFeito();
  }
  return (
    <Modal aberto titulo="Antecipar este reembolso" onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" data-modal-antecipar>
        <p className="text-sm text-ink">{d.colaborador} · {d.categoriaNome} · <span className="font-semibold">{formatarMoeda(d.valor)}</span>
          {d.reembolso?.dia && <span className="text-ink-muted"> · previsto para {dataBR(d.reembolso.dia)}</span>}</p>
        <p className="text-sm text-ink-muted">Sai da conta do colaborador para uma conta própria, na data escolhida.</p>
        <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Pagar em</span>
          <InputData value={dia} onChange={setDia} aria-label="Data do reembolso antecipado" />
        </label>
        <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Motivo</span>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={2} aria-label="Motivo da antecipação" data-motivo-antecipar />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={antecipar} loading={salvando} disabled={!ok} data-confirmar-antecipar>Antecipar</Button>
        </div>
      </div>
    </Modal>
  );
}

function ModalRecusarMassa({ total, salvando, onFechar, onRecusar }: { total: number; salvando: boolean; onFechar: () => void; onRecusar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState("");
  return (
    <Modal aberto titulo={`Recusar ${total} ${total === 1 ? "despesa" : "despesas"}`} onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" data-modal-recusar-massa>
        <p className="text-sm text-ink-muted">O mesmo motivo vai para todas (o colaborador vê no app).</p>
        <label className="block space-y-1"><span className="text-sm font-semibold text-ink">Motivo</span>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={3} aria-label="Motivo da recusa" />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button variant="danger" onClick={() => onRecusar(motivo.trim())} loading={salvando} disabled={motivo.trim().length < 3} data-confirmar-recusar-massa>Recusar</Button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Desaprovar uma aprovada, ou excluir pelo escritório (decisão de 12/12, regra 3): a despesa volta para "A aprovar",
 * ou sai de vez, e a conta gerada é desfeita. Antes, a tela mostra o que acontece com a conta e, se ela já está paga, o
 * aviso do estorno (a confirmação é pedida).
 */
function ModalDesfazer({ acao, d, onFechar, onFeito }: { acao: "desaprovar" | "excluir"; d: DespesaEscritorio; onFechar: () => void; onFeito: () => void }) {
  const [info, setInfo] = useState<{ aviso: string | null; efeito: string } | null>(null);
  const [falhou, setFalhou] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [entendi, setEntendi] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const excluir = acao === "excluir";
  // Os mesmos alvos de teste nas duas ações: data-desaprovar-… ou data-excluir-…
  const alvo = (s: string) => ({ [`data-${s.replace("@", acao)}`]: "" });
  useEffect(() => {
    let vivo = true;
    fetch(`/api/despesas-campo/${d.id}/${acao}`)
      .then(async (r) => { const j = await r.json().catch(() => null); if (!vivo) return; if (r.ok && j) setInfo({ aviso: j.aviso, efeito: j.efeito }); else setFalhou(j?.erro ?? "Não foi possível ver a conta desta despesa. Tente de novo."); })
      .catch(() => { if (vivo) setFalhou("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [d.id, acao]);
  const ok = !!info && motivo.trim().length >= 3 && (!info.aviso || entendi);
  async function confirmar() {
    setSalvando(true);
    const erro = await enviar(`/api/despesas-campo/${d.id}/${acao}`, { motivo: motivo.trim(), confirmarEstorno: !!info?.aviso && entendi });
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast(excluir
      ? (info?.aviso ? "Excluída. O pagamento foi estornado e a despesa saiu do custo da OS." : "Excluída. A despesa saiu do custo da OS.")
      : (info?.aviso ? "Desaprovada. O pagamento foi estornado e a despesa voltou para \"A aprovar\"." : "Desaprovada. A despesa voltou para \"A aprovar\"."));
    onFeito();
  }
  return (
    <Modal aberto titulo={excluir ? "Excluir despesa" : "Desaprovar despesa"} onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" {...alvo("modal-@")}>
        <p className="text-sm text-ink">{d.colaborador} · {d.categoriaNome} · <span className="font-semibold">{formatarMoeda(d.valor)}</span></p>
        {falhou ? <p className="text-sm text-atrasado-texto" {...alvo("@-falhou")}>{falhou}</p>
          : !info ? <p className="text-sm text-ink-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Vendo a conta desta despesa…</p>
          : (
            <>
              <p className="text-sm text-ink" {...alvo("@-efeito")}>{info.efeito}</p>
              {info.aviso && (
                <div className="rounded-lg bg-atencao-claro px-3 py-2 space-y-2" {...alvo("@-aviso")}>
                  <p className="text-sm text-atencao-texto flex gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /><span>{info.aviso}</span></p>
                  <label className="flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={entendi} onChange={(e) => setEntendi(e.target.checked)} data-confirmar-estorno /> Estornar o pagamento
                  </label>
                </div>
              )}
            </>
          )}
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Motivo</span>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={2} aria-label={`Motivo de ${acao}`} {...alvo("motivo-@")} />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button variant="danger" onClick={confirmar} loading={salvando} disabled={!ok} {...alvo("confirmar-@")}>{excluir ? "Excluir" : "Desaprovar"}</Button>
        </div>
      </div>
    </Modal>
  );
}

/** O escritório corrige valor, categoria, litros e veículo antes de pagar, com o motivo (o que o colaborador lançou fica no histórico) */
function ModalCorrigir({ d, onFechar, onFeito }: { d: DespesaEscritorio; onFechar: () => void; onFeito: () => void }) {
  const [valor, setValor] = useState(d.valor.toFixed(2).replace(".", ","));
  const [categoria, setCategoria] = useState<CategoriaDespesa>(d.categoria);
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [litros, setLitros] = useState(litrosParaCampo(d.litros));
  const [veiculoId, setVeiculoId] = useState(d.veiculo?.id ?? "");
  const veiculos = useVeiculosDaDespesa("");
  const novo = lerValor(valor);
  const mudou = (pedeLitros(categoria) && lerLitros(litros) !== (d.litros ?? null)) || (pedeVeiculo(categoria) && veiculoId !== (d.veiculo?.id ?? "")) || categoria !== d.categoria || Math.round(novo * 100) !== Math.round(d.valor * 100);
  const ok = novo > 0 && mudou && !litrosErrados(categoria, litros) && motivo.trim().length >= 3;
  async function corrigir() {
    setSalvando(true);
    const erro = await enviar(`/api/despesas-campo/${d.id}/corrigir`, {
      valor: novo, categoria, ...(pedeLitros(categoria) && { litros: lerLitros(litros) }), ...(pedeVeiculo(categoria) && { veiculoId: veiculoId || null }), motivo: motivo.trim(),
    });
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast("Despesa corrigida. O colaborador foi avisado.");
    onFeito();
  }
  return (
    <Modal aberto titulo="Corrigir despesa" onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" data-modal-corrigir>
        <p className="text-sm text-ink">{d.colaborador} · {dataBR(d.data)} · lançada com {formatarMoeda(d.valor)}</p>
        {d.status === "APROVADA" && d.reembolso && <p className="text-sm rounded-lg border border-surface-border px-3 py-2 text-ink" data-corrige-conta>A conta {d.reembolso.numero} acompanha o valor novo.</p>}
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Valor (R$)</span>
          <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d.,]/g, ""))} aria-label="Valor" data-valor-corrigido />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Categoria</span>
          <Select value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaDespesa)} aria-label="Categoria" data-categoria-corrigida>
            {CATEGORIAS_DESPESA.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
        </label>
        <CamposVeiculoDespesa categoria={categoria} litros={litros} onLitros={setLitros} veiculoId={veiculoId} onVeiculo={setVeiculoId} veiculos={veiculos} atual={d.veiculo} />
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Motivo</span>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={2} aria-label="Motivo da correção" data-motivo-correcao />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={corrigir} loading={salvando} disabled={!ok} data-confirmar-corrigir>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}

function ModalRecusar({ d, onFechar, onFeito }: { d: DespesaEscritorio; onFechar: () => void; onFeito: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const ok = motivo.trim().length >= 3;
  async function recusar() {
    setSalvando(true);
    const erro = await enviar(`/api/despesas-campo/${d.id}/recusar`, { motivo: motivo.trim() });
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast("Recusada. O colaborador vê o motivo no app.");
    onFeito();
  }
  return (
    <Modal aberto titulo="Recusar despesa" onFechar={onFechar} tamanho="sm">
      <div className="space-y-4" data-modal-recusar>
        <p className="text-sm text-ink">{d.colaborador} · {d.categoriaNome} · <span className="font-semibold">{formatarMoeda(d.valor)}</span></p>
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Motivo</span>
          <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} rows={3} aria-label="Motivo da recusa" data-motivo-recusa-campo />
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button variant="danger" onClick={recusar} loading={salvando} disabled={!ok} data-confirmar-recusar>Recusar</Button>
        </div>
      </div>
    </Modal>
  );
}

/** Cada categoria da despesa → a categoria financeira da conta de reembolso (padrão: a de mesmo nome). */
function ModalCategorias({ cats, onFechar, onSalvo }: { cats: Categorias; onFechar: () => void; onSalvo: () => void }) {
  const [mapa, setMapa] = useState<Record<string, string>>(
    Object.fromEntries(CATEGORIAS_DESPESA.map((c) => [c.id, cats.efetivas[c.id] ?? ""])),
  );
  const [salvando, setSalvando] = useState(false);
  async function salvar() {
    setSalvando(true);
    const limpo = Object.fromEntries(Object.entries(mapa).filter(([, v]) => v));
    const erro = await enviar("/api/despesas-campo/categorias", { mapa: limpo }, "PUT");
    setSalvando(false);
    if (erro) { toast(erro, "erro"); return; }
    toast("Categorias salvas.");
    onSalvo();
  }
  return (
    <Modal aberto titulo="Categorias das despesas de campo" onFechar={onFechar}>
      <div className="space-y-3" data-modal-categorias>
        {CATEGORIAS_DESPESA.map((c) => (
          <label key={c.id} className="grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-3 sm:items-center">
            <span className="text-sm font-semibold text-ink">{c.nome}</span>
            <Select value={mapa[c.id]} onChange={(e) => setMapa((m) => ({ ...m, [c.id]: e.target.value }))} aria-label={`Categoria financeira de ${c.nome}`} data-mapa={c.id}>
              <option value="">{c.nome} (nova)</option>
              {cats.ativas.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </Select>
          </label>
        ))}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={salvar} loading={salvando} data-salvar-mapa>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}
