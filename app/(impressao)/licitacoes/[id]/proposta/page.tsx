import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { BotaoImprimir } from "@/components/compras/botao-imprimir";
import { formatarCpfCnpj, formatarData, formatarMoeda } from "@/lib/utils";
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
  const temLote = f.itens.some((i) => i.lote || i.numero);

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print { html, body { background: white !important; } .print-hide { display: none !important; } }
      `}</style>
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="print-hide max-w-4xl mx-auto mb-3 px-3 sm:px-0">{voltar}</div>
        <div className="max-w-4xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" data-proposta={l.numero}>
          <CabecalhoDocumento empresa={empresa} rotulo="Licitação" numero={l.numero} titulo="Proposta de preços" />
          <div className="py-6 space-y-5 text-ink text-sm">
            <dl className="grid gap-2 sm:grid-cols-2">
              <div><dt className="text-ink-muted">Órgão</dt><dd className="font-medium">{l.orgao}</dd></div>
              <div><dt className="text-ink-muted">{modalidade}</dt><dd className="font-medium">{l.numero}</dd></div>
              <div className="sm:col-span-2"><dt className="text-ink-muted">Objeto</dt><dd className="whitespace-pre-line">{l.objeto}</dd></div>
            </dl>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs" data-proposta-itens>
                <thead>
                  <tr className="border-b border-ink text-left">
                    {temLote && <th className={`py-1.5 pr-2 font-semibold ${SO_LARGO}`}>Item</th>}
                    <th className="py-1.5 pr-2 font-semibold">Descrição</th>
                    <th className={`py-1.5 pr-2 font-semibold ${SO_LARGO}`}>Un.</th>
                    <th className={`py-1.5 pr-2 text-right font-semibold ${SO_LARGO}`}>Qtd.</th>
                    <th className={`py-1.5 pr-2 text-right font-semibold ${SO_LARGO}`}>Preço unitário</th>
                    <th className="py-1.5 text-right font-semibold">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {f.itens.map((i, n) => (
                    <tr key={i.id} className="border-b border-surface-border align-top break-inside-avoid">
                      {temLote && <td className={`py-1.5 pr-2 whitespace-nowrap ${SO_LARGO}`}>{rotuloItem(i, n)}</td>}
                      <td className="py-1.5 pr-2">
                        {i.descricao}
                        <span className="block text-ink-muted sm:hidden print:hidden" data-proposta-item-celular>
                          {[temLote && rotuloItem(i, n), `${qtd(i.quantidade)} ${i.unidade ?? ""}`.trim() + ` × ${formatarMoeda(i.preco ?? 0)}`].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td className={`py-1.5 pr-2 ${SO_LARGO}`}>{i.unidade ?? ""}</td>
                      <td className={`py-1.5 pr-2 text-right ${SO_LARGO}`}>{qtd(i.quantidade)}</td>
                      <td className={`py-1.5 pr-2 text-right whitespace-nowrap ${SO_LARGO}`}>{formatarMoeda(i.preco ?? 0)}</td>
                      <td className="py-1.5 text-right whitespace-nowrap">{formatarMoeda(i.total ?? 0)}</td>
                    </tr>
                  ))}
                </tbody>
                {/* table-row-group: tfoot comum se repete no pé de cada folha impressa, como se fosse o total da página */}
                <tfoot className="table-row-group">
                  <tr className="sm:hidden print:hidden">
                    <td className="pt-2 pr-2 text-right font-semibold">Valor global</td>
                    <td className="pt-2 text-right font-bold whitespace-nowrap">{formatarMoeda(f.totais.proposta)}</td>
                  </tr>
                  <tr className="hidden sm:table-row print:table-row">
                    <td colSpan={temLote ? 5 : 4} className="pt-2 pr-2 text-right font-semibold">Valor global</td>
                    <td className="pt-2 text-right font-bold whitespace-nowrap" data-proposta-total>{formatarMoeda(f.totais.proposta)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p data-proposta-extenso>Valor global: <strong>{formatarMoeda(f.totais.proposta)}</strong> ({valorPorExtenso(f.totais.proposta)}).</p>
            <section className="break-inside-avoid">
              <h2 className="font-semibold mb-1">Composição do BDI</h2>
              <table className="text-xs" data-proposta-bdi>
                <tbody>
                  {CAMPOS_BDI.map((c) => (
                    <tr key={c}><td className="pr-6 py-0.5">{ROTULO_BDI[c]}</td><td className="text-right">{pct(f.bdi[c])}</td></tr>
                  ))}
                  <tr className="border-t border-surface-border font-semibold"><td className="pr-6 py-0.5">BDI</td><td className="text-right">{f.totais.bdi == null ? "—" : pct(f.totais.bdi * 100)}</td></tr>
                </tbody>
              </table>
            </section>
            <dl className="grid gap-2 sm:grid-cols-2">
              <div><dt className="text-ink-muted">Validade da proposta</dt><dd className="font-medium">{f.proposta.validadeDias} dias</dd></div>
              {f.proposta.prazo && <div><dt className="text-ink-muted">Prazo de execução ou entrega</dt><dd className="font-medium">{f.proposta.prazo}</dd></div>}
              {f.proposta.condicoes && <div className="sm:col-span-2"><dt className="text-ink-muted">Condições</dt><dd className="whitespace-pre-line">{f.proposta.condicoes}</dd></div>}
            </dl>
            <p>{cidade}{formatarData(new Date(), "dd 'de' MMMM 'de' yyyy")}.</p>
            <div className="pt-12 flex flex-col items-center" data-proposta-assinatura>
              <div className="w-72 max-w-full border-t border-ink" />
              <p className="font-semibold mt-1">{empresa.nome}</p>
              <p className="text-ink-muted">CNPJ {formatarCpfCnpj(empresa.cnpj)}</p>
            </div>
          </div>
          {/* Sem texto extra: o número já está no cabeçalho, e a linha solta criava uma folha final vazia */}
          <RodapeDocumento empresa={empresa} />
        </div>
        <BotaoImprimir />
      </div>
    </>
  );
}
