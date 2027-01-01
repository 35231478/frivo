/**
 * O ADITIVO PELA METADE: o valor do contrato e os equipamentos do plano (PMOC) mudam em telas diferentes. Quando só um dos
 * dois muda, a ficha avisa por 30 dias. Arquivo puro. Só avisa: o valor pode mudar sem equipamento novo, e o contrário.
 *
 * Reajuste e renovação corrigem o preço e não contam como mudança de valor; "só da parcela" também não.
 */
import { mudancaDeValor } from "@/lib/contratos/acrescimos";

/** Por quantos dias o aviso fica, e quão perto as duas mudanças precisam estar para serem o mesmo aditivo */
export const DIAS_DO_ADITIVO = 30;
export const ACAO_EQUIPAMENTOS_ENTRARAM = "Equipamentos adicionados";
export const ACAO_EQUIPAMENTO_SAIU = "Equipamento excluído";
/** A retirada com OS futura grava "Equipamento retirado do plano: saiu das OS futuras" (lib/pmoc-futuras-server) */
export const ACOES_DE_EQUIPAMENTO = [ACAO_EQUIPAMENTOS_ENTRARAM, ACAO_EQUIPAMENTO_SAIU, "Equipamento retirado do plano"];

export type MudouSo = { mudou: "VALOR"; em: string; antes: number; depois: number } | { mudou: "EQUIPAMENTOS"; em: string };

const DIA = 86_400_000;
const ultimo = <T extends { quando: Date }>(l: readonly T[]) => l.reduce<T | null>((m, x) => (!m || x.quando > m.quando ? x : m), null);

export function oQueMudouSo(x: {
  historico: readonly { motivo: string | null; quando: Date }[];
  /** Quando entrou ou saiu equipamento de um plano publicado do contrato */
  equipamentos: readonly Date[];
  /** Quando cada plano do contrato foi criado: o plano novo (um local a mais) também completa a mudança de valor */
  planos: readonly Date[];
}, agora: Date): MudouSo | null {
  const perto = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) <= DIAS_DO_ADITIVO * DIA;
  const valores = x.historico.flatMap((h) => { const v = mudancaDeValor(h.motivo); return v && v.antes > 0 && v.antes !== v.depois ? [{ ...v, quando: h.quando }] : []; });
  const valor = ultimo(valores), equip = ultimo(x.equipamentos.map((quando) => ({ quando })));
  const soValor = valor && perto(valor.quando, agora) && ![...x.equipamentos, ...x.planos].some((q) => perto(q, valor.quando));
  const soEquip = equip && perto(equip.quando, agora) && !valores.some((v) => perto(v.quando, equip.quando));
  if (soValor && (!soEquip || valor.quando >= equip.quando)) return { mudou: "VALOR", em: valor.quando.toISOString(), antes: valor.antes, depois: valor.depois };
  return soEquip ? { mudou: "EQUIPAMENTOS", em: equip.quando.toISOString() } : null;
}
