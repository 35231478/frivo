/**
 * O PAGAMENTO na página do orçamento aprovado (decisão de 01/01): a primeira cobrança em aberto daquele orçamento (a
 * entrada, o valor à vista ou a próxima parcela), com o boleto já emitido ou, sem boleto, o Pix da empresa. Só lê: nada é
 * emitido, enviado nem baixado aqui. Quem chama confere antes o link (validade, cancelado) e quem está vendo.
 *
 * Só entra a cobrança do próprio orçamento: a conta ligada a ele ou a fatura que cobra só ele (direto ou pela OS gerada
 * dele). A fatura que junta outro orçamento ou outra OS do cliente fica de fora, e também a cancelada, a renegociada, a
 * excluída e a perda. A cobrança que nasce na aprovação fica "Previsto" até a nota: com a fatura já feita, ela aparece (é
 * a entrada que se paga antes do serviço). A previsão sem fatura é interna e não aparece.
 */
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { tokenDoBoleto } from "@/lib/financeiro/boleto-link";
import { boletoDoLink, type BoletoPublico } from "@/lib/financeiro/boleto-publico-server";
import { rotuloNoConjunto, saldoDaConta } from "@/lib/financeiro/parcelas";
import { chaveParaOQr, pixDaEmpresa } from "@/lib/financeiro/pix-estatico";
import { diaCivilPassou } from "@/lib/fuso";
import { temModulo } from "@/lib/modulos/servidor";
import { vendaAVista } from "@/lib/orcamentos/condicao-pagamento";
import { entradaDoPlano } from "@/lib/orcamentos/entrada";
import { lerPlano } from "@/lib/orcamentos/venda";
import { STATUS_CONTA_PORTAL } from "@/lib/portal-server";
import { modulosDoPortal, permissoesComModulos } from "@/lib/portal/modulos-server";

export interface CobrancaPaga { rotulo: string; valor: number; /** null: o banco já recebeu e a baixa ainda não saiu */ em: Date | null }
export interface CobrancaFutura { rotulo: string; valor: number; vencimento: Date | null }
export interface CobrancaAtual extends CobrancaFutura { numero: string; vencida: boolean; meio: "BOLETO" | "PIX"; contaId: string; boletoId: string | null }
export interface CobrancasDoOrcamento { pagas: CobrancaPaga[]; atual: CobrancaAtual | null; proximas: CobrancaFutura[] }

const SELECT_CONTA = {
  id: true, numero: true, valor: true, valorRecebido: true, status: true, dataVencimento: true, dataRecebimento: true, criadoEm: true,
  boletoId: true, boletoStatus: true, parcelaNumero: true, parcelaTotal: true, orcamentoId: true, medicaoId: true, medicao: { select: { faturaParcial: true } },
  lancamento: { select: { orcamentoId: true, medicaoId: true } },
} as const;

/** As faturas avulsas que cobram só um destes orçamentos: id da fatura → id do orçamento */
async function faturasDeUmOrcamentoSo(empresaId: string, ids: string[]): Promise<Map<string, string>> {
  const faturas = await prisma.medicao.findMany({
    where: {
      empresaId, avulsa: true, status: { notIn: ["CANCELADA", "RASCUNHO", "AGUARDANDO_APROVACAO"] },
      itens: { some: { OR: [{ orcamentoId: { in: ids } }, { ordemServico: { is: { empresaId, orcamentoOrigemId: { in: ids } } } }] } },
    },
    select: { id: true, itens: { select: { orcamentoId: true, ordemServicoId: true, ordemServico: { select: { orcamentoOrigemId: true } } } } },
  });
  return new Map(faturas.flatMap((f) => {
    // A linha sem ligação (o deslocamento, por exemplo) é da própria fatura; a de outra OS ou de outro orçamento, não
    const donos = new Set(f.itens.flatMap((i) => (i.orcamentoId || i.ordemServicoId ? [i.orcamentoId ?? i.ordemServico?.orcamentoOrigemId ?? "outra OS"] : [])));
    const [dono] = donos;
    return donos.size === 1 && ids.includes(dono) ? [[f.id, dono] as const] : [];
  }));
}

