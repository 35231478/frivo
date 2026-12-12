"use client";

import { CheckboxLinha, CheckboxPagina, useAcoesMassaDisponiveis } from "@/components/acoes-massa/selecao";
import { useEffect, useMemo, useState, useTransition } from "react";
import { CampoBusca, ListaVazia, Paginacao, SelectFiltro, sugerirPorUrl } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";
import { useFiltrosLembrados } from "@/components/listagem/use-filtros-lembrados";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { passoCobranca, textoFrequencia } from "@/lib/financeiro/contrato-previsao";
import { cn, formatarData, formatarMoeda, LABELS_PERIODICIDADE } from "@/lib/utils";
import type { OpcaoBusca } from "@/components/ui/busca-select";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { FileText, BarChart3, CalendarClock, AlertTriangle, TrendingUp } from "lucide-react";
import { InputData } from "@/components/ui/input-data";
import { FiltroBusca, FiltroCanceladosUrl, FiltroTextoUrl, type FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BarraDaLista, BotaoFiltros, ContadoresLista, FiltrosAplicados, type Contador } from "@/components/listagem/filtros-lista";

interface ContratoView {
  id: string; numero: string; cliente: string; clienteLogo: string | null; periodicidade: string; valorMensal: number | null;
  dataInicio: string; dataFim: string | null; status: string; vencido: boolean; vencendo: boolean;
  proximaOs: { id: string; numero: string; status: string; previsaoConclusao: string | null } | null;
}
/** `diasAviso`: os dias de aviso do fim da vigência da empresa (Configurações › contratoAvisoDias) */
interface Resumo { ativos: number; valorMensalTotal: number; valorAnualTotal: number; vencendo: number; vencidos: number; diasAviso: number }

const LABELS_STATUS: Record<string, string> = {
  ATIVO: "Ativo", SUSPENSO: "Suspenso", EM_RENOVACAO: "Em renovação", ENCERRADO: "Encerrado", CANCELADO: "Cancelado", VENCIDO: "Vencido", AGUARDANDO_ASSINATURA: "Aguardando assinatura",
};
const COR_STATUS: Record<string, string> = {
  ATIVO: "bg-ok-claro text-ok-texto", SUSPENSO: "bg-atencao-claro text-atencao-texto", EM_RENOVACAO: "bg-acento-claro text-acento-hover",
  ENCERRADO: "bg-surface-linha text-ink-muted", CANCELADO: "bg-previsto-claro text-previsto-texto", VENCIDO: "bg-atrasado-claro text-atrasado-texto", AGUARDANDO_ASSINATURA: "bg-acento-claro text-acento-hover",
};
const COR_FREQ: Record<string, string> = {
  SEMANAL: "bg-previsto-claro text-previsto-texto", QUINZENAL: "bg-previsto-claro text-previsto-texto",
  MENSAL: "bg-previsto-claro text-previsto-texto", BIMESTRAL: "bg-previsto-claro text-previsto-texto",
  TRIMESTRAL: "bg-previsto-claro text-previsto-texto", SEMESTRAL: "bg-previsto-claro text-previsto-texto", ANUAL: "bg-previsto-claro text-previsto-texto",
};

const FILTROS = ["busca", "status", "frequencia", "vigenciaInicio", "vigenciaFim", "valorMin", "valorMax", "clienteId", "cancelados"];
/** O status "Ativos" (Ativo e Em renovação, lib/contratos/vigencia): o contador principal e uma opção do filtro */
const STATUS_ATIVOS = "ATIVOS";

/** Princípio 7: o que a tela mostra fica no ⓘ do título, não num parágrafo acima da lista. */
// Os dias de aviso da empresa aparecem no atalho "Vencendo" do resumo (resumo.diasAviso); aqui o texto é fixo
const AJUDA = "Contratos de manutenção: o valor é o de CADA cobrança, e o valor por ano segue a frequência. Ativos são os contratos com status Ativo ou Em renovação. Vencido é o contrato ativo com o fim da vigência já passado: ele continua ativo e não encerra sozinho. Vencidos e os que vencem dentro dos dias de aviso da empresa aparecem destacados; a renovação é pelo botão Renovar do contrato. O reajuste anual é decidido em Contratos › Reajustes a aplicar.";

