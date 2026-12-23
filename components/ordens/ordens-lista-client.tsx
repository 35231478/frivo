"use client";

import { TextoPausada } from "@/components/os/texto-pausada";
import { DICA_SEM_AGENDAMENTO, FILTRO_SEM_AGENDAMENTO } from "@/lib/listas/filtros";
import { FILTRO_SEM_TECNICO } from "@/lib/os/sem-tecnico";
import { ALERTAS_ATENDIMENTO, ROTULO_FILTRO_ATENDIMENTO } from "@/lib/atendimento/prazo";
import { useEffect, useMemo, useState, useTransition } from "react";
import { CampoBusca, Paginacao, sugerirPorUrl } from "@/components/listagem/listagem-ui";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";
import { useFiltrosLembrados } from "@/components/listagem/use-filtros-lembrados";
import { ROTA_LISTA_OS } from "@/lib/os/painel";
import Link from "next/link";
import { CheckboxLinha, CheckboxPaginaComMenu, useAcoesMassaDisponiveis } from "@/components/acoes-massa/selecao";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { DICA_FILTRO_MATERIAL, FILTRO_MATERIAL_CONFERIR, ROTULO_FILTRO_MATERIAL } from "@/lib/contratos/materiais-campo";
import { DICA_FILTRO_ORCAMENTO, FILTRO_ORCAMENTO_A_FAZER, ROTULO_FILTRO_ORCAMENTO } from "@/lib/orcamentos/pendencia";
import { DICA_MATERIAIS_A_CONFERIR, FILTRO_MATERIAIS_A_CONFERIR, ROTULO_MATERIAIS_A_CONFERIR } from "@/lib/materiais/regras";
import { DICA_OS_A_FATURAR, FILTRO_A_FATURAR, ROTULO_OS_A_FATURAR } from "@/lib/os/a-faturar";
import { cn, formatarData, formatarMoeda, LABELS_STATUS_OS, LABELS_PRIORIDADE, LABELS_ORIGEM_OS } from "@/lib/utils";
import { StatusPill, TOM_ESTAGIO_OS } from "@/components/ui/status-pill";
import { ROTULO_ESTAGIO, type EstagioOs } from "@/lib/os/status";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { FiltroTextoUrl, inputFiltro, type FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BarraDaLista, ContadoresLista, FiltrosAplicados, type Contador, type EtiquetaFiltro } from "@/components/listagem/filtros-lista";
import { urlDoAtalho, urlVizinho, type Periodo } from "@/lib/periodo";
import { BuscaSelect, type OpcaoBusca } from "@/components/ui/busca-select";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { AvatarStack } from "@/components/ui/avatar-stack";
import { formatarDiaCivil } from "@/lib/os/prazos";
import { FILTROS_PRAZO, ROTULO_FILTRO_PRAZO } from "@/lib/os/prazo-execucao";
import { Plus, Headset, MessageCircle, Pencil, Eye, Sheet } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { GavetaFiltros } from "@/components/listagem/gaveta-filtros";
import { FiltroEscolhas } from "@/components/listagem/filtro-escolhas";
import { InputData } from "@/components/ui/input-data";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { EtiquetaPedido, type PedidoDaLinha } from "@/components/pedido-cliente/etiqueta-pedido";
import { FILTRO_AGUARDANDO_PEDIDO, FILTRO_CONFERIR_PEDIDO } from "@/lib/pedido-cliente/where";
import { DICA_FILTRO_AGUARDANDO, DICA_FILTRO_CONFERIR } from "@/lib/pedido-cliente/regra";
import { PLANILHA } from "@/lib/planilha";
import { AndamentoAoVivo } from "@/components/os/andamento-ao-vivo";
import { TAMANHO_OPERACIONAL } from "@/lib/listagem";
import { duracaoCurta } from "@/lib/pausas/regras";
import { ROTULO_SITUACAO_ATIVIDADE, type SituacaoAtividadeLista } from "@/lib/atividades/lista";

interface TecnicoView { id: string; nome: string; avatar: string | null }
interface OrdemView {
  id: string; numero: string; chamadoNumero: string | null; origem: string;
  cliente: string; clienteLogo: string | null; unidade: string | null; responsavel: string | null; /** COM-1: quem vendeu */ vendedor?: string | null; atividades: number;
  /** D1: a atividade pausada pelo técnico (motivo e desde quando) */
  pausa?: { motivo: string; inicio: string; impedimento: boolean } | null;
  /** A19: desde quando há atividade correndo (sem pausa); null = nada correndo ou a chave da empresa desligada */
  aoVivoDesde?: string | null;
  tecnicos: TecnicoView[];
  /** Os tipos das atividades da OS, sem repetir */
  tipos?: string[];
  /** As equipes cadastradas que atendem a OS (nome e cor) */
  equipes?: { id: string; nome: string; cor: string; foto?: string | null }[];
  status: string; prioridade: string; criadoEm: string; previsaoConclusao: string | null;
  /** O estágio da OS (o mesmo da barra de andamento): Aberta › Agendada › Em execução › Concluída › Faturada, ou Cancelada */
  estagio: EstagioOs;
  /** Prazo de execução que vale (o próprio ou, sem ele, o dia previsto), se é próprio, a situação dele e, se houver, o motivo do atraso justificado */
  prazo: string | null; prazoProprio: boolean; prazoSituacao: string; prazoTexto: string; atrasoJustificado: string | null;
  /** O pedido do cliente (etiqueta "Aguardando pedido" / "Pedido nº X"); null = o cliente não exige */
  pedidoCliente?: PedidoDaLinha | null;
  /** Projetos (O-1, PR B): a obra da OS (o selo ao lado do número) */
  obra?: { id: string; numero: string; titulo: string } | null;
  /** Colunas que vieram do Field: o endereço do local (a unidade), a descrição e os marcadores (etiquetas) */
  endereco?: string | null;
  descricao?: string | null;
  marcadores?: { nome: string; cor: string }[];
  /** As colunas do fim do menu do Field: a última visita, os tempos e os totais (undefined = a pessoa não vê valores) */
  ultimaSituacao?: string | null;
  tempoAtividadeMs?: number;
  tempoPausadoMs?: number;
  totais?: { servicos: number; produtos: number; total: number } | null;
}
interface Opcoes {
  clientes: OpcaoBusca[]; usuarios: OpcaoBusca[]; /** Quem executa as visitas (o filtro "Colaborador da atividade") */ colaboradores?: OpcaoBusca[]; tiposOs: OpcaoBusca[]; contratos: OpcaoBusca[]; projetos?: OpcaoBusca[];
  /** Os estados onde a empresa tem local de atendimento (o filtro "Estado") */
  ufs?: string[];
  /** As etiquetas ativas da empresa (o filtro "Marcador") */
  marcadores?: (OpcaoBusca & { cor?: string })[];
}

