"use client";

import { FiltroCliente } from "@/components/clientes/filtro-cliente";
import { CheckboxLinha, CheckboxPagina, useAcoesMassaDisponiveis } from "@/components/acoes-massa/selecao";
import { useEffect, useMemo, useState } from "react";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { useEnderecoNaHora } from "@/components/listagem/use-endereco-na-hora";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { CampoBusca, Paginacao, SelectFiltro, sugerirPorUrl } from "@/components/listagem/listagem-ui";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { Dica } from "@/components/ui/dica";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { DEBOUNCE_BUSCA_MS } from "@/components/listagem/use-listagem-url";
import { useFiltrosLembrados } from "@/components/listagem/use-filtros-lembrados";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { PERIODICIDADES_COBRANCA, passoCobranca, rotuloPeriodicidade, textoFrequencia, FREQUENCIA_OUTRA } from "@/lib/financeiro/contrato-previsao";
import { cn, formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO, LABELS_PERIODICIDADE } from "@/lib/utils";
import { textoPercentual } from "@/lib/contratos/reajuste";
import type { OpcaoBusca } from "@/components/ui/busca-select";
import { AvatarCliente } from "@/components/ui/avatar-cliente";
import { BarChart3, CircleDollarSign, FileCheck, Pencil, Printer, RefreshCw, TrendingUp } from "lucide-react";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { BarraPresa, PaginacaoTopo } from "@/components/listagem/barra-presa";
import { acoesDaLinhaContrato, type IdAcaoContrato } from "@/lib/contratos/acoes-linha";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { AtualizarSelecionados } from "@/components/contratos/atualizar-contratos";
import { ConfigurarCobrancaSelecionados } from "@/components/contratos/configurar-cobranca";
import { InputData } from "@/components/ui/input-data";
import { FiltroBusca, FiltroCanceladosUrl, FiltroTextoUrl, type FiltroDef } from "@/components/listagem/barra-filtros";
import { BotaoNovo, BotoesTopo, CabecalhoLista, MaisAcoes, type AcaoLista } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { FaixaResumo, type ItemFaixa } from "@/components/listagem/faixa-resumo";
import { LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { chaveDiaCivil } from "@/lib/fuso";
import { progressoDaVigencia, textoRestante } from "@/lib/contratos/termino";
import { Button } from "@/components/ui/button";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { ProximoVencimento } from "@/components/contratos/proximo-vencimento";
import { SEM_VENCIMENTOS, textoVencidas, type VencimentosDoContrato } from "@/lib/contratos/proximo-vencimento";
import { etiquetaDeOpcao, etiquetaDeCadastro } from "@/lib/listagem/etiqueta-filtro";

interface ContratoView {
  id: string; numero: string; nome?: string | null; cliente: string; clienteLogo: string | null; periodicidade: string; intervaloMeses?: number | null; valorMensal: number | null;
  dataInicio: string; dataFim: string | null; status: string; vencido: boolean; vencendo: boolean;
  proximaOs: { id: string; numero: string; status: string; previsaoConclusao: string | null } | null;
  /** A Equipe da preventiva: a equipe ou o colaborador */
  equipe?: string | null;
  /** A próxima cobrança em aberto e as vencidas (lib/contratos/proximo-vencimento-server) */
  vencimentos?: VencimentosDoContrato | null;
  /** O reajuste aplicado há pouco (lib/contratos/reajuste-server › DIAS_APLICADOS): o cifrão da linha */
  reajusteRecente?: { em: string; percentual: number; de: number; para: number } | null;
}
/** `diasAviso`: os dias de aviso do fim da vigência da empresa (Configurações › contratoAvisoDias) */
interface Resumo {
  ativos: number; valorMensalTotal: number; valorAnualTotal: number; vencendo: number; vencidos: number; diasAviso: number;
  /** Os cartões do alto: quantidade e soma (equivalente por mês) de cada situação, da empresa inteira */
  cartoes?: Record<CartaoContrato, { q: number; v: number }>;
  /** Ativos que só começam depois deste mês: fora da soma do quadro Ativos */
  porComecar?: { q: number; v: number };
}
type CartaoContrato = "encerrados" | "vencidos" | "vencendo" | "ativos" | "todos";
/** Os quadros do alto, como no Conta Azul, e a situação da URL que cada um liga (sem situação, a lista abre em Ativos) */
const QUADROS = { encerrados: "ENCERRADO", vencendo: "VENCENDO", ativos: "", todos: "TODOS" } as const satisfies Partial<Record<CartaoContrato, string>>;
type Quadro = keyof typeof QUADROS;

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

/** Links antigos com "Ativos" na URL: é o que a lista já abre */
const STATUS_ATIVOS = "ATIVOS";

/** Princípio 7: o que a tela mostra fica no ⓘ do título, não num parágrafo acima da lista. */
// Os dias de aviso da empresa aparecem no atalho "Vencendo" do resumo (resumo.diasAviso); aqui o texto é fixo
const AJUDA = "O valor é o de cada cobrança; ativos são os contratos com situação Ativo ou Em renovação. Vencido é o ativo com a vigência já passada: continua ativo e não encerra sozinho.";

export function ContratosListaClient({ contratos, total, pagina, porPagina, somaMensalFiltrada, somaAnualFiltrada, resumo, opcoesClientes, opcoesServicos = [], opcoesContas = [], opcoesEquipes = [], hoje: hojeProp, veCobrancas = true }: {
  contratos: ContratoView[]; total: number; pagina: number; porPagina: number; somaMensalFiltrada: number; somaAnualFiltrada: number; resumo: Resumo; opcoesClientes: OpcaoBusca[];
  /** Os serviços e as contas que algum contrato usa: as opções dos filtros */
  opcoesServicos?: OpcaoBusca[]; opcoesContas?: OpcaoBusca[]; opcoesEquipes?: OpcaoBusca[];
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
  const { sp, pendente, mudar } = useEnderecoNaHora(pathname);
  const get = (k: string) => sp.get(k) ?? "";
  const sortAtual = get("sort") || "dataInicio";
  const dirAtual = (get("dir") || "desc") as "asc" | "desc";

  const [buscaLocal, setBuscaLocal] = useState(get("busca"));

  /** Muda a URL; qualquer filtro novo volta para a página 1 (só a paginação mantém a página). */
  const setParams = (updates: Record<string, string | null>, manterPagina = false) => mudar(updates, { manterPagina });
  // Filtros lembrados (por usuário e empresa, no dia) e os itens por página preferidos: o hook único das listas
  useFiltrosLembrados("contratos");
  const sugerir = useMemo(() => sugerirPorUrl("/api/listas/sugestoes?lista=contratos"), []);

  useEffect(() => { const t = setTimeout(() => { if (buscaLocal !== get("busca")) setParams({ busca: buscaLocal || null }); }, DEBOUNCE_BUSCA_MS); return () => clearTimeout(t); /* eslint-disable-next-line */ }, [buscaLocal]);

  function ordenarPor(campo: string) {
    if (sortAtual === campo) setParams({ dir: dirAtual === "asc" ? "desc" : "asc" });
    else setParams({ sort: campo, dir: "asc" });
  }
  function limpar() { setBuscaLocal(""); router.replace(get("por") ? `${pathname}?por=${get("por")}` : pathname, { scroll: false }); }

  const filtros = filtrosContratos({ get, navegar: setParams, diasAviso: resumo.diasAviso, hoje, opcoesClientes, opcoesServicos, opcoesContas, opcoesEquipes });

  // Os quadros do alto, como no Conta Azul: a quantidade e a soma por mês de cada situação; o clique abre a lista dela
  const status = get("status") === STATUS_ATIVOS ? "" : get("status");
  const comCancelados = !status && get("cancelados") === "1";
  const quadroAtivo = comCancelados ? "" : (Object.keys(QUADROS) as Quadro[]).find((k) => QUADROS[k] === status) ?? "";
  // O quadro marcado já diz a situação: a etiqueta fica para as que não têm quadro (Vencido, Suspenso…)
  const etiquetas = quadroAtivo ? filtros.filter((f) => f.id !== "status") : filtros;
  const c = resumo.cartoes ?? {
    encerrados: { q: 0, v: 0 }, vencidos: { q: resumo.vencidos, v: 0 }, vencendo: { q: resumo.vencendo, v: 0 },
    ativos: { q: resumo.ativos, v: resumo.valorMensalTotal }, todos: { q: resumo.ativos, v: resumo.valorMensalTotal },
  };
  const faixa: ItemFaixa[] = [
    { id: "encerrados", rotulo: "Encerrados", v: c.encerrados.v, q: c.encerrados.q, cor: "text-atrasado-texto", dica: "Contratos com a situação Encerrado. O valor é a soma por mês." },
    {
      id: "vencendo", rotulo: "Próximos do término", v: c.vencendo.v, q: c.vencendo.q, cor: "text-atencao-texto",
      dica: `Contratos ativos que terminam nos próximos ${resumo.diasAviso} dias (os dias de aviso da empresa, em Configurações).`,
    },
    {
      id: "ativos", rotulo: "Ativos", v: c.ativos.v, q: c.ativos.q, cor: "text-ok-texto",
      dica: dicaDosAtivos(resumo, c.vencidos.q),
    },
    { id: "todos", rotulo: "Todos", v: c.todos.v, q: c.todos.q, cor: "text-acento", dica: "Todos os contratos, menos os cancelados. A soma é o equivalente por mês do valor de cada cobrança." },
  ];
  const escolherQuadro = (id: string) => setParams({ status: QUADROS[id as Quadro] || null, cancelados: null });

  // Mais ações: o Relatório (antes um botão no alto) e os Reajustes a aplicar (de quem edita contrato)
  const maisAcoes: AcaoLista[] = [
    { id: "relatorio", rotulo: "Relatório de manutenções", icone: BarChart3, href: "/contratos/relatorio", dados: { "data-ir-relatorio": "" } },
    ...(pode("contratos", "editar") ? [{ id: "reajustes", rotulo: "Reajustes a aplicar", icone: TrendingUp, href: "/contratos/reajustes", dados: { "data-ir-reajustes": "" } } satisfies AcaoLista] : []),
  ];

  const imprimir: AcaoLista = { id: "imprimir", rotulo: "Imprimir", icone: Printer, onClick: () => window.setTimeout(() => window.print(), 0) };
  const escolhidos = contratos.map((ct) => ({ id: ct.id, numero: ct.numero, cliente: ct.cliente }));

  const campoBusca = (atalho = true) => (
    <CampoBusca
      valor={buscaLocal} onChange={setBuscaLocal} placeholder="Pesquisar" rotulo="Pesquisar por número ou cliente"
      sugerir={sugerir} onEscolher={(s) => s.href && router.push(s.href)} carregando={pendente} atalho={atalho}
    />
  );
  // Nada na lista: a empresa sem contrato começa por Novo contrato; a pesquisa em Ativos pode seguir para todos
  const filtrado = !!buscaLocal || filtros.some((f) => f.params.some((k) => get(k)));
  const emTodos = () => setParams({ status: QUADROS.todos });
  const vazio = contratos.length > 0 ? null : c.todos.q === 0 ? (
    <PrimeiraVez frase="Nenhum contrato cadastrado." acao={podeCriar && <AcaoVazio rotulo="Novo contrato" href="/contratos/novo" />} />
  ) : !filtrado && status !== QUADROS.todos ? (
    <SemResultado frase="Nenhum contrato nesta situação." rotulo="Pesquisar em todos os contratos" onLimpar={emTodos} />
  ) : (
    <SemResultado busca={buscaLocal} onLimpar={limpar}
      acao={status !== QUADROS.todos && <Button type="button" variant="ghost" size="sm" onClick={emTodos} data-procurar-em-todos>Pesquisar em todos os contratos</Button>} />
  );
  const temReajusteRecente = contratos.some((ct) => ct.reajusteRecente);

  return (
    <div className="space-y-3">
      <div data-topo-contratos>
      <CabecalhoLista
        titulo="Contratos" ajuda={<Dica texto={AJUDA} rotulo="Contratos" lado="direita" />} total={total} carregando={pendente}
        filtros={<BotoesTopo botoes={[imprimir]} />}
        maisAcoes={<MaisAcoes acoes={maisAcoes} soCelular={[imprimir]} />}
        novo={podeCriar ? <BotaoNovo rotulo="Novo contrato" href="/contratos/novo" dados={{ "data-novo-contrato": "" }} /> : null}
      />
      {/* No celular, o campo já diz Pesquisar: o rótulo fica para o leitor de tela */}
      <LinhaPesquisa className="mt-3 max-sm:[&_[data-busca-caixa]>span:first-child]:sr-only" busca={campoBusca()} maisFiltros={<BotaoFiltros tela="contratos" filtros={filtros} navegar={setParams} />} />
      </div>
      <BarraPresa filtros="[data-topo-contratos]" busca={campoBusca(false)} periodo={null}
        paginas={<PaginacaoTopo total={total} pagina={pagina} porPagina={porPagina} onNavegar={setParams} alta />} />
      <FiltrosAplicados filtros={etiquetas} navegar={setParams} />
      <PainelDaLista>
      <FaixaResumo itens={faixa} ativo={quadroAtivo} onEscolher={escolherQuadro} unidade={["contrato", "contratos"]} quantidadeNoRotulo />
      {/* O vencido continua ativo até alguém renovar ou encerrar: não tem quadro próprio, mas não some da vista */}
      {c.vencidos.q > 0 && status !== "VENCIDO" && (
        <button type="button" onClick={() => setParams({ status: "VENCIDO", cancelados: null })} className="text-sm font-medium text-left text-atrasado-texto hover:underline print:hidden" data-ver-vencidos>
          {c.vencidos.q === 1 ? "1 contrato ativo com a vigência vencida" : `${c.vencidos.q} contratos ativos com a vigência vencida`}
          {c.vencidos.v > 0 && <span className="font-normal" data-soma-vencidos>: {formatarMoeda(c.vencidos.v)} por mês, fora da soma</span>}
        </button>
      )}

      {/* Sem overflow-hidden: o cabeçalho da tabela fica preso no alto ao rolar */}
      <div className="card">
        <div className={cn("transition-opacity", pendente && "opacity-60")} aria-busy={pendente}>
        {/* Celular: Ordenar, Selecionar a página e um cartão por contrato */}
        {vazio && <div className="md:hidden">{vazio}</div>}
        {!vazio && <LugarBarraCartoes tela="contratos" className="md:hidden" />}
        <ul className="md:hidden divide-y divide-surface-border" data-cartoes>
          {contratos.map((ct) => (
            <li key={ct.id} data-cartao={ct.id} className={cn("flex items-start gap-3 px-4 py-3", (ct.status === "ENCERRADO" || ct.status === "CANCELADO") && "opacity-60")}>
              {massa && <span className="pt-0.5"><CheckboxLinha id={ct.id} rotulo={ct.numero} /></span>}
              <Link prefetch={false} href={`/contratos/${ct.id}`} className="min-w-0 flex-1">
                <p className="text-sm"><span className="font-mono font-semibold text-primary-600">{ct.numero}</span> <span className="text-ink font-medium">{ct.cliente}</span></p>
                {ct.nome && <p className="text-sm text-ink break-words" data-nome-contrato>{ct.nome}</p>}
                {ct.equipe && <p className="text-xs text-ink-muted" data-equipe-cartao>{ct.equipe}</p>}
                <p className="text-xs text-ink-muted">{rotuloPeriodicidade(ct)} · {ct.dataFim ? `até ${formatarData(ct.dataFim)}` : "indeterminado"}{ct.vencimentos?.proximo ? ` · vence ${formatarData(ct.vencimentos.proximo.data)}` : ""}{ct.vencimentos?.vencidas && <span className="font-medium text-atrasado-texto"> · {textoVencidas(ct.vencimentos.vencidas.quantidade)}</span>}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  {ct.vencido ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-atrasado-claro text-atrasado-texto">Vencido</span>
                    : ct.vencendo ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-atencao-claro text-atencao-texto">Vencendo</span>
                    : <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded-full", COR_STATUS[ct.status])}>{LABELS_STATUS[ct.status] ?? ct.status}</span>}
                  <span className="ml-auto text-sm font-semibold text-ink">{formatarMoeda(ct.valorMensal)}<span className="text-xs font-normal text-ink-muted">{passoCobranca(ct) > 1 ? ` · ${textoFrequencia(passoCobranca(ct))}` : "/mês"}</span></span>
                </div>
              </Link>
              {ct.reajusteRecente && <CifraoReajuste r={ct.reajusteRecente} />}
              <AcoesDaLinha ct={ct} podeEditar={podeEditar} />
            </li>
          ))}
        </ul>
        <TabelaPro
          tela="contratos" colunasNoCabecalho atributos={{ "data-tabela-contratos": true }} cabecalhoPreso vazia={vazio}
          ordenacao={{ ativa: sortAtual, dir: dirAtual, onOrdenar: ordenarPor }}
          barra={massa ? <BarraAcoesMassa lugar="tabela" antes={<><AtualizarSelecionados contratos={escolhidos} /><ConfigurarCobrancaSelecionados /></>} /> : undefined}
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
            // Só ocupa lugar quando algum contrato da página tem nome
            ...(contratos.some((ct) => ct.nome) ? [{ id: "nome", titulo: "Nome", largura: 180, classe: "truncate" }] : []),
            { id: "cliente", titulo: "Cliente", ordenar: "cliente", minimo: 200, classe: "truncate" },
            // 1366: as colunas do dia a dia à vista; Frequência, Valor/ano e Próxima OS ligam no menu Colunas
            { id: "frequencia", titulo: "Frequência", largura: 128, oculta: true },
            { id: "ano", titulo: "Valor/ano", largura: 124, alinhar: "direita", oculta: true },
            ...(veCobrancas ? [{ id: "proximoVencimento", titulo: "Próximo vencimento", dica: "A próxima cobrança em aberto, de hoje em diante. As que já venceram aparecem embaixo, em vermelho.", largura: 172 }] : []),
            { id: "fim", titulo: "Data de término", ordenar: "dataFim", largura: 212 },
            { id: "progresso", titulo: "Progresso", dica: "Quanto da vigência já passou, da data de início à data de término.", largura: 120, oculta: true },
            { id: "valor", titulo: "Valor (R$)", ordenar: "valorMensal", largura: 124, alinhar: "direita", dica: "O valor de cada cobrança." },
            { id: "status", titulo: "Situação", ordenar: "status", largura: 132 },
            { id: "equipe", titulo: "Equipe", dica: "A Equipe da preventiva do contrato.", largura: 136, classe: "truncate" },
            { id: "proximaOs", titulo: "Próxima OS", largura: 160, classe: "truncate", oculta: true },
            ...(podeEditar || temReajusteRecente ? [{ id: "acoes", titulo: "Ações", fixa: true, grudada: true, largura: temReajusteRecente ? 128 : 100, semTitulo: true, alinhar: "direita" as const, classe: "py-0.5" }] : []),
          ]}
          linhas={contratos.map((ct) => ({
            id: ct.id, atributos: { "data-contrato": ct.id }, href: `/contratos/${ct.id}`,
            classe: (ct.status === "ENCERRADO" || ct.status === "CANCELADO") ? "opacity-60" : undefined,
            titulos: { cliente: ct.cliente, equipe: ct.equipe ?? undefined, fim: ct.dataFim ? undefined : "Sem data de término: vigência indeterminada" },
            celulas: {
              sel: massa ? <CheckboxLinha id={ct.id} rotulo={ct.numero} /> : null,
              numero: <Link prefetch={false} href={`/contratos/${ct.id}`} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{ct.numero}</Link>,
              nome: ct.nome ? <span title={ct.nome} data-nome-contrato>{ct.nome}</span> : <span className="text-ink-subtle">—</span>,
              cliente: (
                <span className="flex items-center gap-2 min-w-0">
                  <AvatarCliente nome={ct.cliente} logoUrl={ct.clienteLogo} size={24} />
                  <span className={cn(PLANILHA.nome, "truncate")}>{ct.cliente}</span>
                </span>
              ),
              frequencia: <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap", COR_FREQ[ct.periodicidade])}>{rotuloPeriodicidade(ct)}</span>,
              valor: (
                <span className={PLANILHA.numero}>
                  {ct.valorMensal != null ? valorSemMoeda(ct.valorMensal) : "—"}
                  {passoCobranca(ct) > 1 && <span className="block text-[11px] font-normal text-ink-muted">{textoFrequencia(passoCobranca(ct))}</span>}
                </span>
              ),
              ano: <span className={cn(PLANILHA.numero, PLANILHA.apagado)}>{ct.valorMensal != null ? formatarMoeda(ct.valorMensal * 12 / passoCobranca(ct)) : "—"}</span>,
              inicio: <span className={cn(PLANILHA.apagado, PLANILHA.data)}>{formatarData(ct.dataInicio)}</span>,
              proximoVencimento: <ProximoVencimento v={ct.vencimentos ?? SEM_VENCIMENTOS} />,
              fim: <Termino ct={ct} hoje={hoje} />,
              progresso: <Progresso ct={ct} hoje={hoje} />,
              status: ct.vencido
                ? <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-atrasado-claro text-atrasado-texto whitespace-nowrap">Vencido</span>
                : ct.vencendo
                ? <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-atencao-claro text-atencao-texto whitespace-nowrap">Vencendo</span>
                : <span className={cn("text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap", COR_STATUS[ct.status])}>{LABELS_STATUS[ct.status] ?? ct.status}</span>,
              equipe: ct.equipe ? <span className="text-ink">{ct.equipe}</span> : <span className="text-ink-subtle">—</span>,
              proximaOs: ct.proximaOs
                ? <LinkSePode prefetch={false} href={`/ordens/${ct.proximaOs.id}`} className="text-xs text-primary-600 hover:underline">{ct.proximaOs.numero}{ct.proximaOs.previsaoConclusao ? ` · ${formatarData(ct.proximaOs.previsaoConclusao)}` : ""}</LinkSePode>
                : <span className="text-xs text-ink-subtle">—</span>,
              acoes: (
                <span className="inline-flex items-center justify-end gap-1.5">
                  {ct.reajusteRecente && <CifraoReajuste r={ct.reajusteRecente} />}
                  {podeEditar && <AcoesComBotao><AcoesDaLinha ct={ct} podeEditar /></AcoesComBotao>}
                </span>
              ),
            },
          }))}
        />
        </div>
        <div className="px-4 py-3 border-t border-surface-border">
          <Paginacao total={total} pagina={pagina} porPagina={porPagina} rotulo="contratos" onNavegar={setParams} irPara />
        </div>
      </div>
      </PainelDaLista>
    </div>
  );
}

/** O que a soma do quadro Ativos conta, e o que fica fora dela */
function dicaDosAtivos(r: Resumo, vencidos: number): string {
  const futuros = r.porComecar?.q ? ` ${r.porComecar.q === 1 ? "1 começa" : `${r.porComecar.q} começam`} depois deste mês (${formatarMoeda(r.porComecar.v)} por mês).` : "";
  const fora = vencidos || futuros ? " Fora da soma, porque não cobram neste mês:" : "";
  return `Contratos com a situação Ativo ou Em renovação. Cobram ${formatarMoeda(r.valorMensalTotal)} por mês, ${formatarMoeda(r.valorAnualTotal)} por ano.${fora}${vencidos ? ` ${vencidos} com a vigência vencida.` : ""}${futuros}`;
}

const ICONE_ACAO: Record<IdAcaoContrato, typeof RefreshCw> = { renovar: RefreshCw, editar: Pencil, atualizar: TrendingUp, encerrar: FileCheck };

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

/** O cifrão, como no Conta Azul: o contrato teve reajuste há pouco (quanto era, quanto ficou e quando) */
function CifraoReajuste({ r }: { r: NonNullable<ContratoView["reajusteRecente"]> }) {
  const texto = `Reajustado em ${formatarData(r.em)}: ${formatarMoeda(r.de)} para ${formatarMoeda(r.para)} (${textoPercentual(r.percentual)})`;
  return <span role="img" aria-label={texto} title={texto} className="inline-flex shrink-0 p-1 text-ok-texto" data-reajuste-recente><CircleDollarSign className="w-4 h-4" aria-hidden /></span>;
}

/** Encerrado e cancelado não têm mais prazo correndo: sem "Restam" nem barra */
const encerrado = (status: string) => status === "ENCERRADO" || status === "CANCELADO";

/** Término: a data do fim e, embaixo, quanto falta ("Restam 5 meses"); em amarelo perto do fim, vermelho vencido */
function Termino({ ct, hoje }: { ct: ContratoView; hoje: string }) {
  if (!ct.dataFim) return <span className={cn(PLANILHA.data, PLANILHA.apagado)} data-termino="indeterminado">Indeterminado</span>;
  const restante = encerrado(ct.status) ? null : textoRestante(ct.dataFim.slice(0, 10), hoje);
  return (
    // Na mesma linha da data: a linha da tabela fica baixa. Coluna estreita: o selo desce
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5" data-termino={ct.dataFim.slice(0, 10)}>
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

/** `?status=INATIVO` de link guardado: a lista ainda filtra por ele, mas a tela não o oferece */
const INATIVO_ANTIGO = { value: "INATIVO", label: "Suspenso, Encerrado ou Cancelado" };
const OPCOES_STATUS = (diasAviso: number) => [
  { value: "TODOS", label: "Todas, menos as canceladas" },
  { value: "ATIVO", label: "Ativo" },
  { value: "AGUARDANDO_ASSINATURA", label: "Aguardando assinatura" },
  { value: "SUSPENSO", label: "Suspenso" },
  { value: "EM_RENOVACAO", label: "Em renovação" },
  { value: "ENCERRADO", label: "Encerrado" },
  { value: "CANCELADO", label: "Cancelado" },
  { value: "VENCENDO", label: `Próximos do término (${diasAviso} dias)` },
  { value: "VENCIDO", label: "Vencido" },
];

/** "de 01/02/2026 até 31/03/2026", "a partir de …", "até …" */
function faixa(de: string, ate: string, fmt: (v: string) => string) {
  if (de && ate) return `de ${fmt(de)} até ${fmt(ate)}`;
  return de ? `a partir de ${fmt(de)}` : `até ${fmt(ate)}`;
}

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const OPCOES_ANIVERSARIO = MESES.map((label, i) => ({ value: String(i + 1), label }));
/** "2026-12" → "Dezembro de 2026" */
const rotuloDoMes = (chave: string) => (MESES[Number(chave.slice(5, 7)) - 1] ? `${MESES[Number(chave.slice(5, 7)) - 1]} de ${chave.slice(0, 4)}` : chave);
/** O mês de agora e os 23 anteriores: dois ciclos de reajuste */
const mesesParaTras = (hoje: string, n = 24) => Array.from({ length: n }, (_, i) => {
  const chave = new Date(Date.UTC(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)) - 1 - i, 1)).toISOString().slice(0, 7);
  return { value: chave, label: rotuloDoMes(chave) };
});

/**
 * Os filtros do painel Mais filtros. Situação, Frequência, Cliente, Data de início, Valor da cobrança e Cancelados
 * são os de antes, com os mesmos parâmetros na URL; Serviço, Forma de pagamento, Conta de recebimento, Mês do último
 * reajuste e Mês de aniversário são os do Conta Azul. Aplicados, viram etiquetas (FiltrosAplicados).
 */
function filtrosContratos({ get, navegar, diasAviso, hoje, opcoesClientes, opcoesServicos, opcoesContas, opcoesEquipes }: {
  get: (k: string) => string; navegar: (m: Record<string, string | null>) => void; diasAviso: number; hoje: string;
  opcoesClientes: OpcaoBusca[]; opcoesServicos: OpcaoBusca[]; opcoesContas: OpcaoBusca[]; opcoesEquipes: OpcaoBusca[];
}): FiltroDef[] {
  const formas = Object.entries(LABELS_FORMA_PAGAMENTO).map(([value, label]) => ({ value, label }));
  const status = OPCOES_STATUS(diasAviso);
  // CO-20: as mesmas frequências que o formulário do contrato aceita (Semanal e Quinzenal não existem lá)
  const frequencias = [...PERIODICIDADES_COBRANCA.map((value) => ({ value, label: LABELS_PERIODICIDADE[value] ?? value }) as { value: string; label: string }), { value: FREQUENCIA_OUTRA, label: "Outro intervalo" }];
  const largo = "w-full max-w-none";
  const reais = (v: string) => formatarMoeda(Number(v));
  return [
    {
      id: "status", label: "Situação", params: ["status"], etiqueta: () => etiquetaDeOpcao("Situação", get("status"), [...status, INATIVO_ANTIGO]),
      render: () => <SelectFiltro valor={get("status") === STATUS_ATIVOS ? "" : get("status")} onChange={(v) => navegar({ status: v || null })} vazio="Ativos (Ativo e Em renovação)" rotulo="Situação" className={largo} opcoes={status} />,
    },
    {
      id: "frequencia", label: "Frequência", params: ["frequencia"], etiqueta: () => etiquetaDeOpcao("Frequência", get("frequencia"), { ...LABELS_PERIODICIDADE, [FREQUENCIA_OUTRA]: "Outro intervalo" }),
      render: () => <SelectFiltro valor={get("frequencia")} onChange={(v) => navegar({ frequencia: v || null })} vazio="Todas as frequências" rotulo="Frequência" className={largo} opcoes={frequencias} />,
    },
    {
      id: "cliente", label: "Cliente", params: ["clienteId"], etiqueta: () => etiquetaDeCadastro("Cliente", get("clienteId"), opcoesClientes),
      render: () => <FiltroCliente valor={get("clienteId")} onChange={(v) => navegar({ clienteId: v || null })} escolhidos={opcoesClientes} vazio="Todos os clientes" param="clienteId"
        className={cn("[&>button]:px-2.5 [&>button]:py-1.5", get("clienteId") && "[&>button]:border-primary-300 [&>button]:bg-primary-50/50")} />,
    },
    {
      id: "servico", label: "Serviço", params: ["servicoId"], etiqueta: () => etiquetaDeCadastro("Serviço", get("servicoId"), opcoesServicos),
      render: () => <FiltroBusca valor={get("servicoId")} onChange={(v) => navegar({ servicoId: v || null })} opcoes={opcoesServicos} rotulo="Serviço" vazio="Todos os serviços" param="servicoId" />,
    },
    {
      id: "forma", label: "Forma de pagamento", params: ["formaPagamento"], etiqueta: () => etiquetaDeOpcao("Forma de pagamento", get("formaPagamento"), formas),
      render: () => <SelectFiltro valor={get("formaPagamento")} onChange={(v) => navegar({ formaPagamento: v || null })} vazio="Todas as formas" rotulo="Forma de pagamento" className={largo} opcoes={formas} />,
    },
    // Quem não vê o financeiro não recebe os nomes das contas: sem o filtro
    ...(opcoesContas.length ? [{
      id: "conta", label: "Conta de recebimento", params: ["contaBancariaId"], etiqueta: () => etiquetaDeCadastro("Conta de recebimento", get("contaBancariaId"), opcoesContas),
      render: () => <FiltroBusca valor={get("contaBancariaId")} onChange={(v) => navegar({ contaBancariaId: v || null })} opcoes={opcoesContas} rotulo="Conta de recebimento" vazio="Todas as contas" param="contaBancariaId" />,
    } satisfies FiltroDef] : []),
    {
      id: "equipe", label: "Equipe", params: ["equipeId"], etiqueta: () => etiquetaDeCadastro("Equipe", get("equipeId"), opcoesEquipes),
      render: () => <FiltroBusca valor={get("equipeId")} onChange={(v) => navegar({ equipeId: v || null })} opcoes={opcoesEquipes} rotulo="Equipe" vazio="Todas as equipes" param="equipeId" />,
    },
    {
      id: "ultimoReajuste", label: "Mês do último reajuste", params: ["ultimoReajuste"], etiqueta: () => `Último reajuste: ${rotuloDoMes(get("ultimoReajuste"))}`,
      render: () => <SelectFiltro valor={get("ultimoReajuste")} onChange={(v) => navegar({ ultimoReajuste: v || null })} vazio="Qualquer mês" rotulo="Mês do último reajuste" className={largo} opcoes={mesesParaTras(hoje)} />,
    },
    {
      id: "aniversario", label: "Mês de aniversário do contrato", params: ["aniversario"], etiqueta: () => etiquetaDeOpcao("Aniversário", get("aniversario"), OPCOES_ANIVERSARIO),
      render: () => <SelectFiltro valor={get("aniversario")} onChange={(v) => navegar({ aniversario: v || null })} vazio="Qualquer mês" rotulo="Mês de aniversário do contrato" className={largo} opcoes={OPCOES_ANIVERSARIO} />,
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
      id: "termino", label: "Data de término", params: ["terminoDe", "terminoAte"],
      etiqueta: () => `Data de término: ${faixa(get("terminoDe"), get("terminoAte"), (v) => formatarData(v))}`,
      render: () => (
        <div className="grid grid-cols-2 gap-2" data-filtro-termino>
          <InputData value={get("terminoDe")} onChange={(v) => navegar({ terminoDe: v || null })} aria-label="Data de término: de" title="De" />
          <InputData value={get("terminoAte")} onChange={(v) => navegar({ terminoAte: v || null })} aria-label="Data de término: até" title="Até" />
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
