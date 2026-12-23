import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { BotaoImprimir } from "@/components/compras/botao-imprimir";
import { formatarCpfCnpj, formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { valorPorExtenso } from "@/lib/financeiro/conta-receber-gestao";
import { hrefContaPagar } from "@/lib/financeiro/movimentos";
import { MSG_RECIBO_PAGAR, motivoNaoReciboPagar, recebedorDoRecibo } from "@/lib/financeiro/recibo-pagamento";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { auth } from "@/lib/auth";
import { metadataImpressaoReciboPagar } from "@/lib/impressao/titulo-arquivo-server";

export const dynamic = "force-dynamic";
/** O título é o nome do arquivo ao salvar em PDF */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, session] = await Promise.all([params, auth()]);
  // O título leva o nome de quem recebeu: a quem não abre o recibo, só "Recibo"
  const u = session?.user;
  const abre = !!u && pode(u.permissoes, "financeiro", "visualizar", u.role) && !(await recusaFolha(u, id));
  return metadataImpressaoReciboPagar(id, abre ? u.empresaId : undefined);
}

/**
 * Recibo do pagamento de uma conta a pagar PAGA (Financeiro › Contas a pagar), da empresa da sessão: o fornecedor
 * declara que recebeu da empresa e assina (lib/financeiro/recibo-pagamento). Fora do layout do painel, para imprimir
 * limpo (A4), como o recibo do receber. O pagamento de folha pede a permissão Folha, como a ficha da conta.
 */
export default async function ReciboPagarPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, exigirModuloNaPagina("financeiro")]);
  const u = session?.user;
  if (!u) redirect(`/login?callbackUrl=/financeiro/contas-pagar/${id}/recibo`);
  if (!pode(u.permissoes, "financeiro", "visualizar", u.role)) redirect("/sem-permissao");
  if (await recusaFolha(u, id)) redirect("/sem-permissao");

  const [conta, empresa] = await Promise.all([
    prisma.contaPagar.findFirst({
      where: { id, empresaId: u.empresaId },
      select: {
        id: true, numero: true, descricao: true, status: true, valorPago: true, valorTotal: true, dataPagamento: true, formaPagamento: true,
        atualizadoEm: true, fornecedor: true, fornecedorCnpj: true, fornecedorCadastro: { select: { nome: true, documento: true } },
      },
    }),
    prisma.empresa.findUnique({ where: { id: u.empresaId } }),
  ]);
  if (!conta || !empresa) notFound();

  const voltar = (
    <Link href={hrefContaPagar(conta.id)} className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> {MSG_RECIBO_PAGAR.voltar}</Link>
  );
  const motivo = motivoNaoReciboPagar(conta.status);
  if (motivo) {
    return (
      <div className="min-h-screen bg-surface-page py-10 px-4">
        <div className="max-w-lg mx-auto bg-white rounded-card border border-surface-border p-6 space-y-3 text-center" data-recibo-indisponivel>
          <p className="text-ink font-semibold">{MSG_RECIBO_PAGAR.indisponivelTitulo}</p>
          <p className="text-sm text-ink-muted">{motivo} Conta {conta.numero}.</p>
          {voltar}
        </div>
      </div>
    );
  }

  // O valor que saiu: o pago (com juros e multa, sem o desconto), não o da parcela
  const valor = Number(conta.valorPago) > 0 ? Number(conta.valorPago) : Number(conta.valorTotal);
  const recebedor = recebedorDoRecibo(conta);
  const pagoEm = conta.dataPagamento ?? conta.atualizadoEm;
  const cidade = empresa.cidade ? `${empresa.cidade}${empresa.estado ? `/${empresa.estado}` : ""}, ` : "";

  return (
    <>
      <style>{`
        @page { size: A4; margin: 1.5cm; }
        @media print { html, body { background: white !important; } .print-hide { display: none !important; } }
      `}</style>
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="print-hide max-w-3xl mx-auto mb-3 px-3 sm:px-0">{voltar}</div>
        <div className="max-w-3xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" data-recibo-pagar={conta.numero}>
          <CabecalhoDocumento empresa={empresa} rotulo="Recibo" numero={conta.numero} titulo="Recibo" />
          <div className="py-8 space-y-6 text-ink">
            <p className="text-right text-2xl font-bold" data-recibo-valor>{formatarMoeda(valor)}</p>
            <p className="text-base leading-relaxed" data-recibo-texto>
              Recebi de <strong>{empresa.nome}</strong>{empresa.cnpj ? `, CNPJ ${formatarCpfCnpj(empresa.cnpj)},` : ","} a importância de{" "}
              <strong>{formatarMoeda(valor)}</strong> ({valorPorExtenso(valor)}), referente a: {conta.descricao}.
            </p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div><dt className="text-ink-muted">Data do pagamento</dt><dd className="font-medium">{formatarData(pagoEm)}</dd></div>
              <div><dt className="text-ink-muted">Forma de pagamento</dt><dd className="font-medium">{conta.formaPagamento ? LABELS_FORMA_PAGAMENTO[conta.formaPagamento] : "—"}</dd></div>
            </dl>
            <p className="text-sm">Para clareza, firmo o presente recibo.</p>
            <p className="text-sm">{cidade}{formatarData(pagoEm, "dd 'de' MMMM 'de' yyyy")}.</p>
            {/* Quem assina é quem recebeu: o fornecedor */}
            <div className="pt-12 flex flex-col items-center text-sm" data-recibo-assinatura>
              <div className="w-72 max-w-full border-t border-ink" />
              <p className="font-semibold mt-1">{recebedor.nome}</p>
              {recebedor.documento && <p className="text-ink-muted">CPF/CNPJ {formatarCpfCnpj(recebedor.documento)}</p>}
            </div>
          </div>
          <div data-recibo-rodape><RodapeDocumento empresa={empresa}>Recibo Nº {conta.numero}</RodapeDocumento></div>
        </div>
        <BotaoImprimir />
      </div>
    </>
  );
}