/** Os marcadores (etiquetas) da OS: a cor e o nome; mais de dois, os dois primeiros e "+N" (todos no título) */
function MarcadoresDaOs({ marcadores }: { marcadores: { nome: string; cor: string }[] }) {
  if (!marcadores.length) return <span className={PLANILHA.apagado}>—</span>;
  const [a, b, ...resto] = marcadores;
  return (
    <span className="inline-flex items-center gap-1 min-w-0" title={marcadores.map((m) => m.nome).join(", ")} data-marcadores-lista={marcadores.length}>
      {[a, b].filter(Boolean).map((m) => (
        <span key={m.nome} className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full truncate max-w-[110px]" style={{ backgroundColor: `${m.cor}22`, color: m.cor }}>{m.nome}</span>
      ))}
      {resto.length > 0 && <span className="text-[11px] font-semibold text-ink-muted">+{resto.length}</span>}
    </span>
  );
}

const Tempo = ({ ms }: { ms?: number }) => <span className={cn(PLANILHA.apagado, "tabular-nums whitespace-nowrap")}>{ms ? duracaoCurta(ms) : "—"}</span>;
const Total = ({ valor }: { valor?: number }) => <span className="tabular-nums whitespace-nowrap">{valor != null ? formatarMoeda(valor) : "—"}</span>;

/** O selo da obra ao lado do número da OS (o título no ⓘ do navegador) */
const SeloObra = ({ obra, className }: { obra: { numero: string; titulo: string }; className?: string }) => (
  <span className={cn("inline-block max-w-full truncate text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-alt text-ink-muted", className)} title={`${obra.numero} ${obra.titulo}`} data-selo-obra={obra.numero}>{obra.numero}</span>
);

/** Na coluna estreita do Número, de onde a OS veio é só o ícone (o nome no título); no cartão do celular, o selo com o nome */
const IconeOrigem = ({ origem }: { origem: string | null | undefined }) => (
  origem === "PORTAL_CLIENTE" ? <span title="Portal" role="img" aria-label="Portal" className="inline-flex text-acento" data-origem-portal><Headset className="w-3.5 h-3.5" aria-hidden="true" /></span>
    : origem === "WHATSAPP" ? <span title="WhatsApp" role="img" aria-label="WhatsApp" className="inline-flex text-ok-texto" data-origem-whatsapp><MessageCircle className="w-3.5 h-3.5" aria-hidden="true" /></span>
      : null
);

/**
 * A equipe da OS: a foto da equipe (ou, sem foto, a bolinha da cor) e o nome; mais de uma: a primeira e "+N", todas
 * no título.
 */
function EquipesDaOs({ equipes }: { equipes: { id: string; nome: string; cor: string; foto?: string | null }[] }) {
  if (!equipes.length) return null;
  const [primeira, ...outras] = equipes;
  return (
    <span className="inline-flex items-center gap-1 min-w-0 text-xs text-ink-muted" title={equipes.map((e) => e.nome).join(", ")} data-equipes-os={equipes.length}>
      {primeira.foto
        ? <img src={primeira.foto} alt="" loading="lazy" className="w-5 h-5 rounded-full object-cover shrink-0 border border-surface-border" data-foto-equipe-os />
        : <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: primeira.cor }} aria-hidden="true" />}
      <span className="line-clamp-2 break-words">{primeira.nome}</span>
      {outras.length > 0 && <span className="shrink-0 font-semibold">+{outras.length}</span>}
    </span>
  );
}

const CLASSE_PRIORIDADE: Record<string, string> = {
  BAIXA: "badge-prioridade-baixa", NORMAL: "badge-prioridade-normal", ALTA: "badge-prioridade-alta",
  URGENTE: "badge-prioridade-urgente", CRITICO: "badge-prioridade-critico",
};

/** Os filtros do painel "Mais filtros" (o período e a busca ficam fora) */
const PARAMS_FILTROS_OS = ["status", "prioridade", "prazo", "atendimento", "origem", "clienteId", "responsavelId", "tecnico", "tipoOsId", "contratoId", "numero", "projetoId",
  "descricao", "marcadorId", "criadoDe", "criadoAte", "uf", "localizacao", "cep", "chamadoDe", "chamadoAte", "bairro", "cidade", "prazoDe", "prazoAte", "criadorId", "colaboradorId"];
/** A ordem dos filtros na gaveta: primeiro os do Field, na ordem dele; depois os que só o Frivo tem */
const ORDEM_FILTROS_OS = ["numero", "descricao", "tipoOsId", "marcadorId", "abertura", "solicitacao", "status", "clienteId", "localizacao", "cep", "bairro", "cidade", "prazoData", "criadorId", "uf", "contratoId",
  "atendimento", "prazo", "colaboradorId"];
/** Os filtros rápidos que recortam a lista (o "Sem agendamento" troca o período e tem o seu próprio vazio) */
const PARAMS_RAPIDOS_OS = ["pedido", "material", "conferencia", "faturar", "orcamento"];

/** Princípio 7: o que a lista mostra fica no ⓘ do título, não num parágrafo acima da tabela. É o único lugar
 * com essa explicação (17/12, OP M8: a gaveta Filtros e o ⓘ do período a repetiam). */
const AJUDA = "Abre com as OS criadas nos últimos 3 meses, da mais nova para a mais antiga. Os outros períodos olham a data agendada, de execução ou prevista. A busca e as filas olham todas. Canceladas ficam fora até o filtro de status pedir.";
/** Com um período escolhido, o aviso no alto da gaveta Filtros, como no Field: a OS sem data não entra em período nenhum */
const AVISO_PERIODO = "Com um período escolhido, a OS sem data aparece só em “Sem agendamento”.";


/** A situação do prazo que merece destaque na lista: só o que pede ação (o resto não ganha selo) */
const SELO_PRAZO: Record<string, string> = { ATRASADO: "pill-atrasado", VENCE_HOJE: "pill-atencao" };

/** Quando a OS não tem prazo próprio, o prazo que vale é a data prevista — a coluna diz isso em vez de repetir a data como se fosse outra coisa */
const TITULO_PRAZO_HERDADO = "Sem prazo próprio: vale a data prevista";

/**
 * O STATUS de uma OS na lista: o estágio (o mesmo selo e as mesmas cores da barra de andamento e do
 * calendário) e, ao lado, só o que pede ação — venceu hoje ou atrasou — e o "Justificado" quando houver.
 */
