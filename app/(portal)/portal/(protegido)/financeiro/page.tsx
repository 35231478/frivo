import type { Metadata } from "next";
import { resumoDoLancamento, saldoDaConta } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta, type ContaDaSerie } from "@/lib/financeiro/serie";
import { boletoParaOCliente } from "@/lib/financeiro/boleto-situacao";
import { paginaDoBoleto } from "@/lib/financeiro/boleto-link";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, exigePermissao, STATUS_CONTA_PORTAL } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { BoletoAcoes } from "@/components/portal/boleto-acoes";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { Wallet, Receipt } from "lucide-react";
import { PortalLinha, PortalSecao, PortalTitulo, PortalVazio } from "@/components/portal/portal-ui";
import { StatusPill } from "@/components/ui/status-pill";
import { diaCivilPassou } from "@/lib/fuso";
import { PortalDesligado } from "@/components/portal/portal-desligado";
import { temModulo } from "@/lib/modulos/servidor";
import { valoresDoRecibo } from "@/lib/financeiro/recibo";
import { semNomeDoCliente } from "@/lib/portal/descricao";
import { FaturaParaAprovar } from "@/components/portal/fatura-para-aprovar";
import { ValoresDaFatura } from "@/components/portal/valores-da-fatura";
import { aPagarDaFatura } from "@/lib/financeiro/retencoes";
import { resumoDaFatura } from "@/lib/portal/fatura-portal";
import { notasDoCliente } from "@/lib/portal/notas-portal-server";
import { linhasDeNotas } from "@/lib/portal/notas-portal";
import { NotasFiscaisPortal } from "@/components/portal/notas-fiscais-portal";

export const metadata: Metadata = { title: "Portal — Faturas" };
export const dynamic = "force-dynamic";

