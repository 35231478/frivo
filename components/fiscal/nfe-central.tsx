"use client";

/**
 * NF-e de produto (PR5): a aba "NF-e" da central de notas (Financeiro › Notas fiscais › NF-e). Período e busca na
 * URL (filtro no servidor); a lista (tabela no desktop, cartões no celular) com o motivo da falha legível e o atalho
 * para corrigir; por nota, os arquivos e o envio por e-mail. Só homologação (sandbox do PlugNotas).
 *
 * PR7, conferida com a referência de mercado: "Nova ▾" (venda, compra e remessa em teste, outras naturezas), a configuração em
 * 3 passos com o aviso da SEFAZ, "Ações ▾" (enviar as notas do período ao contador, exportar planilha), cartões Canceladas, Pendentes,
 * Emitidas e Total do período, colunas Série - NF, Emissão, Cliente/Fornecedor, Tipo, Situação e Valor e, por nota,
 * DANFE (ou a prévia, antes de emitir), XML, carta de correção, devolução e cancelar. Os orçamentos aprovados sem NF-e ficam em "Em aberto" (Nova › Venda).
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle, ArrowLeft, Ban, Calculator, CheckCircle2, ChevronDown, Download, ExternalLink, FilePenLine, FileSpreadsheet, FileText,
  Eye, Mail, Package, Plus, RefreshCw, Send, Settings2, Sigma, Clock3, ShoppingCart, PackagePlus, Truck, Undo2, Wallet,
} from "lucide-react";
import { useState } from "react";
import { BarraPeriodo, CardResumo, GradeCards } from "@/components/listagem/periodo-cards";
import { BarraFiltros, inputFiltro } from "@/components/listagem/barra-filtros";
import { CampoBusca, Paginacao } from "@/components/listagem/listagem-ui";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { ItemMenu, MenuAcoes, SeparadorMenu } from "@/components/ui/menu-acoes";
import { StatusPill } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { EnviarNfeEmail, hrefArquivoNfe } from "@/components/fiscal/arquivos-nfe-ui";
import { CancelarNfe, CartaCorrecaoNfe } from "@/components/fiscal/eventos-nfe";
import { DevolverNfe } from "@/components/fiscal/devolver-nfe";
import { NfeAvulsa } from "@/components/fiscal/nfe-avulsa";
import { EnviarNfeContador } from "@/components/fiscal/enviar-nfe-contador";
import type { NotaNfeTela } from "@/components/fiscal/emitir-nfe";

import { formatarDocumento } from "@/lib/documento";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { aguardandoNfe, LINK_NFE_PRODUTO, podeCancelarNfe, podeCorrigirNfe, rotuloSerieNf } from "@/lib/nfe/nota-nfe";
import { toast } from "@/components/ui/avisos";
import { arquivoDisponivel, TIPOS_ARQUIVO_NFE, type TipoArquivoNfe } from "@/lib/nfe/arquivos-nfe";
import { ehAvulsa, type TipoAvulsa } from "@/lib/nfe/avulsa-nfe";
import { ORIGEM_DEVOLUCAO, podeDevolverNfe } from "@/lib/nfe/devolucao-nfe";
import { AVISO_SEFAZ, DICA_SEFAZ, type PassoConfigNfe } from "@/lib/nfe/passos-config-nfe";
import type { DadosCentralNfe, GrupoNfe, NfeLinha } from "@/lib/nfe/central-nfe-server";
import { PrimeiraVez, SemResultado } from "@/components/ui/sem-dado";

/** O filtro "Situação" (Mais filtros): os grupos dos cartões e os de dentro de Pendentes */
const SITUACOES: { id: GrupoNfe; rotulo: string }[] = [
  { id: "pendentes", rotulo: "Pendentes" }, { id: "transmissao", rotulo: "Em transmissão" }, { id: "falha", rotulo: "Com falha" },
  { id: "emitidas", rotulo: "Emitidas" }, { id: "canceladas", rotulo: "Canceladas" },
];
const plural = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;

