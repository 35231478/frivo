"use client";

import { MotivoFalha } from "@/components/fiscal/motivo-falha";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PARAMS_PERIODO } from "@/lib/periodo";
import { FILTRO_SEM_NOTA } from "@/lib/nfse/nota";
import {
  AlertTriangle, Ban, Download, ExternalLink, Eye, FileSignature, FileText,
  Loader2, RefreshCw, RotateCcw, Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { BlocoNota, CampoNota, OPCOES_PESSOA, OPCOES_RECOLHIMENTO, OpcoesNota, TEXTO_RETENCOES_NA_FATURA, TotaisDaNota } from "@/components/fiscal/nota-layout";
import { tipoDePessoa, totaisDaNota } from "@/lib/nfse/totais-nota";
import { descricaoLc116 } from "@/lib/nfse/lc116";
import { rotuloLc116 } from "@/lib/nfse/servico";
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
import { BarraFiltros, inputFiltro } from "@/components/listagem/barra-filtros";
import { valoresDe } from "@/components/listagem/painel-filtros";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { cn, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { CheckboxSelecao, CheckboxSelecaoPagina, SelecaoLinhasProvider, useSelecaoLinhas } from "@/components/listagem/selecao-linhas";
import { PainelTotais, type LinhaTotal } from "@/components/listagem/painel-totais";
import { CHAVES_NOTAS, totaisNotas } from "@/lib/listagem/totais-selecao";
import { formatarDocumento } from "@/lib/documento";
import { LABEL_AMBIENTE } from "@/lib/nfse/regras";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import {
  acoesDaNota, acoesDeLeitura, dataDaNota, faturasParaReemitir, GRUPOS_SITUACAO, hrefMedicao, hrefOs, motivoSemArquivo,
  MSG_EMITIR_SELECAO, MSG_EXCLUIR_NOTA, notaComFalha, TOM_STATUS_NOTA, type GrupoSituacao, type OrdemNotas,
} from "@/lib/nfse/central";
import type { DadosCentral, DetalheNota, NotaLinha } from "@/lib/nfse/central-server";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { EmAbertoNfseLista } from "@/components/fiscal/em-aberto-nfse";
import { BotoesTopoNotas, LoteNotas } from "@/components/fiscal/lote-notas";
import { useModulos } from "@/components/providers/modulos-provider";
import { SituacaoEmissao } from "@/components/fiscal/situacao-emissao";
import { abrirCancelamentoNfse, CancelarNfse } from "@/components/fiscal/cancelar-nfse";
import { MSG_CANCELAR, pedidoEmAndamento, rotuloDoPedido } from "@/lib/nfse/cancelamento";
import type { SituacaoEmissaoTela } from "@/lib/nfse/situacao-emissao-server";
import { SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

/**
 * Tela central "Notas fiscais de serviço" (Financeiro › Fiscal): período (mês com ‹ › ou
 * intervalo), busca, situação e ambiente na URL (filtro no servidor); cards do período; a lista
 * (tabela no desktop, cartões no celular) e, por nota, só as ações que funcionam no status dela.
 */
export function NotasCentralView({ dados, emissao = null }: { dados: DadosCentral; emissao?: SituacaoEmissaoTela | null }) {
  // Seleção da página (realce da linha + painel "Total dos N selecionados")
  return <SelecaoLinhasProvider idsPagina={dados.notas.map((n) => n.id)}><NotasCentralCorpo dados={dados} emissao={emissao} /></SelecaoLinhasProvider>;
}

/**
 * Link das faturas em aberto (auditoria 05/12, F10): a lista de medições aprovadas no MESMO período da
 * central. As duas telas leem o período da URL com lerPeriodo e filtram a medição pela data de criação;
 * só o padrão muda (a central abre no mês corrente, as medições em "todo o período"). Por isso os
 * parâmetros de período da URL vão como estão e, sem nenhum, vai o mês que a central está mostrando.
 */
export function hrefMedicoesEmAberto(sp: Pick<URLSearchParams, "get">, mesDaCentral: string | null) {
  const q = new URLSearchParams({ status: "PC_RECEBIDO", nota: FILTRO_SEM_NOTA });
  let comPeriodo = false;
  for (const chave of Object.keys(PARAMS_PERIODO)) {
    const v = sp.get(chave);
    if (v) { q.set(chave, v); comPeriodo = true; }
  }
  if (!comPeriodo && mesDaCentral) q.set("mes", mesDaCentral);
  return `/financeiro/faturas?${q.toString()}`;
}

const DICA_EM_ABERTO = "Faturas aprovadas no período (pedido de compra recebido) ainda sem NFS-e.";
const DICA_TOTAL_PERIODO = "Em aberto, em transmissão e emitidas: tudo o que o período tem para virar nota. As com falha e as canceladas ficam de fora (a fatura da nota com falha já conta em aberto, ou na nota emitida de novo).";
const DICAS_PARTES = {
  transmissao: "Notas enviadas, à espera da resposta da prefeitura.",
  emitidas: "Notas autorizadas pela prefeitura.",
  falha: "Notas rejeitadas pela prefeitura ou com o envio interrompido.",
} as const;
const plural = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;

/**
 * O card "Total do período": faturas em aberto + notas em transmissão e emitidas. A nota com falha fica de fora: a
 * fatura dela continua em aberto (só nota viva a tira de lá) ou já tem a nota emitida de novo, e somava duas vezes
 * (varredura 22/12: fatura de 1.000 com a nota rejeitada e reemitida dava 2.000 no total).
 */
export function totalDoPeriodo(r: DadosCentral["resumo"]) {
  const notas = r.transmissao.q + r.emitidas.q;
  const centavos = [r.aberto, r.transmissao, r.emitidas].reduce((s, c) => s + Math.round(c.v * 100), 0);
  return { v: centavos / 100, q: r.aberto.q + notas, legenda: `${plural(r.aberto.q, "fatura", "faturas")} · ${plural(notas, "nota", "notas")}` };
}

function NotasCentralCorpo({ dados, emissao }: { dados: DadosCentral; emissao: SituacaoEmissaoTela | null }) {
  const router = useRouter();
  const { filtros, resumo } = dados;
  // O perfil somente leitura (Contador) não emite: o "Em aberto" fica só com o número
  const { somenteLeitura, pode } = usePermissoes();
  const { selecionados, ativa: comSelecao, limpar } = useSelecaoLinhas();
  const selecionadas = useMemo(() => dados.notas.filter((n) => selecionados.has(n.id)), [dados.notas, selecionados]);
  const totaisSelecao = useMemo(() => totaisNotas(selecionadas), [selecionadas]);
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: "notas-fiscais", qAtual: filtros.q, paramBusca: "q" });
  const searchParams = useSearchParams();
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [consultando, setConsultando] = useState<string | null>(null);
  const [versaoDetalhe, setVersaoDetalhe] = useState(0);

  const reconsultar = useCallback(async (id: string) => {
    setConsultando(id);
    try {
      const r = await fetch(`/api/fiscal/notas/${id}/consultar`, { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível consultar o PlugNotas. Tente de novo.", "erro"); return; }
      toast(d.status === "CONCLUIDO" ? "Nota emitida." : d.status === "REJEITADO" ? "A prefeitura rejeitou a nota." : "Situação consultada no PlugNotas.", d.status === "REJEITADO" ? "erro" : "sucesso");
      setVersaoDetalhe((v) => v + 1);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setConsultando(null); }
  }, [router]);

  // "Excluir nota com falha" (lib/nfse/excluir-nota-server): confirma, exclui e recarrega a lista (e fecha a gaveta dela)
  const excluir = useCallback(async (id: string) => {
    if (!(await confirmar({ titulo: MSG_EXCLUIR_NOTA.titulo, mensagem: MSG_EXCLUIR_NOTA.pergunta, confirmarTexto: MSG_EXCLUIR_NOTA.confirmar, perigo: true }))) return;
    setConsultando(id);
    try {
      const r = await fetch(`/api/fiscal/notas/${id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível excluir a nota. Tente de novo.", "erro"); return; }
      toast(MSG_EXCLUIR_NOTA.feito);
      setDetalheId((atual) => (atual === id ? null : atual));
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setConsultando(null); }
  }, [router]);

  const totalPeriodo = useMemo(() => totalDoPeriodo(resumo), [resumo]);
  const situacao = dados.emAberto ? "aberto" : filtros.situacao;
  // A faixa filtra a situação; a parte marcada de novo (ou o Total do período) volta para todas
  const escolherParte = (id: string) => {
    if (id !== "periodo") navegar({ situacao: situacao === id ? null : id });
    else if (situacao) navegar({ situacao: null });
  };
  // Ordenar por Data ou Valor (como no Conta Azul): a coluna de novo inverte; trocar de coluna começa do maior
  const ordenar = (k: string) => {
    const dir = filtros.ordem === k && filtros.dir === "desc" ? "asc" : "desc";
    navegar({ ordem: k === "data" ? null : k, dir: dir === "desc" ? null : dir }, true);
  };

  const primeira = (dados.pagina - 1) * dados.porPagina;

  // "Emitir notas fiscais" da seleção: as com falha saem de novo pela fatura delas, na mesma emissão em lote das Faturas
  const [emitirFaturas, setEmitirFaturas] = useState<string[] | null>(null);
  const faturasDaSelecao = useMemo(() => faturasParaReemitir(selecionadas), [selecionadas]);
  const comFalha = selecionadas.filter((n) => notaComFalha(n.status) && n.medicaoId).length;
  const barraSelecao = (celular = false) => (
    <BarraSelecao n={selecionados.size} onLimpar={limpar} celular={celular}>
      {pode("financeiro", "fiscal") && (
        <AcaoSelecao onClick={() => setEmitirFaturas(faturasDaSelecao)} data-emitir-selecionadas=""
          motivo={selecionados.size === 0 ? MSG_EMITIR_SELECAO.semNota : faturasDaSelecao.length === 0 ? MSG_EMITIR_SELECAO.semFalha : null}>
          Emitir notas fiscais
        </AcaoSelecao>
      )}
    </BarraSelecao>
  );

  return (
    <div className="space-y-3" data-notas-central>
      {/* Impressão: folha deitada, as colunas da tela cabem; janela aberta não vai ao papel */}
      <style>{"@media print { @page { size: A4 landscape; margin: 1cm; } [role=dialog] { display: none !important; } }"}</style>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="p-2 bg-surface-alt rounded-lg print:hidden"><FileText className="w-5 h-5 text-ink-muted" /></div>
        <h1 className="page-title">Notas fiscais de serviço</h1>
        <Dica texto="NFS-e emitidas pelo PlugNotas a partir das medições e das OS concluídas." rotulo="Notas fiscais de serviço" lado="direita" />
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
        {[filtros.periodo.rotulo, filtros.situacao && GRUPOS_SITUACAO[filtros.situacao as GrupoSituacao].rotulo, filtros.q && `Pesquisa: ${filtros.q}`,
          dados.total > dados.notas.length && `Notas ${primeira + 1} a ${primeira + dados.notas.length} de ${dados.total}`].filter(Boolean).join(" · ")}
      </p>

      {/* Barra enxuta: período (pela data da nota) + busca + "Mais filtros" (painel recolhido) — padrão da casa */}
      <div className="print:hidden">
      <BarraFiltros
        periodo={<BarraPeriodo rotulo="Data da nota" periodo={filtros.periodo} navegar={navegar} permitirTodos dica="Pela data de autorização da nota (ou de envio, se ainda não autorizada)." />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar no período selecionado" rotulo="Pesquisar no período selecionado" carregando={pendente} />}
        paramBusca="q" navegar={navegar}
        filtros={(l) => {
          const { navegar } = l;
          const f = valoresDe(filtros, l);
          // "Em aberto" não vem do endereço resolvido: até a pessoa mexer, vale o que a tela mostra
          const sit = l.mexido?.("situacao") ? l.get("situacao") : situacao;
          return [
          { id: "situacao", label: "Situação", params: ["situacao"], render: () => (
            <select value={sit} onChange={(e) => navegar({ situacao: e.target.value || null })} aria-label="Situação" className={inputFiltro(sit)} data-filtro-situacao>
              <option value="">Todas as situações</option>
              {!somenteLeitura && <option value="aberto">Em aberto</option>}
              {(Object.keys(GRUPOS_SITUACAO) as GrupoSituacao[]).map((g) => <option key={g} value={g}>{GRUPOS_SITUACAO[g].rotulo}</option>)}
            </select>
          ) },
          { id: "ambiente", label: "Ambiente", params: ["ambiente"], render: () => (
            <select value={f.ambiente ?? ""} onChange={(e) => navegar({ ambiente: e.target.value || null })} aria-label="Ambiente" className={inputFiltro(f.ambiente)} data-filtro-ambiente>
              <option value="">Todos os ambientes</option>
              <option value="HOMOLOGACAO">Homologação</option>
              <option value="PRODUCAO">Produção</option>
            </select>
          ) },
          ];
        }}
      />
      </div>

      {/* A faixa do período (e do ambiente escolhido), na ordem e no jeito do Conta Azul: a quantidade no rótulo e o valor
          embaixo. "Em aberto" conta faturas (ainda sem nota) e abre a lista delas aqui mesmo. O total soma o que o período tem para virar
          nota: as com falha e as canceladas ficam de fora (totalDoPeriodo) */}
      <FaixaQuantidade rotuloAcessivel="Notas do período" ativa={situacao || "periodo"} onEscolher={escolherParte} partes={[
        { id: "aberto", rotulo: "Em aberto", cor: "text-previsto-texto", q: resumo.aberto.q, v: resumo.aberto.v, dica: DICA_EM_ABERTO,
          ...(somenteLeitura && { parada: true }) },
        { id: "transmissao", rotulo: "Em transmissão", cor: "text-atencao-texto", ...resumo.transmissao, dica: DICAS_PARTES.transmissao },
        { id: "emitidas", rotulo: "Emitidas", cor: "text-ok-texto", ...resumo.emitidas, dica: DICAS_PARTES.emitidas },
        { id: "falha", rotulo: "Com falha", cor: "text-atrasado-texto", ...resumo.falha, dica: DICAS_PARTES.falha },
        { id: "canceladas", rotulo: "Canceladas", cor: "text-ink-muted", ...resumo.canceladas },
        { id: "periodo", rotulo: "Total do período", cor: "text-acento", q: totalPeriodo.q, v: totalPeriodo.v, dica: DICA_TOTAL_PERIODO },
      ]} />

      <div className="card overflow-hidden">
        {dados.emAberto ? (
          <EmAbertoNfseLista dados={dados.emAberto} hrefFaturas={hrefMedicoesEmAberto(searchParams, filtros.periodo.mes)} onVoltar={() => navegar({ situacao: null })} />
        ) : dados.notas.length === 0 ? (
          filtros.q ? <SemResultado periodo={filtros.periodo.tipo !== "todos"} busca={filtros.q} rotulo="Limpar pesquisa" onLimpar={() => { setBusca(""); navegar({ q: null }); }} /> : <SemResultado periodo frase={`Nenhuma nota em ${filtros.periodo.tipo === "mes" ? filtros.periodo.rotulo.toLowerCase() : "o período"}.`} />
        ) : (
          <>
            {/* Desktop: a tabela profissional (components/listagem/tabela-pro — colunas redimensionáveis, menu "Colunas", preferência por usuário) */}
            <div data-tabela-rolagem>
              <TabelaPro
                tela="notas-fiscais"
                atributos={{ "data-tabela": true }}
                barra={comSelecao ? barraSelecao() : null}
                ordenacao={{ ativa: filtros.ordem, dir: filtros.dir, onOrdenar: ordenar }}
                // As colunas na ordem do Conta Azul: Data, Número, Venda, Cliente, Valor, Situação e Ações
                colunas={[
                  // Sem a coluna das caixas no somente leitura (Contador): a lista não oferece seleção nem lote
                  ...(comSelecao ? [{ id: "sel", titulo: "Selecionar a página", fixa: true, largura: 36, cabecalho: <CheckboxSelecaoPagina />, classe: "pl-3" }] : []),
                  { id: "data", titulo: "Data", largura: 104, ordenar: "data", dica: "Data da autorização; na nota ainda não autorizada, a do envio." },
                  { id: "numero", titulo: "Número", largura: 128, dica: "O número da NFS-e, dado pela prefeitura na autorização." },
                  { id: "origem", titulo: "Venda", largura: 168 },
                  { id: "tomador", titulo: "Cliente", obrigatoria: true, minimo: 180 },
                  { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true, ordenar: "valor" satisfies OrdemNotas },
                  { id: "situacao", titulo: "Situação", largura: 200, obrigatoria: true },
                  { id: "ambiente", titulo: "Ambiente", largura: 120 },
                  { id: "acoes", titulo: "Ações", fixa: true, largura: 96, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
                ]}
                linhas={dados.notas.map((n) => ({
                  id: n.id,
                  // A borda vermelha à esquerda na nota com falha, como no Conta Azul
                  classe: notaComFalha(n.status) ? BORDA_FALHA_LINHA : undefined,
                  atributos: { "data-nota": n.id, "data-status": n.status, "data-com-falha": notaComFalha(n.status) ? "" : undefined },
                  aoAbrir: () => setDetalheId(n.id),
                  celulas: {
                    sel: <CheckboxSelecao id={n.id} rotulo={n.numero ? `nota ${n.numero}` : n.tomadorNome} />,
                    data: <span className={cn(PLANILHA.data, PLANILHA.apagado)}><DataNota n={n} /></span>,
                    numero: <span className={cn(PLANILHA.codigo, "font-normal text-ink")}>{n.numero ?? "—"}</span>,
                    origem: <Origem n={n} />,
                    tomador: (
                      <>
                        <p className={cn(PLANILHA.nome, "truncate")} title={n.tomadorNome}>{n.tomadorNome}</p>
                        <p className="text-[11px] text-ink-subtle whitespace-nowrap tabular-nums">{formatarDocumento(n.tomadorCpfCnpj)}</p>
                      </>
                    ),
                    valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")} data-valor>{valorSemMoeda(n.valorServicos)}</span>,
                    situacao: <Situacao n={n} />,
                    ambiente: <Ambiente a={n.ambiente} />,
                    acoes: <span data-celula-acoes><AcoesComBotao><AcoesNota n={n} onDetalhes={() => setDetalheId(n.id)} onReconsultar={() => reconsultar(n.id)} onExcluir={() => excluir(n.id)} consultando={consultando === n.id} /></AcoesComBotao></span>,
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
                <li key={n.id} className={cn("p-3 space-y-2", notaComFalha(n.status) && "border-l-4 border-l-atrasado", selecionados.has(n.id) && "bg-primary-50")} data-nota={n.id} data-status={n.status} data-selecionada={selecionados.has(n.id) ? "" : undefined}>
                  <div className="flex items-start justify-between gap-2">
                    {comSelecao && <div className="pt-0.5 w-4 shrink-0"><CheckboxSelecao id={n.id} rotulo={n.numero ? `nota ${n.numero}` : n.tomadorNome} /></div>}
                    <div className="min-w-0 flex-1 space-y-1">
                      <Situacao n={n} />
                      <p className="font-medium text-ink truncate">{n.tomadorNome}</p>
                      <p className="text-xs text-ink-subtle">{formatarDocumento(n.tomadorCpfCnpj)}</p>
                    </div>
                    <AcoesNota n={n} onDetalhes={() => setDetalheId(n.id)} onReconsultar={() => reconsultar(n.id)} onExcluir={() => excluir(n.id)} consultando={consultando === n.id} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-ink-muted">
                    <span>Nº <span className="font-mono text-ink">{n.numero ?? "—"}</span> · <DataNota n={n} /></span>
                    <span className="font-semibold text-sm text-ink tabular-nums">{formatarMoeda(n.valorServicos)}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><Origem n={n} /><Ambiente a={n.ambiente} /></div>
                </li>
              ))}
            </ul>
          </>
        )}

        {!dados.emAberto && dados.notas.length > 0 && (
          <PainelTotais unidade={["nota", "notas"]}
            periodo={{
              rotulo: filtros.periodo.rotulo, subtitulo: filtros.periodo.rotulo,
              total: linhaTotal("total", resumo.total),
              linhas: CHAVES_NOTAS.filter((k) => k !== "total").map((k) => linhaTotal(k, resumo[k])),
            }}
            selecao={{ n: selecionados.size, naPagina: selecionadas.length, total: linhaTotal("total", totaisSelecao.total), linhas: CHAVES_NOTAS.filter((k) => k !== "total").map((k) => linhaTotal(k, totaisSelecao[k])) }}
          />
        )}
        {!dados.emAberto && <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40 print:hidden">
          <Paginacao total={dados.total} pagina={dados.pagina} porPagina={dados.porPagina} onNavegar={navegar} rotulo={dados.total === 1 ? "nota" : "notas"} />
        </div>}
      </div>

      <GavetaNota id={detalheId} versao={versaoDetalhe} onFechar={() => setDetalheId(null)}
        onReconsultar={reconsultar} onExcluir={excluir} consultando={!!detalheId && consultando === detalheId} />
      <CancelarNfse onMudou={() => setVersaoDetalhe((v) => v + 1)} />

      {/* A emissão em lote das Faturas (a mesma janela, a mesma permissão no servidor), aberta para as faturas da seleção */}
      <SelecaoMassaProvider entidade="faturas" idsPagina={SEM_IDS} total={0}>
        <BarraAcoesMassa pedido={emitirFaturas ? { acao: "emitir-nfse", ids: emitirFaturas } : null} onPedidoFechado={() => { setEmitirFaturas(null); limpar(); }}
          previa={() => <>{plural(selecionados.size, "nota selecionada", "notas selecionadas")}, {comFalha} com falha. As outras ficam como estão.</>} />
      </SelecaoMassaProvider>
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
    <div className="space-y-1 max-w-[190px]">
      <StatusPill tom={TOM_STATUS_NOTA[n.status] ?? "previsto"} tamanho="sm" data-situacao={n.status}>
        {(n.status === "ENVIANDO" || n.status === "PROCESSANDO") && <Loader2 className="w-3 h-3 animate-spin" />}{n.statusLabel}
      </StatusPill>
      {falhou && n.motivo && (
        <p className="text-xs text-atrasado-texto line-clamp-2 flex gap-1" title={n.motivo} data-motivo><AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />{n.motivo}</p>
      )}
      {rotuloDoPedido(n.status, n.cancelamentoStatus) && <p className="text-xs text-atencao-texto" data-pedido-cancelamento={n.cancelamentoStatus}>{rotuloDoPedido(n.status, n.cancelamentoStatus)}</p>}
    </div>
  );
}
function DataNota({ n }: { n: NotaLinha }) {
  return <span title={n.autorizadaEm ? "Data da autorização" : "Data do envio"}>{formatarData(dataDaNota(n))}</span>;
}
function Origem({ n }: { n: NotaLinha }) {
  const os = n.ordemServicoId && n.osNumero && n.origem === "OS";
  // O perfil somente leitura (Contador) não abre a OS nem a medição: a origem aparece em texto
  const { somenteLeitura } = usePermissoes();
  const medicao = n.medicaoRotulo ?? (n.medicaoNumero ? rotuloMedicao({ numero: n.medicaoNumero }) : "");
  if (somenteLeitura) {
    return (
      <span className="inline-flex flex-col gap-0.5" data-origem>
        {os && <span className="whitespace-nowrap">OS {n.osNumero}</span>}
        {n.medicaoId && n.medicaoNumero && <span className={cn("whitespace-nowrap", os && "text-xs text-ink-muted")}>{medicao}</span>}
        {!os && !n.medicaoId && <span className="text-ink-subtle">—</span>}
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col gap-0.5" data-origem>
      {os && <Link prefetch={false} href={hrefOs(n.ordemServicoId!)} className="text-acento hover:underline whitespace-nowrap">OS {n.osNumero}</Link>}
      {n.medicaoId && n.medicaoNumero && (
        <Link prefetch={false} href={hrefMedicao(n.medicaoId)} className={cn("hover:underline whitespace-nowrap", os ? "text-xs text-ink-muted" : "text-acento")}>{medicao}</Link>
      )}
      {!os && !n.medicaoId && <span className="text-ink-subtle">—</span>}
    </span>
  );
}
function Ambiente({ a }: { a: string }) {
  return <StatusPill tom={a === "PRODUCAO" ? "ok-solido" : "acento"} tamanho="sm" data-ambiente={a}>{a === "PRODUCAO" ? "Produção" : "Homologação"}</StatusPill>;
}

/* ───────── Ações por nota: o botão "Ações ▾" na tabela, com os itens do Conta Azul (⋮ nos cartões do celular) ───────── */
function AcoesNota({ n, onDetalhes, onReconsultar, onExcluir, consultando }: { n: NotaLinha; onDetalhes: () => void; onReconsultar: () => void; onExcluir: () => void; consultando: boolean }) {
  const { somenteLeitura, pode } = usePermissoes();
  const modulos = useModulos();
  const a = somenteLeitura ? acoesDeLeitura(acoesDaNota(n)) : acoesDaNota(n);
  const comFalha = notaComFalha(n.status);
  const podeCancelar = pode("financeiro", "cancelarNfse");
  return (
    <div className="inline-flex items-center gap-1">
      <MenuAcoes ocupado={consultando}>
        {(fechar) => (
          <>
            <ItemMenu icone={Eye} onClick={() => { fechar(); onDetalhes(); }} id="detalhes">Visualizar NFS-e</ItemMenu>
            {a.contrato && pode("contratos", "visualizar") && modulos.tem("contratos") && <ItemMenu icone={FileSignature} href={a.contrato} id="contrato">Visualizar contrato</ItemMenu>}
            {a.origem && <ItemMenu icone={ExternalLink} href={a.origem} id="origem">{n.origem === "OS" && n.osNumero ? `Abrir OS ${n.osNumero}` : `Abrir a ${(n.medicaoRotulo ?? (n.medicaoNumero ? rotuloMedicao({ numero: n.medicaoNumero }) : "fatura")).replace(/^\S/, (c) => c.toLowerCase())}`}</ItemMenu>}
            {/* A nota com falha não tem arquivo (a prefeitura não autorizou): os itens saem, como no Conta Azul */}
            {!comFalha && <ItemMenu icone={Download} href={`/api/fiscal/notas/${n.id}/arquivo?tipo=pdf`} novaAba desabilitado={!a.pdf} motivo={motivoSemArquivo(n.status, "pdf")} id="pdf">Baixar DANFSE (PDF)</ItemMenu>}
            {!comFalha && <ItemMenu icone={Download} href={`/api/fiscal/notas/${n.id}/arquivo?tipo=xml`} desabilitado={!a.xml} motivo={motivoSemArquivo(n.status, "xml")} id="xml">Baixar XML</ItemMenu>}
            {a.reconsultar && <ItemMenu icone={RefreshCw} onClick={() => { fechar(); onReconsultar(); }} id="reconsultar">Reconsultar situação</ItemMenu>}
            {a.reemitir && <ItemMenu icone={RotateCcw} href={a.reemitir} id="reemitir">Corrigir e reemitir</ItemMenu>}
            {(a.cancelar || a.excluir) && <SeparadorMenu />}
            {a.cancelar && <ItemMenu icone={Ban} onClick={() => { fechar(); abrirCancelamentoNfse(n.id); }} desabilitado={!podeCancelar} motivo={MSG_CANCELAR.semPermissao} perigo={!pedidoEmAndamento(n.cancelamentoStatus)} id="cancelar">{pedidoEmAndamento(n.cancelamentoStatus) ? MSG_CANCELAR.ver : MSG_CANCELAR.menu}</ItemMenu>}
            {a.excluir && <ItemMenu icone={Trash2} onClick={() => { fechar(); onExcluir(); }} perigo id="excluir">{MSG_EXCLUIR_NOTA.item}</ItemMenu>}
          </>
        )}
      </MenuAcoes>
    </div>
  );
}

/* ───────── Detalhe da nota (o layout do Conta Azul: blocos + "Totais da nota fiscal") ───────── */
function GavetaNota({ id, versao, onFechar, onReconsultar, onExcluir, consultando }: {
  id: string | null; versao: number; onFechar: () => void; onReconsultar: (id: string) => void; onExcluir: (id: string) => void; consultando: boolean;
}) {
  const [nota, setNota] = useState<DetalheNota | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    if (!id) { setNota(null); setErro(null); return; }
    let vivo = true;
    setErro(null);
    fetch(`/api/fiscal/notas/${id}`)
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!vivo) return; if (r.ok) setNota(d); else setErro(d.erro ?? "Não foi possível carregar a nota. Tente de novo."); })
      .catch(() => { if (vivo) setErro("Sem conexão. Tente de novo."); });
    return () => { vivo = false; };
  }, [id, versao, tentativa]);

  const n = nota && nota.id === id ? nota : null;
  const { somenteLeitura, pode } = usePermissoes();
  const a = n ? (somenteLeitura ? acoesDeLeitura(acoesDaNota(n)) : acoesDaNota(n)) : null;
  const t = n?.tomador ?? null;
  const desc = n ? descricaoLc116(n.codigoLc116) : null;
  return (
    <Modal aberto={!!id} onFechar={onFechar} tamanho="2xl" titulo={n ? `Nota fiscal de serviço${n.numero ? ` · NFS-e ${n.numero}` : ""}` : "Nota fiscal de serviço"}>
      {erro ? <ErroAoCarregar oque="a nota" motivo={erro} onTentar={() => { setErro(null); setTentativa((n) => n + 1); }} data-gaveta-erro />
        : !n ? <div className="flex items-center gap-2 text-sm text-ink-muted"><Loader2 className="w-4 h-4 animate-spin" /> Carregando…</div>
        : (
          <div className="space-y-4 text-sm" data-gaveta-nota={n.id}>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tom={TOM_STATUS_NOTA[n.status] ?? "previsto"} data-gaveta-situacao={n.status}>{n.statusLabel}</StatusPill>
              <Ambiente a={n.ambiente} />
              {rotuloDoPedido(n.status, n.cancelamentoStatus) && <span className="text-xs text-atencao-texto" data-gaveta-pedido-cancelamento>{rotuloDoPedido(n.status, n.cancelamentoStatus)}</span>}
            </div>
            {(n.status === "REJEITADO" || n.status === "INTERROMPIDO") && n.motivo && (
              <MotivoFalha motivo={n.motivo} clienteId={n.clienteId} dados={{ "data-gaveta-motivo": "" }}
                titulo={n.status === "INTERROMPIDO" ? "O envio da NFS-e foi interrompido" : "Motivo da rejeição"} />
            )}

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] items-start">
              <div className="space-y-4 min-w-0">
                <BlocoNota titulo="Informações da nota fiscal" data-bloco-nota="nota">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <CampoNota rotulo="Número da NFS-e" data-gaveta-numero>{n.numero}</CampoNota>
                    <CampoNota rotulo="Data de emissão">{n.autorizadaEm ? formatarData(n.autorizadaEm) : null}</CampoNota>
                    <CampoNota rotulo="Código de verificação">{n.codigoVerificacao}</CampoNota>
                    <CampoNota rotulo="Protocolo">{n.protocolo}</CampoNota>
                    <CampoNota rotulo="Ambiente">{LABEL_AMBIENTE[n.ambiente as keyof typeof LABEL_AMBIENTE] ?? n.ambiente}</CampoNota>
                    <CampoNota rotulo="Enviada em" className="sm:col-span-2">{formatarDataHora(n.criadoEm)}{n.emitidaPor ? ` por ${n.emitidaPor}` : ""}</CampoNota>
                    <CampoNota rotulo="Conta a receber">
                      {n.contaReceber && <Link prefetch={false} href={`/financeiro/contas-receber?q=${encodeURIComponent(n.contaReceber.numero)}&periodo=todos`} className="text-acento hover:underline">{n.contaReceber.numero}</Link>}
                    </CampoNota>
                  </div>
                </BlocoNota>

                <BlocoNota titulo="Informações do cliente" data-bloco-nota="cliente">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <OpcoesNota rotulo="Tipo de pessoa" opcoes={OPCOES_PESSOA} valor={tipoDePessoa(n.tomadorCpfCnpj)} />
                    <CampoNota rotulo={tipoDePessoa(n.tomadorCpfCnpj) === "FISICA" ? "CPF" : "CNPJ"}>{formatarDocumento(n.tomadorCpfCnpj)}</CampoNota>
                    <CampoNota rotulo="Cliente" className="sm:col-span-2">{n.tomadorNome}</CampoNota>
                    <CampoNota rotulo="CEP">{t?.cep}</CampoNota>
                    <CampoNota rotulo="Endereço" className="sm:col-span-2">{t?.endereco}</CampoNota>
                    <CampoNota rotulo="Número">{t?.numero}</CampoNota>
                    <CampoNota rotulo="Complemento">{t?.complemento}</CampoNota>
                    <CampoNota rotulo="Bairro">{t?.bairro}</CampoNota>
                    <CampoNota rotulo="Cidade">{t?.cidade ? `${t.cidade}${t.estado ? ` (${t.estado})` : ""}` : null}</CampoNota>
                    <CampoNota rotulo="E-mail">{t?.email}</CampoNota>
                  </div>
                </BlocoNota>

                <BlocoNota titulo="Informações do serviço" data-bloco-nota="servico">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <CampoNota rotulo="Código do serviço prestado" data-codigo-servico>{n.codigoTributacao ?? n.codigoLc116}{desc ? ` | ${desc}` : ""}</CampoNota>
                      {n.codigoLc116 && <p className="text-xs text-ink-muted mt-1">LC 116 {rotuloLc116(n.codigoLc116)} · código municipal {n.codigoTributacao ?? "—"}</p>}
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-xs text-ink-muted mb-1">Descrição do serviço</p>
                      <p className="whitespace-pre-wrap rounded-lg border border-surface-border bg-surface-alt/60 px-3 py-2 text-ink" data-gaveta-discriminacao>{n.discriminacao}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-xs text-ink-muted mb-1">Itens desta nota</p>
                      <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
                        {n.itens.map((i, k) => (
                          <li key={k} className="flex justify-between gap-3 px-3 py-1.5">
                            <span className="text-ink">{i.descricao}{i.quantidade !== 1 ? <span className="text-ink-muted"> · {i.quantidade.toLocaleString("pt-BR")}×</span> : null}</span>
                            <span className="tabular-nums text-ink whitespace-nowrap">{formatarMoeda(i.valorTotal)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </BlocoNota>

                <BlocoNota titulo="ISS – Imposto sobre serviço" data-bloco-nota="iss">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <CampoNota rotulo="ISS (%)" data-gaveta-iss>{n.aliquotaIss != null ? `${n.aliquotaIss.toLocaleString("pt-BR")}%` : null}</CampoNota>
                    <CampoNota rotulo="Desconto incondicionado">{formatarMoeda(n.valorDesconto)}</CampoNota>
                    <OpcoesNota rotulo="Responsável pelo recolhimento do ISS" opcoes={OPCOES_RECOLHIMENTO} valor={n.issRetido ? "CLIENTE" : "EMPRESA"} data-recolhimento={n.issRetido ? "CLIENTE" : "EMPRESA"} />
                  </div>
                </BlocoNota>

                <BlocoNota titulo="Impostos retidos" data-bloco-nota="retidos">
                  <p className="text-ink-muted">
                    {TEXTO_RETENCOES_NA_FATURA}{" "}
                    {a?.origem && <Link prefetch={false} href={a.origem} className="text-acento hover:underline">Abrir a origem</Link>}
                  </p>
                </BlocoNota>

                <BlocoNota titulo="Histórico" data-bloco-nota="historico">
                  <ol className="space-y-2 border-l-2 border-surface-border pl-3" data-gaveta-historico>
                    {n.eventos.map((e, k) => (
                      <li key={k}>
                        <p className="text-xs text-ink-muted">{formatarDataHora(e.criadoEm)} · {e.usuario ?? "Sistema"}</p>
                        <p className="text-ink">{e.mensagem ?? e.status ?? e.tipo}</p>
                      </li>
                    ))}
                  </ol>
                </BlocoNota>
              </div>

              <aside className="lg:sticky lg:top-20">
                <TotaisDaNota semRetencoes t={totaisDaNota({ valorServicos: n.valorServicos, valorDesconto: n.valorDesconto, aliquotaIss: n.aliquotaIss, issRetido: n.issRetido })} />
              </aside>
            </div>

            {a && (
              <div className="sticky bottom-0 -mx-5 -mb-5 px-5 py-3 border-t border-surface-border bg-white flex flex-wrap justify-end gap-2" data-gaveta-acoes>
                {a.reconsultar && <button type="button" onClick={() => onReconsultar(n.id)} disabled={consultando} className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-gaveta="reconsultar"><RefreshCw className={cn("w-4 h-4", consultando && "animate-spin")} /> Reconsultar situação</button>}
                {a.reemitir && <Link prefetch={false} href={a.reemitir} className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-gaveta="reemitir"><RotateCcw className="w-4 h-4" /> Corrigir e reemitir</Link>}
                {a.pdf && <a href={`/api/fiscal/notas/${n.id}/arquivo?tipo=pdf`} target="_blank" rel="noreferrer" className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-gaveta="pdf"><Download className="w-4 h-4" /> PDF</a>}
                {a.xml && <a href={`/api/fiscal/notas/${n.id}/arquivo?tipo=xml`} className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-gaveta="xml"><Download className="w-4 h-4" /> XML</a>}
                {a.origem && <Link prefetch={false} href={a.origem} className="btn-secondary inline-flex items-center gap-1.5 text-sm" data-gaveta="origem"><ExternalLink className="w-4 h-4" /> Abrir origem</Link>}
                {a.excluir && <button type="button" onClick={() => onExcluir(n.id)} disabled={consultando} className="btn-danger inline-flex items-center gap-1.5 text-sm" data-gaveta="excluir"><Trash2 className="w-4 h-4" /> Excluir</button>}
                {a.cancelar && pode("financeiro", "cancelarNfse") && <button type="button" onClick={() => abrirCancelamentoNfse(n.id)} className={cn(pedidoEmAndamento(n.cancelamentoStatus) ? "btn-secondary" : "btn-danger", "inline-flex items-center gap-1.5 text-sm")} data-gaveta="cancelar"><Ban className="w-4 h-4" /> {pedidoEmAndamento(n.cancelamentoStatus) ? MSG_CANCELAR.ver : MSG_CANCELAR.menu}</button>}
              </div>
            )}
          </div>
        )}
    </Modal>
  );
}

/** Uma linha do painel de totais com o rótulo e a cor do card correspondente */
const ROTULO_TOTAL: Record<string, { rotulo: string; cor?: string }> = {
  transmissao: { rotulo: "Em transmissão", cor: "text-atencao-texto" }, emitidas: { rotulo: "Emitidas", cor: "text-ok-texto" },
  falha: { rotulo: "Com falha", cor: "text-atrasado-texto" }, canceladas: { rotulo: "Canceladas", cor: "text-ink-muted" }, total: { rotulo: "Total emitido" },
};
const linhaTotal = (chave: string, s: { v: number; q: number }): LinhaTotal => ({ chave, ...ROTULO_TOTAL[chave], v: s.v, q: s.q });
