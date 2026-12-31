/**
 * "Boletos em aberto" do Início do portal: uma linha por cobrança, da que vence antes para a que vence depois, com o
 * caminho para pagar. Só lê: a emissão, a baixa e a página do boleto ficam como estão. O nome da cobrança, o vencida e
 * o saldo são os da tela Faturas (as mesmas funções).
 */
import { prisma } from "@/lib/prisma";
import { STATUS_CONTA_PORTAL } from "@/lib/portal-server";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { cobradaPorBoleto, passouDoPrazo } from "@/lib/financeiro/dia-util-cobranca";
import { paginaDoBoleto } from "@/lib/financeiro/boleto-link";
import { resumoDoLancamento, saldoDaConta } from "@/lib/financeiro/parcelas";
import { SELECT_SERIE_RECEBER, serieDaConta } from "@/lib/financeiro/serie";
import { descricaoDaRenegociacao } from "@/lib/portal/faturas";
import { semNomeDoCliente } from "@/lib/portal/descricao";
import { formatarMoeda } from "@/lib/utils";
import type { ItemAguardando } from "@/lib/portal/inicio";

/** As primeiras `limite` cobranças em aberto do cliente e quantas são ao todo. Quem chama confere Ver financeiro e Ver boletos */
export async function boletosDoInicio(f: { empresaId: string; clienteId: string; verValores: boolean; limite: number }): Promise<{ total: number; itens: ItemAguardando[] }> {
  const where = { empresaId: f.empresaId, clienteId: f.clienteId, status: { in: [...STATUS_CONTA_PORTAL] } };
  const [total, contas, cliente, feriados] = await Promise.all([
    prisma.contaReceber.count({ where }),
    prisma.contaReceber.findMany({
      where, orderBy: [{ dataVencimento: "asc" }, { id: "asc" }], take: f.limite,
      select: {
        id: true, lancamentoId: true, descricao: true, dataVencimento: true, status: true, valor: true, valorRecebido: true,
        formaPagamento: true, boletoId: true, boletoStatus: true, ...SELECT_SERIE_RECEBER,
      },
    }),
    prisma.cliente.findFirst({ where: { id: f.clienteId, empresaId: f.empresaId }, select: { nome: true, nomeFantasia: true } }),
    feriadosDaEmpresa(prisma, f.empresaId),
  ]);
  const raiz = (c: { id: string; lancamentoId: string | null }) => c.lancamentoId ?? c.id;
  // A cobrança que veio de renegociação diz quantas faturas reúne, no lugar dos números internos
  const origens = contas.length ? await prisma.contaReceber.findMany({
    where: { empresaId: f.empresaId, clienteId: f.clienteId, status: "RENEGOCIADO", renegociadaEmId: { in: contas.map(raiz) } },
    select: { renegociadaEmId: true, numero: true },
  }) : [];

  const hoje = chaveHojeBR();
  const itens = contas.map((c): ItemAguardando => {
    const vencimento = c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null;
    const pagina = c.boletoStatus === "EMITIDO" ? paginaDoBoleto(c) : null;
    const descricao = descricaoDaRenegociacao(semNomeDoCliente(c.descricao, [cliente?.nome, cliente?.nomeFantasia]), origens.filter((o) => o.renegociadaEmId === raiz(c)));
    return {
      chave: `conta:${c.id}`, tipo: "boleto", principal: resumoDoLancamento({ descricao, ...serieDaConta(c) }),
      apoio: vencimento ? [`Vencimento ${vencimento.split("-").reverse().join("/")}`] : [],
      valor: f.verValores ? formatarMoeda(Number(saldoDaConta(c))) : null,
      estado: vencimento && passouDoPrazo(vencimento, hoje, cobradaPorBoleto(c), feriados) ? { tom: "atrasada", rotulo: "Vencido" } : null,
      // Com boleto no banco, o clique abre a página dele (Pix, linha digitável e PDF); sem boleto, a Faturas diz como pagar
      href: pagina ?? "/portal/financeiro", externo: !!pagina, acao: pagina ? "Pagar" : "Ver",
    };
  });
  return { total, itens };
}