export function ContratosListaClient({ contratos, total, pagina, porPagina, somaMensalFiltrada, resumo, opcoesClientes }: {
  contratos: ContratoView[]; total: number; pagina: number; porPagina: number; somaMensalFiltrada: number; resumo: Resumo; opcoesClientes: OpcaoBusca[];
}) {
  const massa = useAcoesMassaDisponiveis("contratos");
  const { pode } = usePermissoes();
  // Prioridade 1: o formulário recusa quem não pode criar — o botão não oferece o caminho
  const podeCriar = pode("contratos", "criar");
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const get = (k: string) => sp.get(k) ?? "";
  const sortAtual = get("sort") || "dataInicio";
  const dirAtual = (get("dir") || "desc") as "asc" | "desc";
  const filtrosAtivos = FILTROS.filter((k) => get(k) !== "").length;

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
  useFiltrosLembrados("contratos");
  const sugerir = useMemo(() => sugerirPorUrl("/api/listas/sugestoes?lista=contratos"), []);

  useEffect(() => { const t = setTimeout(() => { if (buscaLocal !== get("busca")) setParams({ busca: buscaLocal || null }); }, DEBOUNCE_BUSCA_MS); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [buscaLocal]);

  function ordenarPor(campo: string) {
    if (sortAtual === campo) setParams({ dir: dirAtual === "asc" ? "desc" : "asc" });
    else setParams({ sort: campo, dir: "asc" });
  }
  function limpar() { setBuscaLocal(""); router.replace(get("por") ? `${pathname}?por=${get("por")}` : pathname, { scroll: false }); }

  const filtros = filtrosContratos({ get, navegar: setParams, diasAviso: resumo.diasAviso, opcoesClientes });

  // Os cartões de resumo viram contadores na faixa da tabela (só os que têm contrato; Ativos sempre). O clique liga o
  // status: Ativos (Ativo e Em renovação), Vencendo nos dias de aviso da empresa, Vencidos
  const status = get("status");
  const alternarStatus = (v: string) => setParams({ status: status === v ? null : v });
  const contadores: Contador[] = [
    {
      id: "ativos", rotulo: `Ativos · ${formatarMoeda(resumo.valorMensalTotal)}/mês`, valor: resumo.ativos, principal: true,
      icone: FileText, cor: "text-ok-texto", ativo: status === STATUS_ATIVOS, onClick: () => alternarStatus(STATUS_ATIVOS),
      dica: `Contratos com status Ativo ou Em renovação: ${formatarMoeda(resumo.valorMensalTotal)} por mês, ${formatarMoeda(resumo.valorAnualTotal)} por ano.`,
    },
    {
      id: "vencendo", rotulo: `Vencendo em ${resumo.diasAviso} dias`, valor: resumo.vencendo, icone: CalendarClock, cor: "text-atencao-texto",
      ativo: status === "VENCENDO", onClick: () => alternarStatus("VENCENDO"),
    },
    {
      id: "vencidos", rotulo: "Vencidos", valor: resumo.vencidos, icone: AlertTriangle, cor: "text-atrasado",
      ativo: status === "VENCIDO", onClick: () => alternarStatus("VENCIDO"),
    },
  ];
  const contadoresUi = <ContadoresLista contadores={contadores} />;

  // Mais ações: o Relatório (antes um botão no alto) e os Reajustes a aplicar (de quem edita contrato)
  const maisAcoes: AcaoLista[] = [
    { id: "relatorio", rotulo: "Relatório de manutenções", icone: BarChart3, href: "/contratos/relatorio", dados: { "data-ir-relatorio": "" } },
    ...(pode("contratos", "editar") ? [{ id: "reajustes", rotulo: "Reajustes a aplicar", icone: TrendingUp, href: "/contratos/reajustes", dados: { "data-ir-reajustes": "" } } satisfies AcaoLista] : []),
  ];

  return (
    <div className="space-y-3">
      <CabecalhoLista
        titulo="Contratos" ajuda={<Dica texto={AJUDA} rotulo="Contratos" lado="direita" />} total={total} carregando={pendente}
        busca={
          <CampoBusca
            valor={buscaLocal} onChange={setBuscaLocal} placeholder="Pesquisar contratos" rotulo="Pesquisar por número ou cliente"
            sugerir={sugerir} onEscolher={(s) => s.href && router.push(s.href)} carregando={pendente}
          />
        }
        filtros={<BotaoFiltros tela="contratos" filtros={filtros} navegar={setParams} />}
        maisAcoes={<MaisAcoes acoes={maisAcoes} />}
        novo={podeCriar ? <BotaoNovo rotulo="Novo contrato" href="/contratos/novo" dados={{ "data-novo-contrato": "" }} /> : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={setParams} />

      <div className="card overflow-hidden">
        <div className={cn("transition-opacity", pendente && "opacity-60")} aria-busy={pendente}>
        {contratos.length === 0 ? (
          <div className="pb-2">
            <BarraDaLista esquerda={contadoresUi} />
            <ListaVazia mensagem="Nenhum contrato encontrado" busca={buscaLocal || undefined} onLimpar={limpar} />
            {filtrosAtivos > 0 && !buscaLocal && (
              <p className="text-center -mt-1"><button type="button" onClick={limpar} className="text-sm text-primary-600 hover:underline">Limpar filtros</button></p>
            )}
          </div>
        ) : (<>
        {/* Celular: os contadores e um cartão por contrato */}
        <BarraDaLista esquerda={contadoresUi} className="md:hidden" />
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {contratos.map((ct) => (
            <li key={ct.id} data-cartao={ct.id} className={cn("flex items-start gap-3 px-4 py-3", ct.vencido && "bg-atrasado-claro/60", (ct.status === "ENCERRADO" || ct.status === "CANCELADO") && "opacity-60")}>
              {massa && <span className="pt-0.5"><CheckboxLinha id={ct.id} rotulo={ct.numero} /></span>}
              <Link href={`/contratos/${ct.id}`} className="min-w-0 flex-1">
                <p className="text-sm"><span className="font-mono font-semibold text-primary-600">{ct.numero}</span> <span className="text-ink font-medium">{ct.cliente}</span></p>
                <p className="text-xs text-ink-muted">{LABELS_PERIODICIDADE[ct.periodicidade] ?? ct.periodicidade} · {ct.dataFim ? `até ${formatarData(ct.dataFim)}` : "indeterminado"}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  {ct.vencido ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-atrasado-claro text-atrasado-texto">Vencido</span>
                    : ct.vencendo ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-atencao-claro text-atencao-texto">Vence em breve</span>
                    : <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full", COR_STATUS[ct.status])}>{LABELS_STATUS[ct.status] ?? ct.status}</span>}
                  <span className="ml-auto text-sm font-semibold text-ink">{formatarMoeda(ct.valorMensal)}<span className="text-xs font-normal text-ink-muted">{passoCobranca(ct.periodicidade) > 1 ? ` · ${textoFrequencia(passoCobranca(ct.periodicidade))}` : "/mês"}</span></span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
        <TabelaPro
          tela="contratos" atributos={{ "data-tabela-contratos": true }}
          ordenacao={{ ativa: sortAtual, dir: dirAtual, onOrdenar: ordenarPor }}
          barra={
            <span className="flex items-center gap-3 min-w-0">
              {contadoresUi}
              {/* O que a lista mostra agora (com os filtros), em R$ por mês e por ano */}
              <span className="flex items-center gap-3 shrink-0 pl-3 border-l border-surface-border" data-somas-filtradas>
                <span>{total === 1 ? "1 filtrado" : `${total} filtrados`}</span>
                <span className="tabular-nums" title="O que a lista mostra, equivalente por mês">{formatarMoeda(somaMensalFiltrada)}<span className="text-ink-muted">/mês</span></span>
                <span className="tabular-nums" title="O que a lista mostra, equivalente por ano">{formatarMoeda(somaMensalFiltrada * 12)}<span className="text-ink-muted">/ano</span></span>
              </span>
            </span>
          }
          colunas={[
            ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
            { id: "numero", titulo: "Número", ordenar: "numero", obrigatoria: true, largura: 120 },
            { id: "cliente", titulo: "Cliente", ordenar: "cliente", minimo: 200, classe: "truncate" },
            { id: "frequencia", titulo: "Frequência", largura: 128 },
            { id: "valor", titulo: "Valor da cobrança", ordenar: "valorMensal", largura: 148, alinhar: "direita" },
            { id: "ano", titulo: "Valor/ano", largura: 124, alinhar: "direita" },
            { id: "inicio", titulo: "Início", ordenar: "dataInicio", largura: 104 },
            { id: "fim", titulo: "Fim", ordenar: "dataFim", largura: 124 },
            { id: "status", titulo: "Status", ordenar: "status", largura: 148 },
            { id: "proximaOs", titulo: "Próxima OS", largura: 160, classe: "truncate" },
          ]}
          linhas={contratos.map((ct) => ({
            id: ct.id, atributos: { "data-contrato": ct.id }, href: `/contratos/${ct.id}`,
            classe: cn(ct.vencido && "bg-atrasado-claro/60 hover:bg-atrasado-claro", (ct.status === "ENCERRADO" || ct.status === "CANCELADO") && "opacity-60"),
            titulos: { cliente: ct.cliente, fim: ct.dataFim ? undefined : "Sem data de fim: vigência indeterminada" },
            celulas: {
              sel: massa ? <CheckboxLinha id={ct.id} rotulo={ct.numero} /> : null,
              numero: <Link href={`/contratos/${ct.id}`} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{ct.numero}</Link>,
              cliente: (
                <span className="flex items-center gap-2 min-w-0">
                  <AvatarCliente nome={ct.cliente} logoUrl={ct.clienteLogo} size={24} />
                  <span className={cn(PLANILHA.nome, "truncate")}>{ct.cliente}</span>
                </span>
              ),
              frequencia: <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap", COR_FREQ[ct.periodicidade])}>{LABELS_PERIODICIDADE[ct.periodicidade] ?? ct.periodicidade}</span>,
              valor: (
                <span className={PLANILHA.numero}>
                  {formatarMoeda(ct.valorMensal)}
                  {passoCobranca(ct.periodicidade) > 1 && <span className="block text-[11px] font-normal text-ink-muted">{textoFrequencia(passoCobranca(ct.periodicidade))}</span>}
                </span>
              ),
              ano: <span className={cn(PLANILHA.numero, PLANILHA.apagado)}>{ct.valorMensal != null ? formatarMoeda(ct.valorMensal * 12 / passoCobranca(ct.periodicidade)) : "—"}</span>,
              inicio: <span className={cn(PLANILHA.apagado, PLANILHA.data)}>{formatarData(ct.dataInicio)}</span>,
              fim: <span className={cn(PLANILHA.data, ct.vencido ? "text-atrasado font-medium" : PLANILHA.apagado)}>{ct.dataFim ? formatarData(ct.dataFim) : "indeterminado"}</span>,
              status: ct.vencido
                ? <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-atrasado-claro text-atrasado-texto whitespace-nowrap">Vencido</span>
                : ct.vencendo
                ? <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-atencao-claro text-atencao-texto whitespace-nowrap">Vence em breve</span>
                : <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap", COR_STATUS[ct.status])}>{LABELS_STATUS[ct.status] ?? ct.status}</span>,
              proximaOs: ct.proximaOs
                ? <Link href={`/ordens/${ct.proximaOs.id}`} className="text-xs text-primary-600 hover:underline">{ct.proximaOs.numero}{ct.proximaOs.previsaoConclusao ? ` · ${formatarData(ct.proximaOs.previsaoConclusao)}` : ""}</Link>
                : <span className="text-xs text-ink-subtle">—</span>,
            },
          }))}
        />
        </>)}
        </div>
        <div className="px-4 py-3 border-t border-surface-border">
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} rotulo="contratos" onNavegar={setParams} />
        </div>
      </div>
    </div>
  );
}

const OPCOES_STATUS = (diasAviso: number) => [
  { value: STATUS_ATIVOS, label: "Ativos (Ativo e Em renovação)" },
  { value: "ATIVO", label: "Ativo" },
  { value: "AGUARDANDO_ASSINATURA", label: "Aguardando assinatura" },
  { value: "SUSPENSO", label: "Suspenso" },
  { value: "EM_RENOVACAO", label: "Em renovação" },
  { value: "ENCERRADO", label: "Encerrado" },
  { value: "CANCELADO", label: "Cancelado" },
  { value: "VENCENDO", label: `Vencendo (${diasAviso} dias)` },
  { value: "VENCIDO", label: "Vencido" },
];

/** "de 01/02/2026 até 31/03/2026", "a partir de …", "até …" */
function faixa(de: string, ate: string, fmt: (v: string) => string) {
  if (de && ate) return `de ${fmt(de)} até ${fmt(ate)}`;
  return de ? `a partir de ${fmt(de)}` : `até ${fmt(ate)}`;
}

/**
 * Os filtros do painel Filtros (os de antes, com os mesmos parâmetros na URL): Status, Frequência, Cliente, Início da
 * vigência, Valor da cobrança e Cancelados. Aplicados, viram etiquetas (FiltrosAplicados).
 */
function filtrosContratos({ get, navegar, diasAviso, opcoesClientes }: {
  get: (k: string) => string; navegar: (m: Record<string, string | null>) => void; diasAviso: number; opcoesClientes: OpcaoBusca[];
}): FiltroDef[] {
  const status = OPCOES_STATUS(diasAviso);
  const frequencias = Object.entries(LABELS_PERIODICIDADE).map(([value, label]) => ({ value, label }));
  const rotuloDe = (ops: { value: string; label: string }[], v: string) => ops.find((o) => o.value === v)?.label ?? v;
  const largo = "w-full max-w-none";
  const reais = (v: string) => formatarMoeda(Number(v));
  return [
    {
      id: "status", label: "Status", params: ["status"], etiqueta: () => `Status: ${rotuloDe(status, get("status"))}`,
      render: () => <SelectFiltro valor={get("status")} onChange={(v) => navegar({ status: v || null })} vazio="Todos os status" rotulo="Status" className={largo} opcoes={status} />,
    },
    {
      id: "frequencia", label: "Frequência", params: ["frequencia"], etiqueta: () => `Frequência: ${rotuloDe(frequencias, get("frequencia"))}`,
      render: () => <SelectFiltro valor={get("frequencia")} onChange={(v) => navegar({ frequencia: v || null })} vazio="Toda frequência" rotulo="Frequência" className={largo} opcoes={frequencias} />,
    },
    {
      id: "cliente", label: "Cliente", params: ["clienteId"], etiqueta: () => `Cliente: ${rotuloDe(opcoesClientes, get("clienteId"))}`,
      render: () => <FiltroBusca valor={get("clienteId")} onChange={(v) => navegar({ clienteId: v || null })} opcoes={opcoesClientes} rotulo="Cliente" vazio="Todos os clientes" param="clienteId" />,
    },
    {
      id: "vigencia", label: "Início da vigência", params: ["vigenciaInicio", "vigenciaFim"],
      etiqueta: () => `Início da vigência: ${faixa(get("vigenciaInicio"), get("vigenciaFim"), (v) => formatarData(v))}`,
      render: () => (
        <div className="grid grid-cols-2 gap-2" data-filtro-vigencia>
          <InputData value={get("vigenciaInicio")} onChange={(v) => navegar({ vigenciaInicio: v || null })} aria-label="Início da vigência: de" title="De" />
          <InputData value={get("vigenciaFim")} onChange={(v) => navegar({ vigenciaFim: v || null })} aria-label="Início da vigência: até" title="Até" />
        </div>
      ),
    },
    {
      id: "valor", label: "Valor da cobrança", params: ["valorMin", "valorMax"],
      etiqueta: () => `Valor: ${faixa(get("valorMin"), get("valorMax"), reais)}`,
      render: () => (
        <div className="grid grid-cols-2 gap-2" data-filtro-valor>
          <FiltroTextoUrl param="valorMin" navegar={navegar} tipo="number" placeholder="R$ mín." rotulo="Valor da cobrança: de" />
          <FiltroTextoUrl param="valorMax" navegar={navegar} tipo="number" placeholder="R$ máx." rotulo="Valor da cobrança: até" />
        </div>
      ),
    },
    // Cancelado fica fora da lista padrão (como em OS e orçamentos); o status "Cancelado" também traz
    { id: "cancelados", label: "Cancelados", params: ["cancelados"], etiqueta: () => "Com os cancelados", render: () => <FiltroCanceladosUrl navegar={navegar} /> },
  ];
}
