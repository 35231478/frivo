/**
 * "Faturar" (faturamento avulso) — regras puras. A fatura É uma medição (mesma engine: conta a
 * receber, NFS-e, retenções); só nasce liberada para a nota e aparece como "Fatura" (D1/D3 do #102).
 * O número interno MED-AAAA-NNNN não muda: na tela vira "Fatura AAAA-NNNN".
 */
import { textoPedidoNaNota } from "@/lib/pedido-cliente/regra";
import { calcularOrcamento, repartirNoMaior, round2, totalDoItem, totalDoUnitario, unitarioDoTotal, versaoCliente, type EntradaCalculo, type ItemCalculo } from "@/lib/orcamentos/calculo";
import { descricaoNaOs } from "@/lib/orcamentos/descricao-na-os";
import { medicaoJaAprovada } from "@/lib/faturamento/rotina-contratos";
import { MSG_OS_GARANTIA_NAO_COBRA } from "@/lib/garantia/regras";
import { PRAZO_PADRAO_DIAS } from "@/lib/financeiro/contrato-previsao";

/** "MED-21" → "21" (formato novo); "MED-2026-0012" → "2026-0012" (antigo) */
export const numeroFatura = (numero: string) => numero.replace(/^MED-/, "");

/** Como a medição aparece na gestão (Faturar o mês, PR3): sempre "Fatura 21" */
export function rotuloMedicao(m: { numero: string; avulsa?: boolean | null }) {
  return `Fatura ${numeroFatura(m.numero)}`;
}

/** O documento impresso: "Fatura 21" (avulsa) ou "Medição MED-21" (o boletim que o cliente aprova) */
export function rotuloDocumentoMedicao(m: { numero: string; avulsa?: boolean | null }) {
  return m.avulsa ? `Fatura ${numeroFatura(m.numero)}` : `Medição ${m.numero}`;
}

/**
 * Referência na discriminação da NFS-e: "Fatura nº 21" ou "Medição MED-21" — e, quando a fatura tem o pedido do
 * cliente (lib/pedido-cliente: o "PC" dela), "· Pedido do cliente nº 4500012345": o número entra sozinho na nota.
 */
export function referenciaNota(m: { numero: string; avulsa?: boolean | null; faturaParcial?: boolean | null; percentualFaturado?: unknown; pcNumero?: string | null }) {
  const pedido = textoPedidoNaNota((m.pcNumero ?? "").split(","));
  const comPedido = (ref: string) => (pedido ? `${ref} · ${pedido}` : ref);
  if (!m.avulsa) return comPedido(`Medição ${m.numero}`);
  // P5: a nota de uma parte diz que é parte ("Fatura nº 2026-0012 (parcial 40%)")
  const parte = m.faturaParcial && m.percentualFaturado != null ? ` (${rotuloParcial(Number(m.percentualFaturado))})` : "";
  return comPedido(`Fatura nº ${numeroFatura(m.numero)}${parte}`);
}

/** Por que o orçamento não pode ser faturado (null = pode) */
export function motivoNaoFaturarOrcamento(o: { status: string; tipo: string }): string | null {
  if (o.tipo === "PROPOSTA_CONTRATO") return "Proposta de contrato é faturada pelo contrato.";
  if (o.status !== "APROVADO") return "Só orçamento aprovado pode ser faturado.";
  return null;
}

/** Por que a OS não pode ser faturada pelo botão (null = pode) */
export function motivoNaoFaturarOs(os: { status: string; contratoId?: string | null; emGarantia?: boolean }): string | null {
  // Lote 8: a OS de garantia não gera cobrança (lib/garantia/regras), nem a de contrato: a mensalidade não muda e os
  // itens dela não entram na medição por serviço
  if (os.emGarantia) return MSG_OS_GARANTIA_NAO_COBRA;
  if (os.contratoId) return "OS de contrato: fature pela medição do contrato.";
  if (os.status !== "CONCLUIDA") return "Conclua a OS antes de faturar.";
  return null;
}

/**
 * D7 (F13): o pagamento da medição só entra DEPOIS da aprovação do cliente. É a aprovação que gera a conta a
 * receber (lib/faturamento/aprovar-medicao-server); paga antes, a medição ficava PAGO sem conta nem recebimento.
 * Rascunho e "aguardando aprovação" não recebem pagamento; a fatura avulsa já nasce aprovada. A mesma frase na
 * tela (botão indisponível) e na rota (recusa). null = pode registrar (a aprovação já passou).
 */
