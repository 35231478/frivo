"use client";

import { useMemo, useState } from "react";
import { LinkSePode } from "@/components/ui/link-se-pode";
import { useRouter } from "next/navigation";
import { AlertTriangle, Ban, Download, ExternalLink, Eye, FileSignature, Loader2, RefreshCw, Repeat, RotateCcw, Send, Trash2, Undo2 } from "lucide-react";
import { EmitirNfseModal } from "@/components/fiscal/nfse-notas";
import { SeloAmbiente, useAcoesNota } from "@/components/fiscal/visualizar-nota";
import { BuscaSelect } from "@/components/ui/busca-select";
import { FiltroTexto } from "@/components/fiscal/filtro-texto";
import { AcoesComBotao, ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { Dica } from "@/components/ui/dica";
import { StatusPill } from "@/components/ui/status-pill";
import { confirmar, toast } from "@/components/ui/avisos";
import { LugarBarraCartoes } from "@/components/listagem/barra-cartoes";
import { Paginacao } from "@/components/listagem/listagem-ui";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { FaixaQuantidade } from "@/components/listagem/faixa-quantidade";
import { AcaoSelecao, BarraSelecao } from "@/components/listagem/barra-selecao";
import { BarraAcoesMassa } from "@/components/acoes-massa/barra";
import { SelecaoMassaProvider } from "@/components/acoes-massa/selecao";
import { BarraFiltros, inputFiltro, textoEtiqueta } from "@/components/listagem/barra-filtros";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { PainelTotais, type LinhaTotal } from "@/components/listagem/painel-totais";
import { PainelDaLista } from "@/components/listagem/painel-lista";
import { CHAVES_NOTAS, totaisNotas } from "@/lib/listagem/totais-selecao";
import { formatarDocumento } from "@/lib/documento";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import {
  acoesDaNota, acoesDeLeitura, dataDaNota, faturasParaEmitir, hrefMedicao, hrefNota, hrefOs, motivoSemArquivo,
  MSG_DESCARTAR_RASCUNHO, MSG_EMITIR_SELECAO, MSG_EXCLUIR_NOTA, MSG_EXCLUIR_PRONTA, NEGOCIACOES, negociacaoDaNota, notaComFalha, podeEmitirNaSelecao,
  ROTULO_SITUACAO, STATUS_EM_ABERTO, TOM_STATUS_NOTA, type Negociacao, type OrdemNotas, type SituacaoCentral,
} from "@/lib/nfse/central";
import type { DadosCentral, NotaLinha } from "@/lib/nfse/central-server";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { BotoesTopoNotas, LoteNotas } from "@/components/fiscal/lote-notas";
import { useModulos } from "@/components/providers/modulos-provider";
import { SituacaoEmissao } from "@/components/fiscal/situacao-emissao";
import { abrirCancelamentoNfse, CancelarNfse } from "@/components/fiscal/cancelar-nfse";
import { MSG_CANCELAR, pedidoEmAndamento, rotuloDoPedido } from "@/lib/nfse/cancelamento";
import type { SituacaoEmissaoTela } from "@/lib/nfse/situacao-emissao-server";
import { motivoCurto } from "@/lib/nfse/motivo";
import { ErroAoCarregar, SemResultado } from "@/components/ui/sem-dado";

/**
 * Tela central "Notas fiscais de serviço" (Financeiro › Fiscal): período (mês com ‹ › ou
 * intervalo), busca e filtros na URL (filtro no servidor); a faixa do período; a lista, com as faturas em aberto junto
 * (tabela no desktop, cartões no celular) e, por nota, só as ações que funcionam no status dela.
 */
export function NotasCentralView({ dados, emissao = null }: { dados: DadosCentral; emissao?: SituacaoEmissaoTela | null }) {
  // Seleção da página (realce da linha + painel "Total dos N selecionados")
  return <SelecaoLinhasProvider idsPagina={dados.notas.map((n) => n.id)}><NotasCentralCorpo dados={dados} emissao={emissao} /></SelecaoLinhasProvider>;
}

/** Três quadros por linha no celular: o rótulo um ponto menor não encosta na ⓘ e o valor não quebra no meio dos centavos */
const QUADROS_NO_CELULAR = cn(
  "max-md:[&_[data-card-rotulo].px-4]:pl-0 max-md:[&_[data-card-rotulo].px-4]:pr-5",
  "max-md:[&_[data-card-rotulo]]:text-[11px] max-lg:[&_[data-card-valor]]:text-sm",
  "max-lg:[&_[data-card-valor]]:tracking-tight max-[379px]:[&_[data-card-valor]]:text-[13px]",
);
const DICA_EM_ABERTO = "Faturas do período prontas para virar nota: aprovadas, com o pedido do cliente recebido, ainda sem NFS-e.";
const DICA_TOTAL_PERIODO = "A soma das cinco partes: em aberto, em transmissão, emitidas, com falha e canceladas. Cada fatura conta uma vez só.";
const DICAS_PARTES = {
  transmissao: "Notas enviadas, à espera da resposta da prefeitura.",
  emitidas: "Notas autorizadas pela prefeitura.",
  falha: "Notas rejeitadas pela prefeitura ou com o envio interrompido.",
} as const;
const plural = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;

/**
 * O card "Total do período", como no Conta Azul: a soma das cinco partes da faixa, na quantidade e no valor. A fatura não
 * conta duas vezes: com a nota recusada ela está só em "Com falha", e a falha já reemitida sai do quadro
 * (lib/nfse/central: whereFaturaEmAberto e whereFalhaResolvida).
 */
export function totalDoPeriodo(r: DadosCentral["resumo"]) {
  const notas = [r.transmissao, r.emitidas, r.falha, r.canceladas];
  const q = notas.reduce((s, c) => s + c.q, 0);
  const centavos = [r.aberto, ...notas].reduce((s, c) => s + Math.round(c.v * 100), 0);
  return { v: centavos / 100, q: r.aberto.q + q, legenda: `${plural(r.aberto.q, "fatura", "faturas")} · ${plural(q, "nota", "notas")}` };
}

function NotasCentralCorpo({ dados, emissao }: { dados: DadosCentral; emissao: SituacaoEmissaoTela | null }) {
  const { filtros, resumo, opcoes } = dados;
  const { somenteLeitura, pode } = usePermissoes();
  const { selecionados, ativa: comSelecao, limpar } = useSelecaoLinhas();
  const selecionadas = useMemo(() => dados.notas.filter((n) => selecionados.has(n.id)), [dados.notas, selecionados]);
  const totaisSelecao = useMemo(() => totaisNotas(selecionadas), [selecionadas]);
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: "notas-fiscais", qAtual: filtros.q, paramBusca: "q" });
  const router = useRouter();
  const { reconsultar, excluir, ocupado: consultando } = useAcoesNota();
  const [descartando, setDescartando] = useState<string | null>(null);
  // A linha em aberto com rascunho: apaga o texto e os e-mails guardados (a fatura continua por emitir)
  const descartar = async (n: NotaLinha) => {
    if (!(await confirmar({ titulo: MSG_DESCARTAR_RASCUNHO.titulo, mensagem: MSG_DESCARTAR_RASCUNHO.pergunta, confirmarTexto: MSG_DESCARTAR_RASCUNHO.confirmar, perigo: true }))) return;
    setDescartando(n.id);
    try {
      const r = await fetch(`/api/fiscal/notas/rascunho?medicaoId=${encodeURIComponent(n.medicaoId!)}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível descartar o rascunho. Tente de novo.", "erro"); return; }
      toast(MSG_DESCARTAR_RASCUNHO.feito);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setDescartando(null); }
  };
  // A linha pronta para envio: sai só a nota (a fatura e a conta a receber continuam)
  const excluirPronta = async (n: NotaLinha) => {
    if (!(await confirmar({ titulo: MSG_EXCLUIR_PRONTA.titulo, mensagem: MSG_EXCLUIR_PRONTA.pergunta, confirmarTexto: MSG_EXCLUIR_PRONTA.confirmar, perigo: true }))) return;
    setDescartando(n.id);
    try {
      const r = await fetch(`/api/fiscal/notas/pronta?medicaoId=${encodeURIComponent(n.medicaoId!)}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível excluir a nota. Tente de novo.", "erro"); return; }
      toast(MSG_EXCLUIR_PRONTA.feito);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setDescartando(null); }
  };
  // A nota abre em tela própria; a linha em aberto abre a emissão na fatura, para quem abre as Faturas
  const abreFatura = !somenteLeitura && pode("financeiro", "medicoes");
  const hrefLinha = (n: NotaLinha) => (n.status !== STATUS_EM_ABERTO ? hrefNota(n.id) : (abreFatura && acoesDaNota(n).emitir) || undefined);
  // Emitir na linha em aberto: a janela da fatura, sem sair da lista (docs/financeiro/cliques-conta-azul.csv, tarefa 18)
  const [emitindo, setEmitindo] = useState<string | null>(null);
  const [vendo, setVendo] = useState<string | null>(null);
  const acoesDe = (n: NotaLinha) => (
    <AcoesNota n={n} onReconsultar={() => reconsultar(n.id)} onExcluir={() => excluir(n.id, n.origem)} onDescartar={() => descartar(n)} onEmitir={() => setEmitindo(n.medicaoId)} onVer={() => setVendo(n.medicaoId)} onExcluirPronta={() => excluirPronta(n)} consultando={consultando === n.id || descartando === n.id} />
  );

  const totalPeriodo = useMemo(() => totalDoPeriodo(resumo), [resumo]);
  // A faixa filtra a situação; a parte marcada de novo (ou o Total do período) volta para todas
  const escolherParte = (id: string) => {
    if (id !== "periodo") navegar({ situacao: filtros.situacao === id ? null : id });
    else if (filtros.situacao) navegar({ situacao: null });
  };
  // Ordenar por Data ou Valor (como no Conta Azul): a coluna de novo inverte; trocar de coluna começa do maior
  const ordenar = (k: string) => {
    const dir = filtros.ordem === k && filtros.dir === "desc" ? "asc" : "desc";
    navegar({ ordem: k === "data" ? null : k, dir: dir === "desc" ? null : dir }, true);
  };

  const vazia = (
    filtros.q
      ? <SemResultado periodo={filtros.periodo.tipo !== "todos"} busca={filtros.q} rotulo="Limpar pesquisa" onLimpar={() => { setBusca(""); navegar({ q: null }); }} />
      : <SemResultado periodo frase={`Nenhuma nota ${filtros.periodo.tipo === "mes" ? `em ${filtros.periodo.rotulo.toLowerCase()}` : "no período"}.`} />
  );
  const primeira = (dados.pagina - 1) * dados.porPagina;

  // "Emitir notas fiscais" da seleção: as em aberto e as com falha saem pela fatura delas, na mesma emissão em lote das Faturas
  const [emitirFaturas, setEmitirFaturas] = useState<string[] | null>(null);
  const faturasDaSelecao = useMemo(() => faturasParaEmitir(selecionadas), [selecionadas]);
  const aEmitir = selecionadas.filter(podeEmitirNaSelecao).length;
  const barraSelecao = (celular = false) => (
    <BarraSelecao n={selecionados.size} onLimpar={limpar} celular={celular}>
      {pode("financeiro", "fiscal") && (
        <AcaoSelecao onClick={() => setEmitirFaturas(faturasDaSelecao)} data-emitir-selecionadas=""
          motivo={selecionados.size === 0 ? MSG_EMITIR_SELECAO.semNota : faturasDaSelecao.length === 0 ? MSG_EMITIR_SELECAO.semEmissao : null}>
          Emitir notas fiscais
        </AcaoSelecao>
      )}
    </BarraSelecao>
  );

  return (
    <div className={cn("space-y-3", QUADROS_NO_CELULAR)} data-notas-central>
      {/* Impressão: folha deitada, as colunas da tela cabem; janela aberta não vai ao papel */}
      <style>{"@media print { @page { size: A4 landscape; margin: 1cm; } [role=dialog] { display: none !important; } }"}</style>
      <div className="flex flex-wrap items-center gap-x-3 max-md:gap-x-1 gap-y-2">
        <h1 className="page-title max-md:!text-lg">Notas fiscais de serviço</h1>
        <Dica texto="NFS-e emitidas pelo PlugNotas a partir das faturas e das OS concluídas." rotulo="Notas fiscais de serviço" lado="direita" />
        {/* Os botões do topo do Conta Azul: Nova venda, Exportar, Imprimir e Mais ações */}
        <BotoesTopoNotas />
        {/* Frente F, item 2: Mais ações com o zip das NFS-e do período (PDF e XML) */}
        {/* o zip é do período inteiro: só o período sem nota (sem outro filtro) deixa o item desligado */}
        <LoteNotas vazio={!dados.temNoLote} />
      </div>

      {/* Lacunas do Conta Azul (linha 127): a situação da emissão onde as notas saem, com o que falta e o atalho */}
      {emissao && <div className="print:hidden"><SituacaoEmissao s={emissao} /></div>}

      {/* No papel: o período e os filtros em texto no lugar da barra */}
      <p className="hidden print:block text-xs text-ink-muted" data-filtro-impressao>
        {[filtros.periodo.rotulo, filtros.situacao && ROTULO_SITUACAO[filtros.situacao as SituacaoCentral], filtros.q && `Pesquisa: ${filtros.q}`,
          dados.total > dados.notas.length && `Notas ${primeira + 1} a ${primeira + dados.notas.length} de ${dados.total}`].filter(Boolean).join(" · ")}
      </p>

      {/* Barra enxuta: período (pela data da nota) + busca + "Mais filtros" (painel recolhido) — padrão da casa */}
      <PainelDaLista>
      <BarraFiltros enxuta className="print:hidden"
        periodo={<BarraPeriodo rotulo="Data da nota" periodo={filtros.periodo} navegar={navegar} permitirTodos dica="Pela data de autorização da nota (ou de envio, se ainda não autorizada)." />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar no período selecionado" carregando={pendente} />}
        paramBusca="q" navegar={navegar}
        filtros={[
          { id: "situacao", label: "Situação", params: ["situacao"], etiqueta: () => textoEtiqueta("Situação", ROTULO_SITUACAO[filtros.situacao as SituacaoCentral]), render: () => (
            <select value={filtros.situacao} onChange={(e) => navegar({ situacao: e.target.value || null })} aria-label="Situação" className={inputFiltro(filtros.situacao)} data-filtro-situacao>
              <option value="">Todas as situações</option>
              {(Object.keys(ROTULO_SITUACAO) as SituacaoCentral[]).map((g) => <option key={g} value={g}>{ROTULO_SITUACAO[g]}</option>)}
            </select>
          ) },
          { id: "cliente", label: "Cliente", params: ["clienteId"], etiqueta: () => textoEtiqueta("Cliente", opcoes.clientes.find((o) => o.value === filtros.clienteId)?.label), render: () => (
            <BuscaSelect value={filtros.clienteId} onChange={(v) => navegar({ clienteId: v || null })} options={opcoes.clientes} placeholder="Todos" rotulo="Cliente" atributos={{ "data-filtro-cliente": "" }} />
          ) },
          { id: "servico", label: "Serviço", params: ["servicoId"], etiqueta: () => textoEtiqueta("Serviço", opcoes.servicos.find((o) => o.value === filtros.servicoId)?.label), render: () => (
            <BuscaSelect value={filtros.servicoId} onChange={(v) => navegar({ servicoId: v || null })} options={opcoes.servicos} placeholder="Todos" rotulo="Serviço" atributos={{ "data-filtro-servico": "" }} />
          ) },
          { id: "venda", label: "Número da venda", params: ["venda"], etiqueta: () => textoEtiqueta("Número da venda", filtros.venda), render: () => <FiltroTexto valor={filtros.venda} rotulo="Número da venda" aoAplicar={(v) => navegar({ venda: v })} /> },
          { id: "numero", label: "Número da NFS-e", params: ["numero"], etiqueta: () => textoEtiqueta("Número da NFS-e", filtros.numero), render: () => <FiltroTexto valor={filtros.numero} rotulo="Número da NFS-e" aoAplicar={(v) => navegar({ numero: v })} /> },
          { id: "rps", label: "Número do RPS", params: ["rps"], etiqueta: () => textoEtiqueta("Número do RPS", filtros.rps), render: () => <FiltroTexto valor={filtros.rps} rotulo="Número do RPS" aoAplicar={(v) => navegar({ rps: v })} /> },
          { id: "negociacao", label: "Tipo de negociação", params: ["negociacao"], etiqueta: () => textoEtiqueta("Tipo de negociação", NEGOCIACOES[filtros.negociacao as Negociacao]), render: () => (
            <select value={filtros.negociacao} onChange={(e) => navegar({ negociacao: e.target.value || null })} aria-label="Tipo de negociação" className={inputFiltro(filtros.negociacao)} data-filtro-negociacao>
              <option value="">Todos os tipos</option>
              {(Object.keys(NEGOCIACOES) as Negociacao[]).map((k) => <option key={k} value={k}>{NEGOCIACOES[k]}</option>)}
            </select>
          ) },
          { id: "ambiente", label: "Ambiente", params: ["ambiente"], etiqueta: () => textoEtiqueta("Ambiente", filtros.ambiente === "PRODUCAO" ? "Produção" : filtros.ambiente === "HOMOLOGACAO" ? "Homologação" : null), render: () => (
            <select value={filtros.ambiente ?? ""} onChange={(e) => navegar({ ambiente: e.target.value || null })} aria-label="Ambiente" className={inputFiltro(filtros.ambiente)} data-filtro-ambiente>
              <option value="">Todos os ambientes</option>
              <option value="HOMOLOGACAO">Homologação</option>
              <option value="PRODUCAO">Produção</option>
            </select>
          ) },
        ]}
      />

      {/* A faixa do período (e do ambiente escolhido), na ordem e no jeito do Conta Azul: a quantidade no rótulo e o valor
          embaixo. "Em aberto" são as faturas ainda sem nota. O total é a soma das cinco partes
          (totalDoPeriodo) */}
      <FaixaQuantidade semRolar rotuloAcessivel="Notas do período" ativa={filtros.situacao || "periodo"} onEscolher={escolherParte} partes={[
        { id: "aberto", rotulo: "Em aberto", cor: "text-previsto-texto", q: resumo.aberto.q, v: resumo.aberto.v, dica: DICA_EM_ABERTO },
        { id: "transmissao", rotulo: "Em transmissão", cor: "text-atencao-texto", ...resumo.transmissao, dica: DICAS_PARTES.transmissao },
        { id: "emitidas", rotulo: "Emitidas", cor: "text-ok-texto", ...resumo.emitidas, dica: DICAS_PARTES.emitidas },
        { id: "falha", rotulo: "Com falha", cor: "text-atrasado-texto", ...resumo.falha, dica: DICAS_PARTES.falha },
        { id: "canceladas", rotulo: "Canceladas", cor: "text-ink-muted", ...resumo.canceladas },
        { id: "periodo", rotulo: "Total do período", cor: "text-acento", q: totalPeriodo.q, v: totalPeriodo.v, dica: DICA_TOTAL_PERIODO },
      ]} />

      <div className="card overflow-hidden">
            {/* Desktop: a tabela profissional (components/listagem/tabela-pro — colunas redimensionáveis, menu "Colunas", preferência por usuário) */}
            <div data-tabela-rolagem>
              <TabelaPro
                tela="notas-fiscais" colunasNoCabecalho
                vazia={vazia}
                atributos={{ "data-tabela": true }}
                barra={comSelecao ? barraSelecao() : null}
                ordenacao={{ ativa: filtros.ordem, dir: filtros.dir, onOrdenar: ordenar }}
                // As colunas na ordem do Conta Azul: Data, Número, Venda, Cliente, Valor, Situação e Ações
                colunas={[
                  // Sem a coluna das caixas no somente leitura (Contador): a lista não oferece seleção nem lote
                  ...(comSelecao ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" }] : []),
                  { id: "data", titulo: "Data", largura: 104, ordenar: "data", dica: "Data da autorização; na nota ainda não autorizada, a do envio.", dicaVisivel: true },
                  { id: "numero", titulo: "Número", largura: 128, dica: "O número da NFS-e, dado pela prefeitura na autorização, e o do RPS (o recibo provisório enviado).", dicaVisivel: true },
                  { id: "origem", titulo: "Venda", largura: 168 },
                  { id: "tomador", titulo: "Cliente", obrigatoria: true, minimo: 180 },
                  { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true, ordenar: "valor" satisfies OrdemNotas },
                  { id: "situacao", titulo: "Situação", largura: 240, obrigatoria: true },
                  { id: "ambiente", titulo: "Ambiente", largura: 120 },
                  { id: "acoes", titulo: "Ações", fixa: true, largura: 96, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
                ]}
                linhas={dados.notas.map((n) => ({
                  id: n.id,
                  // A borda vermelha à esquerda na nota com falha, como no Conta Azul
                  classe: notaComFalha(n.status) ? BORDA_FALHA_LINHA : undefined,
                  atributos: { "data-nota": n.id, "data-status": n.status, "data-com-falha": notaComFalha(n.status) ? "" : undefined },
                  href: hrefLinha(n),
                  celulas: {
                    sel: <CheckboxSelecao id={n.id} rotulo={n.numero ? `nota ${n.numero}` : n.tomadorNome} />,
                    data: <span className={cn(PLANILHA.data, PLANILHA.apagado)}><DataNota n={n} /></span>,
                    numero: <Numero n={n} />,
                    origem: <Origem n={n} />,
                    tomador: (
                      <>
                        <p className={cn(PLANILHA.nome, "truncate")} title={n.tomadorNome}>{n.tomadorNome}</p>
                        <p className="text-[11px] text-ink-subtle whitespace-nowrap tabular-nums">{formatarDocumento(n.tomadorCpfCnpj)}</p>
                      </>
                    ),
                    valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor>{valorSemMoeda(n.valorServicos)}</span>,
                    situacao: <Situacao n={n} />,
                    ambiente: <SeloAmbiente a={n.ambiente} />,
                    acoes: <span data-celula-acoes><AcoesComBotao>{acoesDe(n)}</AcoesComBotao></span>,
                  },
                }))}
              />
            </div>

            {/* Celular: a barra da seleção só com algo marcado */}
            {selecionados.size > 0 && <div className="md:hidden px-3 py-2 border-b border-surface-border">{barraSelecao(true)}</div>}
            {/* Celular: cartões (nada de tabela cortada) */}
            <LugarBarraCartoes tela="notas-fiscais" className="md:hidden print:hidden" />
            <ul className="md:hidden print:hidden divide-y divide-surface-border" data-cartoes>
              {dados.notas.map((n) => (
                <li key={n.id} className={cn("px-3 py-2 space-y-0.5", notaComFalha(n.status) && "border-l-4 border-l-atrasado", selecionados.has(n.id) && "bg-primary-50")} data-nota={n.id} data-status={n.status} data-selecionada={selecionados.has(n.id) ? "" : undefined}>
                  <div className="flex items-start justify-between gap-2">
                    {comSelecao && <div className="pt-0.5 w-5 shrink-0"><CheckboxSelecao id={n.id} rotulo={n.numero ? `nota ${n.numero}` : n.tomadorNome} /></div>}
                    <div className="min-w-0 flex-1 text-xs text-ink-muted">
                      <div className="mb-1"><Situacao n={n} /></div>
                      <p className="truncate text-base leading-tight font-medium text-ink">{n.tomadorNome}</p>
                      <p className="text-ink-subtle">{formatarDocumento(n.tomadorCpfCnpj)}</p>
                    </div>
                    {acoesDe(n)}
                  </div>
                  <div className={cn("text-xs text-ink-muted", comSelecao && "pl-7")}>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span>Nº <span className="font-mono text-ink">{n.numero ?? "—"}</span>{n.rpsNumero && ` · RPS ${n.rpsNumero}`} · <DataNota n={n} /></span>
                      <span className="font-semibold text-sm text-ink tabular-nums">{formatarMoeda(n.valorServicos)}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2"><Origem n={n} emLinha /><SeloAmbiente a={n.ambiente} /></div>
                  </div>
                </li>
              ))}
            </ul>
            {dados.notas.length === 0 && <div className="md:hidden">{vazia}</div>}

        {dados.notas.length > 0 && (
          <PainelTotais unidade={["nota", "notas"]}
            periodo={{
              rotulo: filtros.periodo.rotulo, subtitulo: filtros.periodo.rotulo,
              total: linhaTotal("total", resumo.total),
              linhas: CHAVES_NOTAS.filter((k) => k !== "total").map((k) => linhaTotal(k, resumo[k])),
            }}
            selecao={{ n: selecionados.size, naPagina: selecionadas.length, total: linhaTotal("total", totaisSelecao.total), linhas: CHAVES_NOTAS.filter((k) => k !== "total").map((k) => linhaTotal(k, totaisSelecao[k])) }}
          />
        )}
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40 print:hidden">
          <Paginacao total={dados.total} pagina={dados.pagina} porPagina={dados.porPagina} onNavegar={navegar} rotulo={dados.total === 1 ? "nota" : "notas"} />
        </div>
      </div>
      </PainelDaLista>

      {/* A emissão em lote das Faturas (a mesma janela, a mesma permissão no servidor), aberta para as faturas da seleção */}
      <SelecaoMassaProvider entidade="faturas" idsPagina={SEM_IDS} total={0}>
        <BarraAcoesMassa pedido={emitirFaturas ? { acao: "emitir-nfse", ids: emitirFaturas } : null} onPedidoFechado={() => { setEmitirFaturas(null); limpar(); }}
          previa={() => <>{plural(selecionados.size, "nota selecionada", "notas selecionadas")}, {aEmitir} por emitir.{aEmitir < selecionados.size && " As outras ficam como estão."}</>} />
      </SelecaoMassaProvider>
      <CancelarNfse />
      {vendo && <EmitirNfseModal key="ver" somenteVer medicaoId={vendo} origem="MEDICAO" onFechar={() => setVendo(null)} onEmitido={() => setVendo(null)} onEmitir={() => { setEmitindo(vendo); setVendo(null); }} />}
      {emitindo && <EmitirNfseModal medicaoId={emitindo} origem="MEDICAO" onFechar={() => setEmitindo(null)} onEmitido={() => { setEmitindo(null); router.refresh(); }} />}
    </div>
  );
}

const SEM_IDS: string[] = [];
/** A borda vermelha à esquerda da linha com falha (na primeira célula: a linha da tabela não tem borda própria) */
const BORDA_FALHA_LINHA = "[&>td:first-child]:shadow-[inset_3px_0_0_0] [&>td:first-child]:shadow-atrasado";

/* ───────── Células ───────── */
function Situacao({ n }: { n: NotaLinha }) {
  const falhou = notaComFalha(n.status);
  return (
    <div className="space-y-1 min-w-0 md:max-w-[300px]">
      <StatusPill tom={TOM_STATUS_NOTA[n.status] ?? "previsto"} tamanho="sm" data-situacao={n.status}>
        {(n.status === "ENVIANDO" || n.status === "PROCESSANDO") && <Loader2 className="w-3 h-3 animate-spin" />}{n.statusLabel}
      </StatusPill>
      {falhou && n.motivo && (
        <p className="text-xs text-atrasado-texto line-clamp-2 flex gap-1" title={n.motivo} data-motivo><AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />{motivoCurto(n.motivo)}</p>
      )}
      {rotuloDoPedido(n.status, n.cancelamentoStatus) && <p className="text-xs text-atencao-texto" data-pedido-cancelamento={n.cancelamentoStatus}>{rotuloDoPedido(n.status, n.cancelamentoStatus)}</p>}
      {n.vendaMantida && <p className="text-xs text-atrasado-texto line-clamp-2 flex gap-1" title={n.vendaMantida} data-venda-mantida><AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />{n.vendaMantida}</p>}
    </div>
  );
}
function DataNota({ n }: { n: NotaLinha }) {
  return <span title={n.autorizadaEm ? "Data da autorização" : n.status === STATUS_EM_ABERTO ? "Data da fatura" : "Data do envio"}>{formatarData(dataDaNota(n))}</span>;
}
function Numero({ n }: { n: NotaLinha }) {
  return (
    <>
      <span className={cn(PLANILHA.codigo, "font-normal text-ink")}>{n.numero ?? "—"}</span>
      {n.rpsNumero && <span className="block text-[11px] text-ink-subtle tabular-nums" title={n.rpsSerie ? `Série ${n.rpsSerie}` : undefined} data-rps>RPS {n.rpsNumero}</span>}
    </>
  );
}
/** O tipo de negociação embaixo da venda: avulsa ou de contrato, que se repete todo mês */
function SeloNegociacao({ n }: { n: NotaLinha }) {
  const contrato = negociacaoDaNota(n) === "contrato";
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted" data-negociacao={contrato ? "contrato" : "avulsa"}>
      {contrato && <Repeat className="w-3 h-3" aria-hidden />}{contrato ? "Contrato" : "Avulsa"}
    </span>
  );
}
function Origem({ n, emLinha }: { n: NotaLinha; /** No cartão do celular: a venda e o tipo na mesma linha */ emLinha?: boolean }) {
  const os = n.ordemServicoId && n.osNumero && n.origem === "OS";
  // O perfil somente leitura (Contador) não abre a OS nem a medição: a origem aparece em texto
  const { somenteLeitura } = usePermissoes();
  const classe = emLinha ? "inline-flex flex-wrap items-center gap-x-2" : "inline-flex flex-col gap-0.5";
  const medicao = n.medicaoRotulo ?? (n.medicaoNumero ? rotuloMedicao({ numero: n.medicaoNumero }) : "");
  if (somenteLeitura) {
    return (
      <span className={classe} data-origem>
        {os && <span className="whitespace-nowrap">OS {n.osNumero}</span>}
        {n.medicaoId && n.medicaoNumero && <span className={cn("whitespace-nowrap", os && "text-xs text-ink-muted")}>{medicao}</span>}
        {!os && !n.medicaoId && <span className="text-ink-subtle">—</span>}
        <SeloNegociacao n={n} />
      </span>
    );
  }
  return (
    <span className={classe} data-origem>
      {os && <LinkSePode prefetch={false} href={hrefOs(n.ordemServicoId!)} className="text-acento hover:underline whitespace-nowrap">OS {n.osNumero}</LinkSePode>}
      {n.medicaoId && n.medicaoNumero && (
        <LinkSePode prefetch={false} href={hrefMedicao(n.medicaoId)} className={cn("hover:underline whitespace-nowrap", os ? "text-xs text-ink-muted" : "text-acento")}>{medicao}</LinkSePode>
      )}
      {!os && !n.medicaoId && <span className="text-ink-subtle">—</span>}
      <SeloNegociacao n={n} />
    </span>
  );
}

/* ───────── Ações por nota: o botão "Ações ▾" na tabela, com os itens do Conta Azul (⋮ nos cartões do celular) ───────── */
function AcoesNota({ n, onReconsultar, onExcluir, onDescartar, onEmitir, onVer, onExcluirPronta, consultando }: { n: NotaLinha; onEmitir: () => void; onVer: () => void; onExcluirPronta: () => void; onReconsultar: () => void; onExcluir: () => void; onDescartar: () => void; consultando: boolean }) {
  const { somenteLeitura, pode } = usePermissoes();
  const modulos = useModulos();
  const a = somenteLeitura ? acoesDeLeitura(acoesDaNota(n)) : acoesDaNota(n);
  const aberta = n.status === STATUS_EM_ABERTO;
  const semArquivo = aberta || notaComFalha(n.status);
  // Quem só lê, ou não abre as Faturas, não emite por aqui: a linha em aberto fica sem ação
  if (aberta && (somenteLeitura || !pode("financeiro", "medicoes"))) return null;
  return (
    <div className="inline-flex items-center gap-1">
      <MenuAcoes ocupado={consultando}>
        {(fechar) => (
          <>
            {a.visualizarAberta && <ItemMenu icone={Eye} onClick={() => { fechar(); onVer(); }} id="visualizar">Visualizar NFS-e</ItemMenu>}
            {aberta ? a.emitir && <ItemMenu icone={Send} onClick={() => { fechar(); onEmitir(); }} id="emitir">Emitir NFS-e</ItemMenu>
              : <ItemMenu icone={Eye} href={hrefNota(n.id)} id="detalhes">Visualizar NFS-e</ItemMenu>}
            {a.contrato && pode("contratos", "visualizar") && modulos.tem("contratos") && <ItemMenu icone={FileSignature} href={a.contrato} id="contrato">Visualizar contrato</ItemMenu>}
            {a.origem && <ItemMenu icone={ExternalLink} href={a.origem} id="origem">{n.origem === "OS" && n.osNumero ? `Abrir OS ${n.osNumero}` : `Abrir a ${(n.medicaoRotulo ?? (n.medicaoNumero ? rotuloMedicao({ numero: n.medicaoNumero }) : "fatura")).replace(/^\S/, (c) => c.toLowerCase())}`}</ItemMenu>}
            {/* A nota com falha e a fatura em aberto não têm arquivo (a prefeitura não autorizou): os itens saem, como no Conta Azul */}
            {!semArquivo && <ItemMenu icone={Download} href={`/api/fiscal/notas/${n.id}/arquivo?tipo=pdf`} novaAba desabilitado={!a.pdf} motivo={motivoSemArquivo(n.status, "pdf", n.origem)} id="pdf">Baixar DANFSE (PDF)</ItemMenu>}
            {!semArquivo && <ItemMenu icone={Download} href={`/api/fiscal/notas/${n.id}/arquivo?tipo=xml`} desabilitado={!a.xml} motivo={motivoSemArquivo(n.status, "xml")} id="xml">Baixar XML</ItemMenu>}
            {a.reconsultar && <ItemMenu icone={RefreshCw} onClick={() => { fechar(); onReconsultar(); }} id="reconsultar">Reconsultar situação</ItemMenu>}
            {a.reemitir && <ItemMenu icone={RotateCcw} href={a.reemitir} id="reemitir">Corrigir e reemitir</ItemMenu>}
            {(a.cancelar || a.excluir || a.descartarRascunho || a.excluirAberta) && <SeparadorMenu />}
            {a.cancelar && <ItemMenu icone={Ban} onClick={() => { fechar(); abrirCancelamentoNfse(n.id); }} desabilitado={!pode("financeiro", "cancelarNfse")} motivo={MSG_CANCELAR.semPermissao} perigo={!pedidoEmAndamento(n.cancelamentoStatus)} id="cancelar">{pedidoEmAndamento(n.cancelamentoStatus) ? MSG_CANCELAR.ver : MSG_CANCELAR.menu}</ItemMenu>}
            {a.descartarRascunho && <ItemMenu icone={Undo2} onClick={() => { fechar(); onDescartar(); }} perigo id="descartar-rascunho">{MSG_DESCARTAR_RASCUNHO.item}</ItemMenu>}
            {a.excluir && <ItemMenu icone={Trash2} onClick={() => { fechar(); onExcluir(); }} perigo id="excluir">{MSG_EXCLUIR_NOTA.item}</ItemMenu>}
            {a.excluirAberta && <ItemMenu icone={Trash2} onClick={() => { fechar(); onExcluirPronta(); }} perigo id="excluir-pronta">{MSG_EXCLUIR_PRONTA.item}</ItemMenu>}
          </>
        )}
      </MenuAcoes>
    </div>
  );
}

/** Uma linha do painel de totais com o rótulo e a cor do card correspondente */
const ROTULO_TOTAL: Record<string, { rotulo: string; cor?: string }> = {
  aberto: { rotulo: "Em aberto", cor: "text-previsto-texto" }, transmissao: { rotulo: "Em transmissão", cor: "text-atencao-texto" }, emitidas: { rotulo: "Emitidas", cor: "text-ok-texto" },
  falha: { rotulo: "Com falha", cor: "text-atrasado-texto" }, canceladas: { rotulo: "Canceladas", cor: "text-ink-muted" }, total: { rotulo: "Total emitido" },
};
const linhaTotal = (chave: string, s: { v: number; q: number }): LinhaTotal => ({ chave, ...ROTULO_TOTAL[chave], v: s.v, q: s.q });
