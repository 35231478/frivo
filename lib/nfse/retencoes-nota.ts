/**
 * Retenções federais na NFS-e (17/12, item 1 do docs/fiscal/iss-retencoes-conta-azul.md) — regras puras.
 *
 * A fatura (medição) já guarda as alíquotas de IR, PIS, COFINS, CSLL e INSS retidos e cobra pelo líquido. A nota
 * passa a levar os mesmos valores: cada retenção da fatura (base × alíquota, como em `calcularRetencoes`) é repartida
 * pelos itens de serviço, proporcional ao valor de cada um já com a parte do desconto, em centavos exatos
 * (`ratearDesconto`). Assim a soma das notas de uma medição dá exatamente o valor da fatura, mesmo quando a medição
 * sai em várias notas (um código por nota) ou a emissão é por OS.
 *
 * No PlugNotas cada uma vai em `servico[].retencao.{pis,cofins,csll,irrf,inss}` com `{ aliquota, valor }`. No Padrão
 * Nacional o próprio PlugNotas soma PIS, COFINS e CSLL no campo da CSRF (vRetCSLL) e deduz o tipo de retenção pelos
 * valores; por isso eles seguem separados no envio. O ISS retido continua no `iss` do serviço (regra do serviço ou da
 * cidade) e não entra aqui.
 */
import { ratearDesconto } from "@/lib/nfse/nota";
import type { Detalhamento } from "@/lib/financeiro/retencoes";

export const RETENCOES_NA_NOTA = [
  { chave: "ir", plugnotas: "irrf", rotulo: "IR" },
  { chave: "pis", plugnotas: "pis", rotulo: "PIS" },
  { chave: "cofins", plugnotas: "cofins", rotulo: "COFINS" },
  { chave: "csll", plugnotas: "csll", rotulo: "CSLL" },
  { chave: "inss", plugnotas: "inss", rotulo: "INSS" },
] as const;
export type ChaveFederal = (typeof RETENCOES_NA_NOTA)[number]["chave"];

export interface RetencaoNota { chave: ChaveFederal; rotulo: string; aliquota: number; valor: number }

const centavos = (v: number) => Math.round(v * 100);

/**
 * A parte de cada item nas retenções federais da fatura. `bases`: o valor de cada item já com o desconto (produto,
 * item sem valor = 0, fica de fora). Devolve, por posição do item, as retenções dele (vazio = nenhuma).
 */
export function retencoesPorItem(bases: readonly number[], fatura: Pick<Detalhamento, "linhas">): RetencaoNota[][] {
  const porItem: RetencaoNota[][] = bases.map(() => []);
  const validas = bases.map((b) => (b > 0 ? b : 0));
  for (const def of RETENCOES_NA_NOTA) {
    const linha = fatura.linhas.find((l) => l.chave === def.chave);
    if (!linha || !(linha.valor > 0)) continue;
    // Fatura em que cada serviço retém o seu: a parte de cada item já vem pronta
    const partes = linha.porItem?.map((p) => p.valor) ?? ratearDesconto(validas, linha.valor);
    partes.forEach((valor, i) => { if (valor > 0) porItem[i].push({ chave: def.chave, rotulo: def.rotulo, aliquota: linha.porItem?.[i]?.aliquota ?? linha.aliquota, valor }); });
  }
  return porItem;
}

/** Soma as retenções dos itens de uma nota (mesma ordem de RETENCOES_NA_NOTA) */
export function somarRetencoes(listas: readonly (readonly RetencaoNota[])[]): RetencaoNota[] {
  const soma = new Map<ChaveFederal, RetencaoNota>();
  for (const l of listas) for (const r of l) {
    const atual = soma.get(r.chave);
    soma.set(r.chave, atual ? { ...atual, valor: (centavos(atual.valor) + centavos(r.valor)) / 100 } : { ...r });
  }
  return RETENCOES_NA_NOTA.map((d) => soma.get(d.chave)).filter((r): r is RetencaoNota => !!r);
}

/** `servico[].retencao` do PlugNotas (sem retenção = undefined, e o campo não vai) */
export function retencaoPlugNotas(retencoes: readonly RetencaoNota[] | undefined) {
  const com = (retencoes ?? []).filter((r) => r.valor > 0);
  if (!com.length) return undefined;
  return Object.fromEntries(com.map((r) => {
    const def = RETENCOES_NA_NOTA.find((d) => d.chave === r.chave)!;
    return [def.plugnotas, { aliquota: r.aliquota, valor: r.valor }];
  })) as Partial<Record<(typeof RETENCOES_NA_NOTA)[number]["plugnotas"], { aliquota: number; valor: number }>>;
}

/** Total das retenções federais de uma nota */
export const totalRetencoes = (r: readonly RetencaoNota[] | undefined) => (r ?? []).reduce((s, x) => s + centavos(x.valor), 0) / 100;
