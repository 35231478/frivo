import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { BotaoImprimir } from "@/components/compras/botao-imprimir";
import { formatarCpfCnpj, formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { rotuloDocumento } from "@/lib/documento";
import { valoresDoRecibo } from "@/lib/financeiro/recibo";
import { descricaoSemPagador, hrefContaReceber, origemComLink, valorPorExtenso } from "@/lib/financeiro/conta-receber-gestao";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { auth } from "@/lib/auth";
import { metadataImpressaoRecibo } from "@/lib/impressao/titulo-arquivo-server";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, session] = await Promise.all([params, auth()]);
  return metadataImpressaoRecibo(id, session?.user?.empresaId);
}

/**
 * Recibo de uma conta a receber RECEBIDA (Financeiro › Contas a receber), da empresa da sessão.
 * Fica fora do layout do painel para imprimir limpo (A4); "Imprimir / salvar em PDF" gera o arquivo.
 */
export default async function ReciboPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, exigirModuloNaPagina("financeiro")]);
  const u = session?.user;
  if (!u) redirect(`/login?callbackUrl=/financeiro/contas-receber/${id}/recibo`);
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) redirect("/sem-permissao");

  const [conta, empresa] = await Promise.all([
    prisma.contaReceber.findFirst({
      where: { id, empresaId: u.empresaId, excluidaEm: null },
      include: {
        cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true } },
        medicao: { select: { numero: true, avulsa: true } }, orcamento: { select: { codigo: true } }, contrato: { select: { numero: true } }, projeto: { select: { numero: true } }, projetoMedicao: { select: { numero: true } },
        recebimentos: { where: { estornadoEm: null }, orderBy: [{ data: "asc" }, { criadoEm: "asc" }], select: { valor: true, jurosMulta: true, desconto: true, data: true, formaPagamento: true } },
      },
    }),
    prisma.empresa.findUnique({ where: { id: u.empresaId } }),
  ]);
  if (!conta || !empresa) notFound();

  const voltar = (
    <Link href={hrefContaReceber(conta.id)} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Voltar à cobrança</Link>
  );
  if (conta.status !== "RECEBIDO") {
    return (
      <div className="min-h-screen bg-surface-page py-10 px-4">
        <div className="max-w-lg mx-auto bg-white rounded-card border border-surface-border p-6 space-y-3 text-center" data-recibo-indisponivel>
          <p className="text-ink font-semibold">Recibo indisponível</p>
          <p className="text-sm text-ink-muted">O recibo sai depois de informar o recebimento da cobrança {conta.numero}.</p>
          {voltar}
        </div>
      </div>
    );
  }

  // O recibo é do dinheiro que o cliente pagou: com os juros e a multa, sem o desconto (a tarifa do banco é da empresa)
  const pago = valoresDoRecibo(conta);
  const valor = pago.total;
  const origem = origemComLink({ ...conta, medicaoNumero: conta.medicao?.numero, medicaoAvulsa: conta.medicao?.avulsa, orcamentoCodigo: conta.orcamento?.codigo, contratoNumero: conta.contrato?.numero, projetoNumero: conta.projeto?.numero, projetoMedicaoNumero: conta.projetoMedicao?.numero ?? null });
  const pagador = conta.cliente ? nomeDoCliente(conta.cliente) : null;
  const doc = conta.clienteCnpj ?? conta.cliente?.cpfCnpj;
  const recebidoEm = conta.dataRecebimento ?? conta.atualizadoEm;
  const cidade = empresa.cidade ? `${empresa.cidade}${empresa.estado ? `/${empresa.estado}` : ""}, ` : "";

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print { html, body { background: white !important; } .print-hide { display: none !important; } }
      `}</style>
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="print-hide max-w-3xl mx-auto mb-3 px-3 sm:px-0">{voltar}</div>
        <div className="max-w-3xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" data-recibo={conta.numero}>
          {/* DOC-61/09: o cabeçalho único dos documentos (título em caixa alta, número com o rótulo e a data de emissão) */}
          <CabecalhoDocumento empresa={empresa} rotulo="Recibo" numero={conta.numero} titulo="Recibo" />
          <div className="py-8 space-y-6 text-ink">
            <p className="text-right text-2xl font-bold" data-recibo-valor>{formatarMoeda(valor)}</p>
            <p className="text-base leading-relaxed" data-recibo-texto>
              Recebemos{pagador && <> de <strong>{pagador}</strong></>}{!pagador ? "" : doc ? <>, <span className="whitespace-nowrap">{rotuloDocumento(doc)} {formatarCpfCnpj(doc)}</span>,</> : ","} a importância de{" "}
              {/* DOC-62: "referente a: {descrição}", sem repetir o pagador no fim da descrição */}
              <strong>{formatarMoeda(valor)}</strong> ({valorPorExtenso(valor)}), referente a: {descricaoSemPagador(conta.descricao, [pagador ?? "", conta.cliente?.nome ?? ""].filter(Boolean))}
              {origem ? ` (${origem.rotulo})` : ""}.
            </p>
            {pago.linhas.length > 0 && (
              <dl className="ml-auto w-full sm:w-80 text-sm space-y-1" data-recibo-composicao>
                {pago.linhas.map((l) => (
                  <div key={l.rotulo} className="flex justify-between gap-3"><dt className="text-ink-muted">{l.rotulo}</dt><dd className="tabular-nums">{l.valor < 0 ? "− " : ""}{formatarMoeda(Math.abs(l.valor))}</dd></div>
                ))}
                <div className="flex justify-between gap-3 border-t border-surface-border pt-1 font-semibold"><dt>Total recebido</dt><dd className="tabular-nums">{formatarMoeda(valor)}</dd></div>
              </dl>
            )}
            {pago.pagamentos.length > 1 ? (
              <table className="w-full text-sm" data-recibo-pagamentos>
                <thead><tr className="border-b border-surface-border text-left text-ink-muted"><th className="py-1.5 font-medium">Data do recebimento</th><th className="py-1.5 font-medium">Forma de pagamento</th><th className="py-1.5 font-medium text-right">Valor</th></tr></thead>
                <tbody>
                  {pago.pagamentos.map((p, i) => (
                    <tr key={i} className="border-b border-surface-border break-inside-avoid"><td className="py-1.5">{formatarData(p.data)}</td><td className="py-1.5">{p.forma ? LABELS_FORMA_PAGAMENTO[p.forma] ?? p.forma : "Não informada"}</td><td className="py-1.5 text-right tabular-nums">{formatarMoeda(p.valor)}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : (
            /* DOC-60: sem a conta bancária (o nome é interno: "Conta principal") */
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div><dt className="text-ink-muted">Data do recebimento</dt><dd className="font-medium">{formatarData(recebidoEm)}</dd></div>
              <div><dt className="text-ink-muted">Forma de pagamento</dt><dd className="font-medium">{conta.formaPagamento ? LABELS_FORMA_PAGAMENTO[conta.formaPagamento] : "Não informada"}</dd></div>
            </dl>
            )}
            <p className="text-sm">Para clareza, firmamos o presente recibo.</p>
            <p className="text-sm">{cidade}{formatarData(recebidoEm, "dd 'de' MMMM 'de' yyyy")}.</p>
            {/* DOC-61: quem assina o recibo é a razão social */}
            <div className="pt-12 flex flex-col items-center text-sm break-inside-avoid" data-recibo-assinatura>
              <div className="w-72 max-w-full border-t border-ink" />
              <p className="font-semibold mt-1">{empresa.nome}</p>
              <p className="text-ink-muted">CNPJ {formatarCpfCnpj(empresa.cnpj)}</p>
            </div>
          </div>
          {/* DOC-61/09: o rodapé único dos documentos */}
          <div data-recibo-rodape><RodapeDocumento empresa={empresa}>Recibo Nº {conta.numero}</RodapeDocumento></div>
        </div>
        <BotaoImprimir />
      </div>
    </>
  );
}