export const MSG_PAGAMENTO_ANTES_DA_APROVACAO = "O pagamento entra depois da aprovação do cliente. Registre a aprovação antes.";
/**
 * Ajustes do Faturar o mês (ponto 2): por que o "Emitir NFS-e" do quadro de notas da fatura fica travado (null = pode).
 * A mesma regra da emissão (STATUS_MEDICAO_EMITE em lib/nfse/nota): a nota sai depois da aprovação e do pedido.
 */
export function motivoNaoEmitirNota(m: { status: string }): string | null {
  if (m.status === "RASCUNHO" || m.status === "AGUARDANDO_APROVACAO") return "A nota sai depois da aprovação do cliente.";
  if (m.status === "AGUARDANDO_PC") return "A nota sai depois do pedido do cliente.";
  return null;
}

export function motivoNaoRegistrarPagamento(m: { status: string }): string | null {
  if (m.status === "CANCELADA") return "Fatura cancelada";
  return medicaoJaAprovada(m.status) ? null : MSG_PAGAMENTO_ANTES_DA_APROVACAO;
}

/**
 * Por que o rascunho não pode ir para aprovação (null = pode): sem itens ou sem valor, o cliente
 * receberia um documento de R$ 0,00. Vale para os três botões de envio.
 */
export function motivoNaoEnviar(m: { itens: number; valorLiquido: number }, doc = "medição"): string | null {
  if (m.itens === 0) return `Inclua ao menos um item na ${doc} antes de enviar.`;
  if (!(m.valorLiquido > 0)) return `A ${doc} está com valor zero. Confira os itens e o desconto antes de enviar.`;
  return null;
}

/**
 * Vencimento da fatura avulsa: o próximo dia de faturamento do cliente a partir de hoje (nunca nasce vencida). O dia 1
 * (o de fábrica no cadastro) não é prazo: 30 dias depois, como no contrato (PRAZO_PADRAO_DIAS), e não o 1º dia do mês
 * seguinte. `hoje` e o resultado são dias civis (meia-noite UTC).
 */
export function vencimentoAvulso(diaFaturamento: number | null | undefined, hoje: { ano: number; mes0: number; dia: number }): Date {
  if ((diaFaturamento ?? 1) <= 1) return new Date(Date.UTC(hoje.ano, hoje.mes0, hoje.dia + PRAZO_PADRAO_DIAS));
  const dia = Math.min(diaFaturamento!, 28);
  const proximoMes = dia < hoje.dia;
  const mes0 = proximoMes ? (hoje.mes0 + 1) % 12 : hoje.mes0;
  const ano = proximoMes && hoje.mes0 === 11 ? hoje.ano + 1 : hoje.ano;
  return new Date(Date.UTC(ano, mes0, dia));
}

export interface LinhaFatura {
  tipo: "SERVICO" | "PRODUTO";
  descricao: string;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
  servicoId?: string | null;
  produtoId?: string | null;
  orcamentoId?: string | null;
  ordemServicoId?: string | null;
}
export interface Fatura { linhas: LinhaFatura[]; valorTotal: number; descontoValor: number; valorLiquido: number }

type ItemOrc = { descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; ordem?: number | null };

type Preco = { valorTotal: number; valorUnitario: number };
const cent = (v: number) => Math.round(v * 100);
/** Até quantos centavos de sobra cabem no total de uma linha; mais que isso, a repartição antiga distorce menos */
const CENTAVOS_NA_LINHA = 5;

/**
 * Reparte `alvo` nas linhas com quantidade × unitário = total em cada uma, e a soma igual a `alvo` (2 × 693,28 = 1.386,56,
 * e não 1.386,55). O que o arredondamento dos unitários deixa vai em um centavo no unitário de algumas linhas ou na de
 * quantidade 1. Quando nenhuma combinação fecha (uma linha só, 3 un. por 100,00), a soma continua exata e a diferença
 * fica no total da maior linha.
 */
