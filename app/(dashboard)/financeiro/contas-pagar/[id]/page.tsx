import { rotuloNoConjunto } from "@/lib/financeiro/parcelas";
import { rotuloCategorias, temRateio, type LinhaRateioView } from "@/lib/financeiro/rateio";
import { ListaRateio } from "@/components/financeiro/lista-rateio";
import { ListaAnexos } from "@/components/financeiro/lancamento/bloco-anexos";
import { hrefAnexoPagar } from "@/lib/financeiro/anexos-receber";
import { anexosDoDetalhePagar } from "@/lib/financeiro/anexos-pagar-server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Barcode, FileText, Repeat, ShoppingCart, Upload } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { cn, formatarCpfCnpj, formatarData, formatarDataHora, formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import { situacaoPagar } from "@/lib/financeiro-status";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { ReembolsoDaConta } from "@/components/financeiro/reembolso-conta";
import { podeVerDadosPagamento, type DestinoPagamento } from "@/lib/reembolso/pagamento";
import { formatarLinhaDigitavel, lerBoleto } from "@/lib/financeiro/boleto";
import { Dica } from "@/components/ui/dica";
import { PLANILHA } from "@/lib/planilha";
import { ContaPagarAcoes } from "@/components/financeiro/conta-pagar-acoes";
import { CategoriaBadge } from "@/components/financeiro/categoria-badge";
import { CopiarCodigo } from "@/components/financeiro/copiar-codigo";
import { rotuloCompetencia, textoFrequencia } from "@/lib/financeiro/conta-pagar-recorrencia";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { ROTULO_JUROS_MULTA, textoDoEstorno } from "@/lib/financeiro/pagamento-pagar";
import { motivoNaoEditarContaPagar } from "@/lib/cadastros/regras-arquivar";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";

export const metadata: Metadata = { title: "Conta a pagar" };

const AJUDA = "Tudo da conta num lugar: dados, classificação, boleto e os pagamentos já feitos. Pagar aqui registra o pagamento e desconta do saldo — pagamento parcial é aceito e a conta segue em aberto pelo que falta. Conta lançada não se apaga: cancelar deixa a conta no histórico como cancelada, e o que já foi pago continua registrado.";

const diaBr = (iso: string) => iso.split("-").reverse().join("/");

