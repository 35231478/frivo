"use client";

/**
 * NF-e de produto (PR5): a aba "NF-e" da central de notas (Financeiro › Notas fiscais › NF-e). Período e busca na
 * URL (filtro no servidor); cartões pendentes, em transmissão, emitidas, com falha e canceladas; a lista (tabela no
 * desktop, cartões no celular) com o motivo da falha legível e o atalho para corrigir; por nota, os arquivos e o
 * envio por e-mail. Só homologação (sandbox do PlugNotas).
 */
import Link from "next/link";
import { AlertTriangle, Ban, CheckCircle2, Download, ExternalLink, FileClock, Mail, Package, Send, XCircle } from "lucide-react";
import { useState } from "react";
import { BarraPeriodo, CardResumo, GradeCards } from "@/components/listagem/periodo-cards";
import { BarraFiltros } from "@/components/listagem/barra-filtros";
import { CampoBusca, ListaVazia, Paginacao } from "@/components/listagem/listagem-ui";
import { useListagemUrl } from "@/components/listagem/use-listagem-url";
import { TabelaPro } from "@/components/listagem/tabela-pro";
import { ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { StatusPill } from "@/components/ui/status-pill";
import { Dica } from "@/components/ui/dica";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { EnviarNfeEmail, hrefArquivoNfe } from "@/components/fiscal/arquivos-nfe-ui";
import { formatarDocumento } from "@/lib/documento";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PLANILHA, valorSemMoeda } from "@/lib/planilha";
import { rotuloNumeroNfe } from "@/lib/nfe/nota-nfe";
import { arquivoDisponivel, TIPOS_ARQUIVO_NFE, type TipoArquivoNfe } from "@/lib/nfe/arquivos-nfe";
import type { DadosCentralNfe, GrupoNfe, NfeLinha } from "@/lib/nfe/central-nfe-server";

const TOM: Record<string, "ok" | "atencao" | "atrasado" | "previsto"> = {
  CONCLUIDO: "ok", ENVIANDO: "atencao", PROCESSANDO: "atencao", REJEITADO: "atrasado", DENEGADO: "atrasado", CANCELADO: "previsto",
};

