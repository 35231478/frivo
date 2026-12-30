"use client";

/**
 * Folha do mês (docs/folha-no-financeiro.md): a tela única de quem fecha a folha. A lista segue Contas a pagar; clicar na
 * pessoa abre o mês dela, e a prévia, o vale e a baixa abrem por cima, sem sair daqui.
 */
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, Camera, FileUp, HandCoins, LockOpen, Plus, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmar, toast } from "@/components/ui/avisos";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { AcaoSelecao, BarraSelecao } from "@/components/listagem/barra-selecao";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { FaixaResumo, type ItemFaixa } from "@/components/listagem/faixa-resumo";
import { LinhaPesquisa } from "@/components/listagem/linha-pesquisa";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { BarraPeriodo, type PeriodoTela } from "@/components/listagem/periodo-cards";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { TabelaPro, type ColunaPro, type LinhaPro } from "@/components/listagem/tabela-pro";
import { AcoesLote, BaixaEmLote } from "@/components/financeiro/acoes-lote";
import { ContaPagarAcoes } from "@/components/financeiro/conta-pagar-acoes";
import { AvisoMesFechado } from "@/components/financeiro/detalhe/aviso-mes-fechado";
import { DetalheContaPagar } from "@/components/financeiro/detalhe/detalhe-conta-pagar";
import { useDetalheNaUrl } from "@/components/financeiro/detalhe/use-detalhe-na-url";
import { fecharNoServidor, MOTIVO_SEM_DADOS } from "@/components/folha/fechar-mes";
import { ImportarContracheques } from "@/components/folha/importar-contracheques";
import { NovoVale } from "@/components/folha/novo-vale";
import { PessoaNoMes } from "@/components/folha/pessoa-do-mes";
import { PreviaFolha } from "@/components/folha/previa-folha";
import { ReabrirFolha } from "@/components/folha/reabrir-folha";
import { SeloSituacao } from "@/components/folha/selo-situacao";
import { chaveNome } from "@/lib/empresa/padroes";
import { motivoAcaoApagada } from "@/lib/financeiro/acoes-lote";
import { rotuloCompetencia } from "@/lib/folha/calculo";
import { MSG_FOLHA_FECHADA } from "@/lib/folha/contracheque/previa";
import { DEFINICAO } from "@/lib/folha/financeiro";
import { filtrarFolha } from "@/lib/folha/lista";
import { HREF_CONFIGURAR_FOLHA, hrefFolhaDoMes, totaisDoMes, type ContaDoMes, type PessoaDoMes } from "@/lib/folha/mes";
import type { ContaDaLista, FolhaDoMes } from "@/lib/folha/mes-server";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { plural } from "@/lib/texto/plural";
import { cn, formatarMoeda } from "@/lib/utils";

const TELA = "folha-do-mes";
const TOPO = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors";
const GRUPO = { PESSOAS: "Colaboradores", ENCARGOS: "Guias", BENEFICIOS: "Benefícios" } as const;
const nomeDaConta = ({ linha: l }: ContaDoMes) => (l.colaboradorId ? l.favorecido : DEFINICAO[l.item].rotulo);
const detalheDaConta = ({ linha: l }: ContaDoMes) => (l.colaboradorId ? DEFINICAO[l.item].rotulo : [l.favorecido, l.pessoas > 1 && plural(l.pessoas, "colaborador", "colaboradores")].filter(Boolean).join(" · "));

type Props = { dados: FolhaDoMes; periodo: PeriodoTela; contaPadraoId: string | null };

export function FolhaDoMesView(p: Props) {
  const ids = useMemo(() => p.dados.contas.map((c) => c.id), [p.dados.contas]);
  return <SelecaoLinhasProvider idsPagina={ids}><Tela {...p} /></SelecaoLinhasProvider>;
}

