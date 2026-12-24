"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ClipboardCheck, Download, ExternalLink } from "lucide-react";
import { AbasSituacao } from "@/components/listagem/abas-situacao";
import { BarraDaLista } from "@/components/listagem/filtros-lista";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { ConteudoUrl, TabelaProUrl, useListaUrl } from "@/components/listagem/lista-url";
import { ChaveCopiavel } from "@/components/compras/chave-copiavel";
import { GavetaNota } from "@/components/compras/gaveta-nota";
import { Manifestacao, Situacao, Valor } from "@/components/fiscal/notas-recebidas";
import { AcoesRecebida } from "@/components/fiscal/recebidas-acoes";
import { AcoesComBotao, ItemMenu, MenuAcoes } from "@/components/ui/menu-acoes";
import { StatusPill } from "@/components/ui/status-pill";
import { cn, formatarCpfCnpj, formatarData, formatarMoeda } from "@/lib/utils";
import { COR_STATUS_NOTA, LABEL_STATUS_NOTA } from "@/lib/compras/rotulos";
import { serieNumero, type TipoNotaRecebida } from "@/lib/notas-recebidas/regras";
import { PLANILHA } from "@/lib/planilha";
import type { ColunaPro } from "@/components/listagem/tabela-pro";
import type { LinhaNota } from "@/lib/compras/notas-lista-server";
import { urlDoAtalho, type PeriodoTela } from "@/lib/periodo";

/**
 * As colunas da lista de notas, com os nomes e a ordem do Conta Azul: Emissão, Fornecedor, Série - NF, Valor (R$),
 * Situação e, sem título, o PDF e o XML. As outras o usuário liga e reordena no menu "Colunas" (a preferência é dele, em todas as telas iguais).
 */
export const COLUNAS_NOTAS: ColunaPro[] = [
  { id: "emissao", titulo: "Emissão", largura: 104 },
  { id: "fornecedor", titulo: "Fornecedor", minimo: 200, obrigatoria: true, classe: "truncate" },
  { id: "nf", titulo: "Série - NF", largura: 130, obrigatoria: true },
  { id: "valor", titulo: "Valor (R$)", alinhar: "direita", largura: 120, obrigatoria: true },
  { id: "situacao", titulo: "Situação", largura: 190, obrigatoria: true },
  { id: "arquivo", titulo: "PDF e XML", largura: 96, semTitulo: true },
  { id: "chave", titulo: "Chave de acesso", largura: 230, oculta: true },
  { id: "cnpj", titulo: "CNPJ do fornecedor", largura: 156, oculta: true },
  { id: "entrada", titulo: "Entrada", largura: 104, oculta: true },
  { id: "servico", titulo: "Serviço", minimo: 160, oculta: true, classe: "truncate" },
  { id: "produtos", titulo: "Produtos (R$)", alinhar: "direita", largura: 120, oculta: true },
  { id: "frete", titulo: "Frete (R$)", alinhar: "direita", largura: 100, oculta: true },
  { id: "desconto", titulo: "Desconto (R$)", alinhar: "direita", largura: 110, oculta: true },
  { id: "icms", titulo: "ICMS (R$)", alinhar: "direita", largura: 100, oculta: true },
  { id: "icmsSt", titulo: "ICMS-ST (R$)", alinhar: "direita", largura: 110, oculta: true },
  { id: "ipi", titulo: "IPI (R$)", alinhar: "direita", largura: 100, oculta: true },
  { id: "itens", titulo: "Itens", alinhar: "direita", largura: 72, oculta: true },
  { id: "pedido", titulo: "Pedido de compra", largura: 130, oculta: true },
  { id: "lancadoPor", titulo: "Lançada por", largura: 150, oculta: true, classe: "truncate" },
  { id: "acoes", titulo: "Ações", fixa: true, largura: 96, semTitulo: true, alinhar: "direita", classe: "py-0.5" },
];
const COLUNAS_COM_BOTOES = COLUNAS_NOTAS.map((c) => (c.id === "acoes" ? { ...c, largura: 236 } : c));

