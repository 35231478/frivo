/**
 * O LIMITE DE 25% no contrato com órgão público ou Sistema S: quanto o valor já subiu por aditivo sobre o valor inicial
 * reajustado. Conta pura, sobre o que o Frivo já guarda: as mudanças de valor no Histórico do contrato e os reajustes.
 *
 *  - o reajuste pelo índice não é acréscimo: ele corrige a base;
 *  - acréscimo e supressão não se compensam (cortar 20% não abre espaço para subir 45%);
 *  - "só da parcela" não muda o contrato e fica fora; o reajuste desfeito ou dispensado, também.
 * Só avisa, nunca trava: o limite que vale é o do contrato e do regulamento do órgão, e cada contrato pode ter o seu
 * (o campo "Limite de acréscimo"; vazio = 25%).
 */
import { PREFIXO_HISTORICO_VALOR } from "@/lib/contratos/valor-contrato";

export const LIMITE_ACRESCIMO = 25;
/** A tela avisa que está perto a partir de 80% do limite (20% no limite de 25%) */
export const avisoAPartirDe = (limite: number) => limite * 0.8;

export interface Acrescimos { /** O valor inicial de cada cobrança, corrigido pelos reajustes */ base: number; /** % sobre a base */ acrescimo: number; supressao: number; /** O limite deste contrato, em %. Sem ele, 25 */ limite?: number }

const numero = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const LINHA = new RegExp(`^${PREFIXO_HISTORICO_VALOR}: R\\$\\s*([\\d.]+,\\d{2}) → R\\$\\s*([\\d.]+,\\d{2})`);

/** O antes e o depois da linha "Valor: R$ a → R$ b…" do Histórico. null = a linha é outra coisa */
export function mudancaDeValor(motivo: string | null | undefined): { antes: number; depois: number } | null {
  const m = LINHA.exec(motivo?.trim() ?? "");
  return m ? { antes: numero(m[1]), depois: numero(m[2]) } : null;
}

export function acrescimosDoContrato(c: {
  valorAtual: number;
  historico: readonly { motivo: string | null; quando: Date | string }[];
  reajustes: readonly { quando: Date | string; valorAnterior: number; valorNovo: number; situacao: string; desfeito: boolean }[];
}): Acrescimos {
  const eventos = [
    ...c.historico.flatMap((h) => { const v = mudancaDeValor(h.motivo); return v ? [{ quando: new Date(h.quando).getTime(), ...v, reajuste: false }] : []; }),
    ...c.reajustes.filter((r) => r.situacao === "APLICADO" && !r.desfeito).map((r) => ({ quando: new Date(r.quando).getTime(), antes: r.valorAnterior, depois: r.valorNovo, reajuste: true })),
  ].sort((a, b) => a.quando - b.quando);
  let base = eventos[0]?.antes ?? c.valorAtual, acrescimo = 0, supressao = 0;
  for (const e of eventos) {
    // O contrato que nasceu sem valor: o primeiro valor é o inicial, não um acréscimo
    if (!(e.antes > 0)) { base = e.depois; acrescimo = supressao = 0; continue; }
    if (e.reajuste) { base *= e.depois / e.antes; continue; }
    if (!(base > 0)) continue;
    const d = ((e.depois - e.antes) / base) * 100;
    if (d > 0) acrescimo += d; else supressao -= d;
  }
  return { base: Math.round(base * 100) / 100, acrescimo, supressao };
}

/** Como ficaria com o valor que a pessoa está digitando */
export function comNovoValor(a: Acrescimos, valorAtual: number, novo: number): Acrescimos {
  if (!(a.base > 0) || !(valorAtual > 0)) return a;
  const d = ((novo - valorAtual) / a.base) * 100;
  return d > 0 ? { ...a, acrescimo: a.acrescimo + d } : { ...a, supressao: a.supressao - d };
}

const pct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/** "Acréscimos somam 34,6% do valor inicial reajustado. Passa de 25%…". null = longe do limite */
export function avisoDeAcrescimo(a: Acrescimos): { passou: boolean; texto: string } | null {
  // O centavo do arredondamento dos itens não faz 25% virar "passou"
  const limite = a.limite ?? LIMITE_ACRESCIMO;
  const passou = a.acrescimo > limite + 0.05;
  if (!passou && a.acrescimo < avisoAPartirDe(limite)) return null;
  return { passou, texto: `Acréscimos somam ${pct(a.acrescimo)} do valor inicial reajustado. ${passou ? "Passa de" : "Perto de"} ${pct(limite)}: confira o limite no contrato.` };
}