function fecharNasLinhas(alvo: number, brutos: number[], quantidades: unknown[]): Preco[] {
  const soma = brutos.reduce((s, b) => s + b, 0), q = quantidades.map((x) => Number(x) || 0);
  const linhas = brutos.map((b, i): Preco => {
    const valorUnitario = unitarioDoTotal((b * alvo) / soma, q[i]);
    return { valorUnitario, valorTotal: totalDoUnitario(q[i], valorUnitario) };
  });
  let sobra = cent(alvo) - linhas.reduce((s, l) => s + cent(l.valorTotal), 0);
  /** A linha com um centavo a mais ou a menos no unitário, e quantos centavos o total dela anda */
  const andar = (i: number, passo: 1 | -1) => {
    const valorUnitario = round2(linhas[i].valorUnitario + passo / 100), valorTotal = totalDoUnitario(q[i], valorUnitario);
    return linhas[i].valorTotal > 0 && valorUnitario > 0 ? { linha: { valorUnitario, valorTotal }, anda: cent(valorTotal) - cent(linhas[i].valorTotal) } : null;
  };
  for (const i of brutos.map((_, k) => k).sort((x, y) => q[y] - q[x] || x - y)) {
    if (!sobra) return linhas;
    const m = andar(i, sobra > 0 ? 1 : -1);
    if (!m?.anda || Math.abs(m.anda) > Math.abs(sobra)) continue;
    linhas[i] = m.linha; sobra -= m.anda;
  }
  // Duas linhas de quantidades diferentes: uma sobe, a outra desce, e a diferença entre elas é a sobra (3 un. e 2 un. dão 1)
  for (let i = 0; sobra && i < linhas.length; i++) {
    const sobe = andar(i, 1);
    for (let j = 0; sobe && sobra && j < linhas.length; j++) {
      const desce = j === i ? null : andar(j, -1);
      if (desce && sobe.anda + desce.anda === sobra) { linhas[i] = sobe.linha; linhas[j] = desce.linha; sobra = 0; }
    }
  }
  if (!sobra) return linhas;
  const maior = linhas.reduce((m, l, i) => (l.valorTotal > linhas[m].valorTotal ? i : m), 0);
  if (Math.abs(sobra) > CENTAVOS_NA_LINHA || cent(linhas[maior].valorTotal) + sobra <= 0) return repartirNoMaior(alvo, brutos).map((valorTotal, i) => ({ valorTotal, valorUnitario: unitarioDoTotal(valorTotal, q[i]) }));
  linhas[maior] = { ...linhas[maior], valorTotal: round2(linhas[maior].valorTotal + sobra / 100) };
  return linhas;
}

/**
 * Os itens de um grupo (serviços ou produtos) pelo preço aprovado: o total aprovado do grupo, com o desconto e o ISS
 * dentro, repartido na proporção dos itens (fecharNasLinhas). O grupo sem desconto nem ISS não muda.
 */
function peloPrecoAprovado(brutos: number[], quantidades: unknown[], grupo: { bruto: number; aprovado: number }): Preco[] | null {
  if (grupo.bruto <= 0 || grupo.aprovado === grupo.bruto || !brutos.length) return null;
  const soma = round2(brutos.reduce((s, b) => s + b, 0));
  if (soma <= 0) return brutos.map(() => ({ valorTotal: 0, valorUnitario: 0 }));
  const alvo = soma === grupo.bruto ? grupo.aprovado : round2((soma * grupo.aprovado) / grupo.bruto);
  return fecharNasLinhas(alvo, brutos, quantidades);
}

/**
 * Fatura do orçamento aprovado: cada item pelo preço que o cliente aprovou, com o desconto do grupo e o ISS dentro dele
 * (decisão do Edione, 23/12), a mesma regra da OS gerada do orçamento (precosAprovadosNaOs). A soma dos itens é o total
 * geral, e a dos serviços é a base da NFS-e. Antes, o desconto ia solto na fatura e a nota o repartia também entre
 * produtos e despesas, com a base do ISS diferente da do orçamento.
 */