export default async function PortalFinanceiro() {
  const sessao = await requirePortalSession();
  if (!exigePermissao(sessao, "verFinanceiro")) return <SemAcesso />;
  const { user } = sessao;
  // Loja de Módulos: Financeiro desligado na empresa = a seção não está disponível
  if (!(await temModulo(user.empresaId, "financeiro"))) return <PortalDesligado secao />;
  const verValores = exigePermissao(sessao, "verValores");
  const verBoletos = exigePermissao(sessao, "verBoletos");
  const podeAprovar = exigePermissao(sessao, "aprovarMedicoes");

  const [medicoes, boletosBrutos, pagos, empresa, cliente, notas, comNfse] = await Promise.all([
    prisma.medicao.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, status: "AGUARDANDO_APROVACAO" },
      // PC2-11: as OS e os itens do que se aprova
      select: {
        id: true, numero: true, mes: true, ano: true, valorLiquido: true, valorRetencoes: true, tokenPublico: true,
        itens: { orderBy: { ordem: "asc" }, select: { descricao: true, quantidade: true, valorTotal: true, ordemServico: { select: { numero: true } } } },
      },
      orderBy: { criadoEm: "desc" },
    }),
    verBoletos ? prisma.contaReceber.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, status: { in: [...STATUS_CONTA_PORTAL] } },
      select: {
        id: true, numero: true, descricao: true, valor: true, valorRecebido: true, dataVencimento: true, status: true,
        boletoId: true, boletoStatus: true, boletoPdfUrl: true, boletoUrl: true, boletoLinhaDigitavel: true, boletoCodigoBarras: true, boletoPixCopiaECola: true,
        medicao: { select: { boletoUrl: true, boletoCodigoBarras: true, valorLiquido: true, valorRetencoes: true } },
        ...SELECT_SERIE_RECEBER,
      },
      orderBy: { dataVencimento: "asc" },
    }) : Promise.resolve([]),
    prisma.contaReceber.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, status: "RECEBIDO" },
      select: { id: true, numero: true, descricao: true, valor: true, dataRecebimento: true,
        recebimentos: { where: { estornadoEm: null }, select: { valor: true, jurosMulta: true, desconto: true, data: true, formaPagamento: true } }, ...SELECT_SERIE_RECEBER },
      orderBy: { dataRecebimento: "desc" }, take: 20,
    }),
    // Sem boleto, o caminho para pagar: a chave PIX ou o contato da empresa
    prisma.empresa.findUnique({ where: { id: user.empresaId }, select: { pixChave: true, telefone: true, email: true } }),
    prisma.cliente.findFirst({ where: { id: user.clienteId, empresaId: user.empresaId }, select: { nome: true, nomeFantasia: true } }),
    // PC2-18: as notas fiscais emitidas para o cliente (produção, autorizadas), com PDF e XML
    notasDoCliente(user.empresaId, user.clienteId),
    temModulo(user.empresaId, "fiscal"),
  ]);
  const descricao = (d: string) => semNomeDoCliente(d, [cliente?.nome, cliente?.nomeFantasia]);
  // Número da parcela (18/12): "2/3 - …" na frente, como na lista do escritório (parcelado, repetição ou contrato)
  const resumo = (c: { descricao: string } & ContaDaSerie) => resumoDoLancamento({ descricao: descricao(c.descricao), ...serieDaConta(c) });

  // O cliente vê o que falta pagar (a parte já paga de uma conta não aparece de novo)
  // Boleto cancelado, vencido ou pago no banco não é oferecido (o cliente pagaria um código que não vale)
  // Com impostos retidos, a conta da fatura inteira e ainda sem pagamento abre os três valores (o a pagar é o do boleto)
  const boletos = boletosBrutos.map((b) => {
    const valor = saldoDaConta(b), pagar = b.medicao ? aPagarDaFatura(b.medicao) : null;
    return { ...b, valor, boleto: boletoParaOCliente(b), pagar: pagar && pagar.aPagar === valor ? pagar : null };
  });

  const totalAberto = boletos.reduce((t, b) => t + Number(b.valor), 0);
  const vencidos = boletos.filter((b) => diaCivilPassou(b.dataVencimento)).length;

  return (
    <div className="space-y-6">
      <PortalTitulo
        titulo="Faturas"
        descricao={verBoletos && verValores && boletos.length
          ? <>Em aberto: <span className="font-semibold text-ink tabular-nums" data-total-aberto>{formatarMoeda(totalAberto)}</span>{vencidos > 0 && <> · <span className="text-atrasado-texto font-medium">{vencidos} {vencidos === 1 ? "vencido" : "vencidos"}</span></>}</>
          : undefined}
      />

      {/* Faturas pendentes de aprovação (rótulo leigo — C1: "medição" é jargão interno). Vazia, a seção não aparece (como no Início) */}
      {medicoes.length > 0 && (
      <PortalSecao titulo="Aguardando aprovação" apoio={medicoes.length} corpo="lista" data-faturas-aprovacao>
          <div className="divide-y divide-surface-linha">
            {medicoes.map((m) => (
              <FaturaParaAprovar key={m.id} numero={m.numero} mes={m.mes} ano={m.ano} valor={verValores ? Number(m.valorLiquido) : null} pagar={aPagarDaFatura(m)}
                token={m.tokenPublico} resumo={resumoDaFatura(m.itens)} podeAprovar={podeAprovar} />
            ))}
          </div>
      </PortalSecao>
      )}

      {/* Boletos */}
      {verBoletos && (
        <PortalSecao titulo="Boletos em aberto" apoio={boletos.length || undefined} corpo="lista" data-boletos-portal>
          {boletos.length === 0 ? (
            <PortalVazio compacto icone={Wallet} titulo="Nenhum boleto em aberto" />
          ) : (
            <div className="divide-y divide-surface-linha">
              {boletos.map((b) => {
                const vencido = diaCivilPassou(b.dataVencimento); // vencido só depois do dia (Brasília)
                return (
                  <div key={b.id} className="px-5 py-3.5 flex items-start justify-between gap-3" data-boleto-portal={b.id}>
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-ink break-words sm:truncate" data-resumo-boleto-portal>{resumo(b)}</p>
                      <p className="text-xs text-ink-muted flex items-center gap-2 flex-wrap">
                        <span>Vencimento <span className="tabular-nums">{formatarData(b.dataVencimento)}</span></span>
                        {vencido && <StatusPill tom="atrasado" tamanho="sm">Vencido</StatusPill>}
                      </p>
                      {/* O boleto da própria conta (o mesmo do e-mail "Boleto emitido"); o da medição só quando faltar */}
                      <BoletoAcoes boletoUrl={b.boleto.url} codigoBarras={b.boleto.codigo} pix={b.boleto.pix} pagarUrl={b.boletoStatus === "EMITIDO" ? paginaDoBoleto(b) : null}
                        semBoleto={{ pix: empresa?.pixChave ?? null, telefone: empresa?.telefone ?? null, email: empresa?.email ?? null }} />
                    </div>
                    {verValores && b.pagar && <div className="shrink-0"><ValoresDaFatura pagar={b.pagar} /></div>}
                    {verValores && !b.pagar && <p className={cn("text-sm font-semibold tabular-nums shrink-0", vencido ? "text-atrasado-texto" : "text-ink")}>{formatarMoeda(Number(b.valor))}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </PortalSecao>
      )}

      {/* Notas fiscais: a seção aparece quando a empresa emite NFS-e pelo sistema ou já emitiu alguma */}
      {(comNfse || notas.length > 0) && <NotasFiscaisPortal notas={linhasDeNotas(notas, formatarData)} verValores={verValores} />}

      {/* Histórico de pagamentos */}
      <PortalSecao titulo="Pagamentos" apoio={pagos.length >= 20 ? "últimos 20" : undefined} corpo="lista" data-pagamentos-portal>
        {pagos.length === 0 ? (
          <PortalVazio compacto icone={Receipt} titulo="Nenhum pagamento registrado" />
        ) : (
          <div>
            {pagos.map((p) => (
              <PortalLinha key={p.id} principal={resumo(p)} apoio={`Pago em ${formatarData(p.dataRecebimento)}`}
                direita={<>{verValores && <span className="font-semibold text-ink tabular-nums">{formatarMoeda(valoresDoRecibo(p).total)}</span>}<StatusPill tom="ok" tamanho="sm">Pago</StatusPill></>} />
            ))}
          </div>
        )}
      </PortalSecao>
    </div>
  );
}
