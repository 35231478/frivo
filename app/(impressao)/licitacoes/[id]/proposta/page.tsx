import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { CorpoTabela, Dado, DOC, EstiloFolha, LinhaAssinatura, ValorTotal } from "@/components/documento/estilo-documento";
import { linhaLonga, quebraDaLinha, TextoCorrido } from "@/components/documento/texto-corrido";
import { valorSemMoeda } from "@/lib/planilha";
import { BotaoImprimir } from "@/components/compras/botao-imprimir";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { quantidadesAlinhadas } from "@/lib/orcamentos/proposta";
import { valorPorExtenso } from "@/lib/financeiro/conta-receber-gestao";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { fichaDaLicitacao } from "@/lib/licitacoes/ficha-servidor";
import { CAMPOS_BDI, ROTULO_BDI } from "@/lib/licitacoes/planilha";
import { ROTULO_MODALIDADE } from "@/lib/licitacoes/regras";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proposta" };

const pct = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Colunas que só cabem na folha e na tela larga: no celular, os dados delas vão para baixo da descrição. */
const SO_LARGO = "hidden sm:table-cell print:table-cell";
const rotuloItem = (i: { lote: string | null; numero: string | null }, n: number) => [i.lote && `Lote ${i.lote}`, i.numero].filter(Boolean).join(" · ") || String(n + 1);

/**
 * Licitações de ponta a ponta — a PROPOSTA de preços da licitação, para imprimir ou salvar em PDF: as linhas da
 * planilha com o preço (custo com o BDI), o valor global por extenso, a composição do BDI, validade, prazo e condições.
 * Licitações › Visualizar; só da empresa da sessão. Fora do layout do painel para imprimir limpo (A4).
 */