export function faturaDoOrcamento(o: EntradaCalculo & {
  id: string;
  servicos: (ItemOrc & { servicoId?: string | null })[];
  produtos: (ItemOrc & { produtoId?: string | null })[];
  /** Parte 18c: as despesas viram linhas "Despesa — ..." (como o "Serviço adicional — ..." da OS), sem desconto */
  despesas?: (ItemOrc & { frete?: boolean })[] | null;
}): Fatura {
  const ordenar = <T extends ItemOrc>(l: T[]) => l.map((it, i) => ({ it, i })).sort((a, b) => (a.it.ordem ?? 0) - (b.it.ordem ?? 0) || a.i - b.i).map((x) => x.it);
  const servicos = ordenar(o.servicos);
  const produtos = ordenar(o.produtos);
  const despesas = ordenar(o.despesas ?? []);
  // Sem imposto a embutir: o grupo que fica como está (o desconto que devolve exatamente o ISS inclusive) sai pelo preço de lista
  const v = versaoCliente({ ...o, servicos, produtos, despesas, issAliquota: 0 });
  const t = calcularOrcamento({ ...o, servicos, produtos, despesas });
  const precosServ = peloPrecoAprovado(servicos.map(totalDoItem), servicos.map((s) => s.quantidade), { bruto: t.subtotalServicos, aprovado: t.totalServicos }) ?? v.servicos;
  const precosProd = peloPrecoAprovado(produtos.map(totalDoItem), produtos.map((p) => p.quantidade), { bruto: t.subtotalProdutos, aprovado: t.totalProdutos }) ?? v.produtos;
  const linhas: LinhaFatura[] = [
    ...servicos.map((s, i) => ({
      tipo: "SERVICO" as const, descricao: s.descricao.trim().slice(0, 500), quantidade: Number(s.quantidade),
      valorUnitario: precosServ[i].valorUnitario, valorTotal: precosServ[i].valorTotal, servicoId: s.servicoId ?? null, orcamentoId: o.id,
    })),
    ...produtos.map((p, i) => ({
      tipo: "PRODUTO" as const, descricao: p.descricao.trim().slice(0, 500), quantidade: Number(p.quantidade),
      valorUnitario: precosProd[i].valorUnitario, valorTotal: precosProd[i].valorTotal, produtoId: p.produtoId ?? null, orcamentoId: o.id,
    })),
    ...despesas.map((d, i) => ({
      // O frete acompanha os produtos: fica fora da base da NFS-e e vai na NF-e
      tipo: d.frete ? "PRODUTO" as const : "SERVICO" as const, descricao: d.frete ? d.descricao.trim() : `Despesa — ${d.descricao.trim()}`.slice(0, 500), quantidade: Number(d.quantidade),
      valorUnitario: v.despesas[i].valorUnitario, valorTotal: v.despesas[i].valorTotal, orcamentoId: o.id,
    })),
  ];
  return { linhas, valorTotal: t.totalGeral, descontoValor: 0, valorLiquido: t.totalGeral };
}

/** O orçamento de origem da OS, como o faturamento da OS lê: os itens (o id do serviço liga ao item da OS) e as condições */
export interface OrcamentoDaOs extends EntradaCalculo {
  servicos: (ItemCalculo & { id: string; descricao: string; valorTotal: unknown })[];
  produtos: (ItemCalculo & { descricao: string; observacao?: string | null; valorTotal: unknown; produtoId?: string | null })[];
}

/**
 * Orçamento de ponta a ponta (22/12): o "Gerar OS" copia os itens pelo preço de lista; o desconto de cada grupo e o
 * ISS ficam no orçamento. Na hora de cobrar a OS, cada item que veio do orçamento sai pelo preço que o cliente
 * aprovou: o serviço pelo total dos serviços (desconto e ISS embutidos, como no documento do cliente), o produto
 * pelo total dos produtos. O grupo executado inteiro fecha no centavo com o orçamento; a parte executada vai na
 * proporção. Item lançado só na OS segue pelo preço da OS. Devolve, por item, o preço novo (null = não muda).
 */