function StatusDaOs({ os }: { os: OrdemView }) {
  const selo = SELO_PRAZO[os.prazoSituacao];
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-status-lista={os.estagio} data-prazo-lista={os.prazoSituacao}>
      {/* A19: com atividade correndo, o estado do app (ponto vivo e tempo) no lugar do selo do estágio; sem largura, o tempo desce de linha em vez de invadir a Equipe */}
      {os.estagio === "EM_ANDAMENTO" && os.aoVivoDesde
        ? <AndamentoAoVivo desde={os.aoVivoDesde} className="text-xs whitespace-nowrap flex-wrap gap-y-0 max-w-full" data-estagio={os.estagio} />
        : <StatusPill tom={TOM_ESTAGIO_OS[os.estagio] ?? "previsto"} tamanho="sm" data-estagio={os.estagio}>{ROTULO_ESTAGIO[os.estagio] ?? os.estagio}</StatusPill>}
      {selo && <span className={cn(selo, "text-[11px] px-2")}>{os.prazoTexto}</span>}
      {/* O motivo da pausa quebra linha dentro da coluna em vez de invadir a do lado */}
      {os.pausa && <StatusPill tom={os.pausa.impedimento ? "atrasado" : "atencao"} tamanho="sm" className="whitespace-normal text-left max-w-full" data-pausa-lista={os.pausa.impedimento ? "impedimento" : "intervalo"}><TextoPausada pausa={os.pausa} /></StatusPill>}
      {os.atrasoJustificado && <span className="pill-previsto text-[11px] px-2" data-atraso-justificado title={`Atraso justificado: ${os.atrasoJustificado}`}>Justificado</span>}
      <EtiquetaPedido situacao={os.pedidoCliente} alvo={{ osIds: [os.id] }} />
    </span>
  );
}

/**
 * O PRAZO de conclusão: a data do prazo próprio (digitado ou do tipo de OS). Sem um próprio, a data
 * que vale é a prevista — ela aparece apagada, com o título dizendo isso (nunca duas colunas iguais
 * sem explicação). Sem prazo nem data prevista, traço.
 */
function PrazoDaOs({ os, compacto }: { os: OrdemView; compacto?: boolean }) {
  if (!os.prazo) return <span className={PLANILHA.apagado}>—</span>;
  const data = compacto ? `Prazo ${formatarDiaCivil(os.prazo)}` : formatarDiaCivil(os.prazo);
  return os.prazoProprio
    ? <span className={cn(PLANILHA.data, "whitespace-nowrap")} data-prazo-proprio>{data}</span>
    : <span className={cn(PLANILHA.data, PLANILHA.apagado, "whitespace-nowrap")} data-prazo-herdado title={TITULO_PRAZO_HERDADO}>{data}</span>;
}


/** A etiqueta do filtro Origem: o nome de cada origem, também quando vêm várias (o link das Solicitações traz duas) */
export function rotuloDasOrigens(valor: string): string {
  return valor.split(",").filter(Boolean).map((o) => LABELS_ORIGEM_OS[o] ?? o).join(", ");
}