function Tela({ dados, periodo, contaPadraoId }: Props) {
  const router = useRouter(), rota = usePathname();
  const { pode, somenteLeitura } = usePermissoes();
  const podePagar = pode("financeiro", "fluxoCaixa");
  const { selecionados, limpar, ativa } = useSelecaoLinhas();
  const { id: detalheId, abrir, fechar, painel, abrirPainel, abrirComPainel, fecharPainel } = useDetalheNaUrl();
  const [busca, setBusca] = useState("");
  const [card, setCard] = useState<"PESSOAS" | "CONTAS" | "TOTAL">("TOTAL");
  const [pessoaId, setPessoaId] = useState<string | null>(null);
  const [aberta, setAberta] = useState<"previa" | "vale" | "reabrir" | "baixa" | "contracheques" | null>(null);

  const { competencia, pessoas, outras } = dados;
  const rotulo = rotuloCompetencia(competencia, true);
  const aberto = !dados.fechada && !somenteLeitura;
  const semDados = pessoas.every((p) => p.semDados);
  const semImportar = dados.fechada ? MSG_FOLHA_FECHADA : pessoas.length ? null : "Nenhum colaborador neste mês.";
  const contas = useMemo(() => new Map(dados.contas.map((c) => [c.id, c])), [dados.contas]);
  const pessoa = pessoaId ? pessoas.find((p) => p.id === pessoaId) : undefined;
  const contaDe = (l: PessoaDoMes["linha"]) => (l?.lancada ? contas.get(l.lancada.id) : undefined);

  const doTexto = chaveNome(busca);
  const vePessoas = card === "CONTAS" ? [] : filtrarFolha(pessoas, busca);
  const veOutras = card === "PESSOAS" ? [] : outras.filter((c) => !doTexto || chaveNome(`${nomeDaConta(c)} ${detalheDaConta(c)}`).includes(doTexto));
  const t = totaisDoMes(pessoas, outras);
  const faixa: ItemFaixa[] = [
    { id: "PESSOAS", rotulo: "Colaboradores (R$)", v: t.pessoas, q: pessoas.filter((p) => p.aPagar > 0).length, cor: "text-ink" },
    { id: "CONTAS", rotulo: "Guias e benefícios (R$)", v: t.contas, q: outras.filter((c) => c.aPagar > 0).length, cor: "text-ink" },
    { id: "TOTAL", rotulo: "Total a pagar (R$)", v: t.total, q: [...pessoas, ...outras].filter((x) => x.aPagar > 0).length, cor: "text-acento" },
  ];
  const marcadas = dados.contas.filter((c) => selecionados.has(c.id));
  const lote = marcadas.map((c) => ({ ...c, fornecedor: { nome: c.fornecedor } }));
  const semBaixa = !lote.length ? "Selecione as contas." : motivoAcaoApagada({ tipo: "pagar", contas: lote }, "baixar");
  const depois = () => { limpar(); router.refresh(); };

  const irPara = (m: Record<string, string | null>) => { limpar(); setPessoaId(null); router.push(`${rota}?mes=${m.mes ?? competencia}`); };
  async function fecharSemGerar() {
    const r = await fecharNoServidor(competencia, rotulo, dados.fechada);
    if (r.erro) toast(r.erro, "erro"); else if (r.feito) router.refresh();
  }

  const acoes = (c: ContaDaLista) => <ContaPagarAcoes conta={c} contaPadraoId={contaPadraoId} onDetalhes={() => abrir(c.id)} onPainel={(x) => abrirComPainel(c.id, x)} />;
  const caixa = (c: ContaDaLista | undefined) => (c ? <CheckboxSelecao id={c.id} rotulo={c.numero} /> : null);
  const num = (v: number, dados: Record<string, string> = {}, classe = "") => <span className={cn(PLANILHA.numero, "text-ink", classe)} {...dados}>{valorSemMoeda(v)}</span>;

  const barra = (celular = false): ReactNode => (
    <BarraSelecao n={marcadas.length} onLimpar={limpar} celular={celular}>
      {podePagar && <AcaoSelecao onClick={() => setAberta("baixa")} motivo={semBaixa} data-informar-pagamento="">Informar pagamento</AcaoSelecao>}
      {(podePagar || (dados.exigeAprovacao && pode("financeiro", "aprovarPagamento"))) && (
        <AcoesLote emCima lista={{ tipo: "pagar", contas: lote }} onConcluido={depois} aprovar={dados.exigeAprovacao && pode("financeiro", "aprovarPagamento")} soAprovar={!podePagar}
          onEditar={podePagar ? (id) => abrirComPainel(id, "editar") : undefined} />
      )}
    </BarraSelecao>
  );

  const colunas: ColunaPro[] = [
    ...(ativa ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" } satisfies ColunaPro] : []),
    { id: "nome", titulo: "Colaborador", minimo: 200, obrigatoria: true },
    { id: "salario", titulo: "Salário (R$)", alinhar: "direita", largura: 124 },
    { id: "extras", titulo: "Extras (R$)", dica: "Horas extras, bônus e itens fixos do mês", alinhar: "direita", largura: 116, saiSemEspaco: 1 },
    { id: "descontos", titulo: "Descontos (R$)", alinhar: "direita", largura: 128, saiSemEspaco: 2 },
    { id: "vales", titulo: "Adiantamentos (R$)", alinhar: "direita", largura: 152, saiSemEspaco: 3 },
    { id: "aPagar", titulo: "A pagar (R$)", alinhar: "direita", largura: 124, obrigatoria: true },
    { id: "situacao", titulo: "Situação", largura: 124, obrigatoria: true },
    { id: "acoes", titulo: "Ações", fixa: true, largura: 64, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
  ];
  const vazia = <span className="text-ink-subtle">—</span>;
  const linhas: LinhaPro[] = [
    ...vePessoas.map((p): LinhaPro => {
      const c = contaDe(p.linha);
      return {
        id: c?.id ?? p.id, atributos: { "data-pessoa": p.id }, aoAbrir: () => setPessoaId(p.id), titulos: { nome: p.nome },
        grupo: { chave: "PESSOAS", titulo: GRUPO.PESSOAS },
        celulas: {
          sel: caixa(c),
          nome: (
            <button type="button" onClick={() => setPessoaId(p.id)} className="block max-w-full min-w-0 text-left hover:text-primary-600" data-abrir-pessoa>
              <span className="block truncate font-medium text-ink">{p.nome}</span>
              <span className={cn("block truncate text-xs", p.semDados ? "text-atencao-texto" : "text-ink-muted")}>{p.semDados ? "Sem dados de folha" : [p.funcao, p.equipe].filter(Boolean).join(" · ")}</span>
            </button>
          ),
          salario: num(p.salario), extras: num(p.extras), descontos: num(p.descontos), vales: num(p.vales, { "data-vales": "" }),
          aPagar: num(p.aPagar, { "data-a-pagar": "" }, "font-semibold"), situacao: <SeloSituacao situacao={p.situacao} />, acoes: c && acoes(c),
        },
      };
    }),
    ...veOutras.map((o): LinhaPro => {
      const c = contaDe(o.linha), g = o.linha.grupo;
      return {
        id: c?.id ?? o.linha.chave, atributos: { "data-conta-do-mes": o.linha.chave }, ...(c && { aoAbrir: () => abrir(c.id) }),
        grupo: { chave: g, titulo: GRUPO[g] },
        celulas: {
          sel: caixa(c),
          nome: <span className="block min-w-0"><span className="block truncate font-medium text-ink">{nomeDaConta(o)}</span><span className="block truncate text-xs text-ink-muted">{detalheDaConta(o)}</span></span>,
          salario: vazia, extras: vazia, descontos: vazia, vales: vazia,
          aPagar: num(o.aPagar, { "data-a-pagar": "" }, "font-semibold"), situacao: <SeloSituacao situacao={o.situacao} />, acoes: c && acoes(c),
        },
      };
    }),
  ];
  const Vazio = () => (busca
    ? <SemResultado busca={busca} />
    : <PrimeiraVez frase={pessoas.length ? "Nenhuma guia nem benefício neste mês." : "Nenhum colaborador neste mês."} />);

  return (
    <div className="space-y-3" data-folha-do-mes={competencia}>
      <div className="flex items-center justify-between gap-3" data-topo-lista>
        <h1 className="page-title min-w-0">Folha do mês</h1>
        <div className="flex shrink-0 items-center gap-2 print:hidden">
          {!somenteLeitura && <button type="button" onClick={() => setAberta("contracheques")} disabled={!!semImportar} title={semImportar ?? undefined} className={cn(TOPO, "max-lg:hidden disabled:cursor-not-allowed disabled:opacity-50")} data-importar-contracheques-topo><FileUp className="w-4 h-4" aria-hidden /> Importar contracheques</button>}
          {podePagar && <button type="button" onClick={() => setAberta("vale")} className={cn(TOPO, "max-md:hidden")} data-novo-vale-topo><Plus className="w-4 h-4" aria-hidden /> Novo adiantamento</button>}
          {(dados.aGerar || !dados.fechada) && (
            <Button type="button" onClick={() => setAberta("previa")} disabled={semDados} title={semDados ? MOTIVO_SEM_DADOS : undefined} data-gerar-contas>
              <span className="max-md:hidden">Gerar contas a pagar</span><span className="md:hidden">Gerar contas</span>
            </Button>
          )}
          <Link href={HREF_CONFIGURAR_FOLHA} className={cn(TOPO, "max-md:hidden")} aria-label="Configurar a folha" title="Configurar" data-configurar-folha><Settings2 className="w-4 h-4" aria-hidden /></Link>
          <MenuAcoes rotulo="Mais opções" largura="min-w-60">
            {(f) => (
              <>
                {podePagar && <div className="md:hidden"><ItemMenu id="novo-vale" icone={HandCoins} onClick={() => { f(); setAberta("vale"); }}>Novo adiantamento</ItemMenu></div>}
                {!somenteLeitura && <div className="lg:hidden"><ItemMenu id="importar-contracheques" icone={FileUp} desabilitado={!!semImportar} motivo={semImportar} onClick={() => { f(); setAberta("contracheques"); }}>Importar contracheques</ItemMenu></div>}
                <div className="md:hidden"><ItemMenu id="configurar" icone={Settings2} href={HREF_CONFIGURAR_FOLHA}>Configurar</ItemMenu></div>
                {dados.fechada && <ItemMenu id="reabrir-mes" icone={LockOpen} onClick={() => { f(); setAberta("reabrir"); }}>Reabrir mês</ItemMenu>}
                <ItemMenu id="fechar-mes" icone={Camera} desabilitado={semDados} motivo={semDados ? MOTIVO_SEM_DADOS : null} onClick={() => { f(); void fecharSemGerar(); }}>
                  {dados.fechada ? "Refazer fechamento" : "Fechar sem gerar contas"}
                </ItemMenu>
                <ItemMenu id="custo-pessoal" icone={BarChart3} href="/financeiro/custo-pessoal">Custo de pessoal</ItemMenu>
              </>
            )}
          </MenuAcoes>
        </div>
      </div>
      {dados.mesFechado && <AvisoMesFechado mes={competencia} />}

      <PainelDaLista>
        <div className="p-3" data-barra-folha-do-mes>
          <LinhaPesquisa periodo={<BarraPeriodo rotulo="Mês" periodo={periodo} navegar={irPara} somenteMes semFuturo />} rotulo="Pesquisar"
            busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar na folha" />} />
        </div>
        <FaixaResumo itens={faixa} ativo={card} unidade={["conta", "contas"]} onEscolher={(k) => setCard(k === card ? "TOTAL" : k as typeof card)} />
        <div className="card">
          {linhas.length === 0 ? <Vazio /> : (
            <>
              <TabelaPro tela={TELA} barra={ativa ? barra() : null} cabecalhoPreso colunasNoCabecalho colunas={colunas} linhas={linhas} />
              {marcadas.length > 0 && <div className="border-b border-surface-border px-4 py-2 md:hidden">{barra(true)}</div>}
              {dados.contas.length > 0 && <LugarBarraCartoes tela={TELA} className="md:hidden" />}
              <ul className="divide-y divide-surface-border md:hidden" data-cartoes-folha>
                {vePessoas.map((p) => (
                  <Cartao key={p.id} marca={ativa && dados.contas.length ? caixa(contaDe(p.linha)) : undefined} nome={p.nome} valor={p.aPagar} situacao={p.situacao} onAbrir={() => setPessoaId(p.id)} acoes={contaDe(p.linha) && acoes(contaDe(p.linha)!)}
                    detalhe={p.semDados ? "Sem dados de folha" : [`Salário ${formatarMoeda(p.salario)}`, p.extras > 0 && `extras ${formatarMoeda(p.extras)}`, p.descontos > 0 && `descontos ${formatarMoeda(p.descontos)}`, p.vales > 0 && `adiantamentos ${formatarMoeda(p.vales)}`].filter(Boolean).join(" · ")} />
                ))}
                {veOutras.map((o) => (
                  <Cartao key={o.linha.chave} marca={ativa && dados.contas.length ? caixa(contaDe(o.linha)) : undefined} nome={nomeDaConta(o)} valor={o.aPagar} situacao={o.situacao} detalhe={detalheDaConta(o)}
                    onAbrir={contaDe(o.linha) && (() => abrir(o.linha.lancada!.id))} acoes={contaDe(o.linha) && acoes(contaDe(o.linha)!)} />
                ))}
              </ul>
            </>
          )}
        </div>
      </PainelDaLista>

      {pessoa && (
        <PessoaNoMes key={`${pessoa.id}|${competencia}`} pessoa={pessoa} competencia={competencia} aberto={aberto && !pessoa.linha?.lancada} podeVale={podePagar}
          aoVale={() => setAberta("vale")} aoMudar={() => router.refresh()} aoFechar={() => setPessoaId(null)} />
      )}
      {aberta === "previa" && <PreviaFolha dados={dados} aoFechar={() => setAberta(null)} />}
      {aberta === "contracheques" && <ImportarContracheques competencia={competencia} aoFechar={() => setAberta(null)} aoFeito={() => { setAberta(null); router.refresh(); }} />}
      {aberta === "vale" && (
        <NovoVale competencia={competencia} colaboradorId={pessoaId ?? ""} contaPadraoId={contaPadraoId} exigeAprovacao={dados.exigeAprovacao}
          pessoas={pessoas.map((p) => ({ id: p.id, nome: p.nome, gerada: !!p.linha?.lancada }))}
          aoFechar={() => setAberta(null)} aoFeito={() => { setAberta(null); router.refresh(); }} />
      )}
      {aberta === "reabrir" && <ReabrirFolha competencia={competencia} rotulo={rotulo} podeCancelar={podePagar} aoFechar={() => setAberta(null)} aoFeito={() => { setAberta(null); depois(); }} />}
      {aberta === "baixa" && <BaixaEmLote contas={lote} onFechar={(mudou) => { setAberta(null); if (mudou) depois(); }} />}
      <DetalheContaPagar id={detalheId} onFechar={fechar} onAbrirConta={abrir} fundo="[data-folha-do-mes]" painel={painel} onAbrirPainel={abrirPainel} onFecharPainel={fecharPainel} />
    </div>
  );
}

/** O cartão do celular */
function Cartao({ marca, nome, detalhe, valor, situacao, onAbrir, acoes }: {
  marca?: ReactNode; nome: string; detalhe: string; valor: number; situacao: PessoaDoMes["situacao"]; onAbrir?: () => void; acoes?: ReactNode;
}) {
  const corpo = (
    <>
      <span className="flex items-start justify-between gap-2"><span className="truncate font-medium text-ink">{nome}</span><span className="shrink-0 font-bold tabular-nums text-ink">{formatarMoeda(valor)}</span></span>
      <span className="block text-xs text-ink-muted">{detalhe}</span>
      <span className="mt-1.5 block"><SeloSituacao situacao={situacao} /></span>
    </>
  );
  return (
    <li className="flex items-start gap-3 px-4 py-3" data-cartao-folha>
      {marca !== undefined && <div className="w-4 shrink-0 pt-1">{marca}</div>}
      {onAbrir ? <button type="button" onClick={onAbrir} className="min-w-0 flex-1 text-left">{corpo}</button> : <div className="min-w-0 flex-1">{corpo}</div>}
      {acoes && <div className="-mr-1 shrink-0">{acoes}</div>}
    </li>
  );
}