export default async function PropostaLicitacaoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, exigirModuloNaPagina("licitacoes")]);
  const u = session?.user;
  if (!u) redirect(`/login?callbackUrl=/licitacoes/${id}/proposta`);
  if (!pode(u.permissoes, "licitacao", "visualizar", u.role)) redirect("/sem-permissao");
  const [f, empresa] = await Promise.all([fichaDaLicitacao(u.empresaId, id), prisma.empresa.findUnique({ where: { id: u.empresaId } })]);
  if (!f || !empresa) notFound();
  const l = f.licitacao;
  const voltar = (
    <Link href={`/licitacoes/${l.id}?aba=planilha`} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Voltar à planilha</Link>
  );
  if (!f.itens.length || f.totais.semCusto) {
    return (
      <div className="min-h-screen bg-surface-page py-10 px-4">
        <div className="max-w-lg mx-auto bg-white rounded-card border border-surface-border p-6 space-y-3 text-center" data-proposta-indisponivel>
          <p className="text-ink font-semibold">Proposta indisponível</p>
          <p className="text-sm text-ink-muted">Informe o custo de todas as linhas da planilha para gerar a proposta.</p>
          {voltar}
        </div>
      </div>
    );
  }
  const cidade = empresa.cidade ? `${empresa.cidade}${empresa.estado ? `/${empresa.estado}` : ""}, ` : "";
  const modalidade = l.modalidade ? ROTULO_MODALIDADE[l.modalidade as keyof typeof ROTULO_MODALIDADE] ?? l.modalidade : "Licitação";
  const qtds = quantidadesAlinhadas(f.itens.map((i) => i.quantidade));
  const condicoesCurtas = (f.proposta.condicoes?.length ?? 0) <= 900;
  const temLote = f.itens.some((i) => i.lote || i.numero);

  return (
    <>
      <EstiloFolha />
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="print-hide max-w-4xl mx-auto mb-3 px-3 sm:px-0">{voltar}</div>
        <div className="max-w-4xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" data-folhas data-proposta={l.numero}>
          <CabecalhoDocumento empresa={empresa} rotulo="Licitação" numero={l.numero} titulo="Proposta de preços" />
          <div className={cn("pt-5 print:pt-3.5 text-ink", DOC.texto)}>
            <dl className="grid grid-cols-2 gap-3 pb-5 print:pb-3.5 border-b border-surface-border">
              <Dado rotulo="Órgão">{l.orgao}</Dado>
              <Dado rotulo={modalidade}>{l.numero}</Dado>
              <Dado rotulo="Objeto" className="col-span-2"><span className="font-normal whitespace-pre-line">{l.objeto}</span></Dado>
            </dl>
            <section className="pt-5 print:pt-3.5">
              <h2 className={DOC.titulo}>Itens</h2>
              <div className="overflow-x-auto print:overflow-visible">
              <table className={DOC.tabela} data-proposta-itens>
                <thead className="[display:table-header-group]">
                  <tr className={DOC.cabecalho}>
                    {temLote && <th scope="col" className={cn(DOC.th, "text-left w-px", SO_LARGO)}>Item</th>}
                    <th scope="col" className={cn(DOC.th, "text-left")}>Descrição</th>
                    <th scope="col" className={cn(DOC.th, "text-left w-px", SO_LARGO)}>Unidade</th>
                    <th scope="col" className={cn(DOC.th, "text-right w-px", SO_LARGO)}>Quantidade</th>
                    <th scope="col" className={cn(DOC.th, "text-right w-px whitespace-nowrap", SO_LARGO)}>Valor unitário (R$)</th>
                    <th scope="col" className={cn(DOC.th, "text-right w-px sm:whitespace-nowrap")}>Valor total (R$)</th>
                  </tr>
                </thead>
                {/* O valor global no grupo da última linha: sai uma vez só, na mesma folha dela */}
                <CorpoTabela colunas={temLote ? 6 : 5} partir={linhaLonga(f.itens.at(-1)?.descricao)}
                  fecho={(
                    <div className="mt-4 print:mt-3 pt-4 print:pt-3 border-t-2 border-primary-500">
                      <div className="ml-auto w-full sm:w-96"><ValorTotal rotulo="Valor global" valor={formatarMoeda(f.totais.proposta)} atributos={{ "data-proposta-total": "" }} /></div>
                      <p className={cn("mt-2 text-right", DOC.texto)} data-proposta-extenso>{valorPorExtenso(f.totais.proposta)}</p>
                    </div>
                  )}
                  linhas={f.itens.map((i, n) => (
                    <tr key={i.id} className={cn(DOC.linha, DOC.zebra(n), quebraDaLinha(i.descricao))}>
                      {temLote && <td className={cn(DOC.td, "whitespace-nowrap", SO_LARGO)}>{rotuloItem(i, n)}</td>}
                      <td className={cn(DOC.td, "[overflow-wrap:anywhere]")}>
                        {i.descricao}
                        <span className="block text-ink-muted sm:hidden print:hidden" data-proposta-item-celular>
                          {[temLote && rotuloItem(i, n), `${qtd(i.quantidade)} ${i.unidade ?? ""}`.trim() + ` × ${formatarMoeda(i.preco ?? 0)}`].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td className={cn(DOC.td, SO_LARGO)}>{i.unidade ?? ""}</td>
                      <td className={cn(DOC.td, DOC.numero, SO_LARGO)}>{qtds[n]}</td>
                      <td className={cn(DOC.td, DOC.numero, SO_LARGO)}>{valorSemMoeda(i.preco ?? 0)}</td>
                      <td className={cn(DOC.td, DOC.numero, "font-medium")}>{valorSemMoeda(i.total ?? 0)}</td>
                    </tr>
                  ))} />
              </table>
              </div>
            </section>
            <section className="mt-5 print:mt-3.5 pt-5 print:pt-3.5 border-t border-surface-border break-inside-avoid">
              <h2 className={DOC.titulo}>Composição do BDI</h2>
              {/* Em duas colunas: dez linhas uma embaixo da outra empurravam a assinatura para outra folha */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 text-[13px] print:text-[11px]" data-proposta-bdi>
                {CAMPOS_BDI.map((c) => (
                  <div key={c} className="flex justify-between gap-3 border-b border-surface-linha px-2 py-1"><dt>{ROTULO_BDI[c]}</dt><dd className="tabular-nums">{pct(f.bdi[c])}</dd></div>
                ))}
                <div className="flex justify-between gap-3 px-2 py-1 font-semibold sm:col-start-2"><dt>BDI</dt><dd className="tabular-nums">{f.totais.bdi == null ? "—" : pct(f.totais.bdi * 100)}</dd></div>
              </dl>
            </section>
            {/* As condições curtas, a data e a assinatura saem na mesma folha: a assinatura nunca fica sozinha na última */}
            <div className={condicoesCurtas ? "break-inside-avoid" : undefined}>
              <section className="mt-5 print:mt-3.5 pt-5 print:pt-3.5 border-t border-surface-border">
                <h2 className={DOC.titulo}>Condições</h2>
                <dl className="grid grid-cols-2 gap-3 break-inside-avoid">
                  <Dado rotulo="Validade da proposta">{f.proposta.validadeDias} dias</Dado>
                  {f.proposta.prazo && <Dado rotulo="Prazo de execução ou entrega">{f.proposta.prazo}</Dado>}
                </dl>
                {f.proposta.condicoes && <TextoCorrido texto={f.proposta.condicoes} className="mt-3" />}
              </section>
              <div className="mt-5 print:mt-4 break-inside-avoid break-before-avoid">
                <p>{cidade}{formatarData(new Date(), "dd 'de' MMMM 'de' yyyy")}.</p>
                <LinhaAssinatura nome={empresa.nome} documento={empresa.cnpj} data-proposta-assinatura="" />
              </div>
            </div>
          </div>
          <RodapeDocumento empresa={empresa} documento={`Proposta de preços Nº ${l.numero}`} />
        </div>
        <BotaoImprimir />
      </div>
    </>
  );
}