export function precosAprovadosNaOs(
  itens: { valorTotal: unknown; quantidade: unknown; descricao: string; orcamentoServicoId?: string | null; tipo?: string | null; produtoId?: string | null }[],
  orc: OrcamentoDaOs | null,
): ({ valorTotal: number; valorUnitario: number } | null)[] {
  const saida: ({ valorTotal: number; valorUnitario: number } | null)[] = itens.map(() => null);
  if (!orc || !itens.length) return saida;
  const t = calcularOrcamento(orc);
  const idsServicos = new Set(orc.servicos.map((s) => s.id));
  const chaveProduto = (p: { produtoId?: string | null; descricao: string }) => (p.produtoId ? `p:${p.produtoId}` : `d:${p.descricao.trim().toLowerCase()}`);
  // O produto digitado casa pelo texto: com a observação junto (a OS de hoje) ou só o nome (a de antes)
  const produtosDoOrcamento = new Set(orc.produtos.flatMap((p) => [chaveProduto(p), chaveProduto({ ...p, descricao: descricaoNaOs(p) })]));
  const grupos = [
    { doGrupo: (i: (typeof itens)[number]) => !!i.orcamentoServicoId && idsServicos.has(i.orcamentoServicoId), bruto: t.subtotalServicos, aprovado: t.totalServicos },
    { doGrupo: (i: (typeof itens)[number]) => i.tipo === "PRODUTO" && !i.orcamentoServicoId && produtosDoOrcamento.has(chaveProduto(i)), bruto: t.subtotalProdutos, aprovado: t.totalProdutos },
  ];
  for (const g of grupos) {
    const posicoes = itens.map((it, k) => (g.doGrupo(it) ? k : -1)).filter((k) => k >= 0);
    const precos = peloPrecoAprovado(posicoes.map((k) => round2(Number(itens[k].valorTotal) || 0)), posicoes.map((k) => itens[k].quantidade), g);
    posicoes.forEach((k, n) => { saida[k] = precos?.[n] ?? null; });
  }
  return saida;
}

/**
 * Fatura da OS concluída: itens EXECUTADOS (com o serviço do orçamento de origem, quando a OS foi
 * gerada dele) + adicionais marcados "Cobrar" com preço. Sem desconto: o item que veio do orçamento já chega pelo
 * preço aprovado (precosAprovadosNaOs, aplicado em lib/faturamento-os › itensFaturaveisDaOs).
 */
export function faturaDaOs(osId: string,
  itens: { descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; servicoId?: string | null; tipo?: string | null; produtoId?: string | null }[],
  adicionais: { descricao: string; valor: unknown }[],
): Fatura {
  const linhas: LinhaFatura[] = [
    // E3.3b: item PRODUTO da OS (peça à parte) vira linha de produto; item antigo (sem tipo) é serviço, como sempre
    ...itens.map((it) => (it.tipo === "PRODUTO" ? {
      tipo: "PRODUTO" as const, descricao: it.descricao.trim().slice(0, 500), quantidade: Number(it.quantidade),
      valorUnitario: Number(it.valorUnitario), valorTotal: Number(it.valorTotal), produtoId: it.produtoId ?? null, ordemServicoId: osId,
    } : {
      tipo: "SERVICO" as const, descricao: it.descricao.trim().slice(0, 500), quantidade: Number(it.quantidade),
      valorUnitario: Number(it.valorUnitario), valorTotal: Number(it.valorTotal), servicoId: it.servicoId ?? null, ordemServicoId: osId,
    })),
    ...adicionais.map((a) => ({
      tipo: "SERVICO" as const, descricao: `Serviço adicional — ${a.descricao.trim()}`.slice(0, 500), quantidade: 1,
      valorUnitario: Number(a.valor), valorTotal: Number(a.valor), ordemServicoId: osId,
    })),
  ];
  const valorTotal = round2(linhas.reduce((s, l) => s + l.valorTotal, 0));
  return { linhas, valorTotal, descontoValor: 0, valorLiquido: valorTotal };
}

/**
 * E5 — medição COMPLETA (relatório + medição, aprovada pelo cliente): o serviço do período sai numa linha só, como
 * sempre; as PEÇAS (itens PRODUTO executados da OS) saem como linhas de produto, cobradas à parte — a mesma regra do
 * "Faturar" e do "Gerar medição". O material incluso já está embutido no serviço (ajuste pela diferença) e nunca vira
 * linha. Sem peça, a medição é idêntica à de antes (uma linha com o valor do relatório).
 */