/** A linha da central no formato dos diálogos de cancelar e de carta de correção (PR4) */
const notaDaLinha = (n: NfeLinha): NotaNfeTela => ({
  id: n.id, status: n.status, serie: n.serie, numero: n.numero, chave: n.chave, protocolo: n.protocolo, motivo: n.motivo,
  autorizadaEm: n.autorizadaEm, valorTotal: n.valorTotal, destNome: n.destNome, tentativa: n.tentativa, plugnotasId: n.temArquivos ? n.id : null,
  cancelamentoStatus: n.cancelamentoStatus, cancelamentoJustificativa: n.cancelamentoJustificativa, cancelamentoMotivo: n.cancelamentoMotivo,
  canceladaEm: n.canceladaEm, correcoes: n.correcoes,
});

const natureza = (n: NfeLinha) => (n.devolve ? `${n.naturezaNome} ${n.devolve}` : n.naturezaNome);

const TOM: Record<string, "ok" | "atencao" | "atrasado" | "previsto"> = {
  CONCLUIDO: "ok", ENVIANDO: "atencao", PROCESSANDO: "atencao", REJEITADO: "atrasado", DENEGADO: "atrasado", CANCELADO: "previsto",
};

export function NfeCentralView({ dados }: { dados: DadosCentralNfe }) {
  const router = useRouter();
  const { filtros, resumo } = dados;
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: "notas-nfe", qAtual: filtros.q, paramBusca: "q" });
  const { pode, somenteLeitura } = usePermissoes();
  const podeEnviar = pode("financeiro", "emitirNfe") && !somenteLeitura;
  const [email, setEmail] = useState<NfeLinha | null>(null);
  const [devolver, setDevolver] = useState<NfeLinha | null>(null);
  /** A janela da nota avulsa: nova (o tipo) ou a que voltou com falha (o id dela) */
  const [avulsa, setAvulsa] = useState<{ tipo: TipoAvulsa; notaId?: string } | null>(null);
  const [evento, setEvento] = useState<{ tipo: "cancelar" | "corrigir"; nota: NotaNfeTela } | null>(null);
  const cartao = (g: GrupoNfe) => ({ ativo: filtros.situacao === g, onClick: () => navegar({ situacao: filtros.situacao === g ? null : g }) });
  const emAberto = filtros.situacao === "aberto";
  const aoEvento = (n: NotaNfeTela, fechar: boolean) => { if (fechar) setEvento(null); else setEvento((e) => (e ? { ...e, nota: n } : e)); router.refresh(); };
  // Caçada NF-e N-5: a nota em transmissão (ou o cancelamento e a carta pendentes) só se atualizava na tela da origem,
  // por 32 s; fechada antes, ficava "Em transmissão" para sempre. Aqui pergunta de novo ao PlugNotas
  const [atualizando, setAtualizando] = useState<string | null>(null);
  async function atualizar(n: NfeLinha) {
    if (atualizando) return;
    setAtualizando(n.id);
    try {
      const r = await fetch(`/api/fiscal/nfe/${encodeURIComponent(n.id)}`, { cache: "no-store" });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast(d?.erro ?? "Não foi possível atualizar a situação. Tente de novo.", "erro"); return; }
      toast("Situação atualizada.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setAtualizando(null); }
  }
  /** A devolução não tem venda onde abrir o "Enviar de novo": vai de novo daqui, com o mesmo número */
  async function reenviar(n: NfeLinha) {
    if (atualizando) return;
    setAtualizando(n.id);
    try {
      const r = await fetch(`/api/fiscal/nfe/${encodeURIComponent(n.id)}/devolucao`, { method: "PUT" });
      const d = await r.json().catch(() => null);
      if (!r.ok) { toast([d?.erro ?? "Não foi possível enviar de novo. Tente de novo.", ...(d?.pendencias ?? []).slice(0, 2).map((p: { texto: string }) => p.texto)].join(" "), "erro"); return; }
      toast("Devolução enviada de novo. Aguardando a SEFAZ.");
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); } finally { setAtualizando(null); }
  }
  const acoesDa = (n: NfeLinha) => (
    <AcoesNfe n={n} podeEnviar={podeEnviar} onEmail={() => setEmail(n)} onEvento={(tipo) => setEvento({ tipo, nota: notaDaLinha(n) })}
      onAtualizar={() => atualizar(n)} onDevolver={() => setDevolver(n)} onReenviar={() => reenviar(n)}
      onCorrigirAvulsa={dados.avulsa && ehAvulsa(n.origemTipo) ? () => setAvulsa({ tipo: n.origemTipo as TipoAvulsa, notaId: n.id }) : null} atualizando={atualizando === n.id} />
  );

  return (
    <div className="space-y-3" data-nfe-central>
      <div className="flex items-center gap-3">
        <div className="p-2 bg-surface-alt rounded-lg"><Package className="w-5 h-5 text-ink-muted" /></div>
        <h1 className="page-title">Notas fiscais de produto</h1>
        <Dica texto="NF-e de venda, remessa e devolução emitidas pelo PlugNotas a partir dos orçamentos aprovados e das receitas. Nesta fase, só homologação (sem valor fiscal)." rotulo="Notas fiscais de produto" lado="direita" />
        {podeEnviar && <div className="ml-auto"><NovaNfe aberto={resumo.aberto.q} avulsa={dados.avulsa} onAvulsa={(tipo) => setAvulsa({ tipo })} onVenda={() => navegar({ situacao: "aberto" })} /></div>}
      </div>

      <ConfiguracaoNfe passos={dados.passos} />

      <BarraFiltros
        periodo={<BarraPeriodo rotulo="Data da nota" periodo={filtros.periodo} navegar={navegar} permitirTodos dica="Pela data de autorização da nota (ou de envio, se ainda não autorizada)." />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar no período selecionado" rotulo="Pesquisar no período selecionado" carregando={pendente} />}
        paramBusca="q" navegar={navegar}
        filtros={[
          { id: "situacao", label: "Situação", params: ["situacao"], render: () => (
            <select value={emAberto ? "" : filtros.situacao} onChange={(e) => navegar({ situacao: e.target.value || null })} aria-label="Situação" className={inputFiltro(emAberto ? "" : filtros.situacao)} data-filtro-situacao>
              <option value="">Todas as situações</option>
              {SITUACOES.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
            </select>
          ) },
        ]}
        extras={<AcoesCentral />}
      />

      <GradeCards colunas={4}>
        <CardResumo id="canceladas" rotulo="Canceladas" icone={Ban} cor="text-ink-muted" q={resumo.canceladas.q} v={resumo.canceladas.v} {...cartao("canceladas")} />
        <CardResumo id="pendentes" rotulo="Pendentes" icone={Clock3} cor="text-atencao-texto" q={resumo.pendentes.q} v={resumo.pendentes.v}
          legenda={resumo.falha.q ? `${plural(resumo.pendentes.q, "nota", "notas")} · ${resumo.falha.q} com falha` : undefined}
          dica="Em transmissão para a SEFAZ ou com falha: ainda não autorizadas." {...cartao("pendentes")} />
        <CardResumo id="emitidas" rotulo="Emitidas" icone={CheckCircle2} cor="text-ok-texto" q={resumo.emitidas.q} v={resumo.emitidas.v} {...cartao("emitidas")} />
        <CardResumo id="total" rotulo="Total do período" icone={Sigma} cor="text-acento" q={resumo.total.q} v={resumo.total.v}
          dica="Todas as notas do período, canceladas inclusive." ativo={false} onClick={filtros.situacao ? () => navegar({ situacao: null }) : undefined} />
      </GradeCards>

      {dados.semNcm > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-sem-ncm={dados.semNcm}>
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            {dados.semNcm === 1 ? "1 produto dos orçamentos sem NF-e está sem NCM." : `${dados.semNcm} produtos dos orçamentos sem NF-e estão sem NCM.`}{" "}
            <Link href={`${hrefSecaoConfig("produtos")}&ncm=sem`} className="font-semibold underline whitespace-nowrap" data-acao="produtos-sem-ncm">Preencher o NCM</Link>
          </p>
        </div>
      )}

      <div className="card overflow-hidden">
        {emAberto ? <ListaEmAberto dados={dados} onVoltar={() => navegar({ situacao: null })} /> : dados.notas.length === 0 ? (
          filtros.q ? <SemResultado periodo={filtros.periodo.tipo !== "todos"} busca={filtros.q} rotulo="Limpar pesquisa" onLimpar={() => { setBusca(""); navegar({ q: null }); }} /> : <SemResultado periodo frase={`Nenhuma NF-e em ${filtros.periodo.tipo === "mes" ? filtros.periodo.rotulo.toLowerCase() : "o período"}.`} />
        ) : (
          <>
            <div data-tabela-rolagem>
              <TabelaPro
                tela="notas-nfe"
                atributos={{ "data-tabela-nfe": true }}
                colunas={[
                  { id: "numero", titulo: "Série - NF", largura: 104 },
                  { id: "data", titulo: "Emissão", largura: 96 },
                  { id: "destinatario", titulo: "Cliente/Fornecedor", obrigatoria: true },
                  { id: "tipo", titulo: "Tipo", largura: 150 },
                  { id: "situacao", titulo: "Situação", largura: 240, obrigatoria: true },
                  { id: "origem", titulo: "Venda", largura: 120 },
                  { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true },
                  { id: "acoes", titulo: "Ações", fixa: true, largura: 56, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
                ]}
                linhas={dados.notas.map((n) => ({
                  id: n.id,
                  atributos: { "data-nfe": n.id, "data-status": n.status },
                  celulas: {
                    numero: <span className={cn(PLANILHA.codigo, "font-normal text-ink whitespace-nowrap")} data-serie-nf>{rotuloSerieNf(n.serie, n.numero)}</span>,
                    data: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(n.autorizadaEm ?? n.criadoEm)}</span>,
                    destinatario: (
                      <>
                        <p className={cn(PLANILHA.nome, "truncate")} title={n.destNome}>{n.destNome}</p>
                        <p className="text-[11px] text-ink-subtle whitespace-nowrap tabular-nums">{formatarDocumento(n.destCpfCnpj)}</p>
                      </>
                    ),
                    tipo: (
                      <>
                        <p className="text-sm text-ink" data-tipo-nfe>{n.tipo}</p>
                        <p className="text-[11px] text-ink-subtle truncate" title={natureza(n)}>{natureza(n)}</p>
                      </>
                    ),
                    situacao: <Situacao n={n} />,
                    valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")}>{valorSemMoeda(n.valorTotal)}</span>,
                    origem: n.origem ? <Link href={n.origem.link} className="text-acento hover:underline whitespace-nowrap">{n.origem.rotulo}</Link> : <span className="text-ink-subtle">—</span>,
                    acoes: acoesDa(n),
                  },
                }))}
              />
            </div>
            <ul className="md:hidden divide-y divide-surface-border" data-cartoes-nfe>
              {dados.notas.map((n) => (
                <li key={n.id} className="p-3 space-y-2" data-nfe={n.id} data-status={n.status}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <Situacao n={n} />
                      <p className="font-medium text-ink truncate">{n.destNome}</p>
                      <p className="text-xs text-ink-subtle">{formatarDocumento(n.destCpfCnpj)}</p>
                    </div>
                    {acoesDa(n)}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-ink-muted">
                    <span>{rotuloSerieNf(n.serie, n.numero)} · {formatarData(n.autorizadaEm ?? n.criadoEm)} · {n.tipo}{n.devolve ? ` · ${natureza(n)}` : ""}</span>
                    <span className="font-semibold text-sm text-ink tabular-nums">{formatarMoeda(n.valorTotal)}</span>
                  </div>
                  {n.origem && <Link href={n.origem.link} className="text-xs text-acento hover:underline">{n.origem.rotulo}</Link>}
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="px-4 py-3 border-t border-surface-border bg-surface-alt/40">
          <Paginacao total={dados.total} pagina={dados.pagina} porPagina={dados.porPagina} onNavegar={navegar}
            rotulo={emAberto ? (dados.total === 1 ? "orçamento" : "orçamentos") : dados.total === 1 ? "nota" : "notas"} />
        </div>
      </div>
      {/* Fora do espaço entre os blocos: a margem dele descia o fundo da janela e deixava uma faixa clara no alto */}
      <div className="contents">
      {devolver && <DevolverNfe notaId={devolver.id} rotulo={rotuloSerieNf(devolver.serie, devolver.numero)} onFechar={() => setDevolver(null)} onPronto={() => { setDevolver(null); router.refresh(); }} />}
      {avulsa && <NfeAvulsa key={avulsa.notaId ?? avulsa.tipo} tipo={avulsa.tipo} notaId={avulsa.notaId} onFechar={() => setAvulsa(null)} onPronto={() => { setAvulsa(null); router.refresh(); }} />}
      {email && <EnviarNfeEmail nota={email} aberto onFechar={() => setEmail(null)} />}
      {evento && <CancelarNfe nota={evento.nota} aberto={evento.tipo === "cancelar"} onFechar={() => setEvento(null)} onPronto={aoEvento} />}
      {evento && <CartaCorrecaoNfe nota={evento.nota} aberto={evento.tipo === "corrigir"} onFechar={() => setEvento(null)} onPronto={aoEvento} />}
      </div>
    </div>
  );
}

/**
 * "Nova ▾": de onde a NF-e sai no Frivo. A compra (entrada) e a remessa avulsas só aparecem para a empresa que está
 * testando (NFE_AVULSA_EMPRESAS); para as outras, o menu é o de sempre.
 */
function NovaNfe({ aberto, avulsa, onVenda, onAvulsa }: { aberto: number; avulsa: boolean; onVenda: () => void; onAvulsa: (t: TipoAvulsa) => void }) {
  return (
    <MenuAcoes rotulo="Nova NF-e" largura="min-w-64" dadosGatilho={{ "data-nova-nfe": "" }}
      classeGatilho="btn-primary h-9 py-0 inline-flex items-center gap-1.5"
      gatilho={<><Plus className="w-4 h-4" aria-hidden />Nova<ChevronDown className="w-3.5 h-3.5" aria-hidden /></>}>
      {(fechar) => (
        <>
          <ItemMenu id="nova-venda" icone={ShoppingCart} onClick={() => { fechar(); onVenda(); }}>
            Venda: orçamento aprovado{aberto ? ` (${aberto})` : ""}
          </ItemMenu>
          <ItemMenu id="nova-venda-receita" icone={Wallet} href="/financeiro/contas-receber" onClick={fechar}>Venda: pela receita</ItemMenu>
          {avulsa && (
            <>
              <ItemMenu id="nova-compra" icone={PackagePlus} onClick={() => { fechar(); onAvulsa("COMPRA"); }}>Compra</ItemMenu>
              <ItemMenu id="nova-remessa" icone={Truck} onClick={() => { fechar(); onAvulsa("REMESSA"); }}>Remessa</ItemMenu>
            </>
          )}
          <SeparadorMenu />
          <ItemMenu id="nova-naturezas" icone={Settings2} href={LINK_NFE_PRODUTO} onClick={fechar}>Outras naturezas</ItemMenu>
        </>
      )}
    </MenuAcoes>
  );
}

/** "Ações ▾" da lista: enviar as notas do período ao contador e a planilha, com os filtros da tela */
function AcoesCentral() {
  const sp = useSearchParams();
  const { pode, somenteLeitura } = usePermissoes();
  const params = new URLSearchParams(sp?.toString() ?? "");
  params.delete("tipo"); params.delete("pagina");
  const href = (formato: "xlsx" | "csv") => { const p = new URLSearchParams(params); p.set("formato", formato); return `/api/fiscal/nfe/exportar?${p.toString()}`; };
  const contador = pode("configuracoes", "gerenciar") && !somenteLeitura;
  const [enviando, setEnviando] = useState(false);
  // Caçada FC3-8: "Em aberto" lista orçamentos sem nota; a planilha saía com todas as notas do período
  const emAberto = params.get("situacao") === "aberto";
  const semPlanilha = emAberto ? "Em aberto lista orçamentos, não notas: escolha outra situação para exportar as notas." : null;
  return (
    <>
    <MenuAcoes rotulo="Ações" largura="min-w-60" dadosGatilho={{ "data-acoes-nfe": "" }}
      classeGatilho="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-medium bg-white border border-surface-border text-ink-muted hover:bg-surface-alt transition-colors"
      gatilho={<>Ações<ChevronDown className="w-3.5 h-3.5" aria-hidden /></>}>
      {(fechar) => (
        <>
          <ItemMenu id="contador" icone={Calculator} onClick={() => { fechar(); setEnviando(true); }}
            desabilitado={!contador} motivo={contador ? null : "Só quem gerencia as configurações envia notas ao contador."}>Enviar NF-e ao contador</ItemMenu>
          <ItemMenu id="exportar-xlsx" icone={FileSpreadsheet} href={href("xlsx")} download onClick={fechar} desabilitado={emAberto} motivo={semPlanilha} dados={{ "data-exportar": "xlsx" }}>Exportar planilha</ItemMenu>
          <ItemMenu id="exportar-csv" icone={FileText} href={href("csv")} download onClick={fechar} desabilitado={emAberto} motivo={semPlanilha} dados={{ "data-exportar": "csv" }}>Exportar CSV</ItemMenu>
        </>
      )}
    </MenuAcoes>
    {enviando && <EnviarNfeContador filtros={params.toString()} onFechar={() => setEnviando(false)} />}
    </>
  );
}

/** "Configurações para a emissão da nota fiscal": aberta enquanto falta algo; configurada, fica recolhida */
function ConfiguracaoNfe({ passos }: { passos: PassoConfigNfe[] }) {
  const faltam = passos.filter((p) => !p.ok).length;
  return (
    <details className="card group" open={faltam > 0} data-config-nfe={faltam ? "falta" : "pronta"}>
      <summary className="flex flex-wrap items-center gap-2 px-4 py-2.5 cursor-pointer list-none">
        <Settings2 className="w-4 h-4 text-ink-muted" aria-hidden />
        <span className="text-sm font-semibold text-ink">Configurações para a emissão da nota fiscal</span>
        <StatusPill tom={faltam ? "atencao" : "ok"} tamanho="sm">{faltam ? `Falta configurar (${faltam})` : "Configurada"}</StatusPill>
        <ChevronDown className="w-4 h-4 text-ink-subtle ml-auto transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-surface-border px-4 py-3 space-y-3">
        <ol className="grid gap-2 md:grid-cols-3">
          {passos.map((p, i) => (
            <li key={p.id} className="flex items-start gap-2 rounded-lg border border-surface-border px-3 py-2" data-passo-nfe={p.id} data-ok={p.ok ? "sim" : "nao"}>
              {p.ok ? <CheckCircle2 className="w-4 h-4 text-ok-texto shrink-0 mt-0.5" aria-hidden /> : <AlertTriangle className="w-4 h-4 text-atencao-texto shrink-0 mt-0.5" aria-hidden />}
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-medium text-ink">{i + 1}. {p.titulo}</p>
                <p className={cn("text-xs", p.ok ? "text-ink-muted" : "text-atencao-texto")}>{p.texto}</p>
                <Link href={p.link} className="text-xs text-acento hover:underline">{p.ok ? "Ver" : p.rotuloLink}</Link>
              </div>
            </li>
          ))}
        </ol>
        <p className="text-xs text-ink-muted flex items-center gap-1" data-aviso-sefaz>
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />{AVISO_SEFAZ}<Dica texto={DICA_SEFAZ} rotulo="Credenciamento na SEFAZ" />
        </p>
      </div>
    </details>
  );
}

/** A situação, com o motivo da falha legível e o atalho para corrigir; a carta e o cancelamento pendentes */
function Situacao({ n }: { n: NfeLinha }) {
  const falhou = n.status === "REJEITADO" || n.status === "DENEGADO";
  return (
    <div className="space-y-1 max-w-[250px]" data-situacao-nfe={n.status}>
      <StatusPill tom={TOM[n.status] ?? "previsto"} tamanho="sm">{n.statusLabel}</StatusPill>
      {falhou && n.motivo && (
        <p className="text-xs text-atrasado-texto line-clamp-2 flex gap-1" title={n.motivo} data-motivo><AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />{n.motivo}</p>
      )}
      {n.atalho && <Link href={n.atalho.link} className="text-xs text-acento hover:underline" data-atalho>{n.atalho.rotulo}</Link>}
      {n.cancelamentoStatus === "PENDENTE" && <p className="text-xs text-atencao-texto">Cancelamento aguardando a SEFAZ</p>}
      {n.status === "CONCLUIDO" && n.cancelamentoStatus === "REJEITADO" && <p className="text-xs text-atrasado-texto line-clamp-2" title={n.cancelamentoMotivo ?? ""}>Cancelamento recusado</p>}
      {n.vendaMantida && <p className="text-xs text-atrasado-texto line-clamp-3" title={n.vendaMantida} data-venda-mantida>{n.vendaMantida}</p>}
      {n.vendaPendente && <p className="text-xs text-atencao-texto">A venda ainda não foi cancelada</p>}
      {n.devolucoes.length > 0 && <p className="text-xs text-ink-muted" data-devolucoes>Devolução {n.devolucoes.join(", ")}</p>}
      {n.ultimaCorrecao && n.status !== "CANCELADO" && <p className="text-xs text-ink-muted">Carta de correção {n.ultimaCorrecao.sequencia}{n.ultimaCorrecao.status === "PENDENTE" ? " aguardando a SEFAZ" : n.ultimaCorrecao.status === "REJEITADO" ? " recusada" : ""}</p>}
    </div>
  );
}

function AcoesNfe({ n, podeEnviar, onEmail, onEvento, onAtualizar, onDevolver, onReenviar, onCorrigirAvulsa, atualizando }: {
  n: NfeLinha; podeEnviar: boolean; onEmail: () => void; onEvento: (t: "cancelar" | "corrigir") => void; onAtualizar: () => void;
  onDevolver: () => void; onReenviar: () => void; onCorrigirAvulsa: (() => void) | null; atualizando: boolean;
}) {
  const base = { status: n.status, plugnotasId: n.temArquivos ? n.id : null, correcoes: n.correcoes };
  const pdf = arquivoDisponivel(base, "pdf");
  const xml = arquivoDisponivel(base, "xml");
  const extras = (["cancelamento-xml", "cce-pdf", "cce-xml"] as TipoArquivoNfe[]).filter((t) => arquivoDisponivel(base, t).ok);
  const nota = notaDaLinha(n);
  const corrigir = podeCorrigirNfe(nota);
  const cancelar = podeCancelarNfe(nota);
  const devolver = podeDevolverNfe({ ...n, origem: n.origemTipo });
  const emitida = n.status === "CONCLUIDO" || n.status === "CANCELADO";
  const pendente = aguardandoNfe(n.status) || n.vendaPendente || n.cancelamentoStatus === "PENDENTE" || n.ultimaCorrecao?.status === "PENDENTE";
  return (
    <MenuAcoes rotulo={`Ações da NF-e ${rotuloSerieNf(n.serie, n.numero)}`}>
      {(fechar) => (
        <>
          {podeEnviar && pendente && (
            <ItemMenu icone={RefreshCw} onClick={() => { fechar(); onAtualizar(); }} desabilitado={atualizando} motivo={atualizando ? "Atualizando…" : null} id="atualizar">Atualizar situação</ItemMenu>
          )}
          {podeEnviar && n.origemTipo === ORIGEM_DEVOLUCAO && n.status === "REJEITADO" && (
            <ItemMenu icone={Send} onClick={() => { fechar(); onReenviar(); }} desabilitado={atualizando} motivo={atualizando ? "Enviando…" : null} id="reenviar">Enviar de novo</ItemMenu>
          )}
          {podeEnviar && onCorrigirAvulsa && n.status === "REJEITADO" && (
            <ItemMenu icone={Send} onClick={() => { fechar(); onCorrigirAvulsa(); }} id="corrigir-avulsa">Corrigir e enviar de novo</ItemMenu>
          )}
          {emitida
            ? <ItemMenu icone={Download} href={hrefArquivoNfe(n.id, "pdf")} novaAba desabilitado={!pdf.ok} motivo={pdf.ok ? null : pdf.motivo} id="arquivo-pdf">DANFE</ItemMenu>
            : <ItemMenu icone={Eye} href={`/api/fiscal/nfe/${encodeURIComponent(n.id)}/previa`} novaAba onClick={fechar} id="previa">Pré-visualizar DANFE</ItemMenu>}
          <ItemMenu icone={Download} href={hrefArquivoNfe(n.id, "xml")} desabilitado={!xml.ok} motivo={xml.ok ? null : xml.motivo} id="arquivo-xml">XML</ItemMenu>
          {extras.map((t) => (
            <ItemMenu key={t} icone={Download} href={hrefArquivoNfe(n.id, t)} novaAba={TIPOS_ARQUIVO_NFE[t].ext === "pdf"} id={`arquivo-${t}`}>{TIPOS_ARQUIVO_NFE[t].rotulo}</ItemMenu>
          ))}
          {podeEnviar && n.status !== "CANCELADO" && (
            <>
              <ItemMenu icone={FilePenLine} onClick={() => { fechar(); onEvento("corrigir"); }} desabilitado={!corrigir.ok} motivo={corrigir.ok ? null : corrigir.motivo} id="cce">Carta de correção</ItemMenu>
              {!n.entrada && !ehAvulsa(n.origemTipo) && <ItemMenu icone={Undo2} onClick={() => { fechar(); onDevolver(); }} desabilitado={!devolver.ok} motivo={devolver.ok ? null : devolver.motivo} id="devolver">Gerar NF-e de devolução</ItemMenu>}
              <ItemMenu icone={Ban} perigo onClick={() => { fechar(); onEvento("cancelar"); }} desabilitado={!cancelar.ok} motivo={cancelar.ok ? null : cancelar.motivo} id="cancelar">Cancelar</ItemMenu>
            </>
          )}
          {(podeEnviar || n.origem) && <SeparadorMenu />}
          {podeEnviar && <ItemMenu icone={Mail} onClick={() => { fechar(); onEmail(); }} desabilitado={n.status !== "CONCLUIDO"} motivo={n.status === "CONCLUIDO" ? null : "Só a nota emitida vai por e-mail."} id="email">Enviar por e-mail</ItemMenu>}
          {n.origem && <ItemMenu icone={ExternalLink} href={n.origem.link} id="origem">Abrir {n.origem.rotulo}</ItemMenu>}
        </>
      )}
    </MenuAcoes>
  );
}

/** "Em aberto" (Nova › Venda): os orçamentos aprovados com produtos e ainda sem NF-e, cada um com o Emitir NF-e */
function ListaEmAberto({ dados, onVoltar }: { dados: DadosCentralNfe; onVoltar: () => void }) {
  return (
    <div data-em-aberto-nfe>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-surface-border bg-surface-alt/40">
        <p className="text-sm font-semibold text-ink">Orçamentos aprovados sem NF-e</p>
        <button type="button" onClick={onVoltar} className="text-sm text-acento hover:underline inline-flex items-center gap-1" data-acao="voltar-notas">
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden />Ver as notas
        </button>
      </div>
      {!dados.pendentes.length ? <PrimeiraVez frase="Nenhum orçamento aprovado com produtos sem NF-e." /> : (
        <ul className="divide-y divide-surface-border" data-pendentes-nfe>
          {dados.pendentes.map((o) => (
            <li key={o.id} className="p-3 flex flex-wrap items-center justify-between gap-2" data-pendente={o.id}>
              <div className="min-w-0">
                <p className="text-sm text-ink"><span className="font-mono">{o.codigo}</span> · {o.cliente}</p>
                <p className="text-xs text-ink-muted truncate">{o.nome}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-ink tabular-nums">{formatarMoeda(o.valorProdutos)}</span>
                <a href={`/api/fiscal/nfe/previa?orcamento=${encodeURIComponent(o.id)}`} target="_blank" rel="noopener" className="text-sm text-acento hover:underline" data-previa-pendente>Pré-visualizar</a>
                <Link href={o.link} className="text-sm text-acento hover:underline" data-emitir-pendente>Emitir NF-e</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