/**
 * As cobranças dos orçamentos aprovados da empresa (os de outra empresa, ou que não estão aprovados, não voltam). Sem a
 * opção ligada, sem o Financeiro ou sem nada a mostrar, o orçamento fica fora do mapa e o quadro não aparece.
 */
export async function cobrancasDosOrcamentos(empresaId: string, orcamentoIds: readonly string[]): Promise<Map<string, CobrancasDoOrcamento>> {
  const saida = new Map<string, CobrancasDoOrcamento>();
  if (!orcamentoIds.length) return saida;
  const [cfg, comFinanceiro] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId }, select: { orcamentoPagamentoNoLink: true } }),
    temModulo(empresaId, "financeiro"),
  ]);
  if (!(cfg?.orcamentoPagamentoNoLink ?? true) || !comFinanceiro) return saida;
  const orcamentos = await prisma.orcamento.findMany({
    where: { empresaId, id: { in: [...orcamentoIds] }, status: { in: ["APROVADO", "CONVERTIDA"] } }, 
    select: { id: true, clienteId: true, parcelasPlano: true, parcelas: true, formaPagamento: true },
  });
  const ids = orcamentos.map((o) => o.id);
  if (!ids.length) return saida;
  const [faturas, empresa] = await Promise.all([
    faturasDeUmOrcamentoSo(empresaId, ids), prisma.empresa.findUnique({ where: { id: empresaId }, select: { pixChave: true } }),
  ]);
  const daFatura = { medicaoId: { in: [...faturas.keys()] } }, origem = { OR: [{ orcamentoId: { in: ids }, medicaoId: null }, daFatura] };
  const vale = { status: { in: [...STATUS_CONTA_PORTAL, "RECEBIDO" as const] } }, prevista = { status: "PREVISTO" as const };
  const contas = await prisma.contaReceber.findMany({
    where: { empresaId, excluidaEm: null, OR: [
      { ...vale, ...origem }, { ...vale, lancamento: { is: { empresaId, ...origem } } },
      { ...prevista, ...daFatura }, { ...prevista, lancamento: { is: { empresaId, ...daFatura } } },
    ] },
    select: { ...SELECT_CONTA, clienteId: true }, orderBy: [{ dataVencimento: "asc" }, { parcelaNumero: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
  });
  const comPix = !!chaveParaOQr(empresa?.pixChave);

  for (const o of orcamentos) {
    const dele = contas.filter((c) => {
      const raiz = c.lancamento ?? c;
      return (raiz.medicaoId ? faturas.get(raiz.medicaoId) : raiz.orcamentoId) === o.id && (!c.clienteId || c.clienteId === o.clienteId);
    });
    // A entrada é a primeira parcela do plano combinado, cobrado inteiro de uma vez
    const plano = lerPlano(o.parcelasPlano);
    const comEntrada = !!entradaDoPlano(plano);
    const rotulo = (c: (typeof dele)[number]) => {
      const serie = rotuloNoConjunto(c.parcelaNumero, c.parcelaTotal);
      if (comEntrada && c.parcelaNumero === 1 && c.parcelaTotal === plano!.length) return "Entrada";
      const aVista = dele.length === 1 && !c.medicao?.faturaParcial && vendaAVista(o.formaPagamento, o.parcelas);
      return serie ? `Parcela ${serie}` : aVista ? "Valor à vista" : `Cobrança ${c.numero}`;
    };
    const paga = (c: (typeof dele)[number]) => c.status === "RECEBIDO" || c.boletoStatus === "PAGO";
    const pagas = dele.filter(paga).map((c): CobrancaPaga => ({ rotulo: rotulo(c), valor: Number(c.valor), em: c.status === "RECEBIDO" ? c.dataRecebimento : null }));
    const abertas = dele.filter((c) => !paga(c) && saldoDaConta(c) > 0);
    const futura = (c: (typeof dele)[number]): CobrancaFutura => ({ rotulo: rotulo(c), valor: saldoDaConta(c), vencimento: c.dataVencimento });
    const primeira = abertas[0];
    const meio = !primeira ? null : primeira.boletoStatus === "EMITIDO" && primeira.boletoId ? "BOLETO" as const : comPix ? "PIX" as const : null;
    if (!pagas.length && !meio) continue;
    saida.set(o.id, {
      pagas, proximas: (meio ? abertas.slice(1) : abertas).map(futura),
      atual: meio ? { ...futura(primeira), numero: primeira.numero, vencida: diaCivilPassou(primeira.dataVencimento), meio, contaId: primeira.id, boletoId: primeira.boletoId } : null,
    });
  }
  return saida;
}

/** O que o quadro Pagamento mostra. Nenhum id da conta, documento ou contato do cliente */
export interface PagamentoDoOrcamento {
  pagas: CobrancaPaga[];
  proximas: CobrancaFutura[];
  atual: (CobrancaFutura & { numero: string; vencida: boolean } & ({ boleto: BoletoPublico; pix: null } | { boleto: null; pix: { codigo: string; qr: string | null; favorecido: string } })) | null;
}

export async function pagamentoDoOrcamento(o: { id: string; empresaId: string }): Promise<PagamentoDoOrcamento | null> {
  const c = (await cobrancasDosOrcamentos(o.empresaId, [o.id])).get(o.id);
  if (!c) return null;
  const { pagas, proximas, atual } = c;
  if (!atual) return { pagas, proximas, atual: null };
  const { rotulo, numero, valor, vencimento, vencida } = atual;
  if (atual.meio === "BOLETO") {
    // A mesma leitura da página do boleto: valor, vencimento, Pix, linha digitável e o PDF do banco
    const token = tokenDoBoleto(atual.contaId, atual.boletoId!), boleto = token ? await boletoDoLink(token) : null;
    if (boleto) return { pagas, proximas, atual: { rotulo, numero, valor: boleto.valor, vencimento: boleto.vencimento, vencida: boleto.vencido, boleto, pix: null } };
  } else {
    const e = await prisma.empresa.findUnique({ where: { id: o.empresaId }, select: { nome: true, nomeFantasia: true, bancoTitular: true, pixChave: true, cidade: true } });
    const favorecido = e ? e.bancoTitular?.trim() || nomeExibido(e) : "";
    const codigo = e && pixDaEmpresa({ chave: e.pixChave, valor, numero, favorecido, cidade: e.cidade });
    if (codigo) {
      const qr = await QRCode.toDataURL(codigo, { margin: 1, width: 280, errorCorrectionLevel: "M" }).catch(() => null);
      return { pagas, proximas, atual: { rotulo, numero, valor, vencimento, vencida, boleto: null, pix: { codigo, qr, favorecido } } };
    }
  }
  return pagas.length ? { pagas, proximas: [{ rotulo, valor, vencimento }, ...proximas], atual: null } : null;
}

type ContatoNoPortal = { permissoes?: Record<string, boolean> | null };
/** No portal, o boleto e o Pix são de quem vê o financeiro e os boletos (as permissões que a Faturas já pede) */
export async function contatoVePagamento(empresaId: string, contato: ContatoNoPortal): Promise<boolean> {
  const p = permissoesComModulos(contato.permissoes, await modulosDoPortal(empresaId));
  return !!(p.verFinanceiro && p.verBoletos);
}

/** O quadro para quem abre o link: o contato logado no portal do cliente segue as permissões dele */
export async function pagamentoParaQuemAbre(o: { id: string; empresaId: string }, contato: ContatoNoPortal | null): Promise<PagamentoDoOrcamento | null> {
  return !contato || await contatoVePagamento(o.empresaId, contato) ? pagamentoDoOrcamento(o) : null;
}