const NADA = <span className={PLANILHA.apagado}>—</span>;
const reais = (n: number | null | undefined) => (n == null ? NADA : <span className={PLANILHA.numero}>{formatarMoeda(n).replace("R$", "").trim()}</span>);
const ABAS_TIPO = [{ id: "NFE", label: "NF-e" }, { id: "NFSE", label: "NFS-e" }] as const;

export interface PoderesNotas {
  /** Gerar, Vincular e Desfazer vínculo: Financeiro › fluxo de caixa e o módulo Financeiro */
  lancar: boolean;
  /** A manifestação da NF-e: Financeiro › Fiscal */
  manifestar: boolean;
  /** A nota de compra: Estoque › gerenciar */
  gerarCompra: boolean;
}

/** Os dados comuns às duas origens (a nota de compra e a recebida que ainda não virou compra) */
function dadosDaLinha(l: LinhaNota) {
  if (l.origem === "compra") {
    const n = l.nota, xml = n.valores != null;
    return {
      emissao: n.emissao, fornecedor: n.fornecedor, cnpj: n.cnpj, serieNf: serieNumero(n.serie, n.numero),
      pdf: xml ? `/api/compras/notas/${n.id}/danfe` : null, xml: xml ? `/api/compras/notas/${n.id}/xml` : null,
    };
  }
  const r = l.recebida, arquivo = `/api/fiscal/recebidas/${r.id}/arquivo?tipo=`;
  return {
    emissao: r.dataEmissao, fornecedor: r.emitenteNome, cnpj: r.emitenteCnpj, serieNf: serieNumero(r.serie, r.numero),
    pdf: r.temPdf ? `${arquivo}pdf` : null, xml: r.temXml ? `${arquivo}xml` : null,
  };
}

/** PDF e XML na linha; sem o arquivo, travessão */
function Arquivos({ pdf, xml, nome }: { pdf: string | null; xml: string | null; nome: string }) {
  if (!pdf && !xml) return NADA;
  const classe = "font-medium text-primary-700 hover:underline";
  return (
    <span className="inline-flex items-center gap-2 text-xs" data-arquivos-nota>
      {pdf && <a href={pdf} target="_blank" rel="noopener noreferrer" className={classe} aria-label={`PDF da nota ${nome}`} data-pdf-linha>PDF</a>}
      {xml && <a href={xml} download className={classe} aria-label={`XML da nota ${nome}`} data-xml-linha>XML</a>}
    </span>
  );
}

function SituacaoNota({ l }: { l: LinhaNota }) {
  if (l.origem === "recebida") return <Situacao n={l.recebida} />;
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span className="inline-flex flex-wrap items-center gap-1">
        <span className={cn("text-[10px] font-semibold px-2.5 py-1 rounded-full", COR_STATUS_NOTA[l.nota.status])} data-situacao={l.nota.status}>{LABEL_STATUS_NOTA[l.nota.status]}</span>
        {l.recebida?.cancelada && <StatusPill tom="atrasado" tamanho="sm" data-cancelada>Cancelada</StatusPill>}
      </span>
      {l.recebida?.manifestacao && <Manifestacao n={l.recebida} />}
    </span>
  );
}

