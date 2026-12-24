/**
 * O dinheiro que foi e voltou (regra pura, sem banco): o PIX devolvido e o pagamento estornado aparecem no extrato em
 * duas linhas, de mesmo valor e sentido contrário. Nenhuma das duas paga conta nenhuma: a conciliação automática e o
 * Conciliar em lote deixam as duas pendentes, e a tela oferece arquivar o par.
 */
import { chaveDaDescricao, distanciaDias, type LinhaBanco } from "@/lib/financeiro/conciliacao";

type Linha = Pick<LinhaBanco, "id" | "dia" | "valor" | "descricao">;

/** Quantos dias depois a devolução ainda se liga ao lançamento */
export const DIAS_DEVOLUCAO = 30;

/** ESTORNO, ESTORNADO, DEVOLVIDO, DEVOLUCAO, DEV PIX: o banco escreve assim o que voltou */
const VOLTOU = /^(ESTORN|DEVOLV|DEVOLU|DEV$|EST$)/;
/** O que o banco escreve em qualquer linha: não diz de quem é o dinheiro */
const DO_BANCO = new Set(["PIX", "TED", "DOC", "ENVIADO", "ENVIADA", "RECEBIDO", "RECEBIDA", "PAGAMENTO", "PAGTO", "PAG", "BOLETO", "TRANSFERENCIA", "TRANSF", "DEBITO", "CREDITO", "CRED", "DEB", "LTDA", "DOS", "DAS", "PARA"]);

const palavras = (l: Linha) => chaveDaDescricao(l.descricao).split(" ").filter(Boolean);
const nome = (l: Linha) => palavras(l).filter((t) => t.length >= 3 && !VOLTOU.test(t) && !DO_BANCO.has(t));
const cent = (v: number) => Math.round(v * 100);

export const ehDevolucao = (l: Linha) => palavras(l).some((t) => VOLTOU.test(t));

/** A linha pode ser a que a devolução desfez? Valor contrário, dia anterior ou igual e nenhum nome que desminta */
function podeSerDela(volta: Linha, l: Linha): boolean {
  if (l.id === volta.id || ehDevolucao(l) || cent(l.valor) !== -cent(volta.valor)) return false;
  if (l.dia > volta.dia || distanciaDias(l.dia, volta.dia) > DIAS_DEVOLUCAO) return false;
  const a = nome(volta), b = nome(l);
  return !a.length || !b.length || a.some((t) => b.includes(t));
}

/** As linhas que ninguém concilia sem olhar: a devolução e toda linha que ela pode ter desfeito */
export function linhasComDevolucao(linhas: readonly Linha[]): Set<string> {
  const ids = new Set<string>();
  for (const v of linhas.filter(ehDevolucao)) { ids.add(v.id); for (const l of linhas) if (podeSerDela(v, l)) ids.add(l.id); }
  return ids;
}

/** O outro lado, para a tela: `volta` diz se o outro lado é a devolução */
export interface OutroLado { id: string; dia: string; volta: boolean }

/** O par de cada linha, só quando não há dúvida: uma devolução para um lançamento e um lançamento para uma devolução */
export function paresDeDevolucao(linhas: readonly Linha[]): Map<string, OutroLado> {
  const voltas = linhas.filter(ehDevolucao), pares = new Map<string, OutroLado>();
  for (const v of voltas) {
    const servem = linhas.filter((l) => podeSerDela(v, l));
    if (servem.length !== 1 || voltas.some((o) => o.id !== v.id && podeSerDela(o, servem[0]))) continue;
    pares.set(v.id, { id: servem[0].id, dia: servem[0].dia, volta: false });
    pares.set(servem[0].id, { id: v.id, dia: v.dia, volta: true });
  }
  return pares;
}

export const MSG_DEVOLUCAO = {
  devolvido: (dia: string) => `Devolvido em ${dia}.`,
  devolucao: (dia: string) => `Devolução do lançamento de ${dia}.`,
  botao: "Arquivar os dois",
  dica: "O dinheiro foi e voltou: arquivados, os dois saem das pendentes e o saldo não muda.",
  feito: "2 lançamentos do banco arquivados.",
  lote: "Lançamento com devolução no extrato: confira e concilie pela linha.",
} as const;