export function linhasMedicaoCompleta(
  numeroOs: string, valorFinanceiro: unknown, osId: string,
  produtos: { descricao: string; quantidade: unknown; valorUnitario: unknown; valorTotal: unknown; produtoId?: string | null }[],
): LinhaFatura[] {
  const pecas: LinhaFatura[] = produtos.map((p) => ({
    tipo: "PRODUTO" as const, descricao: p.descricao.trim().slice(0, 500), quantidade: Number(p.quantidade),
    valorUnitario: Number(p.valorUnitario), valorTotal: round2(Number(p.valorTotal)), produtoId: p.produtoId ?? null, ordemServicoId: osId,
  }));
  const totalPecas = round2(pecas.reduce((s, l) => s + l.valorTotal, 0));
  const servico = round2(Math.max(0, Number(valorFinanceiro) - totalPecas));
  const linhas: LinhaFatura[] = servico > 0 || !pecas.length
    ? [{ tipo: "SERVICO", descricao: `Serviço do período — ${numeroOs}`, quantidade: 1, valorUnitario: servico, valorTotal: servico, ordemServicoId: osId }]
    : [];
  return [...linhas, ...pecas];
}

/**
 * Status na tela: a fatura avulsa nasce liberada para a nota (sem PC), então "PC recebido" vira "A emitir"; a do
 * cliente que não exige aprovação (faturaSemAprovacao) fica "Liberada": não houve pedido nem aprovação.
 * Decisão do Edione (17/12): a aprovada pelo cliente (pelo link ou assinada), com ou sem pedido de compra, fica
 * "Aprovada" quando segue para a nota; "Pedido recebido" sobra só para a fatura sem data de aprovação.
 */
export function rotuloStatusMedicao(
  m: { status: string; avulsa?: boolean | null; semAprovacao?: boolean; dataAprovacao?: Date | string | null },
  labels: Record<string, string>,
) {
  if (m.status !== "PC_RECEBIDO") return labels[m.status] ?? m.status;
  if (m.avulsa) return "A emitir";
  if (m.semAprovacao) return "Liberada";
  if (m.dataAprovacao) return "Aprovada";
  return labels[m.status] ?? m.status;
}

/* ───────────────────────── P5 — faturamento parcial (regras puras) ───────────────────────── */

/** Uma fatura (medição avulsa viva) ligada à origem, como a tela mostra */
export interface FaturaDaOrigem {
  id: string; numero: string; status: string; valor: number;
  parcial: boolean; percentual: number | null; criadoEm: string; nfNumero: string | null;
}
/** Quanto da origem já foi faturado e quanto resta */
export interface FaturamentoOrigem {
  total: number; faturado: number; saldo: number; faturas: FaturaDaOrigem[];
  /** Só na OS: o valor dos itens pelo preço aprovado no orçamento de origem (todos e os executados) */
  itensAprovados?: { orcado: number; executado: number } | null;
}

export type StatusFaturamento = "A_FATURAR" | "PARCIAL" | "FATURADO";
export const ROTULO_STATUS_FATURAMENTO: Record<StatusFaturamento, string> = { A_FATURAR: "A faturar", PARCIAL: "Parcialmente faturado", FATURADO: "Faturado" };

/** Saldo a faturar da origem (nunca negativo), ao centavo */
export const saldoAFaturar = (total: number, faturado: number) => round2(Math.max(0, Number(total) - Number(faturado)));

/** A faturar (nada faturado) → parcialmente faturado → faturado (saldo zerado) */
export function statusFaturamento(f: { total: number; faturado: number }): StatusFaturamento {
  if (Number(f.faturado) <= 0) return "A_FATURAR";
  return saldoAFaturar(f.total, f.faturado) <= 0 ? "FATURADO" : "PARCIAL";
}

/** O valor inteiro da origem já está em fatura (ex.: a aprovação do orçamento já gerou a fatura e a conta a receber) */
export const tudoFaturado = (f: { total: number; faturado: number } | null | undefined): boolean => !!f && statusFaturamento(f) === "FATURADO";

/** O pedido do modal: por valor OU por percentual do total da origem. `confirmarRepetida`: outra parte igual à que já saiu, de propósito */
export interface PedidoParcial { valor?: number | null; percentual?: number | null; confirmarRepetida?: boolean }

/**
 * Valida a parte pedida contra o saldo. Percentual é sobre o TOTAL da origem (40% do orçamento), não sobre o saldo.
 * Diferença de até 1 centavo para cima é arredondada ao saldo (o último "resto" por percentual fecha a conta).
 */
