import type { Metadata } from "next";
import { recebidaEmParte, recebidoDaConta, resumoDoLancamento, saldoDaConta } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta, type ContaDaSerie } from "@/lib/financeiro/serie";
import { boletoParaOCliente } from "@/lib/financeiro/boleto-situacao";
import { MSG_BOLETO_VENCIDO } from "@/lib/financeiro/boleto-vencido";
import { atrasoDosBoletos } from "@/lib/financeiro/boleto-vencido-server";
import { paginaDoBoleto } from "@/lib/financeiro/boleto-link";
import { prisma } from "@/lib/prisma";
import { requirePortalSession, exigePermissao, STATUS_CONTA_PORTAL } from "@/lib/portal-server";
import { SemAcesso } from "@/components/portal/sem-acesso";
import { BoletoAcoes } from "@/components/portal/boleto-acoes";
import { cn, formatarData, formatarMoeda } from "@/lib/utils";
import { PortalLinha, PortalSecao, PortalTitulo } from "@/components/portal/portal-ui";
import { StatusPill } from "@/components/ui/status-pill";
import { chaveDiaCivil, chaveHojeBR, diaCivilPassou } from "@/lib/fuso";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { cobradaPorBoleto, textoSemJuros } from "@/lib/financeiro/dia-util-cobranca";
import { PortalDesligado } from "@/components/portal/portal-desligado";
import { temModulo } from "@/lib/modulos/servidor";
import { valoresDoRecibo } from "@/lib/financeiro/recibo";
import { semNomeDoCliente } from "@/lib/portal/descricao";
import { descricaoDaRenegociacao, faturasReunidas, type FaturaRenegociada } from "@/lib/portal/faturas";
import { FaturaParaAprovar } from "@/components/portal/fatura-para-aprovar";
import { ValoresDaFatura } from "@/components/portal/valores-da-fatura";
import { aPagarDaFatura } from "@/lib/financeiro/retencoes";
import { resumoDaFatura } from "@/lib/portal/fatura-portal";
import { notasDoCliente } from "@/lib/portal/notas-portal-server";
import { linhasDeNotas } from "@/lib/portal/notas-portal";
import { NotasFiscaisPortal } from "@/components/portal/notas-fiscais-portal";
import { PrimeiraVez } from "@/components/ui/sem-dado";

