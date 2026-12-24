import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { Dado, DOC, EstiloFolha, LinhaAssinatura, ValorTotal } from "@/components/documento/estilo-documento";
import { BotaoImprimir } from "@/components/compras/botao-imprimir";
import { cn, formatarCpfCnpj, formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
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
      <EstiloFolha />
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="print-hide max-w-3xl mx-auto mb-3 px-3 sm:px-0">{voltar}</div>
        <div className="max-w-3xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" data-folhas data-recibo-pagar={conta.numero}>
          <CabecalhoDocumento empresa={empresa} rotulo="Recibo" numero={conta.numero} titulo="Recibo" />
          <div className="py-6 print:py-4 space-y-5 print:space-y-4 text-ink">
            <div className="ml-auto w-full sm:w-80"><ValorTotal rotulo="Valor pago" valor={formatarMoeda(valor)} atributos={{ "data-recibo-valor": "" }} /></div>
            <p className="text-base print:text-sm leading-relaxed whitespace-pre-line [overflow-wrap:anywhere] [orphans:3] [widows:3]" data-recibo-texto>
              Recebi de <strong>{empresa.nome}</strong>{empresa.cnpj ? `, CNPJ ${formatarCpfCnpj(empresa.cnpj)},` : ","} a importância de{" "}
              <strong>{formatarMoeda(valor)}</strong> ({valorPorExtenso(valor)}), referente a: {conta.descricao}.
            </p>
            {/* Quem assina é quem recebeu: o fornecedor. Os dados, a data e a assinatura saem na mesma folha */}
            <div className={cn("space-y-3 break-inside-avoid", DOC.texto)}>
            <dl className="grid grid-cols-2 gap-3">
              <Dado rotulo="Data do pagamento">{formatarData(pagoEm)}</Dado>
              <Dado rotulo="Forma de pagamento">{conta.formaPagamento ? LABELS_FORMA_PAGAMENTO[conta.formaPagamento] : "Não informada"}</Dado>
            </dl>
              <p>Para clareza, firmo o presente recibo.</p>
              <p>{cidade}{formatarData(pagoEm, "dd 'de' MMMM 'de' yyyy")}.</p>
              <LinhaAssinatura nome={recebedor.nome} documento={recebedor.documento} data-recibo-assinatura="" />
            </div>
          </div>
          <div data-recibo-rodape><RodapeDocumento empresa={empresa} documento={`Recibo Nº ${conta.numero}`} /></div>
        </div>
        <BotaoImprimir />
      </div>
    </>
  );
}