export function NfeCentralView({ dados }: { dados: DadosCentralNfe }) {
  const { filtros, resumo } = dados;
  const { busca, setBusca, navegar, pendente } = useListagemUrl({ chave: "notas-nfe", qAtual: filtros.q, paramBusca: "q" });
  const { pode, somenteLeitura } = usePermissoes();
  const podeEnviar = pode("financeiro", "emitirNfe") && !somenteLeitura;
  const [email, setEmail] = useState<NfeLinha | null>(null);
  const cartao = (g: GrupoNfe | "pendentes") => ({ ativo: filtros.situacao === g, onClick: () => navegar({ situacao: filtros.situacao === g ? null : g }) });
  const vendoPendentes = filtros.situacao === "pendentes";

  return (
    <div className="space-y-3" data-nfe-central>
      <div className="flex items-center gap-3">
        <div className="p-2 bg-surface-alt rounded-lg"><Package className="w-5 h-5 text-ink-muted" /></div>
        <h1 className="page-title">Notas fiscais de produto</h1>
        <Dica texto="NF-e de venda, remessa e devolução emitidas pelo PlugNotas a partir dos orçamentos aprovados e das receitas. Nesta fase, só homologação (sem valor fiscal)." rotulo="Notas fiscais de produto" lado="direita" />
      </div>

      <BarraFiltros
        periodo={<BarraPeriodo rotulo="Data da nota" periodo={filtros.periodo} navegar={navegar} permitirTodos dica="Pela data de autorização da nota (ou de envio, se ainda não autorizada)." />}
        busca={<CampoBusca valor={busca} onChange={setBusca} placeholder="Pesquisar" rotulo="Pesquisar notas de produto" carregando={pendente} />}
        paramBusca="q" navegar={navegar} filtros={[]}
      />

      <GradeCards colunas={5}>
        <CardResumo id="pendentes" rotulo="Pendentes" icone={FileClock} cor="text-previsto-texto" q={resumo.pendentes.q} v={resumo.pendentes.v}
          unidade={["orçamento sem NF-e", "orçamentos sem NF-e"]} dica="Orçamentos aprovados com produtos e ainda sem NF-e. Não depende do período." {...cartao("pendentes")} />
        <CardResumo id="transmissao" rotulo="Em transmissão" icone={Send} cor="text-atencao-texto" q={resumo.transmissao.q} v={resumo.transmissao.v} {...cartao("transmissao")} />
        <CardResumo id="emitidas" rotulo="Emitidas" icone={CheckCircle2} cor="text-ok-texto" q={resumo.emitidas.q} v={resumo.emitidas.v} {...cartao("emitidas")} />
        <CardResumo id="falha" rotulo="Com falha" icone={XCircle} cor="text-atrasado-texto" q={resumo.falha.q} v={resumo.falha.v} {...cartao("falha")} />
        <CardResumo id="canceladas" rotulo="Canceladas" icone={Ban} cor="text-ink-muted" q={resumo.canceladas.q} v={resumo.canceladas.v} {...cartao("canceladas")} />
      </GradeCards>

      {dados.semNcm > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-atencao/30 bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-sem-ncm={dados.semNcm}>
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            {dados.semNcm === 1 ? "1 produto dos orçamentos pendentes está sem NCM." : `${dados.semNcm} produtos dos orçamentos pendentes estão sem NCM.`}{" "}
            <Link href={`${hrefSecaoConfig("produtos")}&ncm=sem`} className="font-semibold underline whitespace-nowrap" data-acao="produtos-sem-ncm">Preencher o NCM</Link>
          </p>
        </div>
      )}

      <div className="card overflow-hidden">
        {vendoPendentes ? <ListaPendentes dados={dados} /> : dados.notas.length === 0 ? (
          <ListaVazia mensagem={`Nenhuma NF-e em ${filtros.periodo.tipo === "mes" ? filtros.periodo.rotulo.toLowerCase() : "o período"}`} busca={filtros.q || undefined} onLimpar={() => { setBusca(""); navegar({ q: null }); }} />
        ) : (
          <>
            <div data-tabela-rolagem>
              <TabelaPro
                tela="notas-nfe"
                atributos={{ "data-tabela-nfe": true }}
                colunas={[
                  { id: "situacao", titulo: "Situação", largura: 260, obrigatoria: true },
                  { id: "numero", titulo: "Número", largura: 150 },
                  { id: "data", titulo: "Data", largura: 96 },
                  { id: "destinatario", titulo: "Destinatário", obrigatoria: true },
                  { id: "origem", titulo: "Venda", largura: 130 },
                  { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true },
                  { id: "acoes", titulo: "Ações", fixa: true, largura: 56, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
                ]}
                linhas={dados.notas.map((n) => ({
                  id: n.id,
                  atributos: { "data-nfe": n.id, "data-status": n.status },
                  celulas: {
                    situacao: <Situacao n={n} />,
                    numero: <span className={cn(PLANILHA.codigo, "font-normal text-ink whitespace-nowrap")}>{rotuloNumeroNfe(n.serie, n.numero).replace("Série ", "")}</span>,
                    data: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(n.autorizadaEm ?? n.criadoEm)}</span>,
                    destinatario: (
                      <>
                        <p className={cn(PLANILHA.nome, "truncate")} title={n.destNome}>{n.destNome}</p>
                        <p className="text-[11px] text-ink-subtle whitespace-nowrap tabular-nums">{formatarDocumento(n.destCpfCnpj)}</p>
                      </>
                    ),
                    origem: n.origem ? <Link href={n.origem.link} className="text-acento hover:underline whitespace-nowrap">{n.origem.rotulo}</Link> : <span className="text-ink-subtle">—</span>,
                    valor: <span className={cn(PLANILHA.numero, "font-semibold text-ink")}>{valorSemMoeda(n.valorTotal)}</span>,
                    acoes: <AcoesNfe n={n} podeEnviar={podeEnviar} onEmail={() => setEmail(n)} />,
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
                    <AcoesNfe n={n} podeEnviar={podeEnviar} onEmail={() => setEmail(n)} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-ink-muted">
                    <span>{rotuloNumeroNfe(n.serie, n.numero)} · {formatarData(n.autorizadaEm ?? n.criadoEm)}</span>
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
            rotulo={vendoPendentes ? (dados.total === 1 ? "orçamento" : "orçamentos") : dados.total === 1 ? "nota" : "notas"} />
        </div>
      </div>
      {email && <EnviarNfeEmail nota={email} aberto onFechar={() => setEmail(null)} />}
    </div>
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
      {n.ultimaCorrecao && n.status !== "CANCELADO" && <p className="text-xs text-ink-muted">Carta de correção {n.ultimaCorrecao.sequencia}{n.ultimaCorrecao.status === "PENDENTE" ? " aguardando a SEFAZ" : n.ultimaCorrecao.status === "REJEITADO" ? " recusada" : ""}</p>}
    </div>
  );
}

function AcoesNfe({ n, podeEnviar, onEmail }: { n: NfeLinha; podeEnviar: boolean; onEmail: () => void }) {
  const base = { status: n.status, plugnotasId: n.temArquivos ? n.id : null, correcoes: n.ultimaCorrecao ? [{ status: n.ultimaCorrecao.status }] : [] };
  const tipos = (Object.keys(TIPOS_ARQUIVO_NFE) as TipoArquivoNfe[]).filter((t) => t === "pdf" || t === "xml" || arquivoDisponivel(base, t).ok);
  return (
    <MenuAcoes>
      {(fechar) => (
        <>
          {n.origem && <ItemMenu icone={ExternalLink} href={n.origem.link} id="origem">Abrir {n.origem.rotulo}</ItemMenu>}
          {tipos.map((t) => {
            const pode = arquivoDisponivel(base, t);
            return <ItemMenu key={t} icone={Download} href={hrefArquivoNfe(n.id, t)} novaAba={TIPOS_ARQUIVO_NFE[t].ext === "pdf"} desabilitado={!pode.ok} motivo={pode.ok ? null : pode.motivo} id={`arquivo-${t}`}>Baixar {TIPOS_ARQUIVO_NFE[t].rotulo}</ItemMenu>;
          })}
          {podeEnviar && <ItemMenu icone={Mail} onClick={() => { fechar(); onEmail(); }} desabilitado={n.status !== "CONCLUIDO"} motivo={n.status === "CONCLUIDO" ? null : "Só a nota emitida vai por e-mail."} id="email">Enviar por e-mail</ItemMenu>}
        </>
      )}
    </MenuAcoes>
  );
}

function ListaPendentes({ dados }: { dados: DadosCentralNfe }) {
  if (!dados.pendentes.length) return <ListaVazia mensagem="Nenhum orçamento aprovado com produtos sem NF-e" />;
  return (
    <ul className="divide-y divide-surface-border" data-pendentes-nfe>
      {dados.pendentes.map((o) => (
        <li key={o.id} className="p-3 flex flex-wrap items-center justify-between gap-2" data-pendente={o.id}>
          <div className="min-w-0">
            <p className="text-sm text-ink"><span className="font-mono">{o.codigo}</span> · {o.cliente}</p>
            <p className="text-xs text-ink-muted truncate">{o.nome}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-ink tabular-nums">{formatarMoeda(o.valorProdutos)}</span>
            <Link href={o.link} className="text-sm text-acento hover:underline" data-emitir-pendente>Emitir NF-e</Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
