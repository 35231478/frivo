/**
 * Pagamento que já caiu na conta e espera a conciliação: a cobrança automática não sai para quem pode ter pago. Puro.
 *
 * Uma entrada do extrato ainda não conciliada segura a parcela quando o valor é o saldo dela e a data é compatível: de
 * `DIAS_ANTES` dias antes do vencimento em diante e nos últimos `DIAS_ESPERA` dias (depois disso a cobrança volta).
 * Parcelas de clientes diferentes com o mesmo valor: se a descrição do banco traz o nome ou o documento de um deles, só a
 * dele fica segura; sem nome que decida, todas ficam, até alguém conciliar.
 * O PIX que já foi devolvido não segura: o dinheiro voltou para o cliente, e a parcela continua em aberto.
 */
import { paresDeDevolucao } from "@/lib/financeiro/conciliacao-devolucao";

export const DIAS_ANTES = 30;
export const DIAS_ESPERA = 15;

export interface EntradaDoExtrato { dia: string; valor: number; descricao: string }
export interface ParcelaCobrada { id: string; saldo: number; vencimento: string; clienteId: string; nomes: (string | null | undefined)[]; documento: string | null | undefined }

const cent = (v: number) => Math.round(v * 100);
const dias = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);
const palavras = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
/** Palavras que aparecem em qualquer nome de cliente ou de lançamento e não dizem quem pagou */
const COMUNS = new Set(["CONDOMINIO", "COND", "EDIFICIO", "RESIDENCIAL", "COMERCIO", "COMERCIAL", "SERVICOS", "EMPRESA", "LTDA", "EIRELI", "PIX", "TED", "RECEBIDO", "TRANSFERENCIA", "DEPOSITO", "PAGAMENTO", "BRASIL"]);

/** A descrição do banco diz que foi este cliente? (duas palavras do nome, a única palavra própria dele, ou o documento) */
export function descricaoDizQuem(descricao: string, p: Pick<ParcelaCobrada, "nomes" | "documento">): boolean {
  const doc = (p.documento ?? "").replace(/\D/g, "");
  if (doc.length >= 11 && descricao.replace(/\D/g, "").includes(doc)) return true;
  const tem = new Set(palavras(descricao));
  return p.nomes.some((n) => {
    const proprias = [...new Set(palavras(n ?? ""))].filter((w) => w.length > 3 && !COMUNS.has(w));
    return proprias.length > 0 && proprias.filter((w) => tem.has(w)).length >= Math.min(2, proprias.length);
  });
}

/** Para cada parcela segura, o dia da entrada que a segura ("AAAA-MM-DD") */
export function parcelasEmConciliacao(parcelas: readonly ParcelaCobrada[], entradas: readonly EntradaDoExtrato[], hoje: string): Map<string, string> {
  const seguras = new Map<string, string>();
  for (const e of entradas) {
    if (e.valor <= 0 || dias(e.dia, hoje) > DIAS_ESPERA || dias(e.dia, hoje) < 0) continue;
    const iguais = parcelas.filter((p) => cent(p.saldo) === cent(e.valor) && dias(e.dia, p.vencimento) <= DIAS_ANTES);
    const doNome = iguais.filter((p) => descricaoDizQuem(e.descricao, p));
    for (const p of doNome.length ? doNome : iguais) if (!seguras.has(p.id)) seguras.set(p.id, e.dia);
  }
  return seguras;
}

/** As entradas do extrato sem as devolvidas, conta por conta. Com dúvida de qual entrada voltou, todas continuam segurando */
export function semDevolvidas<T extends EntradaDoExtrato & { id: string; conta: string }>(linhas: readonly T[]): T[] {
  const contas = new Map<string, T[]>();
  for (const l of linhas) contas.set(l.conta, [...(contas.get(l.conta) ?? []), l]);
  return [...contas.values()].flatMap((daConta) => {
    const pares = paresDeDevolucao(daConta);
    return daConta.filter((l) => l.valor > 0 && !pares.get(l.id)?.volta);
  }).sort((a, b) => a.dia.localeCompare(b.dia));
}
