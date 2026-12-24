/**
 * Quanto custa a fatura que vence numa data, com o reajuste marcado e o fim do desconto do cupom já contados. A mesma
 * conta da tela (Próxima renovação, Reajuste) e do cron que acerta a fatura gerada com antecedência
 * (lib/assinatura/faturas-futuras). Só regra, sem banco.
 */
import type { AssinaturaFrivo } from "@prisma/client";
import type { TermosDaAssinatura } from "@/lib/assinatura/cupons-servidor";
import { temDescontoNaFatura, valorComDesconto } from "@/lib/assinatura/cupons";
import { chaveDiaCivil } from "@/lib/fuso";

/** O reajuste marcado e ainda não aplicado no Asaas (depois de aplicado, o valor novo já é o da assinatura). */
export function reajusteDe(a: { reajusteEm: Date | null; reajusteCentavos: number | null; reajusteAplicadoEm: Date | null } | null | undefined) {
  return a?.reajusteEm && a.reajusteCentavos != null && !a.reajusteAplicadoEm ? { data: chaveDiaCivil(a.reajusteEm), valorCentavos: a.reajusteCentavos } : null;
}

/** O preço cheio na fatura que vence em `data`. */
export function valorCheioEm(a: AssinaturaFrivo, data: string): number {
  const r = reajusteDe(a);
  return r && data >= r.data ? r.valorCentavos : (a.valorCheioCentavos ?? a.valorCentavos ?? 0);
}

/** O valor cobrado na fatura que vence em `data`. */
export function valorEm(a: AssinaturaFrivo, termos: TermosDaAssinatura | null, data: string): number {
  const base = valorCheioEm(a, data);
  const comDesconto = !!termos && (!termos.planoId || termos.planoId === a.planoId) && temDescontoNaFatura(termos)
    && !a.descontoEncerradoEm && (!a.descontoAte || chaveDiaCivil(a.descontoAte) > data);
  return comDesconto ? valorComDesconto(base, termos!) : base;
}