export function OrdensListaClient({ ordens, total, pagina, porPagina, opcoes, periodo, resumoPedido = null, semAgendamento = 0, materialConferir = 0, orcamentoAFazer = 0, materiaisAConferir = null, osAFaturar = null }: {
  /** PJ4.2 (item 17): quantas OS têm material de campo a conferir (o filtro rápido) */
  materialConferir?: number;
  /** Quantas OS esperam a conferência dos materiais (o filtro rápido); null = a pessoa não confere ou a empresa desligou */
  materiaisAConferir?: number | null;
  /** Parte 5b: quantas OS estão a faturar (o filtro rápido); null = a pessoa não fatura ou a empresa não tem o Financeiro */
  osAFaturar?: number | null;
  /** R5: quantas OS têm orçamento a fazer (o filtro rápido) */
  orcamentoAFazer?: number;
  ordens: OrdemView[]; total: number; pagina: number; porPagina: number; opcoes: Opcoes; periodo: PeriodoTela;
  /** O filtro rápido "Aguardando pedido" (contagem e R$); null = a empresa não tem cliente que exige pedido */
  resumoPedido?: { quantidade: number; total: number; conferir?: number } | null;
  /** Quantas OS sem agendamento (o filtro rápido) */
  semAgendamento?: number;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const pathname = usePathname();
  const sp = useSearchParams();
  // Lote 7 (auditoria Field): da lista "OS a conferir", a OS já abre com o painel Conferir (um clique a menos por OS)
  const hrefOs = (id: string) => (sp.get("conferencia") === FILTRO_MATERIAIS_A_CONFERIR ? `/ordens/${id}?conferir=1` : `/ordens/${id}`);
  const get = (k: string) => sp.get(k) ?? "";

  const massa = useAcoesMassaDisponiveis("ordens");
  const sortAtual = get("sort") || "criadoEm";
  const dirAtual = (get("dir") || "desc") as "asc" | "desc";
  const filtrosAtivos = [...PARAMS_FILTROS_OS, "busca"].filter((k) => get(k) !== "").length;
  // os filtros rápidos (Aguardando pedido, OS a conferir...): o vazio também oferece tirá-los
  const rapidosAtivos = PARAMS_RAPIDOS_OS.filter((k) => get(k) !== "").length;
  // "Sem agendamento": a OS não tem data, então o período não vale — a barra (e os atalhos ← → T) saem de cena
  const semAgenda = get("agenda") === FILTRO_SEM_AGENDAMENTO;

  const [buscaLocal, setBuscaLocal] = useState(get("busca"));

  const [pendente, startTransition] = useTransition();
  /** Muda a URL; qualquer filtro novo volta para a página 1 (só a paginação mantém a página). */
  function setParams(updates: Record<string, string | null>, manterPagina = false) {
    const novo = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(updates)) { if (v) novo.set(k, v); else novo.delete(k); }
    if (!manterPagina && !("pagina" in updates)) novo.delete("pagina");
    startTransition(() => router.replace(`${pathname}?${novo.toString()}`, { scroll: false }));
  }
  // Filtros lembrados (por usuário e empresa, no dia) e os itens por página preferidos: o hook único das listas
  // Por baixo do painel da OS (Field, parte 1b) o endereço é o da OS: a lista fica parada (não lembra, não restaura e
  // os atalhos de teclado não mexem no endereço)
  const daLista = pathname === ROTA_LISTA_OS;
  useFiltrosLembrados("ordens", true, [], !daLista);
  const sugerir = useMemo(() => sugerirPorUrl("/api/listas/sugestoes?lista=ordens"), []);

  // A busca que chega pelo endereço (filtros lembrados, link, Limpar) aparece no campo; enquanto a pessoa digita, vale o campo
  const buscaUrl = get("busca");
  useEffect(() => {
    if (document.activeElement?.closest("[data-busca-lista]")) return;
    setBuscaLocal(buscaUrl);
  }, [buscaUrl]);
  // Busca ao vivo (debounce), sem Enter
  useEffect(() => {
    const t = setTimeout(() => { if (buscaLocal !== get("busca")) setParams({ busca: buscaLocal || null }); }, DEBOUNCE_BUSCA_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaLocal]);
  // Atalhos de teclado: ← período anterior · → período seguinte · T volta para hoje
  useEffect(() => {
    if (!daLista) return;
    function aoTeclar(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const alvo = document.activeElement as HTMLElement | null;
      const tag = alvo?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || alvo?.isContentEditable) return;
      if (semAgenda) return;
      const p = periodo as Periodo;
      if (e.key === "ArrowLeft") { const m = urlVizinho(p, -1); if (m) { e.preventDefault(); setParams(m); } }
      else if (e.key === "ArrowRight") { const m = urlVizinho(p, 1); if (m) { e.preventDefault(); setParams(m); } }
      else if (e.key === "t" || e.key === "T") { e.preventDefault(); setParams(urlDoAtalho("hoje")); }
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, semAgenda, daLista]);

  function toggleLista(param: string, valor: string) {
    const atual = get(param).split(",").filter(Boolean);
    const novo = atual.includes(valor) ? atual.filter((x) => x !== valor) : [...atual, valor];
    setParams({ [param]: novo.join(",") || null });
  }
  const naLista = (param: string, valor: string) => get(param).split(",").includes(valor);

  function ordenarPor(campo: string) {
    if (sortAtual === campo) setParams({ dir: dirAtual === "asc" ? "desc" : "asc" });
    else setParams({ sort: campo, dir: "desc" });
  }

  /** Zera os filtros do painel e a busca (o período fica: é navegação) */
  function limparFiltros(comRapidos = false) {
    setBuscaLocal("");
    setParams(Object.fromEntries([...PARAMS_FILTROS_OS, "busca", ...(comRapidos ? [...PARAMS_RAPIDOS_OS, "agenda"] : [])].map((k) => [k, null])));
  }

  /** Sem a permissão de ver valores, o servidor não manda os totais e as colunas não aparecem no menu */
  const veTotais = ordens.some((o) => o.totais !== undefined);
  const exportUrl = `/api/ordens/export${sp.toString() ? `?${sp.toString()}` : ""}`;

  // Chip de filtro (status/prioridade): ligado = acento claro
  const chip = (ligado: boolean) => cn("text-xs px-2.5 py-1 rounded-full border transition-colors",
    ligado ? "bg-acento-claro border-acento/40 text-acento font-semibold" : "bg-white border-surface-border text-ink-muted hover:border-acento/40 hover:text-ink");

  // Os filtros da gaveta Filtros (como no Field): primeiro os que o Field tem, depois os do Frivo
  const rotuloDe = (ops: OpcaoBusca[] | undefined, v: string) => ops?.find((o) => o.value === v)?.label ?? v;
  const rotulosDe = (param: string, rotulos: Record<string, string>) => get(param).split(",").filter(Boolean).map((v) => rotulos[v] ?? v).join(", ");
  const dataCurta = (v: string) => (v ? formatarDiaCivil(v) : "");
  // Como no Field, a gaveta mostra a data do recorte com que a lista abriu; apagar a data mostra todas
  const abertaDe = get("criadoDe") || (periodo.tipo === "criadas" ? periodo.dias?.de ?? "" : "");
  /** Um filtro de data com De e Até (dois parâmetros no endereço) */
  const faixaDeDatas = (id: string, label: string, curto: string, de: string, ate: string): FiltroDef => ({
    id, label, params: [de, ate],
    etiqueta: () => `${curto}: ${[get(de) && `de ${dataCurta(get(de))}`, get(ate) && `até ${dataCurta(get(ate))}`].filter(Boolean).join(" ")}`,
    render: () => (
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-ink-muted">De<InputData value={get(de)} onChange={(v) => setParams({ [de]: v || null })} aria-label={`${label}, de`} /></label>
        <label className="flex flex-col gap-1 text-xs text-ink-muted">Até<InputData value={get(ate)} onChange={(v) => setParams({ [ate]: v || null })} aria-label={`${label}, até`} /></label>
      </div>
    ),
  });
  const filtrosSemOrdem: FiltroDef[] = [
          { id: "numero", label: "Número da OS", params: ["numero"], etiqueta: () => `Número: ${get("numero")}`, render: () => <FiltroTextoUrl param="numero" navegar={(m) => setParams(m)} placeholder="Número ou parte dele" rotulo="Número da OS" /> },
          { id: "descricao", label: "Descrição", params: ["descricao"], etiqueta: () => `Descrição: ${get("descricao")}`, render: () => <FiltroTextoUrl param="descricao" navegar={(m) => setParams(m)} placeholder="Uma palavra da descrição" rotulo="Descrição" /> },
          { id: "tipoOsId", label: "Tipo de OS", params: ["tipoOsId"], etiqueta: () => `Tipo de OS: ${get("tipoOsId").split(",").filter(Boolean).map((v) => rotuloDe(opcoes.tiposOs, v)).join(", ")}`, render: () => (
            <FiltroEscolhas opcoes={opcoes.tiposOs} valor={get("tipoOsId")} onChange={(v) => setParams({ tipoOsId: v })} rotulo="Tipo de OS" />
          ) },
          // As etiquetas da OS (Marcadores, na ficha): mais de uma vale "qualquer uma delas". Sem marcador cadastrado, o
          // filtro não aparece (só se o endereço já trouxer um, para dar para tirar)
          ...(opcoes.marcadores?.length || get("marcadorId") ? [{ id: "marcadorId", label: "Marcador", params: ["marcadorId"], largo: true, etiqueta: () => `Marcador: ${get("marcadorId").split(",").filter(Boolean).map((v) => rotuloDe(opcoes.marcadores, v)).join(", ")}`, render: () => (
            <div className="flex flex-wrap items-center gap-1.5">
              {(opcoes.marcadores ?? []).map((m) => (
                <button key={m.value} type="button" onClick={() => toggleLista("marcadorId", m.value)} aria-pressed={naLista("marcadorId", m.value)} data-filtro-marcador={m.label}
                  className={cn(chip(naLista("marcadorId", m.value)), "inline-flex items-center gap-1.5")}>
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.cor }} aria-hidden />{m.label}
                </button>
              ))}
            </div>
          ) }] : []),
          { id: "abertura", label: "Data de abertura", params: ["criadoDe", "criadoAte"], etiqueta: () => `Abertura: ${[get("criadoDe") && `de ${dataCurta(get("criadoDe"))}`, get("criadoAte") && `até ${dataCurta(get("criadoAte"))}`].filter(Boolean).join(" ")}`, render: () => (
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs text-ink-muted">De<InputData value={abertaDe} onChange={(v) => setParams(v ? { criadoDe: v } : { criadoDe: null, ...(!get("criadoAte") && urlDoAtalho("todos")) })} aria-label="Aberta de" /></label>
              <label className="flex flex-col gap-1 text-xs text-ink-muted">Até<InputData value={get("criadoAte")} onChange={(v) => setParams({ criadoAte: v || null, ...(v && abertaDe && { criadoDe: abertaDe }) })} aria-label="Aberta até" /></label>
            </div>
          ) },
          { id: "uf", label: "Estado", params: ["uf"], largo: true, etiqueta: () => `Estado: ${get("uf").split(",").filter(Boolean).join(", ")}`, render: () => (
            opcoes.ufs?.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {opcoes.ufs.map((u) => (
                  <button key={u} type="button" onClick={() => toggleLista("uf", u)} aria-pressed={naLista("uf", u)} className={chip(naLista("uf", u))} data-filtro-uf={u}>{u}</button>
                ))}
              </div>
            ) : <p className="text-xs text-ink-muted">Nenhum local com o estado preenchido.</p>
          ) },
          { id: "clienteId", label: "Cliente", params: ["clienteId"], etiqueta: () => `Cliente: ${rotuloDe(opcoes.clientes, get("clienteId"))}`, render: () => <BuscaSelect value={get("clienteId")} onChange={(v) => setParams({ clienteId: v || null })} options={opcoes.clientes} placeholder="Todos" /> },
          { id: "localizacao", label: "Localização", params: ["localizacao"], etiqueta: () => `Localização: ${get("localizacao")}`, render: () => <FiltroTextoUrl param="localizacao" navegar={(m) => setParams(m)} placeholder="O nome do local" rotulo="Localização" /> },
          { id: "cep", label: "CEP", params: ["cep"], etiqueta: () => `CEP: ${get("cep")}`, render: () => <FiltroTextoUrl param="cep" navegar={(m) => setParams(m)} placeholder="O CEP ou o começo dele" rotulo="CEP" /> },
          { id: "bairro", label: "Bairro", params: ["bairro"], etiqueta: () => `Bairro: ${get("bairro")}`, render: () => <FiltroTextoUrl param="bairro" navegar={(m) => setParams(m)} placeholder="O nome do bairro ou parte dele" rotulo="Bairro" /> },
          { id: "cidade", label: "Cidade", params: ["cidade"], etiqueta: () => `Cidade: ${get("cidade")}`, render: () => <FiltroTextoUrl param="cidade" navegar={(m) => setParams(m)} placeholder="O nome da cidade ou parte dele" rotulo="Cidade" /> },
          faixaDeDatas("solicitacao", "Data de abertura da solicitação", "Solicitação", "chamadoDe", "chamadoAte"),
          faixaDeDatas("prazoData", "Prazo", "Prazo", "prazoDe", "prazoAte"),
          { id: "criadorId", label: "Criador", params: ["criadorId"], etiqueta: () => `Criador: ${get("criadorId").split(",").filter(Boolean).map((v) => rotuloDe(opcoes.usuarios, v)).join(", ")}`, render: () => <FiltroEscolhas opcoes={opcoes.usuarios} valor={get("criadorId")} onChange={(v) => setParams({ criadorId: v })} rotulo="Criador" /> },
          // Quem executa as visitas (o Responsável, abaixo, é o do escritório)
          { id: "colaboradorId", label: "Colaborador da atividade", params: ["colaboradorId"], etiqueta: () => `Colaborador: ${get("colaboradorId").split(",").filter(Boolean).map((v) => rotuloDe(opcoes.colaboradores, v)).join(", ")}`, render: () => <FiltroEscolhas opcoes={opcoes.colaboradores ?? []} valor={get("colaboradorId")} onChange={(v) => setParams({ colaboradorId: v })} rotulo="Colaborador da atividade" /> },
          { id: "status", label: "Status", params: ["status"], largo: true, etiqueta: () => `Status: ${rotulosDe("status", LABELS_STATUS_OS)}`, render: () => (
            <div className="flex flex-wrap items-center gap-1.5">
              {Object.entries(LABELS_STATUS_OS).map(([v, l]) => (
                <button key={v} type="button" onClick={() => toggleLista("status", v)} aria-pressed={naLista("status", v)}
                  className={chip(naLista("status", v))}>{l}</button>
              ))}
              {!get("status") && (
                <span className="text-[11px] text-ink-muted ml-1" title="OS canceladas ficam ocultas; marque “Cancelada” para vê-las">
                  (canceladas ocultas)
                </span>
              )}
            </div>
          ) },
          { id: "prioridade", label: "Prioridade", params: ["prioridade"], largo: true, etiqueta: () => `Prioridade: ${rotulosDe("prioridade", LABELS_PRIORIDADE)}`, render: () => (
            <div className="flex flex-wrap items-center gap-1.5">
              {Object.entries(LABELS_PRIORIDADE).map(([v, l]) => (
                <button key={v} type="button" onClick={() => toggleLista("prioridade", v)} aria-pressed={naLista("prioridade", v)}
                  className={chip(naLista("prioridade", v))}>{l}</button>
              ))}
            </div>
          ) },
          { id: "prazo", label: "Prazo de execução", params: ["prazo"], etiqueta: () => `Prazo de execução: ${rotulosDe("prazo", ROTULO_FILTRO_PRAZO)}`, render: () => (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Prazo de execução">
              {FILTROS_PRAZO.map((f) => (
                <button key={f} type="button" onClick={() => toggleLista("prazo", f)} aria-pressed={naLista("prazo", f)} className={chip(naLista("prazo", f))} data-filtro-prazo={f}>{ROTULO_FILTRO_PRAZO[f]}</button>
              ))}
            </div>
          ) },
          // O que o contrato prometeu ao cliente (comparecer / resolver) — outro prazo, outro filtro
          { id: "atendimento", label: "Prazo de atendimento", params: ["atendimento"], etiqueta: () => `Prazo de atendimento: ${rotulosDe("atendimento", ROTULO_FILTRO_ATENDIMENTO)}`, render: () => (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Prazo de atendimento">
              {ALERTAS_ATENDIMENTO.map((f) => (
                <button key={f} type="button" onClick={() => toggleLista("atendimento", f)} aria-pressed={naLista("atendimento", f)} className={chip(naLista("atendimento", f))} data-filtro-atendimento={f}>{ROTULO_FILTRO_ATENDIMENTO[f]}</button>
              ))}
            </div>
          ) },
          { id: "responsavelId", label: "Responsável", params: ["responsavelId"], etiqueta: () => `Responsável: ${rotuloDe(opcoes.usuarios, get("responsavelId"))}`, render: () => <BuscaSelect value={get("responsavelId")} onChange={(v) => setParams({ responsavelId: v || null })} options={opcoes.usuarios} placeholder="Todos" /> },
          // Sem técnico (painel de pendências): OS em aberto que alguém precisa atribuir (lib/os/sem-tecnico.ts)
          { id: "tecnico", label: "Atribuição", params: ["tecnico"], etiqueta: () => (get("tecnico") === FILTRO_SEM_TECNICO ? "Sem técnico" : `Atribuição: ${get("tecnico")}`), render: () => (
            <select value={get("tecnico")} onChange={(e) => setParams({ tecnico: e.target.value || null })} className={inputFiltro(get("tecnico"))} aria-label="Atribuição">
              <option value="">Todas</option>
              <option value={FILTRO_SEM_TECNICO}>Sem técnico</option>
            </select>
          ) },
          { id: "origem", label: "Origem", params: ["origem"], etiqueta: () => `Origem: ${rotuloDasOrigens(get("origem"))}`, render: () => (
            <select value={get("origem")} onChange={(e) => setParams({ origem: e.target.value || null })} className={inputFiltro(get("origem"))} aria-label="Origem">
              <option value="">Todas</option>
              {Object.entries(LABELS_ORIGEM_OS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          ) },
          { id: "contratoId", label: "Contrato", params: ["contratoId"], etiqueta: () => `Contrato: ${rotuloDe(opcoes.contratos, get("contratoId"))}`, render: () => <BuscaSelect value={get("contratoId")} onChange={(v) => setParams({ contratoId: v || null })} options={opcoes.contratos} placeholder="Todos" /> },
          // Projetos (O-1, PR B): as OS de uma obra
          ...(opcoes.projetos?.length ? [{ id: "projetoId", label: "Obra", params: ["projetoId"], etiqueta: () => `Obra: ${rotuloDe(opcoes.projetos, get("projetoId"))}`, render: () => <BuscaSelect value={get("projetoId")} onChange={(v) => setParams({ projetoId: v || null })} options={opcoes.projetos!} placeholder="Todas" rotulo="Obra" /> }] : []),
  ];

  const posicao = (f: FiltroDef) => { const i = ORDEM_FILTROS_OS.indexOf(f.id); return i < 0 ? ORDEM_FILTROS_OS.length : i; };
  const filtrosOs = [...filtrosSemOrdem].sort((a, b) => posicao(a) - posicao(b));

  // Os filtros rápidos (Aguardando pedido, Sem agendamento, as filas das Pendências): contadores na barra da tabela,
  // só os que têm contagem (ou o ligado, para poder desligar); ligados, também viram etiqueta com X
  const rapidos: { param: string; valor: string; rotulo: string; quantidade: number; total?: number | null; dica?: string }[] = [
    ...(resumoPedido ? [
      { param: "pedido", valor: FILTRO_AGUARDANDO_PEDIDO, rotulo: "Aguardando pedido", quantidade: resumoPedido.quantidade, total: resumoPedido.total, dica: DICA_FILTRO_AGUARDANDO },
      // PC-2: o sino leva para cá
      { param: "pedido", valor: FILTRO_CONFERIR_PEDIDO, rotulo: "Pedido recebido — conferir", quantidade: resumoPedido.conferir ?? 0, dica: DICA_FILTRO_CONFERIR },
    ] : []),
    // Leva I: o período olha a data agendada; a OS sem data aparece aqui, para não se perder
    { param: "agenda", valor: FILTRO_SEM_AGENDAMENTO, rotulo: "Sem agendamento", quantidade: semAgendamento, dica: DICA_SEM_AGENDAMENTO },
    // A conferência dos materiais (só para quem confere), A faturar (só para quem fatura), material de campo e orçamento a fazer
    ...(materiaisAConferir != null ? [{ param: "conferencia", valor: FILTRO_MATERIAIS_A_CONFERIR, rotulo: ROTULO_MATERIAIS_A_CONFERIR, quantidade: materiaisAConferir, dica: DICA_MATERIAIS_A_CONFERIR }] : []),
    ...(osAFaturar != null ? [{ param: "faturar", valor: FILTRO_A_FATURAR, rotulo: ROTULO_OS_A_FATURAR, quantidade: osAFaturar, dica: DICA_OS_A_FATURAR }] : []),
    { param: "material", valor: FILTRO_MATERIAL_CONFERIR, rotulo: ROTULO_FILTRO_MATERIAL, quantidade: materialConferir, dica: DICA_FILTRO_MATERIAL },
    { param: "orcamento", valor: FILTRO_ORCAMENTO_A_FAZER, rotulo: ROTULO_FILTRO_ORCAMENTO, quantidade: orcamentoAFazer, dica: DICA_FILTRO_ORCAMENTO },
  ];
  const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const contadores: Contador[] = rapidos.map((r) => {
    const ligado = get(r.param) === r.valor;
    return {
      id: `${r.param}-${r.valor}`, rotulo: r.total ? `${r.rotulo} · ${reais(r.total)}` : r.rotulo, valor: r.quantidade, ativo: ligado, dica: r.dica,
      onClick: () => setParams({ [r.param]: ligado ? null : r.valor }),
    };
  });
  const etiquetasRapidas: EtiquetaFiltro[] = rapidos.filter((r) => get(r.param) === r.valor)
    .map((r) => ({ id: `${r.param}-${r.valor}`, texto: r.rotulo, remover: () => setParams({ [r.param]: null }) }));
  // A faixa de cima da lista: o período (sem o rótulo, o seletor diz) e os contadores
  const faixa = (
    <div className="flex items-center gap-3 min-w-0 flex-wrap py-0.5">
      {!semAgenda && (
        <BarraPeriodo periodo={periodo} navegar={(m) => setParams(m)} permitirTodos comCriadas className="[&>[data-periodo-rotulo-tela]]:sr-only"
          dica="Atalhos: ← → mudam o período, T volta para hoje." />
      )}
      {!semAgenda && periodo.tipo !== "todos" && (
        <button type="button" onClick={() => setParams(urlDoAtalho("todos"))} className="text-sm font-medium text-acento hover:underline whitespace-nowrap" data-ver-todo-periodo>Todo o período</button>
      )}
      <ContadoresLista contadores={contadores} />
    </div>
  );

  const maisAcoes: AcaoLista[] = [
    { id: "exportar", rotulo: "Exportar para o Excel", icone: Sheet, href: exportUrl, download: true, dados: { "data-exportar-lista": "" } },
  ];

  return (
    <div className="space-y-3">
      <CabecalhoLista
        titulo="Ordens de serviço" ajuda={<Dica texto={AJUDA} rotulo="Ordens de serviço" lado="direita" />} total={total} carregando={pendente}
        busca={
          <CampoBusca
            valor={buscaLocal} onChange={setBuscaLocal} placeholder="Pesquisar ordens de serviço" rotulo="Pesquisar ordens de serviço"
            sugerir={sugerir} onEscolher={(s) => s.href && router.push(s.href)} carregando={pendente}
          />
        }
        filtros={<GavetaFiltros tela="ordens" filtros={filtrosOs} aviso={periodo.tipo !== "todos" && periodo.tipo !== "criadas" && !semAgenda ? AVISO_PERIODO : undefined} navegar={(m) => setParams(m)} paramsExtras={["busca", ...PARAMS_RAPIDOS_OS, "agenda"]} rotulo="Filtros" />}
        maisAcoes={<MaisAcoes acoes={maisAcoes} />}
        novo={pode("ordens", "criar") ? <BotaoNovo rotulo="Nova OS" href="/ordens/nova" dados={{ "data-nova-os": "" }} /> : null}
      />

      <FiltrosAplicados filtros={filtrosOs} navegar={(m) => setParams(m)} extras={etiquetasRapidas} onLimpar={() => limparFiltros(true)} />

      <div className="card overflow-hidden">
        {/* Resultados (celular: sempre cartões) */}
        <div className={cn("transition-opacity", pendente && "opacity-60")} aria-busy={pendente}>
        {ordens.length === 0 ? (<>
          <BarraDaLista esquerda={faixa} />
          <div className="flex flex-col items-center gap-2 py-12 text-center" data-lista-vazia>
            <p className="text-sm font-medium text-ink">Nenhuma OS encontrada</p>
            {/* Com busca ou filtro: o caminho é ajustar; sem nada: o período está vazio e o caminho é criar */}
            {filtrosAtivos + rapidosAtivos > 0 ? (<>
              <p className="text-xs text-ink-muted">{buscaLocal ? `Nada combina com “${buscaLocal}”.` : "Ajuste a busca ou os filtros."}</p>
              <button type="button" onClick={() => limparFiltros(true)} className="text-sm font-medium text-acento hover:underline" data-limpar-vazio>Limpar filtros</button>
            </>) : (<>
              <p className="text-xs text-ink-muted">{semAgenda ? "Toda OS tem data agendada ou prevista." : periodo.tipo === "todos" ? "Nenhuma OS cadastrada." : periodo.tipo === "criadas" ? "Nenhuma OS criada nos últimos 3 meses." : `Nenhuma OS no período (${periodo.rotulo}).`}</p>
              {/* A OS aberta sem data não está em período nenhum: a lista vazia diz onde ela está */}
              {!semAgenda && semAgendamento > 0 && (
                <button type="button" onClick={() => setParams({ agenda: FILTRO_SEM_AGENDAMENTO })} className="text-sm font-medium text-acento hover:underline" data-ver-sem-agendamento>
                  Ver {semAgendamento} OS sem agendamento
                </button>
              )}
              {pode("ordens", "criar") && <Link href="/ordens/nova" className="btn-primary mt-1" data-nova-os-vazio><Plus className="w-4 h-4" /> Nova OS</Link>}
            </>)}
          </div>
        </>) : (<>
          <BarraDaLista esquerda={faixa} className="md:hidden" />
          {/* Celular: a lista vira cartões (não há tabela na tela pequena). No desktop, só a tabela (a visão em cartões saiu) */}
          <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden" data-cartoes>
            {ordens.map((os) => (
              <div key={os.id} className="relative">
              {massa && <CheckboxLinha id={os.id} rotulo={os.chamadoNumero ?? os.numero} className="absolute top-3.5 right-3.5 z-10" />}
              <Link href={hrefOs(os.id)} prefetch={false} className="block h-full bg-white border border-surface-border rounded-card p-4 shadow-card hover:border-acento/40 hover:shadow-card-hover transition-shadow">
                <div className={cn("flex items-center justify-between gap-2", massa && "pr-8")}>
                  <span className="font-display font-semibold tabular-nums text-acento">{os.chamadoNumero ?? os.numero}</span>
                  {os.origem === "PORTAL_CLIENTE" && <span className="pill-acento text-[11px] px-2"><Headset className="w-3 h-3" aria-hidden="true" /> Portal</span>}
                  {os.origem === "WHATSAPP" && <span className="pill-ok text-[11px] px-2" data-origem-whatsapp><MessageCircle className="w-3 h-3" aria-hidden="true" /> WhatsApp</span>}
                  {os.obra && <SeloObra obra={os.obra} />}
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <AvatarCliente nome={os.cliente} logoUrl={os.clienteLogo} size={28} />
                  <p className="text-sm font-medium text-ink truncate">{os.cliente}</p>
                </div>
                <p className="text-xs text-ink-muted truncate mt-1">{os.unidade ?? "—"}{os.responsavel ? ` · ${os.responsavel}` : ""}</p>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <StatusDaOs os={os} />
                  <span className={CLASSE_PRIORIDADE[os.prioridade]}>{LABELS_PRIORIDADE[os.prioridade]}</span>
                </div>
                {!!os.tipos?.length && <p className="text-xs text-ink-muted mt-1" data-tipo-os-lista>{os.tipos.join(", ")}</p>}
                <div className="flex items-center gap-2 mt-2 min-w-0">
                  <span className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">Equipe:</span>
                  <AvatarStack tecnicos={os.tecnicos} size={28} />
                  <EquipesDaOs equipes={os.equipes ?? []} />
                </div>
                <p className="text-[11px] text-ink-muted mt-2 tabular-nums">Aberta {formatarData(os.criadoEm)}{os.previsaoConclusao ? ` · Prevista ${formatarDiaCivil(os.previsaoConclusao)}` : ""}</p>
                {os.prazoProprio && <p className="text-[11px] mt-1"><PrazoDaOs os={os} compacto /></p>}
              </Link>
              </div>
            ))}
          </div>
          <TabelaPro
            tela="ordens"
            larguraReal
            barra={faixa}
            ordenacao={{ ativa: sortAtual, dir: dirAtual, onOrdenar: ordenarPor }}
            colunas={[
              ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 56, cabecalho: <CheckboxPaginaComMenu />, classe: "pl-3" }] : []),
              // A ordem do Field: Identificador, Tipo, Cliente e Localização; depois, o Status e o resto. O que não cabe
              // rola para o lado (nenhuma coluna some por falta de espaço), com o número e o Editar presos nas pontas
              { id: "numero", titulo: "Número", largura: 90, ordenar: "numero", obrigatoria: true },
              // O tipo das atividades da OS (mais de um: separados por vírgula, inteiros no título)
              { id: "tipo", titulo: "Tipo de OS", largura: 190, ordenar: "tipo" },
              { id: "cliente", titulo: "Cliente", largura: 260, cresce: true, ordenar: "cliente" },
              // O local de atendimento (a unidade do cliente); o endereço dele e a descrição ligam em "Colunas"
              { id: "localizacao", titulo: "Localização", largura: 200, ordenar: "localizacao" },
              { id: "endereco", titulo: "Endereço", largura: 240, oculta: true, classe: "truncate" },
              { id: "descricao", titulo: "Descrição", largura: 240, oculta: true, classe: "truncate" },
              { id: "status", titulo: "Status", largura: 150, ordenar: "status" },
              { id: "equipe", titulo: "Equipe", largura: 170 },
              { id: "abertura", titulo: "Abertura", largura: 104, ordenar: "criadoEm" },
              { id: "previsao", titulo: "Prevista", largura: 104, ordenar: "previsaoConclusao" },
              // Escondida por padrão: quase sempre é a própria data prevista (quem liga em Colunas vê a diferença explicada)
              { id: "prazo", titulo: "Prazo", largura: 104, oculta: true },
              { id: "prioridade", titulo: "Prioridade", largura: 112, ordenar: "prioridade" },
              // O responsável pela OS no escritório (quem executa está na coluna Equipe); o id fica "tecnico" para não
              // perder as colunas que cada pessoa já escolheu
              { id: "tecnico", titulo: "Responsável", largura: 150 },
              // COM-1: quem vendeu (escondida por padrão; liga em "Colunas")
              { id: "vendedor", titulo: "Vendedor", largura: 140, oculta: true, classe: "truncate" },
              { id: "marcadores", titulo: "Marcadores", largura: 180, oculta: true },
              // O fim do menu Colunas do Field (escondidas por padrão); os totais, só para quem vê valores
              { id: "ultimaSituacao", titulo: "Situação da última atividade", largura: 190, oculta: true },
              { id: "tempoAtividade", titulo: "Tempo total de atividade", largura: 170, oculta: true, alinhar: "direita" as const },
              { id: "tempoPausado", titulo: "Tempo total pausado", largura: 160, oculta: true, alinhar: "direita" as const },
              ...(veTotais ? [
                { id: "totalProdutos", titulo: "Total de produtos", largura: 140, oculta: true, alinhar: "direita" as const },
                { id: "totalServicos", titulo: "Total de serviços", largura: 140, oculta: true, alinhar: "direita" as const },
                { id: "totalGeral", titulo: "Total geral", largura: 130, oculta: true, alinhar: "direita" as const },
              ] : []),
              // Só o Editar (o lápis do Field). Cancelar fica no Mais opções da OS aberta, como no Field.
              { id: "acoes", titulo: "Editar", fixa: true, grudada: true, largura: 64, alinhar: "direita", classe: "py-0.5" },
            ]}
            linhas={ordens.map((os) => ({
              id: os.id,
              href: hrefOs(os.id),
              titulos: { cliente: os.cliente, equipe: [...(os.equipes ?? []).map((e) => e.nome), ...os.tecnicos.map((t) => t.nome)].join(", ") || undefined, tecnico: os.responsavel ?? undefined, tipo: os.tipos?.join(", ") || undefined, localizacao: os.unidade ?? undefined, endereco: os.endereco ?? undefined, descricao: os.descricao ?? undefined },
              celulas: {
                sel: massa ? <CheckboxLinha id={os.id} rotulo={os.chamadoNumero ?? os.numero} /> : null,
                numero: (
                  <span className="flex flex-wrap items-center gap-1">
                    <Link href={hrefOs(os.id)} prefetch={false} className={cn(PLANILHA.codigo, "text-acento hover:underline")}>{os.chamadoNumero ?? os.numero}</Link>
                    <IconeOrigem origem={os.origem} />
                    {os.obra && <SeloObra obra={os.obra} />}
                  </span>
                ),
                cliente: (
                  <div className="flex items-center gap-2 min-w-0">
                    <AvatarCliente nome={os.cliente} logoUrl={os.clienteLogo} size={24} />
                    <span className={cn(PLANILHA.nome, "line-clamp-2 break-words")}>{os.cliente}</span>
                  </div>
                ),
                tipo: <span className={cn(PLANILHA.apagado, "line-clamp-2 break-words")} data-tipo-os-lista>{os.tipos?.join(", ") || "—"}</span>,
                tecnico: <span className={cn(PLANILHA.apagado, "line-clamp-2 break-words")}>{os.responsavel ?? "—"}</span>,
                vendedor: <span className={PLANILHA.apagado} data-vendedor-os>{os.vendedor ?? "—"}</span>,
                abertura: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(os.criadoEm)}</span>,
                previsao: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarDiaCivil(os.previsaoConclusao)}</span>,
                prazo: <PrazoDaOs os={os} />,
                status: <StatusDaOs os={os} />,
                prioridade: <span className={CLASSE_PRIORIDADE[os.prioridade]}>{LABELS_PRIORIDADE[os.prioridade]}</span>,
                equipe: <div className="flex items-center gap-2 min-w-0"><AvatarStack tecnicos={os.tecnicos} size={24} className="shrink-0" /><EquipesDaOs equipes={os.equipes ?? []} /></div>,
                localizacao: <span className={cn(PLANILHA.apagado, "line-clamp-2 break-words")} data-localizacao-os>{os.unidade ?? "—"}</span>,
                endereco: <span className={PLANILHA.apagado} data-endereco-os>{os.endereco ?? "—"}</span>,
                descricao: <span className={PLANILHA.apagado} data-descricao-os>{os.descricao ?? "—"}</span>,
                marcadores: <MarcadoresDaOs marcadores={os.marcadores ?? []} />,
                ultimaSituacao: <span className={PLANILHA.apagado} data-ultima-situacao>{os.ultimaSituacao ? ROTULO_SITUACAO_ATIVIDADE[os.ultimaSituacao as SituacaoAtividadeLista] ?? os.ultimaSituacao : "—"}</span>,
                tempoAtividade: <Tempo ms={os.tempoAtividadeMs} />,
                tempoPausado: <Tempo ms={os.tempoPausadoMs} />,
                totalProdutos: <Total valor={os.totais?.produtos} />,
                totalServicos: <Total valor={os.totais?.servicos} />,
                totalGeral: <Total valor={os.totais?.total} />,
                acoes: (
                  <span className="inline-flex items-center justify-end gap-0.5">
                    {/* Sem `ordens.editar` o lápis vira "Abrir" (o mesmo destino, a ficha): o servidor já recusa a edição */}
                    {pode("ordens", "editar") ? (
                      <Link href={hrefOs(os.id)} prefetch={false} aria-label={`Editar a ${os.chamadoNumero ?? os.numero}`} title="Editar a OS" data-editar-os-lista
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-primary-200 text-primary-700 hover:bg-primary-50">
                        <Pencil className="w-3.5 h-3.5" aria-hidden />
                      </Link>
                    ) : (
                      <Link href={hrefOs(os.id)} prefetch={false} aria-label={`Abrir a ${os.chamadoNumero ?? os.numero}`} title="Abrir a OS" data-abrir-os-lista
                        className="inline-flex items-center justify-center w-8 h-8 rounded-md border border-surface-border text-ink-muted hover:bg-surface-alt">
                        <Eye className="w-3.5 h-3.5" aria-hidden />
                      </Link>
                    )}
                  </span>
                ),
              },
            }))}
          />
        </>)}
        </div>
        <div className="px-4 sm:px-5 py-3 border-t border-surface-border">
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} rotulo={total === 1 ? "ordem de serviço" : "ordens de serviço"} onNavegar={setParams} estilo="field" padrao={TAMANHO_OPERACIONAL} />
        </div>
      </div>
    </div>
  );
}
