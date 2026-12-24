/**
 * Frivo IA: o período que o modelo pede, nos parâmetros de URL que as telas entendem (lib/periodo › lerPeriodo). A
 * ferramenta usa os MESMOS parâmetros na consulta e no link: o número da resposta é o da tela que o link abre.
 */
import { z } from "zod";
import { mesAtual, mesVizinho } from "@/lib/periodo";

export const PERIODOS_IA = ["hoje", "semana", "mes", "mes_passado", "ano", "ano_passado"] as const;
const DIA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use AAAA-MM-DD");

/** As entradas de período de uma ferramenta: o atalho, ou de/ate */
export const camposPeriodo = { periodo: z.enum(PERIODOS_IA).optional(), de: DIA.optional(), ate: DIA.optional() };
export const schemaPeriodo = {
  periodo: { type: "string", enum: [...PERIODOS_IA] },
  de: { type: "string", description: "AAAA-MM-DD" },
  ate: { type: "string" },
};

export interface PedidoPeriodo { periodo?: (typeof PERIODOS_IA)[number]; de?: string; ate?: string }

/** Os parâmetros da URL. Sem nada pedido, vazio: vale o padrão da tela (o mês ou o ano), que volta em `periodo` */
export function periodoDaTela(i: PedidoPeriodo, agora: Date): { mes?: string; de?: string; ate?: string; periodo?: string } {
  if (i.de || i.ate) return { ...(i.de && { de: i.de }), ...(i.ate && { ate: i.ate }) };
  const mes = mesAtual(agora);
  switch (i.periodo) {
    case "mes": return { mes };
    case "mes_passado": return { mes: mesVizinho(mes, -1) };
    case "ano_passado": { const a = Number(mes.slice(0, 4)) - 1; return { de: `${a}-01-01`, ate: `${a}-12-31` }; }
    case undefined: return {};
    default: return { periodo: i.periodo };
  }
}
