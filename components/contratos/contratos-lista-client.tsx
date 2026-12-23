"use client";

import { FiltroCliente } from "@/components/clientes/filtro-cliente";
import { CheckboxLinha, CheckboxPagina, useAcoesMassaDisponiveis } from "@/components/acoes-massa/selecao";
import { useEffect, useMemo, useState, useTransition } from "react";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { CampoBusca, ListaVazia, Paginacao, SelectFiltro, sugerirPorUrl } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";
import { useFiltrosLembrados } from "@/components/listagem/use-filtros-lembrados";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { PERIODICIDADES_COBRANCA, passoCobranca, textoFrequencia } from "@/lib/financeiro/contrato-previsao";
import { cn, formatarData, formatarMoeda, LABELS_PERIODICIDADE } from "@/lib/utils";
import type { OpcaoBusca } from "@/components/ui/busca-select";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { BarChart3, FileCheck, Pencil, Printer, RefreshCw, TrendingUp } from "lucide-react";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { acoesDaLinhaContrato, type IdAcaoContrato } from "@/lib/contratos/acoes-linha";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { AtualizarSelecionados } from "@/components/contratos/atualizar-contratos";
import { InputData } from "@/components/ui/input-data";
import { FiltroCanceladosUrl, FiltroTextoUrl, type FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, BotoesTopo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { FaixaResumo, type ItemFaixa } from "@/components/listagem/faixa-resumo";
import { chaveDiaCivil } from "@/lib/fuso";
import { progressoDaVigencia, textoRestante } from "@/lib/contratos/termino";

interface ContratoView {
  id: string; numero: string; cliente: string; clienteLogo: string | null; periodicidade: string; valorMensal: number | null;
  dataInicio: string; dataFim: string | null; status: string; vencido: boolean; vencendo: boolean;
  proximaOs: { id: string; numero: string; status: string; previsaoConclusao: string | null } | null;
  /** A cobrança em aberto mais antiga do contrato (previsão ou conta liberada) */
  proximoVencimento?: { id: string; data: string; valor: number; status: string } | null;
}
/** `diasAviso`: os dias de aviso do fim da vigência da empresa (Configurações › contratoAvisoDias) */
interface Resumo {
  ativos: number; valorMensalTotal: number; valorAnualTotal: number; vencendo: number; vencidos: number; diasAviso: number;
  /** Os cartões do alto: quantidade e soma (equivalente por mês) de cada situação, da empresa inteira */
  cartoes?: Record<CartaoContrato, { q: number; v: number }>;
}
type CartaoContrato = "encerrados" | "vencidos" | "vencendo" | "ativos" | "todos";
/** O status da URL que cada cartão liga (Todos = a lista padrão, sem status) */
const STATUS_DO_CARTAO: Record<CartaoContrato, string> = { encerrados: "ENCERRADO", vencidos: "VENCIDO", vencendo: "VENCENDO", ativos: "ATIVOS", todos: "" };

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
const AJUDA = "O valor é o de cada cobrança; ativos são os contratos com situação Ativo ou Em renovação. Vencido é o ativo com a vigência já passada: continua ativo e não encerra sozinho.";

export function ContratosListaClient({ contratos, total, pagina, porPagina, somaMensalFiltrada, somaAnualFiltrada, resumo, opcoesClientes, hoje: hojeProp, veCobrancas = true }: {
  contratos: ContratoView[]; total: number; pagina: number; porPagina: number; somaMensalFiltrada: number; somaAnualFiltrada: number; resumo: Resumo; opcoesClientes: OpcaoBusca[];
  /** Hoje (dia civil, "AAAA-MM-DD"), do servidor: o "Restam X meses" e o progresso saem dele */
  hoje?: string;
  /** Quem não vê o financeiro não recebe a cobrança do contrato: sem a coluna "Próximo vencimento" */
  veCobrancas?: boolean;
}) {
  const hoje = hojeProp ?? chaveDiaCivil(new Date());
  const massa = useAcoesMassaDisponiveis("contratos");
  const { pode } = usePermissoes();
  // Prioridade 1: o formulário recusa quem não pode criar — o botão não oferece o caminho
  const podeCriar = pode("contratos", "criar");
  // Frente F, item 4: Renovar, Atualizar e Encerrar na linha (como no CA), para quem edita contrato
  const podeEditar = pode("contratos", "editar");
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

  // Os cartões do alto (item 4, como no CA): contagem e soma por mês de cada situação; o clique filtra a lista pelo
  // status (clicar de novo volta para Todos). A cor só aparece quando há o que alertar
  const status = get("status");
  const cartaoAtivo = (Object.keys(STATUS_DO_CARTAO) as CartaoContrato[]).find((k) => STATUS_DO_CARTAO[k] === status) ?? "";
  const c = resumo.cartoes ?? {
    encerrados: { q: 0, v: 0 }, vencidos: { q: resumo.vencidos, v: 0 }, vencendo: { q: resumo.vencendo, v: 0 },
    ativos: { q: resumo.ativos, v: resumo.valorMensalTotal }, todos: { q: resumo.ativos, v: resumo.valorMensalTotal },
  };
  const faixa: ItemFaixa[] = [
    { id: "encerrados", rotulo: "Encerrados (R$/mês)", v: c.encerrados.v, q: c.encerrados.q, cor: "text-ink-muted", dica: "Contratos na situação Encerrado." },
    {
      id: "vencidos", rotulo: "Vencidos (R$/mês)", v: c.vencidos.v, q: c.vencidos.q, cor: c.vencidos.q > 0 ? "text-atrasado-texto" : "text-ink",
      dica: "Contratos ativos com o fim da vigência já passado: continuam ativos até alguém renovar ou encerrar.",
    },
    {
      id: "vencendo", rotulo: "Vencendo (R$/mês)", v: c.vencendo.v, q: c.vencendo.q, cor: c.vencendo.q > 0 ? "text-atencao-texto" : "text-ink",
      dica: `Contratos ativos que terminam nos próximos ${resumo.diasAviso} dias (os dias de aviso da empresa, em Configurações).`,
    },
    {
      id: "ativos", rotulo: "Ativos (R$/mês)", v: c.ativos.v, q: c.ativos.q, cor: "text-ok-texto",
      dica: `Contratos em situação Ativo ou Em renovação: ${formatarMoeda(resumo.valorMensalTotal)} por mês, ${formatarMoeda(resumo.valorAnualTotal)} por ano.`,
    },
    { id: "todos", rotulo: "Todos (R$/mês)", v: c.todos.v, q: c.todos.q, cor: "text-ink", dica: "Todos os contratos, menos os cancelados. A soma é o equivalente por mês do valor de cada cobrança." },
  ];
  const escolherCartao = (id: string) => {
    const alvo = STATUS_DO_CARTAO[id as CartaoContrato] ?? "";
    setParams({ status: !alvo || status === alvo ? null : alvo });
  };

  // Mais ações: o Relatório (antes um botão no alto) e os Reajustes a aplicar (de quem edita contrato)
  const maisAcoes: AcaoLista[] = [
    { id: "relatorio", rotulo: "Relatório de manutenções", icone: BarChart3, href: "/contratos/relatorio", dados: { "data-ir-relatorio": "" } },
    ...(pode("contratos", "editar") ? [{ id: "reajustes", rotulo: "Reajustes a aplicar", icone: TrendingUp, href: "/contratos/reajustes", dados: { "data-ir-reajustes": "" } } satisfies AcaoLista] : []),
  ];

  const imprimir: AcaoLista = { id: "imprimir", rotulo: "Imprimir", icone: Printer, onClick: () => window.setTimeout(() => window.print(), 0) };
  const escolhidos = contratos.map((ct) => ({ id: ct.id, numero: ct.numero, cliente: ct.cliente }));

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
        filtros={<><BotaoFiltros tela="contratos" filtros={filtros} navegar={setParams} rotulo="Mais filtros" /><BotoesTopo botoes={[imprimir]} /></>}
        maisAcoes={<MaisAcoes acoes={maisAcoes} soCelular={[imprimir]} />}
        novo={podeCriar ? <BotaoNovo rotulo="Novo contrato" href="/contratos/novo" dados={{ "data-novo-contrato": "" }} /> : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={setParams} />
      <FaixaResumo itens={faixa} ativo={cartaoAtivo} onEscolher={escolherCartao} unidade={["contrato", "contratos"]} />

      <div className="card overflow-hidden">
        <div className={cn("transition-opacity", pendente && "opacity-60")} aria-busy={pendente}>
        {contratos.length === 0 ? (
          <div className="pb-2">
            <ListaVazia mensagem="Nenhum contrato encontrado" busca={buscaLocal || undefined} onLimpar={limpar}
              acao={podeCriar && filtrosAtivos === 0 ? <AcaoVazio rotulo="Novo contrato" href="/contratos/novo" /> : undefined} />
            {filtrosAtivos > 0 && !buscaLocal && (
              <p className="text-center -mt-1"><button type="button" onClick={limpar} className="text-sm text-primary-600 hover:underline">Limpar filtros</button></p>
            )}
          </div>
        ) : (<>
        {/* Celular: os contadores e um cartão por contrato */}
        <LugarBarraCartoes tela="contratos" className="md:hidden" />
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {contratos.map((ct) => (
            <li key={ct.id} data-cartao={ct.id} className={cn("flex items-start gap-3 px-4 py-3", ct.vencido && "bg-atrasado-claro/60", (ct.status === "ENCERRADO" || ct.status === "CANCELADO") && "opacity-60")}>
              {massa && <span className="pt-0.5"><CheckboxLinha id={ct.id} rotulo={ct.numero} /></span>}
              <Link prefetch={false} href={`/contratos/${ct.id}`} className="min-w-0 flex-1">
                <p className="text-sm"><span className="font-mono font-semibold text-primary-600">{ct.numero}</span> <span className="text-ink font-medium">{ct.cliente}</span></p>
                <p className="text-xs text-ink-muted">{LABELS_PERIODICIDADE[ct.periodicidade] ?? ct.periodicidade} · {ct.dataFim ? `até ${formatarData(ct.dataFim)}` : "indeterminado"}{ct.proximoVencimento ? ` · vence ${formatarData(ct.proximoVencimento.data)}` : ""}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  {ct.vencido ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-atrasado-claro text-atrasado-texto">Vencido</span>
                    : ct.vencendo ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-atencao-claro text-atencao-texto">Vencendo</span>
                    : <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full", COR_STATUS[ct.status])}>{LABELS_STATUS[ct.status] ?? ct.status}</span>}
                  <span className="ml-auto text-sm font-semibold text-ink">{formatarMoeda(ct.valorMensal)}<span className="text-xs font-normal text-ink-muted">{passoCobranca(ct.periodicidade) > 1 ? ` · ${textoFrequencia(passoCobranca(ct.periodicidade))}` : "/mês"}</span></span>
                </div>
              </Link>
              <AcoesDaLinha ct={ct} podeEditar={podeEditar} />
            </li>
          ))}
        </ul>
        <TabelaPro
          tela="contratos" atributos={{ "data-tabela-contratos": true }}
          ordenacao={{ ativa: sortAtual, dir: dirAtual, onOrdenar: ordenarPor }}
          barra={massa ? <BarraAcoesMassa lugar="tabela" antes={<AtualizarSelecionados contratos={escolhidos} />} /> : undefined}
          barraDireita={
            <span className="flex items-center gap-3 min-w-0">
              {/* O que a lista mostra agora (com os filtros), em R$ por mês e por ano */}
              <span className="flex items-center gap-3 shrink-0 text-[13px]" data-somas-filtradas>
                <span>{total === 1 ? "1 filtrado" : `${total} filtrados`}</span>
                <span className="tabular-nums" title="O que a lista mostra, equivalente por mês">{formatarMoeda(somaMensalFiltrada)}<span className="text-ink-muted">/mês</span></span>
                <span className="tabular-nums" title="O que a lista mostra, equivalente por ano">{formatarMoeda(somaAnualFiltrada)}<span className="text-ink-muted">/ano</span></span>
              </span>
            </span>
          }
          colunas={[
            ...(massa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxPagina />, classe: "pl-3" }] : []),
            { id: "inicio", titulo: "Data de início", ordenar: "dataInicio", largura: 124 },
            { id: "numero", titulo: "Número", ordenar: "numero", obrigatoria: true, largura: 120 },
            { id: "cliente", titulo: "Cliente", ordenar: "cliente", minimo: 200, classe: "truncate" },
            // 1366: as colunas do dia a dia à vista; Frequência, Valor/ano e Próxima OS ligam no menu Colunas
            { id: "frequencia", titulo: "Frequência", largura: 128, oculta: true },
            { id: "valor", titulo: "Valor da cobrança", ordenar: "valorMensal", largura: 172, alinhar: "direita" },
            { id: "ano", titulo: "Valor/ano", largura: 124, alinhar: "direita", oculta: true },
            ...(veCobrancas ? [{ id: "proximoVencimento", titulo: "Próximo vencimento", dica: "A cobrança em aberto mais antiga do contrato (a previsão ou a conta já liberada).", largura: 172 }] : []),
            { id: "fim", titulo: "Data de término", ordenar: "dataFim", largura: 150 },
            { id: "progresso", titulo: "Progresso", dica: "Quanto da vigência já passou, do início ao término.", largura: 120, oculta: true },
            { id: "status", titulo: "Situação", ordenar: "status", largura: 176 },
            { id: "proximaOs", titulo: "Próxima OS", largura: 160, classe: "truncate", oculta: true },
            ...(podeEditar ? [{ id: "acoes", titulo: "Ações", fixa: true, grudada: true, largura: 56, semTitulo: true, alinhar: "direita" as const, classe: "py-0.5" }] : []),
          ]}
          linhas={contratos.map((ct) => ({
            id: ct.id, atributos: { "data-contrato": ct.id }, href: `/contratos/${ct.id}`,
            classe: cn(ct.vencido && "bg-atrasado-claro/60 hover:bg-atrasado-claro", (ct.status === "ENCERRADO" || ct.status === "CANCELADO") && "opacity-60"),
            titulos: { cliente: ct.cliente, fim: ct.dataFim ? undefined : "Sem data de fim: vigência indeterminada" },
            celulas: {
              sel: massa ? <CheckboxLinha id={ct.id} rotulo={ct.numero} /> : null,
              numero: <Link prefetch={false} href={`/contratos/${ct.id}`} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{ct.numero}</Link>,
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
              proximoVencimento: <ProximoVencimento pv={ct.proximoVencimento ?? null} hoje={hoje} />,
              fim: <Termino ct={ct} hoje={hoje} />,
              progresso: <Progresso ct={ct} hoje={hoje} />,
              status: ct.vencido
                ? <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-atrasado-claro text-atrasado-texto whitespace-nowrap">Vencido</span>
                : ct.vencendo
                ? <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-atencao-claro text-atencao-texto whitespace-nowrap">Vencendo</span>
                : <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap", COR_STATUS[ct.status])}>{LABELS_STATUS[ct.status] ?? ct.status}</span>,
              proximaOs: ct.proximaOs
                ? <Link prefetch={false} href={`/ordens/${ct.proximaOs.id}`} className="text-xs text-primary-600 hover:underline">{ct.proximaOs.numero}{ct.proximaOs.previsaoConclusao ? ` · ${formatarData(ct.proximaOs.previsaoConclusao)}` : ""}</Link>
                : <span className="text-xs text-ink-subtle">—</span>,
              acoes: podeEditar ? <AcoesDaLinha ct={ct} podeEditar /> : null,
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

const ICONE_ACAO: Record<IdAcaoContrato, typeof RefreshCw> = { renovar: RefreshCw, atualizar: Pencil, encerrar: FileCheck };

/** O menu da linha: cada ação abre a ficha já no diálogo dela (lib/contratos/acoes-linha) */
function AcoesDaLinha({ ct, podeEditar }: { ct: ContratoView; podeEditar: boolean }) {
  const acoes = acoesDaLinhaContrato(ct, { podeEditar });
  if (!acoes.length) return null;
  return (
    <MenuAcoes rotulo={`Ações do contrato ${ct.numero}`} dadosGatilho={{ "data-acoes-contrato-linha": ct.id }}>
      {(fechar) => acoes.map((a) => (
        <ItemMenu key={a.id} id={a.id} icone={ICONE_ACAO[a.id]} href={a.href} onClick={fechar} dados={{ "data-acao-contrato": a.id }}>{a.rotulo}</ItemMenu>
      ))}
    </MenuAcoes>
  );
}

/** Encerrado e cancelado não têm mais prazo correndo: sem "Restam" nem barra */
const encerrado = (status: string) => status === "ENCERRADO" || status === "CANCELADO";

/** Próximo vencimento: a data da cobrança em aberto mais antiga; vencida, em vermelho */
function ProximoVencimento({ pv, hoje }: { pv: ContratoView["proximoVencimento"] | null; hoje: string }) {
  if (!pv) return <span className="text-xs text-ink-subtle">—</span>;
  const atrasada = pv.data.slice(0, 10) < hoje;
  return (
    <span className={cn(PLANILHA.data, atrasada ? "text-atrasado-texto font-medium" : "text-ink")} data-proximo-vencimento={pv.data.slice(0, 10)}
      title={`${atrasada ? "Vencida" : "Vence"} em ${formatarData(pv.data)}: ${formatarMoeda(pv.valor)}`}>
      {formatarData(pv.data)}
    </span>
  );
}

/** Término: a data do fim e, embaixo, quanto falta ("Restam 5 meses"); em amarelo perto do fim, vermelho vencido */
function Termino({ ct, hoje }: { ct: ContratoView; hoje: string }) {
  if (!ct.dataFim) return <span className={cn(PLANILHA.data, PLANILHA.apagado)} data-termino="indeterminado">Indeterminado</span>;
  const restante = encerrado(ct.status) ? null : textoRestante(ct.dataFim.slice(0, 10), hoje);
  return (
    <span className="flex flex-col items-start gap-0.5" data-termino={ct.dataFim.slice(0, 10)}>
      <span className={cn(PLANILHA.data, ct.vencido ? "text-atrasado font-medium" : PLANILHA.apagado)}>{formatarData(ct.dataFim)}</span>
      {restante && (
        <span data-restam className={cn("text-[11px] font-semibold px-1.5 py-px rounded-full whitespace-nowrap",
          ct.vencendo ? "bg-atencao-claro text-atencao-texto" : "bg-surface-linha text-ink-muted")}>{restante}</span>
      )}
    </span>
  );
}

/** Progresso da vigência (como no Field): a barra com a fração do prazo já corrida */
function Progresso({ ct, hoje }: { ct: ContratoView; hoje: string }) {
  const p = encerrado(ct.status) ? null : progressoDaVigencia(ct.dataInicio.slice(0, 10), ct.dataFim?.slice(0, 10), hoje);
  if (!p) return <span className="text-xs text-ink-subtle">—</span>;
  const cor = ct.vencido ? "bg-atrasado" : ct.vencendo ? "bg-atencao" : "bg-acento";
  return (
    <span className="flex items-center gap-2" data-progresso={p.pct} title={`${p.pct}% da vigência: dia ${p.decorridos} de ${p.total}`}>
      <span className="h-1.5 flex-1 rounded-full bg-surface-linha overflow-hidden" role="progressbar" aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso da vigência">
        <span className={cn("block h-full rounded-full", cor)} style={{ width: `${p.pct}%` }} />
      </span>
      <span className="text-[11px] tabular-nums text-ink-muted w-8 text-right">{p.pct}%</span>
    </span>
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
  // CO-20: as mesmas frequências que o formulário do contrato aceita (Semanal e Quinzenal não existem lá)
  const frequencias = PERIODICIDADES_COBRANCA.map((value) => ({ value, label: LABELS_PERIODICIDADE[value] ?? value }));
  const rotuloDe = (ops: { value: string; label: string }[], v: string) => ops.find((o) => o.value === v)?.label ?? v;
  const largo = "w-full max-w-none";
  const reais = (v: string) => formatarMoeda(Number(v));
  return [
    {
      id: "status", label: "Situação", params: ["status"], etiqueta: () => `Situação: ${rotuloDe(status, get("status"))}`,
      render: () => <SelectFiltro valor={get("status")} onChange={(v) => navegar({ status: v || null })} vazio="Todas as situações" rotulo="Situação" className={largo} opcoes={status} />,
    },
    {
      id: "frequencia", label: "Frequência", params: ["frequencia"], etiqueta: () => `Frequência: ${rotuloDe(frequencias, get("frequencia"))}`,
      render: () => <SelectFiltro valor={get("frequencia")} onChange={(v) => navegar({ frequencia: v || null })} vazio="Toda frequência" rotulo="Frequência" className={largo} opcoes={frequencias} />,
    },
    {
      id: "cliente", label: "Cliente", params: ["clienteId"], etiqueta: () => `Cliente: ${rotuloDe(opcoesClientes, get("clienteId"))}`,
      render: () => <FiltroCliente valor={get("clienteId")} onChange={(v) => navegar({ clienteId: v || null })} escolhidos={opcoesClientes} vazio="Todos os clientes" param="clienteId"
        className={cn("[&>button]:px-2.5 [&>button]:py-1.5", get("clienteId") && "[&>button]:border-primary-300 [&>button]:bg-primary-50/50")} />,
    },
    {
      id: "vigencia", label: "Data de início", params: ["vigenciaInicio", "vigenciaFim"],
      etiqueta: () => `Data de início: ${faixa(get("vigenciaInicio"), get("vigenciaFim"), (v) => formatarData(v))}`,
      render: () => (
        <div className="grid grid-cols-2 gap-2" data-filtro-vigencia>
          <InputData value={get("vigenciaInicio")} onChange={(v) => navegar({ vigenciaInicio: v || null })} aria-label="Data de início: de" title="De" />
          <InputData value={get("vigenciaFim")} onChange={(v) => navegar({ vigenciaFim: v || null })} aria-label="Data de início: até" title="Até" />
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
