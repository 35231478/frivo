/**
 * Contas a Receber — renegociar (regras puras, sem Prisma). A tela usa estas regras para habilitar a
 * escolha e o botão; o servidor usa as MESMAS para recusar.
 *
 * Uma ou mais cobranças em aberto do MESMO cliente viram uma conta nova (à vista ou parcelada): entra só
 * o SALDO de cada (o que já foi recebido fica onde está) + juros + multa − desconto. Cada parcela pode ter juros, multa, desconto, forma,
 * conta e descrição próprios. As originais ficam
 * RENEGOCIADO, apontando para a nova. Juros e multa são receita financeira; o desconto é desconto
 * concedido — ficam em colunas próprias da conta nova e não inflam o faturamento (que continua sendo o
 * das cobranças originais). Desfazer: só enquanto nenhum dinheiro se mexeu nas cobranças novas.
 */
import { diaValido, MIN_PARCELAS, motivoPlanoInvalido, saldoDaConta, somaParcelas, type ParcelaPlano } from "@/lib/financeiro/parcelas";
import { MSG_VALOR_ALTO, VALOR_MAX } from "@/lib/valor-minimo";
import { comCentroUnico, distribuirRateio, motivoRateioInvalido, rateioPorParcela, temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { MSG_SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";
import { contaDeFatura, contaDeObra } from "@/lib/financeiro-status";

const cent = (v: number) => Math.round(v * 100);
const reais = (c: number) => Math.round(c) / 100;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Motivo mínimo para desfazer (uma palavra de verdade, não ".") */
export const MOTIVO_MINIMO_DESFAZER = 3;

export interface ContaRenegociavel {
  status: string;
  valor: unknown;
  valorRecebido?: unknown;
  boletoStatus?: string | null;
  excluidaEm?: Date | string | null;
  /** A fatura de onde a conta vem (contaDeFatura) */
  medicaoId?: string | null;
  projetoId?: string | null;
  lancamento?: { medicaoId?: string | null; projetoId?: string | null } | null;
}

/** `cancelaBoleto`: a tela cancela o boleto emitido antes de renegociar (depois da confirmação da pessoa) */
export interface OpcoesRenegociavel { cancelaBoleto?: boolean }

/** Pode entrar numa renegociação: cobrança em aberto (a receber ou vencida), com saldo e sem boleto emitido */
export function motivoNaoRenegociar(c: ContaRenegociavel, o: OpcoesRenegociavel = {}): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  if (c.status === "RENEGOCIADO") return "Esta conta já foi renegociada. Atualize a página.";
  if (c.status === "PERDA") return "Conta em perda: reverta a perda antes.";
  if (c.status === "PARCELADO") return "Conta parcelada: renegocie as parcelas.";
  if (c.status === "PREVISTO" && !contaDeObra(c)) return contaDeFatura(c) ? "Fatura sem NFS-e: emita a nota antes de renegociar." : "Ainda é previsão: não é cobrança.";
  if (c.status === "RECEBIDO") return "Conta recebida não se renegocia.";
  if (c.status === "CANCELADO") return "Conta cancelada não se renegocia.";
  if (c.boletoStatus === "EMITIDO" && !o.cancelaBoleto) return "Cancele o boleto antes: o cliente ainda consegue pagá-lo.";
  if (!(saldoDaConta(c) > 0)) return "Não há nada em aberto nesta conta.";
  return null;
}

/** A escolha como um todo: pelo menos uma, todas do mesmo cliente, cada uma renegociável */
export function motivoSelecaoInvalida(contas: (ContaRenegociavel & { numero: string; clienteId: string | null })[], o: OpcoesRenegociavel = {}): string | null {
  if (!contas.length) return "Escolha pelo menos uma conta.";
  if (contas.some((c) => !c.clienteId)) return MSG_SEM_CLIENTE;
  if (new Set(contas.map((c) => c.clienteId)).size > 1) return "Escolha contas do mesmo cliente.";
  for (const c of contas) {
    const m = motivoNaoRenegociar(c, o);
    if (m) return `${c.numero}: ${m}`;
  }
  return null;
}

export interface Encargos { juros?: number | null; multa?: number | null; desconto?: number | null }

/** Saldo renegociado (soma dos saldos) e o total novo = saldo + juros + multa − desconto */
export function totalRenegociacao(saldos: number[], e: Encargos) {
  const saldo = reais(saldos.reduce((s, v) => s + cent(v), 0));
  const total = reais(cent(saldo) + cent(e.juros ?? 0) + cent(e.multa ?? 0) - cent(e.desconto ?? 0));
  return { saldo, total };
}

/** Juros, multa e desconto: nunca negativos; o desconto não pode zerar (nem passar) o total */
export function motivoEncargosInvalidos(saldo: number, e: Encargos): string | null {
  const vals = [e.juros ?? 0, e.multa ?? 0, e.desconto ?? 0];
  if (vals.some((v) => !Number.isFinite(v))) return "Juros, multa e desconto: informe valores em R$.";
  if (vals.some((v) => v < 0)) return "Juros, multa e desconto não podem ser negativos. Informe zero ou mais.";
  if (cent(e.desconto ?? 0) >= cent(saldo) + cent(e.juros ?? 0) + cent(e.multa ?? 0)) return "O desconto não pode zerar a renegociação.";
  if (vals.some((v) => v > VALOR_MAX) || totalRenegociacao([saldo], e).total > VALOR_MAX) return MSG_VALOR_ALTO;
  return null;
}

/**
 * O total digitado direto (como no Conta Azul), devolvido em juros, multa e desconto: subir o total tira primeiro o
 * desconto e o resto vira juros; baixar tira primeiro os juros, depois a multa, e o resto vira desconto.
 */
export function encargosPeloTotal(saldo: number, e: Encargos, total: number): { juros: number; multa: number; desconto: number } {
  let juros = cent(e.juros ?? 0), multa = cent(e.multa ?? 0), desconto = cent(e.desconto ?? 0);
  let falta = cent(total) - (cent(saldo) + juros + multa - desconto);
  if (falta > 0) {
    const tira = Math.min(desconto, falta);
    desconto -= tira; juros += falta - tira;
  } else if (falta < 0) {
    falta = -falta;
    const dosJuros = Math.min(juros, falta); juros -= dosJuros; falta -= dosJuros;
    const daMulta = Math.min(multa, falta); multa -= daMulta; falta -= daMulta;
    desconto += falta;
  }
  return { juros: reais(juros), multa: reais(multa), desconto: reais(desconto) };
}

/* ───────── As parcelas da renegociação (cada uma com o que é dela) ───────── */

/** Como no Conta Azul (o parcelamento comum continua com o limite dele) */
export const MAX_PARCELAS_RENEGOCIACAO = 60;

/** `valor` é a parte dela no total renegociado; o que o cliente paga é `valorDaParcela` */
export interface ParcelaRenegociada extends ParcelaPlano {
  juros?: number | null; multa?: number | null; desconto?: number | null;
  formaPagamento?: string | null; contaBancariaId?: string | null; descricao?: string | null;
}

/** O que a parcela cobra: a parte do total + juros + multa − desconto dela */
export const valorDaParcela = (p: ParcelaRenegociada) => reais(cent(p.valor) + cent(p.juros ?? 0) + cent(p.multa ?? 0) - cent(p.desconto ?? 0));

/** O percentual da parcela no total (duas casas) */
export const percentualDaParcela = (valor: number, total: number) => (total > 0 ? Math.round((valor / total) * 10000) / 100 : 0);
export const valorDoPercentual = (percentual: number, total: number) => reais(cent(total) * percentual / 100);

/** Mudou o valor da parcela `i`: o que sobra do total se divide nas seguintes (na última, nada muda nas outras) */
export function redistribuirDepois<P extends ParcelaPlano>(plano: P[], i: number, valor: number, total: number): P[] {
  const novo = plano.map((p, k) => (k === i ? { ...p, valor } : p));
  const depois = plano.length - i - 1;
  const resta = cent(total) - novo.slice(0, i + 1).reduce((s, p) => s + cent(p.valor), 0);
  if (depois <= 0 || resta < depois) return novo;
  const base = Math.floor(resta / depois), sobra = resta - base * depois;
  return novo.map((p, k) => (k <= i ? p : { ...p, valor: reais(base + (k === i + 1 ? sobra : 0)) }));
}

/** Juros, multa e desconto da parcela: nunca negativos, e o desconto não zera a parcela */
export function motivoParcelasInvalidas(plano: ParcelaRenegociada[]): string | null {
  for (const [i, p] of plano.entries()) {
    const vals = [p.juros ?? 0, p.multa ?? 0, p.desconto ?? 0];
    if (vals.some((v) => !Number.isFinite(v) || v < 0)) return `Parcela ${i + 1}: juros, multa e desconto não podem ser negativos. Informe zero ou mais.`;
    if (!(cent(valorDaParcela(p)) > 0)) return `Parcela ${i + 1}: o desconto não pode zerar a parcela.`;
    if (vals.some((v) => v > VALOR_MAX) || valorDaParcela(p) > VALOR_MAX) return `Parcela ${i + 1}: valor alto demais. Confira os números digitados.`;
  }
  return null;
}

/** Os encargos da renegociação inteira (os do total + os de cada parcela) e quanto o cliente paga ao todo */
export function somarEncargos(e: Encargos, plano: ParcelaRenegociada[]) {
  const soma = (k: "juros" | "multa" | "desconto") => reais(cent(e[k] ?? 0) + plano.reduce((s, p) => s + cent(p[k] ?? 0), 0));
  return { juros: soma("juros"), multa: soma("multa"), desconto: soma("desconto"), aReceber: somaParcelas(plano.map((p) => ({ valor: valorDaParcela(p) }))) };
}

/* ───────── Desconto para pagamento antecipado e lembrete ───────── */

export interface DescontoAntecipado { tipo: "VALOR" | "PERCENTUAL"; valor: number }

/** O desconto (R$) de uma conta de `valor`, para quem paga até o vencimento */
export const descontoDaConta = (d: DescontoAntecipado | null | undefined, valor: number) =>
  !d || !(d.valor > 0) ? 0 : d.tipo === "PERCENTUAL" ? reais(cent(valor) * d.valor / 100) : reais(cent(d.valor));

export function motivoDescontoInvalido(d: DescontoAntecipado | null | undefined, valores: number[]): string | null {
  if (!d) return null;
  if (!Number.isFinite(d.valor) || !(d.valor > 0)) return "Informe o desconto para pagamento antecipado.";
  if (valores.some((v) => cent(descontoDaConta(d, v)) >= cent(v))) return "O desconto para pagamento antecipado não pode zerar a cobrança.";
  return null;
}

/** Os dias que a tela oferece (0 = no dia do vencimento) */
export const DIAS_LEMBRETE = [0, 1, 2, 3, 5, 7, 10, 15, 30] as const;
export const MAX_DIAS_LEMBRETE = 30;
export const rotuloLembrete = (d: number) => (d === 0 ? "No dia do vencimento" : `${d} ${d === 1 ? "dia" : "dias"} antes do vencimento`);

/** Vence hoje (ou antes): sem desconto antecipado nem lembrete, como no Conta Azul */
export const venceDepoisDeHoje = (vencimento: string, hoje: string) => vencimento > hoje;

/** O plano da conta nova: um vencimento só (à vista, valor = total) ou parcelas (regra do parcelamento) */
export function motivoPlanoRenegociacao(total: number, plano: ParcelaPlano[]): string | null {
  if (!plano.length) return "Informe o vencimento.";
  if (plano.length === 1) {
    // Caçada do financeiro FI-7: o mesmo dia que existe do parcelamento (30/02 virava 02/03 na renegociação à vista)
    if (!diaValido(plano[0].vencimento ?? "")) return "Informe o vencimento.";
    if (cent(plano[0].valor) !== cent(total)) return `O valor tem que ser o total da renegociação (${brl(total)}).`;
    return null;
  }
  if (plano.length < MIN_PARCELAS) return "Informe o vencimento.";
  return motivoPlanoInvalido(total, plano, MAX_PARCELAS_RENEGOCIACAO);
}

/** "Renegociação de CR-1 e CR-2" / "de CR-1, CR-2 e CR-3" / "de CR-1, CR-2, CR-3 e mais 4" */
export function descricaoRenegociacao(numeros: string[]): string {
  const ns = [...numeros];
  let lista: string;
  if (ns.length <= 1) lista = ns[0] ?? "";
  else if (ns.length <= 4) lista = `${ns.slice(0, -1).join(", ")} e ${ns[ns.length - 1]}`;
  else lista = `${ns.slice(0, 3).join(", ")} e mais ${ns.length - 3}`;
  return `Renegociação de ${lista}`.slice(0, 500);
}

/**
 * D3 (DRE futura): quanto de um valor recebido na renegociação é principal (o saldo renegociado), quanto
 * é receita financeira (juros + multa) e quanto de desconto concedido foi "usado". Proporcional ao total:
 * principal + encargos − desconto = recebido.
 */
export function composicaoDoRecebido(r: { saldo: number; juros: number; multa: number; desconto: number }, recebido: number) {
  const total = r.saldo + r.juros + r.multa - r.desconto;
  if (!(total > 0) || !(recebido > 0)) return { principal: 0, encargos: 0, desconto: 0 };
  const f = Math.min(1, recebido / total);
  const encargos = reais(cent((r.juros + r.multa) * f));
  const desconto = reais(cent(r.desconto * f));
  const principal = reais(cent(recebido) - cent(encargos) + cent(desconto));
  return { principal, encargos, desconto };
}

export interface CobrancaDaRenegociacao { numero: string; status: string; valorRecebido?: unknown; boletoStatus?: string | null }

/** Desfazer: só enquanto nenhuma cobrança nova teve dinheiro, boleto, perda ou outra renegociação */
export function motivoNaoDesfazer(r: { status: string }, cobrancas: CobrancaDaRenegociacao[]): string | null {
  if (r.status === "CANCELADO") return "Esta renegociação já foi desfeita. Atualize a página.";
  for (const c of cobrancas) {
    if (c.status === "RECEBIDO" || Number(c.valorRecebido ?? 0) > 0) return `Já entrou dinheiro em ${c.numero}: a renegociação não pode ser desfeita.`;
    if (c.boletoStatus === "EMITIDO") return `Boleto emitido em ${c.numero}: cancele o boleto antes.`;
    if (c.status === "PERDA") return `${c.numero} está em perda: reverta a perda antes.`;
    if (c.status === "RENEGOCIADO") return `${c.numero} foi renegociada de novo: desfaça aquela renegociação antes.`;
  }
  return null;
}

export const motivoTextoDesfazer = (motivo: string | null | undefined) =>
  (motivo ?? "").trim().length < MOTIVO_MINIMO_DESFAZER ? "Informe o motivo." : null;

/* ───────── A mensagem ao cliente (uma só, com todas as cobranças novas) ───────── */

export interface CobrancaNova { rotulo: string; valor: number; vencimento: string; linha?: string | null; link?: string | null; desconto?: number | null }

const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** O corpo da mensagem (WhatsApp ou e-mail) da renegociação: cada cobrança com valor, vencimento e como pagar */
export function mensagemRenegociacao(d: { saudacao: string; cobrancas: CobrancaNova[]; pix?: string | null; empresa?: string | null }): string {
  const linhas = d.cobrancas.map((c) => [
    `${c.rotulo}: ${brl(c.valor)}, vence em ${dataBR(c.vencimento)}`,
    c.desconto ? `Até o vencimento, desconto de ${brl(c.desconto)}` : null,
    c.linha ? `Linha digitável: ${c.linha}` : null,
    c.link ? `Boleto e Pix: ${c.link}` : null,
  ].filter(Boolean).join("\n"));
  const semBoleto = d.cobrancas.some((c) => !c.linha && !c.link);
  return [
    `${d.saudacao} Segue a cobrança da renegociação combinada.`, ...linhas,
    d.pix && semBoleto ? `Chave Pix: ${d.pix}` : null, d.empresa ?? null,
  ].filter(Boolean).join("\n\n");
}

/* ───────── Competência (combinado com a sessão que cuida da conta no servidor) ───────── */

/**
 * A linha da tela sobre a competência. `mesFechado` vem do servidor em cada conta (GET /renegociar): o mês da
 * competência original já fechado (AAAA-MM). Sem mês fechado, nada a dizer.
 */
export function avisoMesFechado(contas: { numero: string; mesFechado?: string | null }[]): string | null {
  const fechadas = contas.filter((c) => c.mesFechado);
  if (!fechadas.length) return null;
  const meses = [...new Set(fechadas.map((c) => c.mesFechado!))].sort().map((m) => m.split("-").reverse().join("/")).join(", ");
  return `Mês já fechado (${meses}): ${fechadas.length === 1 ? `${fechadas[0].numero} mantém` : `${fechadas.length} contas mantêm`} a competência original.`;
}

/** Uma cobrança renegociada, para compor o rateio da conta nova: o saldo e a classificação dela */
export interface ClassificacaoOriginal { saldo: number; categoriaId: string | null; centroCustoId: string | null; rateio: readonly LinhaRateio[] }

/**
 * O rateio da conta nova: o saldo de cada original pelas categorias e pelos centros dela, somado e levado para o total
 * novo. Sem isso, o dinheiro da renegociação entrava inteiro na categoria da maior linha (ou em nenhuma, juntando contas
 * de categorias diferentes). null = sem rateio: uma categoria só, alguma original sem categoria, ou valor pequeno demais
 * para dividir (na conta ou numa das parcelas). Centro em só uma parte da categoria: a linha fica sem centro.
 */
export function rateioDaRenegociacao(originais: readonly ClassificacaoOriginal[], total: number, parcelas: readonly number[]): LinhaRateio[] | null {
  const porCategoria = new Map<string, { valor: number; centros: Map<string, number> }>();
  for (const o of originais) {
    const linhas = temRateio(o.rateio) ? distribuirRateio(o.rateio, o.saldo)
      : o.categoriaId ? [comCentroUnico({ categoriaId: o.categoriaId, valor: o.saldo, percentual: 100, centros: [] }, o.centroCustoId)] : null;
    if (!linhas) return null;
    for (const l of linhas) {
      const x = porCategoria.get(l.categoriaId) ?? { valor: 0, centros: new Map<string, number>() };
      x.valor += cent(l.valor);
      for (const c of l.centros) x.centros.set(c.centroCustoId, (x.centros.get(c.centroCustoId) ?? 0) + cent(c.valor));
      porCategoria.set(l.categoriaId, x);
    }
  }
  const juntas = [...porCategoria].filter(([, x]) => x.valor > 0).map(([categoriaId, x]): LinhaRateio => ({
    categoriaId, valor: reais(x.valor), percentual: 0,
    centros: [...x.centros.values()].reduce((s, v) => s + v, 0) === x.valor
      ? [...x.centros].filter(([, v]) => v > 0).map(([centroCustoId, v]) => ({ centroCustoId, valor: reais(v), percentual: 0 })) : [],
  }));
  if (!temRateio(juntas)) return null;
  const linhas = distribuirRateio(juntas, total);
  if (motivoRateioInvalido(total, linhas)) return null;
  return parcelas.length > 1 && rateioPorParcela(linhas, parcelas).some((r, k) => motivoRateioInvalido(parcelas[k], r)) ? null : linhas;
}
