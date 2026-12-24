/**
 * O QUE ENTRA NAS ANÁLISES por categoria e por centro de custo (Conta Azul, linhas 155 a 161). "Filtrar período por"
 * escolhe a data e o valor de cada lançamento:
 *  - Competência: os valores da DRE (o lançamento, as retenções, os encargos e a perda);
 *  - Baixa: o que entrou e saiu, os valores da Visão de caixa;
 *  - Vencimento: as parcelas que vencem no período (o em aberto, o baixado e a perda).
 * O em aberto, o vencido e o baixado são os da Relação de contas pela mesma data, com a conta dividida pelo rateio.
 * Regras puras; a busca fica em analise-base-server.ts.
 */
import { dividirPeloRateio } from "@/lib/financeiro/dre-centros";
import { temRateio } from "@/lib/financeiro/rateio";
import type { MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";
import type { Classificado } from "@/lib/financeiro/pilulas-parcelas";
import type { ParcelaRelacao } from "@/lib/financeiro/relacao-contas";
import type { Base } from "@/lib/relatorios/fontes";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";

const cent = (v: number) => Math.round(Number(v) * 100);

/** Em centavos, sem sinal */
export interface ValoresSituacao { aberto: number; vencido: number; baixado: number; perda: number }
export const SITUACOES = ["aberto", "vencido", "baixado", "perda"] as const;
export const ROTULO_SITUACAO_VALOR: Record<keyof ValoresSituacao, string> = { aberto: "Em aberto", vencido: "Vencido", baixado: "Baixado", perda: "Perda" };
export const semSituacao = (): ValoresSituacao => ({ aberto: 0, vencido: 0, baixado: 0, perda: 0 });
export function somarSituacao(a: ValoresSituacao, b: ValoresSituacao | null | undefined, sinal: 1 | -1 = 1): ValoresSituacao {
  if (b) for (const k of SITUACOES) a[k] += sinal * b[k];
  return a;
}
/** Em reais, para a tela e o arquivo */
export const situacaoEmReais = (s: ValoresSituacao): ValoresSituacao => ({ aberto: s.aberto / 100, vencido: s.vencido / 100, baixado: s.baixado / 100, perda: s.perda / 100 });

/** Um valor da análise, já na categoria e no centro dele. `m.valor` é o que soma; `situacao`, o que preenche as colunas */
export interface RegistroBase extends Classificado {
  m: MovimentoComOrigem & { categoria?: string | null };
  situacao?: ValoresSituacao | null;
}

export const AJUDA_BASE: Record<Base, string> = {
  vencimento: "Pela data de vencimento.",
  competencia: "Pela competência, como a DRE.",
  baixa: "Pela data do recebimento ou do pagamento.",
};
export const FILTRO_BASE: Record<Base, string> = {
  vencimento: "Pelo vencimento, com o rateio das contas", competencia: "Pela competência, com o rateio das contas", baixa: "Pela baixa, com o rateio das contas",
};

/** A parcela em partes, uma por categoria e centro do rateio; a soma das partes é a parcela, em centavos */
export function partesDaParcela(l: ParcelaRelacao): { categoria: string | null; centro: string | null; aberto: number; baixado: number; perda: number }[] {
  if (!temRateio(l.rateio)) return [{ categoria: l.categorias?.[0] ?? null, centro: l.centros?.[0] ?? null, aberto: l.aberto, baixado: l.baixado, perda: l.perda }];
  const partes = new Map<string, { categoria: string | null; centro: string | null; aberto: number; baixado: number; perda: number }>();
  for (const k of ["aberto", "baixado", "perda"] as const) {
    if (!(l[k] > 0)) continue;
    for (const m of dividirPeloRateio({ tipo: "ENTRADA", dia: "", valor: l[k] / 100, categoriaId: null }, l.rateio, false, (l.antes?.[k] ?? 0) / 100)) {
      const chave = `${m.categoriaId ?? ""}|${m.centroCustoId ?? ""}`;
      const x = partes.get(chave) ?? { categoria: m.categoriaId ?? null, centro: m.centroCustoId ?? null, aberto: 0, baixado: 0, perda: 0 };
      x[k] += cent(Number(m.valor));
      partes.set(chave, x);
    }
  }
  return [...partes.values()];
}

/** O período e a data dele, no cabeçalho do arquivo; sem período escolhido, nada */
export const periodoEmTexto = (r: { periodo: { rotulo: string; tipo: string }; base: Base }): string | null =>
  (r.periodo.tipo === "todos" ? null : `Período: ${r.periodo.rotulo} (${ROTULO_BASE[r.base].toLowerCase()})`);

/** Os valores da parte de uma parcela nas colunas */
export const situacaoDaParte = (p: Pick<ParcelaRelacao, "vencimento" | "previsto">, x: { aberto: number; baixado: number; perda: number }, hoje: string): ValoresSituacao => ({
  aberto: x.aberto, vencido: p.vencimento && p.vencimento < hoje && !p.previsto ? x.aberto : 0, baixado: x.baixado, perda: x.perda,
});
