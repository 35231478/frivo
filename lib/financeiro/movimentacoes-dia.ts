/**
 * A aba Movimentações da conta por dia, como no Conta Azul: um cartão por dia, com o saldo do Frivo e o do banco lado a
 * lado, e em cada linha o que foi lançado no Frivo e o que apareceu no banco. Regra pura, sem banco.
 *
 * Uma linha do cartão junta os lançamentos do Frivo ligados à MESMA linha do banco (um depósito que pagou duas contas),
 * ou é só um dos lados: o lançamento que não apareceu no extrato, ou a linha do banco que falta conciliar. O dia é o do
 * lançamento do Frivo; sem ele no período, o do banco.
 */
import { textoDaRegra } from "@/lib/financeiro/conciliacao-regras";
import type { SaldoDoDia } from "@/lib/financeiro/conciliacao-saldo";
import type { TipoConciliacao } from "@/lib/financeiro/conciliacao-server";
import { PREFIXO_FOLHA } from "@/lib/financeiro/sigilo-folha";

export interface LadoBanco { id: string; dia: string; valor: number; descricao: string }
/** O lançamento do Frivo de uma ligação (o id do movimento do extrato: "r-", "p-", "ts-" ou "te-") */
export interface LadoFrivo { id: string; dia: string; valor: number; descricao: string }

export interface LigacaoDoDia { banco: LadoBanco; tipo: TipoConciliacao; frivo: LadoFrivo[] }

export interface LinhaDoDia<T> {
  chave: string;
  /** As linhas do extrato do período */
  linhas: T[];
  /** Os lançamentos ligados que são de outro período (só para mostrar) */
  deFora: LadoFrivo[];
  banco: LadoBanco | null;
  conciliacao: TipoConciliacao | null;
  /** Falta conciliar: só um dos lados existe (o saldo inicial e a folha escondida não contam) */
  pendente: boolean;
}

export interface CartaoDia<T> {
  dia: string;
  linhas: LinhaDoDia<T>[];
  pendentes: number;
  saldoFrivo: number | null;
  /** null = o banco não informou o saldo deste dia */
  saldoBanco: number | null;
  /** banco − Frivo; null sem o saldo do banco */
  diferenca: number | null;
}

interface LinhaMinima { id: string; dia: string; origem: string }

/** O saldo inicial não é lançamento; a folha juntada (quem não a vê) não diz com que linha do banco ela casou */
const semConciliacao = (l: LinhaMinima) => l.origem === "SALDO_INICIAL" || l.id.startsWith(PREFIXO_FOLHA);

/**
 * Os cartões do período, do dia mais antigo ao mais novo (ou o contrário). `linhas`: as realizadas que passaram nos
 * filtros. `soLinhas`: com um filtro que olha o lançamento (categoria, cliente…), a linha só do banco não aparece.
 */
export function cartoesPorDia<T extends LinhaMinima>(p: {
  linhas: readonly T[]; ligacoes: readonly LigacaoDoDia[]; pendentes: readonly LadoBanco[]; saldos: readonly SaldoDoDia[];
  soLinhas?: boolean; ordem?: "asc" | "desc"; comBanco: boolean;
}): CartaoDia<T>[] {
  const porId = new Map(p.linhas.map((l) => [l.id, l]));
  const usadas = new Set<string>();
  const porDia = new Map<string, LinhaDoDia<T>[]>();
  const por = (dia: string, l: LinhaDoDia<T>) => porDia.set(dia, [...(porDia.get(dia) ?? []), l]);
  for (const g of p.ligacoes) {
    const linhas = g.frivo.flatMap((f) => porId.get(f.id) ?? []);
    if (!linhas.length && p.soLinhas) continue;
    linhas.forEach((l) => usadas.add(l.id));
    por(linhas.map((l) => l.dia).sort()[0] ?? g.banco.dia, {
      chave: `b-${g.banco.id}`, linhas, deFora: g.frivo.filter((f) => !porId.has(f.id)), banco: g.banco, conciliacao: g.tipo, pendente: false,
    });
  }
  for (const l of p.linhas) {
    if (usadas.has(l.id)) continue;
    por(l.dia, { chave: l.id, linhas: [l], deFora: [], banco: null, conciliacao: null, pendente: p.comBanco && !semConciliacao(l) });
  }
  if (!p.soLinhas) for (const b of p.pendentes) por(b.dia, { chave: `b-${b.id}`, linhas: [], deFora: [], banco: b, conciliacao: null, pendente: true });
  const saldos = new Map(p.saldos.map((s) => [s.dia, s]));
  const dias = [...porDia].sort(([a], [b]) => a.localeCompare(b)).map(([dia, linhas]): CartaoDia<T> => {
    const s = saldos.get(dia);
    return { dia, linhas, pendentes: linhas.filter((l) => l.pendente).length, saldoFrivo: s?.frivo ?? null, saldoBanco: s?.banco ?? null, diferenca: s?.diferenca ?? null };
  });
  return p.ordem === "desc" ? dias.reverse() : dias;
}

export type FiltroDias = "TODOS" | "SEM" | "COM";
export const ROTULO_FILTRO_DIAS: Record<FiltroDias, string> = { TODOS: "Tudo", SEM: "Dias sem pendências", COM: "Dias com pendências" };
export const passaNoFiltroDias = (d: Pick<CartaoDia<unknown>, "pendentes">, f: FiltroDias) => f === "TODOS" || (f === "COM") === d.pendentes > 0;
export function contagemDosDias(dias: readonly Pick<CartaoDia<unknown>, "pendentes">[]): Record<FiltroDias, number> {
  const com = dias.filter((d) => d.pendentes > 0).length;
  return { TODOS: dias.length, SEM: dias.length - com, COM: com };
}

/** A pesquisa do extrato também acha pela descrição do banco */
export const bancoNaBusca = (b: Pick<LadoBanco, "descricao">, q: string) => !textoDaRegra(q) || textoDaRegra(b.descricao).includes(textoDaRegra(q));

const SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
export const diaDaSemana = (dia: string) => SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()];