export const metadata: Metadata = { title: "Portal · Faturas" };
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

  const [medicoes, boletosBrutos, pagos, parciais, empresa, cliente, notas, comNfse] = await Promise.all([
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
        id: true, numero: true, lancamentoId: true, descricao: true, valor: true, valorRecebido: true, dataVencimento: true, status: true, formaPagamento: true,
        boletoId: true, boletoStatus: true, boletoPdfUrl: true, boletoUrl: true, boletoLinhaDigitavel: true, boletoCodigoBarras: true, boletoPixCopiaECola: true,
        medicao: { select: { boletoUrl: true, boletoCodigoBarras: true, valorLiquido: true, valorRetencoes: true } },
        ...SELECT_SERIE_RECEBER,
        boletoVencimento: true,
      },
      orderBy: { dataVencimento: "asc" },
    }) : Promise.resolve([]),
    prisma.contaReceber.findMany({
      where: { empresaId: user.empresaId, clienteId: user.clienteId, status: "RECEBIDO" },
      select: { id: true, numero: true, lancamentoId: true, descricao: true, valor: true, dataRecebimento: true,
        recebimentos: { where: { estornadoEm: null }, select: { valor: true, jurosMulta: true, desconto: true, data: true, formaPagamento: true } }, ...SELECT_SERIE_RECEBER },
      orderBy: { dataRecebimento: "desc" }, take: 20,
    }),
    // O que já foi pago de uma fatura que segue em aberto também é pagamento do cliente
    prisma.contaReceberRecebimento.findMany({
      where: { empresaId: user.empresaId, estornadoEm: null, contaReceber: { empresaId: user.empresaId, clienteId: user.clienteId, status: { in: [...STATUS_CONTA_PORTAL] } } },
      select: { id: true, valor: true, jurosMulta: true, desconto: true, data: true, formaPagamento: true,
        contaReceber: { select: { id: true, numero: true, lancamentoId: true, descricao: true, valor: true, ...SELECT_SERIE_RECEBER } } },
      orderBy: { data: "desc" }, take: 20,
    }),
    // Sem boleto, o caminho para pagar: a chave PIX ou o contato da empresa
    prisma.empresa.findUnique({ where: { id: user.empresaId }, select: { pixChave: true, telefone: true, email: true } }),
    prisma.cliente.findFirst({ where: { id: user.clienteId, empresaId: user.empresaId }, select: { nome: true, nomeFantasia: true } }),
    // PC2-18: as notas fiscais emitidas para o cliente (produção, autorizadas), com PDF e XML
    notasDoCliente(user.empresaId, user.clienteId),
    temModulo(user.empresaId, "fiscal"),
  ]);
  const descricao = (d: string) => semNomeDoCliente(d, [cliente?.nome, cliente?.nomeFantasia]);
  // A cobrança que veio de renegociação cita as faturas que reúne (a parcela dela aponta para a conta de origem)
  const raiz = (c: { id: string; lancamentoId: string | null }) => c.lancamentoId ?? c.id;
  const raizes = [...new Set([...boletosBrutos, ...pagos, ...parciais.map((p) => p.contaReceber)].map(raiz))];
  const renegociadas = raizes.length ? await prisma.contaReceber.findMany({
    where: { empresaId: user.empresaId, clienteId: user.clienteId, status: "RENEGOCIADO", renegociadaEmId: { in: raizes } },
    select: { renegociadaEmId: true, numero: true, descricao: true, dataVencimento: true, ...SELECT_SERIE_RECEBER }, orderBy: { dataVencimento: "asc" },
  }) : [];
  const origensDe = (c: { id: string; lancamentoId: string | null }): FaturaRenegociada[] =>
    renegociadas.filter((o) => o.renegociadaEmId === raiz(c)).map((o) => ({ ...o, descricao: resumoDoLancamento({ descricao: descricao(o.descricao), ...serieDaConta(o) }) }));
  // Número da parcela (18/12): "2/3 - …" na frente, como na lista do escritório (parcelado, repetição ou contrato)
  const resumo = (c: { id: string; lancamentoId: string | null; descricao: string } & ContaDaSerie) =>
    resumoDoLancamento({ descricao: descricaoDaRenegociacao(descricao(c.descricao), origensDe(c)), ...serieDaConta(c) });

  // O cliente vê o que falta pagar (a parte já paga de uma conta não aparece de novo)
  // Boleto cancelado, vencido ou pago no banco não é oferecido (o cliente pagaria um código que não vale)
  // Com impostos retidos, a conta da fatura inteira e ainda sem pagamento abre os três valores (o a pagar é o do boleto)
  const boletos = boletosBrutos.map((b) => {
    const valor = saldoDaConta(b), pagar = b.medicao ? aPagarDaFatura(b.medicao) : null;
    return { ...b, valor, pago: recebidaEmParte(b) ? { ja: recebidoDaConta(b), total: Number(b.valor) } : null, origens: origensDe(b), boleto: boletoParaOCliente(b), pagar: pagar && pagar.aPagar === valor ? pagar : null };
  });

  // O boleto que vence em fim de semana ou feriado ainda não está vencido no dia útil seguinte: o banco recebe sem juros
  const feriados = await feriadosDaEmpresa(prisma, user.empresaId), hoje = chaveHojeBR();
  const noPrazo = (b: (typeof boletos)[number]) => (b.dataVencimento ? textoSemJuros(chaveDiaCivil(b.dataVencimento), hoje, cobradaPorBoleto(b), feriados) : null);
  const totalAberto = boletos.reduce((t, b) => t + Number(b.valor), 0);
  const vencidos = boletos.filter((b) => diaCivilPassou(b.dataVencimento) && !noPrazo(b)).length;

  const emAtraso = await atrasoDosBoletos(user.empresaId);
  // As pagas inteiras e a parte paga das que seguem em aberto, da mais recente para trás
  const pagamentos = [
    ...pagos.map((p) => ({ id: p.id, data: p.dataRecebimento, principal: resumo(p), valor: valoresDoRecibo(p).total, parte: false })),
    ...parciais.map((r) => ({ id: r.id, data: r.data as Date | null, principal: resumo(r.contaReceber), valor: valoresDoRecibo({ valor: r.valor, recebimentos: [r] }).total, parte: true })),
  ].sort((a, b) => (b.data?.getTime() ?? 0) - (a.data?.getTime() ?? 0)).slice(0, 20);

  return (
    <div className="space-y-6">
      <PortalTitulo
        titulo="Faturas"
        descricao={verBoletos && verValores && boletos.length
          ? <>Em aberto: <span className="font-semibold text-ink tabular-nums" data-total-aberto>{formatarMoeda(totalAberto)}</span>{vencidos > 0 && <> · <span className="text-atrasado-texto font-medium">{vencidos} {vencidos === 1 ? "vencida" : "vencidas"}</span></>}</>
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

      {/* Faturas em aberto: com boleto, Pix ou o contato da empresa para pagar */}
      {verBoletos && (
        <PortalSecao titulo="Faturas em aberto" apoio={boletos.length || undefined} corpo="lista" data-boletos-portal>
          {boletos.length === 0 ? (
            <PrimeiraVez compacto frase="Nenhuma fatura em aberto." texto="Cada cobrança aparece aqui, com o boleto ou o Pix para pagar." />
          ) : (
            <div className="divide-y divide-surface-linha">
              {boletos.map((b) => {
                const semJuros = noPrazo(b);
                const vencido = diaCivilPassou(b.dataVencimento) && !semJuros; // vencido só depois do dia (Brasília)
                return (
                  <div key={b.id} className="px-5 py-3.5 space-y-1" data-boleto-portal={b.id}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-medium text-ink break-words sm:truncate" data-resumo-boleto-portal>{resumo(b)}</p>
                        <p className="text-xs text-ink-muted flex items-center gap-2 flex-wrap">
                          <span>Vencimento <span className="tabular-nums">{formatarData(b.dataVencimento)}</span></span>
                          {vencido && <StatusPill tom="atrasado" tamanho="sm">Vencido</StatusPill>}
                          {semJuros && <span data-sem-juros>{semJuros}</span>}
                        </p>
                        {b.pago && (
                          <p className="text-xs text-ink-muted" data-pago-em-parte>
                            {verValores ? <>Pago <span className="tabular-nums text-ink">{formatarMoeda(b.pago.ja)}</span> de <span className="tabular-nums">{formatarMoeda(b.pago.total)}</span></> : "Pago em parte"}
                          </p>
                        )}
                        {b.origens.length > 0 && <p className="text-xs text-ink-muted" data-faturas-reunidas>{b.origens.length === 1 ? "Fatura de origem" : "Faturas de origem"}: {faturasReunidas(b.origens)}</p>}
                        {b.boletoStatus === "EMITIDO" && emAtraso(b.boletoVencimento ?? b.dataVencimento) && <p className="text-xs text-ink-muted" data-boleto-vencido>{MSG_BOLETO_VENCIDO}</p>}
                      </div>
                      {verValores && b.pagar && <div className="shrink-0"><ValoresDaFatura pagar={b.pagar} /></div>}
                      {verValores && !b.pagar && <p className={cn("text-sm font-semibold tabular-nums shrink-0", vencido ? "text-atrasado-texto" : "text-ink")}>{formatarMoeda(Number(b.valor))}</p>}
                    </div>
                    {/* As ações embaixo, na largura toda: ao lado do valor, no celular os botões quebravam em duas linhas */}
                    {/* O boleto da própria conta (o mesmo do e-mail "Boleto emitido"); o da medição só quando faltar */}
                    <BoletoAcoes boletoUrl={b.boleto.url} codigoBarras={b.boleto.codigo} pix={b.boleto.pix} pagarUrl={b.boletoStatus === "EMITIDO" ? paginaDoBoleto(b) : null}
                      boletoVencido={b.boletoStatus === "VENCIDO"}
                      semBoleto={{ pix: empresa?.pixChave ?? null, telefone: empresa?.telefone ?? null, email: empresa?.email ?? null }} />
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
      <PortalSecao titulo="Pagamentos" apoio={pagamentos.length >= 20 ? "últimos 20" : undefined} corpo="lista" data-pagamentos-portal>
        {pagamentos.length === 0 ? (
          <PrimeiraVez compacto frase="Nenhum pagamento registrado." texto="Cada pagamento recebido fica guardado aqui." />
        ) : (
          <div>
            {pagamentos.map((p) => (
              <PortalLinha key={p.id} principal={p.principal} apoio={`Pago em ${formatarData(p.data)}`} data-pagamento={p.parte ? "parte" : "inteiro"}
                direita={<>{verValores && <span className="font-semibold text-ink tabular-nums">{formatarMoeda(p.valor)}</span>}<StatusPill tom={p.parte ? "atencao" : "ok"} tamanho="sm">{p.parte ? "Pago em parte" : "Pago"}</StatusPill></>} />
            ))}
          </div>
        )}
      </PortalSecao>
    </div>
  );
}