export function validarParcial(f: { total: number; saldo: number }, pedido: PedidoParcial): { ok: true; valor: number; percentual: number } | { ok: false; erro: string } {
  const total = round2(Number(f.total)), saldo = round2(Number(f.saldo));
  if (saldo <= 0) return { ok: false, erro: "Nada a faturar: a origem já está faturada." };
  let valor: number;
  if (pedido.percentual != null && Number.isFinite(Number(pedido.percentual))) {
    const pct = Number(pedido.percentual);
    if (pct <= 0 || pct > 100) return { ok: false, erro: "Informe um percentual entre 0 e 100." };
    valor = round2(total * pct / 100);
  } else if (pedido.valor != null && Number.isFinite(Number(pedido.valor))) {
    valor = round2(Number(pedido.valor));
  } else {
    return { ok: false, erro: "Informe o valor ou o percentual da parte a faturar." };
  }
  if (valor <= 0) return { ok: false, erro: "A parte a faturar precisa ser maior que zero." };
  if (valor > saldo + 0.01) return { ok: false, erro: `A parte (R$ ${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) passa do saldo a faturar (R$ ${saldo.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).` };
  if (valor > saldo) valor = saldo;
  return { ok: true, valor, percentual: percentualDoTotal(valor, total) };
}

/** Fatia do total, em % com 2 casas (100% quando o valor é o total) */
export const percentualDoTotal = (valor: number, total: number) => (total > 0 ? round2(Math.min(100, (valor / total) * 100)) : 0);

/**
 * A fatura de UMA PARTE da origem: cada linha da fatura cheia entra proporcional (mantém serviço/produto —
 * é por eles que a NFS-e e as retenções saem, agora sobre o valor parcial), a maior linha absorve o
 * arredondamento para fechar o total ao centavo. Desconto proporcional; líquido = exatamente a parte pedida.
 */
export function faturaParcial(base: Fatura, valor: number, rotulo: string): Fatura {
  const total = Number(base.valorLiquido);
  if (total <= 0 || valor <= 0) return { linhas: [], valorTotal: 0, descontoValor: 0, valorLiquido: 0 };
  // Nunca mais que a fatura cheia (quem chama já validou contra o saldo; aqui é só a divisão)
  const f = Math.min(1, valor / total);
  const descontoValor = round2(Number(base.descontoValor) * f);
  const valorLiquido = round2(Math.min(valor, total));
  const valorTotal = round2(valorLiquido + descontoValor);
  const linhas: LinhaFatura[] = base.linhas.map((l) => {
    const v = round2(Number(l.valorTotal) * f);
    return { ...l, descricao: `${l.descricao} — ${rotulo}`.slice(0, 500), quantidade: 1, valorUnitario: v, valorTotal: v };
  }).filter((l) => l.valorTotal > 0);
  if (linhas.length) {
    const soma = round2(linhas.reduce((s, l) => s + l.valorTotal, 0));
    const ajuste = round2(valorTotal - soma);
    if (ajuste !== 0) { const u = linhas.reduce((m, l) => (l.valorTotal > m.valorTotal ? l : m)); u.valorTotal = round2(u.valorTotal + ajuste); u.valorUnitario = u.valorTotal; }
  }
  return { linhas, valorTotal, descontoValor, valorLiquido };
}

/** Rótulo da parte: "parcial 40%" (entra na descrição da fatura, das linhas e da NFS-e) */
export const rotuloParcial = (percentual: number) => `parcial ${Number(percentual).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** O orçamento como o "Faturar" e o "Faturar o mês" leem (as linhas de faturaDoOrcamento) */
export const SELECT_ORC = {
  id: true, codigo: true, nome: true, status: true, tipo: true, clienteId: true, vendedorId: true,
  descontoServicos: true, tipoDescontoServicos: true, descontoProdutos: true, tipoDescontoProdutos: true, issAliquota: true,
  // Nova venda (lib/orcamentos/venda-server): o que a conta a receber leva
  dataVenda: true, categoriaId: true, centroCustoId: true, contaBancariaId: true, formaPagamento: true, parcelasPlano: true, observacaoPagamento: true,
  cliente: { select: { diaFaturamento: true } },
  pedidoCliente: { select: { numero: true } },
  servicos: { select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, ordem: true, servicoId: true } },
  produtos: { select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, ordem: true, produtoId: true } },
  // Parte 18c: as despesas entram na fatura como linhas "Despesa — ..."
  despesas: { select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true, ordem: true, frete: true } },
} as const;