/** Detalhe da conta a pagar: dados, classificação (categoria e centro de custo), boleto para pagar e pagamentos. */
export default async function ContaPagarPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, session] = await Promise.all([params, exigirModuloNaPagina("financeiro")]);
  const empresaId = session!.user!.empresaId;
  const conta = await prisma.contaPagar.findFirst({
    where: { id, empresaId },
    include: {
      pagamentos: { orderBy: { dataPagamento: "desc" }, include: { estornadoPor: { select: { nome: true } } } },
      agendadoPor: { select: { nome: true } },
      pedidoCompra: { select: { id: true, numero: true } },
      notaCompra: { select: { id: true, numero: true, serie: true } },
      centroCusto: { select: { id: true, nome: true, ativo: true } },
      projeto: { select: { id: true, numero: true, titulo: true } },
      fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
      recorrencia: { select: { id: true, descricao: true, passoMeses: true, diaVencimento: true, situacao: true } },
      tecnico: { select: { id: true, nome: true } },
      contaBancaria: { select: { id: true, nome: true, ativo: true } },
      // Rateio (P3): as categorias da conta, com valor, % e centros
      rateios: {
        orderBy: [{ ordem: "asc" }, { id: "asc" }],
        select: {
          categoriaId: true, valor: true, percentual: true, categoria: { select: { nome: true } },
          centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true, centroCusto: { select: { nome: true } } } },
        },
      },
    },
  });
  if (!conta) notFound();
  const rateio: LinhaRateioView[] = conta.rateios.map((r) => ({
    categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual), categoriaNome: r.categoria.nome,
    centros: r.centros.map((x) => ({ centroCustoId: x.centroCustoId, valor: Number(x.valor), percentual: Number(x.percentual), nome: x.centroCusto.nome })),
  }));
  const [categorias, contaPadraoId, anexos] = await Promise.all([
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true, tipo: true, grupo: true, grupoId: true, codigo: true } }),
    contaPadraoDaEmpresa(empresaId),
    // Anexos (P5): os da conta e, na parcela, os do lançamento
    anexosDoDetalhePagar(empresaId, conta.id, conta.lancamentoId),
  ]);
  const forn = fornecedorDaConta(conta);
  const sv = situacaoPagar(conta.status, conta.dataVencimento, conta.agendadoEm);
  const leitura = conta.linhaDigitavel ? lerBoleto(conta.linhaDigitavel, conta.dataVencimento ?? new Date()) : null;
  const boleto = leitura?.ok ? leitura.boleto : null;
  // D11: os juros ou a multa já somados ao total (só dos pagamentos que valem; o estorno tira)
  const jurosMulta = conta.pagamentos.reduce((s, p) => s + (p.estornadoEm ? 0 : Number(p.jurosMulta ?? 0)), 0);

  const linha = (rotulo: string, valor: React.ReactNode, attr?: string) => (
    <div className="flex justify-between gap-4 py-2 text-sm" {...(attr ? { [attr]: "" } : {})}>
      <dt className="text-ink-muted">{rotulo}</dt>
      <dd className="text-ink text-right min-w-0">{valor}</dd>
    </div>
  );

  return (
    <div className="space-y-5 max-w-4xl">
      <Link href="/financeiro/contas-pagar" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="w-4 h-4" /> Contas a pagar</Link>

      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2 bg-surface-alt rounded-lg shrink-0"><Upload className="w-5 h-5 text-ink-muted" /></div>
            <div className="min-w-0">
              <h1 className="page-title flex items-center gap-1.5">{conta.numero} <Dica texto={AJUDA} rotulo="Conta a pagar" lado="direita" /></h1>
              <p className="text-sm text-ink">{forn.nome}{forn.documento && <span className="text-ink-muted"> · {formatarCpfCnpj(forn.documento)}</span>}</p>
              <p className="text-xs text-ink-muted">{conta.descricao}</p>
            </div>
          </div>
          <div className="text-right space-y-1">
            <p className="text-xl font-bold tabular-nums text-ink">{formatarMoeda(Number(conta.valorTotal))}</p>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <span className={cn("inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full", sv.classe)} data-status-conta>
                {sv.linhaVermelha && <AlertTriangle className="w-3 h-3" />}{sv.label}
              </span>
              {conta.recorrenciaId && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-surface-alt text-ink-muted" data-selo-recorrente={conta.recorrenciaId}>
                  <Repeat className="w-3 h-3" /> recorrente
                </span>
              )}
              {conta.valorEstimado && (
                <span className="inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full bg-atencao-claro text-atencao-texto" title="Valor estimado: ajuste quando o boleto chegar" data-selo-estimado>a confirmar</span>
              )}
            </div>
            <div className="flex justify-end">
              <ContaPagarAcoes conta={{
                id: conta.id, numero: conta.numero, fornecedor: forn.nome, valorTotal: Number(conta.valorTotal),
                valorPago: Number(conta.valorPago), saldoRestante: Number(conta.saldoRestante), status: conta.status,
                recorrenciaId: conta.recorrenciaId, descricao: conta.descricao,
                dataVencimento: conta.dataVencimento ? conta.dataVencimento.toISOString() : null,
                // Paga ou cancelada não se edita (a mesma regra da edição): sem o "Adicionar boleto"
                semBoleto: !conta.linhaDigitavel && !motivoNaoEditarContaPagar(conta),
                contaBancariaId: conta.contaBancariaId,
                agendadoEm: conta.agendadoEm ? conta.agendadoEm.toISOString() : null,
              }} contaPadraoId={contaPadraoId} />
            </div>
          </div>
        </div>
      </div>

      <ReembolsoDaConta tecnico={conta.tecnico} tipo={conta.reembolsoTipo} destino={(conta.pagamentoDestino ?? null) as DestinoPagamento | null}
        pendentes={conta.dadosPagamentoPendentes} mostrarInteiro={podeVerDadosPagamento(session!.user!.permissoes, session!.user!.role)} />

      {/* FIN-35: sem boleto, sem o card (o "Adicionar boleto" fica no ⋮ das ações) */}
      <div className={conta.linhaDigitavel ? "grid grid-cols-1 lg:grid-cols-2 gap-4" : ""}>
        <div className="card p-4 sm:p-5">
          <p className="text-sm font-semibold text-ink mb-1">Dados da conta</p>
          <dl className="divide-y divide-surface-border">
            {linha("Vencimento", formatarData(conta.dataVencimento))}
            {rotuloNoConjunto(conta.parcelaNumero, conta.parcelaTotal) && linha("Parcela", rotuloNoConjunto(conta.parcelaNumero, conta.parcelaTotal), "data-parcela-conta")}
            {conta.dataCompetencia && linha("Competência", formatarData(conta.dataCompetencia), "data-competencia-conta")}
            {conta.codigoReferencia && linha("Código de referência", conta.codigoReferencia, "data-codigo-referencia")}
            {conta.previsaoPagamento && linha("Previsão de pagamento", formatarData(conta.previsaoPagamento), "data-previsao-pagamento")}
            {/* P7: quando foi agendada e quem marcou (fica registrado também depois de paga) */}
            {conta.agendadoEm && linha("Agendado", `${formatarDataHora(conta.agendadoEm)}${conta.agendadoPor ? ` por ${conta.agendadoPor.nome}` : ""}`, "data-agendado-conta")}
            {linha("Saldo", <span className="font-semibold tabular-nums">{formatarMoeda(Number(conta.saldoRestante))}</span>)}
            {jurosMulta > 0 && linha(ROTULO_JUROS_MULTA, <span className="tabular-nums">{formatarMoeda(jurosMulta)} <span className="text-ink-muted">(no total)</span></span>, "data-juros-conta")}
            {temRateio(rateio) ? linha("Categoria", `${rotuloCategorias(rateio.length)} (rateio)`, "data-categoria-rateio") : <>
              {linha("Categoria", <CategoriaBadge conta={conta} categorias={categorias} />)}
              {linha("Centro de custo", conta.centroCusto
                ? <span data-centro-custo={conta.centroCusto.id}>{conta.centroCusto.nome}{!conta.centroCusto.ativo && <span className="text-ink-muted"> (inativo)</span>}</span>
                : <span className="text-ink-subtle">—</span>)}
            </>}
            {conta.projeto && linha("Obra", <Link href={`/projetos/${conta.projeto.id}`} className="text-acento hover:underline" data-obra-conta>{conta.projeto.numero} — {conta.projeto.titulo}</Link>)}
            {linha("Conta de pagamento", conta.contaBancaria
              ? <span data-conta-pagamento={conta.contaBancaria.id}>{conta.contaBancaria.nome}{!conta.contaBancaria.ativo && <span className="text-ink-muted"> (inativa)</span>}</span>
              : <span className="text-ink-subtle">—</span>)}
            {linha("Forma de pagamento", conta.formaPagamento ? LABELS_FORMA_PAGAMENTO[conta.formaPagamento] : <span className="text-ink-subtle">—</span>, "data-forma-pagamento")}
            {conta.banco && linha("Banco do fornecedor", conta.banco)}
            {conta.notaCompra && linha("Origem", (
              <Link href={`/estoque/notas/${conta.notaCompra.id}`} className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:underline" data-nota-origem>
                <FileText className="w-3.5 h-3.5" /> NF {conta.notaCompra.numero}/{conta.notaCompra.serie}
              </Link>
            ))}
            {conta.pedidoCompra && linha("Pedido de compra", (
              <Link href={`/compras/pedidos/${conta.pedidoCompra.id}`} className="inline-flex items-center gap-1 font-semibold text-primary-600 hover:underline">
                <ShoppingCart className="w-3.5 h-3.5" /> {conta.pedidoCompra.numero}
              </Link>
            ))}
            {conta.recorrencia && linha("Repetição", (
              <span className="inline-flex items-center gap-1 text-ink" data-recorrencia-origem={conta.recorrencia.id}>
                <Repeat className="w-3.5 h-3.5 text-ink-muted" />
                {textoFrequencia(conta.recorrencia.passoMeses)}, dia {conta.recorrencia.diaVencimento}
                {conta.refAno && conta.refMes ? ` · ${rotuloCompetencia(conta.refAno, conta.refMes)}` : ""}
              </span>
            ))}
            {conta.observacao && linha("Observação", <span className="text-ink-muted [overflow-wrap:anywhere]">{conta.observacao}</span>)}
            {/* D12 (05/12): o motivo digitado ao cancelar (na conta ou em lote). Canceladas antes do campo: sem a linha */}
            {conta.status === "CANCELADO" && conta.motivoCancelamento && linha("Motivo do cancelamento",
              <span className="text-atrasado-texto [overflow-wrap:anywhere]">{conta.motivoCancelamento}</span>, "data-motivo-cancelamento")}
          </dl>
          {temRateio(rateio) && (
            <div className="mt-3 space-y-2">
              <p className="text-sm font-semibold text-ink">Rateio</p>
              <ListaRateio linhas={rateio} />
            </div>
          )}
          {anexos.length > 0 && (
            <div className="mt-3 space-y-2" data-anexos-detalhe>
              <p className="text-sm font-semibold text-ink">Anexos</p>
              <ListaAnexos itens={anexos.map((a) => ({
                chave: a.id, nome: a.nome, tamanho: a.tamanho, tipo: a.tipo, href: hrefAnexoPagar(a.contaId, a.id), doLancamento: a.doLancamento,
              }))} />
            </div>
          )}
        </div>

        {conta.linhaDigitavel && <div className="card p-4 sm:p-5 space-y-3" data-boleto-conta>
          <p className="text-sm font-semibold text-ink flex items-center gap-2"><Barcode className="w-4 h-4 text-primary-600" /> Boleto</p>
          {conta.linhaDigitavel && (
            <>
              <div>
                <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-muted">Linha digitável</p>
                <div className="flex items-start justify-between gap-3">
                  <p className="font-mono text-sm text-ink break-all" data-linha-digitavel>{formatarLinhaDigitavel(conta.linhaDigitavel)}</p>
                  <CopiarCodigo texto={conta.linhaDigitavel} rotulo="Copiar linha" />
                </div>
              </div>
              {conta.codigoBarrasBoleto && (
                <div>
                  <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-muted">Código de barras</p>
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-mono text-xs text-ink-muted break-all" data-codigo-barras>{conta.codigoBarrasBoleto}</p>
                    <CopiarCodigo texto={conta.codigoBarrasBoleto} rotulo="Copiar código" />
                  </div>
                </div>
              )}
              {boleto && (
                <p className="text-xs text-ink-muted" data-boleto-info>
                  {boleto.tipo === "bancario" ? `${boleto.emissor} (${boleto.banco})` : boleto.emissor}
                  {boleto.valor != null && ` · ${formatarMoeda(boleto.valor)}`}
                  {boleto.vencimento && ` · vence ${diaBr(boleto.vencimento)}`}
                </p>
              )}
            </>
          )}
        </div>}
      </div>

      <div className="card overflow-hidden">
        <p className="px-4 py-3 border-b border-surface-border text-sm font-semibold">Pagamentos · {formatarMoeda(Number(conta.valorPago))} pagos</p>
        {conta.pagamentos.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-subtle">Nenhum pagamento registrado.</p>
        ) : (
          <ul className="divide-y divide-surface-border text-sm">
            {conta.pagamentos.map((p) => (
              <li key={p.id} className="px-4 py-2.5 flex justify-between gap-3" data-pagamento={p.id}>
                <span className="min-w-0">
                  <span className={cn(PLANILHA.apagado, "block")}>{formatarData(p.dataPagamento)}{p.formaPagamento ? ` · ${LABELS_FORMA_PAGAMENTO[p.formaPagamento]}` : ""}{p.banco ? ` · ${p.banco}` : ""}</span>
                  {Number(p.jurosMulta ?? 0) > 0 && <span className="block text-xs text-ink-muted" data-juros-pagamento>Inclui {formatarMoeda(Number(p.jurosMulta))} de juros ou multa</span>}
                  {/* D10: o estornado fica aqui, riscado, com quem, quando e o motivo */}
                  {p.estornadoEm && <span className="block text-xs text-atrasado-texto [overflow-wrap:anywhere]" data-estornado>{textoDoEstorno({ ...p, estornadoPor: p.estornadoPor?.nome ?? null })}</span>}
                </span>
                <span className={cn(PLANILHA.numero, "font-semibold", p.estornadoEm ? "text-ink-subtle line-through" : "text-ink")}>{formatarMoeda(Number(p.valor))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
