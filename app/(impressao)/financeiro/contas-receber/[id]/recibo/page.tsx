import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { CabecalhoDocumento, RodapeDocumento } from "@/components/documento/timbre-empresa";
import { CorpoTabela, Dado, DOC, EstiloFolha, LinhaAssinatura, LinhaTotal, ValorTotal } from "@/components/documento/estilo-documento";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { BotaoImprimir } from "@/components/compras/botao-imprimir";
import { valorSemMoeda } from "@/lib/planilha";
import { cn, formatarCpfCnpj, formatarData, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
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

  // DOC-61: quem assina o recibo é a razão social. Sai na mesma folha do último recebimento, nunca sozinha na última
  const assinatura = (
    <div className={cn("mt-5 print:mt-4 space-y-3", DOC.texto)}>
      <p>Para clareza, firmamos o presente recibo.</p>
      <p>{cidade}{formatarData(recebidoEm, "dd 'de' MMMM 'de' yyyy")}.</p>
      <LinhaAssinatura nome={empresa.nome} documento={empresa.cnpj} data-recibo-assinatura="" />
    </div>
  );

  return (
    <>
      <EstiloFolha />
      <div className="min-h-screen bg-surface-page py-4 sm:py-6 print:min-h-0 print:bg-white print:py-0">
        <div className="print-hide max-w-3xl mx-auto mb-3 px-3 sm:px-0">{voltar}</div>
        <div className="max-w-3xl mx-auto bg-white p-4 sm:p-6 md:p-10 sm:rounded-2xl shadow-card print:shadow-none print:rounded-none print:p-0" data-folhas data-recibo={conta.numero}>
          {/* DOC-61/09: o cabeçalho único dos documentos (título em caixa alta, número com o rótulo e a data de emissão) */}
          <CabecalhoDocumento empresa={empresa} rotulo="Recibo" numero={conta.numero} titulo="Recibo" />
          <div className="py-6 print:py-4 space-y-5 print:space-y-4 text-ink">
            <div className="ml-auto w-full sm:w-80 space-y-1">
              {pago.linhas.length > 0 && (
                <div data-recibo-composicao>
                  {pago.linhas.map((l) => (
                    <LinhaTotal key={l.rotulo} rotulo={l.rotulo} desconto={l.valor < 0} valor={`${l.valor < 0 ? "− " : ""}${formatarMoeda(Math.abs(l.valor))}`} />
                  ))}
                </div>
              )}
              <ValorTotal rotulo="Valor recebido" valor={formatarMoeda(valor)} atributos={{ "data-recibo-valor": "" }} />
            </div>
            <p className="text-base print:text-sm leading-relaxed whitespace-pre-line [overflow-wrap:anywhere] [orphans:3] [widows:3]" data-recibo-texto>
              Recebemos{pagador && <> de <strong>{pagador}</strong></>}{!pagador ? "" : doc ? <>, <span className="whitespace-nowrap">{rotuloDocumento(doc)} {formatarCpfCnpj(doc)}</span>,</> : ","} a importância de{" "}
              {/* DOC-62: "referente a: {descrição}", sem repetir o pagador no fim da descrição */}
              <strong>{formatarMoeda(valor)}</strong> ({valorPorExtenso(valor)}), referente a: {descricaoSemPagador(conta.descricao, [pagador ?? "", conta.cliente?.nome ?? ""].filter(Boolean))}
              {origem ? ` (${origem.rotulo})` : ""}.
            </p>
            {pago.pagamentos.length > 1 ? (
              <section>
                <h2 className={DOC.titulo}>Recebimentos</h2>
                <table className={DOC.tabela} data-recibo-pagamentos>
                  <thead className="[display:table-header-group]">
                    <tr className={DOC.cabecalho}>
                      <th scope="col" className={cn(DOC.th, "text-left")}>Data do recebimento</th>
                      <th scope="col" className={cn(DOC.th, "text-left")}>Forma de pagamento</th>
                      <th scope="col" className={cn(DOC.th, "text-right")}>Valor (R$)</th>
                    </tr>
                  </thead>
                  <CorpoTabela colunas={3} fecho={<><div className="ml-auto w-full sm:w-80 py-1.5"><LinhaTotal rotulo="Total recebido" valor={formatarMoeda(valor)} forte /></div>{assinatura}</>}
                    linhas={pago.pagamentos.map((p, i) => (
                      <tr key={i} className={cn(DOC.linha, DOC.zebra(i), "break-inside-avoid")}>
                        <td className={cn(DOC.td, "tabular-nums")}>{formatarData(p.data)}</td>
                        <td className={DOC.td}>{p.forma ? LABELS_FORMA_PAGAMENTO[p.forma] ?? p.forma : "Não informada"}</td>
                        <td className={cn(DOC.td, DOC.numero)}>{valorSemMoeda(p.valor)}</td>
                      </tr>
                    ))} />
                </table>
              </section>
            ) : (
              /* DOC-60: sem a conta bancária (o nome é interno: "Conta principal") */
              <div className="break-inside-avoid">
              <dl className={cn("grid grid-cols-2 gap-3", DOC.texto)}>
                <Dado rotulo="Data do recebimento">{formatarData(recebidoEm)}</Dado>
                <Dado rotulo="Forma de pagamento">{conta.formaPagamento ? LABELS_FORMA_PAGAMENTO[conta.formaPagamento] : "Não informada"}</Dado>
              </dl>
              {assinatura}
              </div>
            )}
          </div>
          {/* DOC-61/09: o rodapé único dos documentos */}
          <div data-recibo-rodape><RodapeDocumento empresa={empresa} documento={`Recibo Nº ${conta.numero}`} /></div>
        </div>
        <BotaoImprimir />
      </div>
    </>
  );
}