export function NotasLista({ linhas, tipo, porTipo, comRecebidas, poderes, periodo, pendentesAntes = 0, doFinanceiro, vazio, paginacao }: {
  linhas: LinhaNota[]; tipo: TipoNotaRecebida; porTipo: Record<TipoNotaRecebida, number>;
  /** O módulo fiscal e Financeiro › visualizar: as notas que chegam da SEFAZ e a aba NFS-e */
  comRecebidas: boolean;
  poderes: PoderesNotas; periodo: PeriodoTela;
  /** Notas sem lançar de antes do período aberto */
  pendentesAntes?: number;
  doFinanceiro: boolean;
  /** O estado vazio (montado na página: nada importado ou nada no filtro) */
  vazio: ReactNode;
  paginacao: ReactNode;
}) {
  const { navegar } = useListaUrl();
  const sp = useSearchParams();
  const [aberta, setAberta] = useState<string | null>(null);
  // Com nota por lançar na página, a coluna das ações abre espaço para Gerar e Vincular
  const temSolta = linhas.some((l) => l.recebida && !l.recebida.compra && (!l.recebida.conta || l.recebida.conta.cancelada));
  const hrefNota = (id: string) => `/estoque/notas/${id}${doFinanceiro ? "?de=contas-pagar" : ""}`;
  const porEntrada = tipo === "NFE" && sp.get("data") === "entrada";
  const periodoUi = (
    <div className="flex flex-wrap items-end gap-3">
      {comRecebidas && (
        <AbasSituacao abas={ABAS_TIPO} valor={tipo} contagem={porTipo} rotulo="Tipo de nota" className="sm:self-end"
          onChange={(t) => navegar({ tipo: t === "NFSE" ? "nfse" : null, situacao: null, status: null, data: null })} />
      )}
      <BarraPeriodo rotulo={porEntrada ? "Entrada" : "Emissão"} periodo={periodo} navegar={navegar} permitirTodos
        dica={porEntrada ? "Pela data de entrada (o lançamento no estoque). Nota ainda não lançada não tem entrada." : "Pela data de emissão da nota."} />
    </div>
  );
  const acoes = (l: LinhaNota, aVista = false) => {
    if (l.recebida) return <AcoesRecebida n={l.recebida} podeLancar={poderes.lancar} podeManifestar={poderes.manifestar} podeGerarCompra={poderes.gerarCompra} aVista={aVista} />;
    if (l.origem !== "compra") return null;
    const conferir = poderes.gerarCompra && l.nota.status !== "LANCADA";
    const { pdf, xml } = dadosDaLinha(l);
    return (
      <MenuAcoes rotulo={`Ações da NF ${l.nota.numero}`} largura="min-w-48">
        {(fechar) => (
          <>
            <ItemMenu id="abrir" icone={conferir ? ClipboardCheck : ExternalLink} href={hrefNota(l.id)}>{conferir ? "Conferir e lançar" : "Abrir a nota"}</ItemMenu>
            {pdf && <ItemMenu id="pdf" icone={Download} href={pdf} novaAba onClick={fechar}>Baixar PDF</ItemMenu>}
            {xml && <ItemMenu id="xml" icone={Download} href={xml} download onClick={fechar}>Baixar XML</ItemMenu>}
          </>
        )}
      </MenuAcoes>
    );
  };
  return (
    <>
      {pendentesAntes > 0 && (
        <p className="px-4 py-2 text-sm text-atencao-texto" role="status" data-pendentes-antes={pendentesAntes}>
          {pendentesAntes === 1 ? "1 nota de período anterior sem lançar." : `${pendentesAntes} notas de períodos anteriores sem lançar.`}{" "}
          <button type="button" className="font-semibold underline" onClick={() => navegar({ ...urlDoAtalho("todos"), situacao: "PENDENTES" })}>Ver notas</button>
        </p>
      )}
      {/* O período (pela emissão ou pela entrada: o filtro Data do período) na faixa de cima da tabela */}
      {/* Sem overflow-hidden: o cabeçalho da tabela fica preso no alto ao rolar */}
      <div className="card">
        <ConteudoUrl>
        {linhas.length === 0 ? <><BarraDaLista esquerda={periodoUi} />{vazio}</> : (<>
          {/* No celular a faixa da tabela não aparece: o período fica numa faixa própria acima dos cartões */}
          <BarraDaLista esquerda={periodoUi} className="md:hidden" />
          <TabelaProUrl
            tela="notas-compra" colunasNoCabecalho cabecalhoPreso barra={periodoUi}
            atributos={{ "data-tabela-notas": true }}
            cartoes={
              <ul className="divide-y divide-surface-border" data-cartoes>
                {linhas.map((l) => {
                  const d = dadosDaLinha(l);
                  return (
                    <li key={l.id} data-nota={l.id} className="px-4 py-3 flex items-start gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-semibold text-ink truncate">{l.origem === "compra" ? <Link prefetch={false} href={hrefNota(l.id)} className="hover:text-primary-600">{d.fornecedor}</Link> : d.fornecedor}</p>
                        <p className="text-xs text-ink-muted">{formatarData(d.emissao)} · {d.serieNf}</p>
                        <div className="flex flex-wrap items-start gap-2">
                          {l.origem === "compra" ? <span className="text-sm font-semibold tabular-nums">{formatarMoeda(l.nota.valorTotal)}</span> : <Valor n={l.recebida} />}
                          <SituacaoNota l={l} />
                        </div>
                        {(d.pdf || d.xml) && <Arquivos pdf={d.pdf} xml={d.xml} nome={d.serieNf} />}
                      </div>
                      {acoes(l)}
                    </li>
                  );
                })}
              </ul>
            }
            colunas={temSolta ? COLUNAS_COM_BOTOES : COLUNAS_NOTAS}
            linhas={linhas.map((l) => {
              const d = dadosDaLinha(l), n = l.nota;
              return {
                id: l.id,
                atributos: { "data-nota": l.id, "data-origem-nota": l.origem },
                // A nota de compra: clicar na linha abre a visualização rápida; Ctrl/⌘ + clique abre a nota em outra aba.
                // ES-11 (varredura 16/12): o ícone de olho saiu; a linha é o caminho
                ...(n && { href: hrefNota(n.id), aoAbrir: () => setAberta(n.id) }),
                titulos: { fornecedor: d.fornecedor, chave: n?.chave, lancadoPor: n?.lancadoPor ?? undefined, servico: l.recebida?.descricao ?? undefined },
                celulas: {
                  emissao: <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(d.emissao)}</span>,
                  fornecedor: <span className={PLANILHA.nome}>{d.fornecedor}</span>,
                  nf: n ? <Link prefetch={false} href={hrefNota(n.id)} className={cn(PLANILHA.codigo, "text-primary-600 hover:underline")}>{d.serieNf}</Link> : <span className={cn(PLANILHA.codigo, "text-ink")}>{d.serieNf}</span>,
                  valor: n ? <span className={cn(PLANILHA.numero, "font-semibold text-ink")}>{formatarMoeda(n.valorTotal).replace("R$", "").trim()}</span> : <Valor n={l.recebida!} celula />,
                  arquivo: <Arquivos pdf={d.pdf} xml={d.xml} nome={d.serieNf} />,
                  situacao: <SituacaoNota l={l} />,
                  chave: n ? <span className="flex items-center min-w-0"><ChaveCopiavel chave={n.chave} linha className="text-[11px] text-ink-muted" /></span> : NADA,
                  cnpj: <span className="tabular-nums text-ink-muted">{d.cnpj ? formatarCpfCnpj(d.cnpj) : "—"}</span>,
                  entrada: n?.entrada ? <span className={cn(PLANILHA.data, PLANILHA.apagado)}>{formatarData(n.entrada)}</span> : NADA,
                  servico: <span className="text-ink-muted">{l.recebida?.descricao ?? "—"}</span>,
                  produtos: reais(n?.valores?.produtos),
                  frete: reais(n?.valores?.frete),
                  desconto: reais(n?.valores?.desconto),
                  icms: reais(n?.valores?.icms),
                  icmsSt: reais(n?.valores?.icmsSt),
                  ipi: reais(n?.valores?.ipi),
                  itens: n ? <span className="tabular-nums text-ink-muted">{n.itens}</span> : NADA,
                  pedido: n?.pedido
                    ? <Link prefetch={false} href={`/compras/pedidos/${n.pedido.id}`} className={cn(PLANILHA.codigo, "text-primary-700 hover:underline")}>{n.pedido.numero}</Link>
                    : NADA,
                  lancadoPor: <span className="text-ink-muted">{n?.lancadoPor ?? "—"}</span>,
                  acoes: <AcoesComBotao><span className="inline-flex items-center justify-end gap-1.5">{acoes(l, true)}</span></AcoesComBotao>,
                },
              };
            })}
          />
        </>)}
        </ConteudoUrl>
        <div className="px-4 py-3 border-t border-surface-border">{paginacao}</div>
      </div>
      <GavetaNota notaId={aberta} hrefNota={hrefNota} onFechar={() => setAberta(null)} />
    </>
  );
}
