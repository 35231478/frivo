/**
 * PROJETOS / OBRAS (D-55) — separar de uma vez o material da etapa inteira. Regras PURAS (sem banco, sem React).
 * Cada produto da planilha de custo na etapa: previsto − usado − já separado nas OS dela = o que ainda falta separar.
 * O sugerido é o que o estoque cobre; o que ele não cobre fica à vista em "Falta no estoque".
 */
import { z } from "zod";
import { MSG_OS_RESERVA, MSG_QUANTIDADE_RESERVA } from "@/lib/projetos/materiais";
import { lerNumero } from "@/lib/projetos/planilha";

const arred = (v: number) => Math.round(v * 1000) / 1000;

export interface ProdutoDaEtapa { produtoId: string; descricao: string; unidade: string; controlaEstoque: boolean; saldo: number; previsto: number; usado: number; separado: number }
export interface MaterialDaEtapa {
  produtoId: string; descricao: string; unidade: string; previsto: number; usado: number; separado: number;
  /** O que a etapa ainda usa e nenhuma OS dela separou */
  pendente: number;
  /** null = o produto não controla estoque: não há o que separar */
  emEstoque: number | null;
  sugerido: number;
  faltaNoEstoque: number;
}

export function materialDaEtapa(p: ProdutoDaEtapa): MaterialDaEtapa {
  const pendente = Math.max(0, arred(p.previsto - p.usado - p.separado));
  const emEstoque = p.controlaEstoque ? arred(p.saldo) : null;
  const sugerido = emEstoque === null ? 0 : Math.min(pendente, Math.max(0, emEstoque));
  return {
    produtoId: p.produtoId, descricao: p.descricao, unidade: p.unidade, previsto: arred(p.previsto), usado: arred(p.usado), separado: arred(p.separado),
    pendente, emEstoque, sugerido, faltaNoEstoque: emEstoque === null ? 0 : arred(pendente - sugerido),
  };
}

export const MSG_MAIS_QUE_A_ETAPA = (descricao: string, pendente: string) => `${descricao}: falta separar só ${pendente}.`;

export const separarEtapaSchema = z.object({
  ordemServicoId: z.string({ required_error: MSG_OS_RESERVA }).trim().min(1, MSG_OS_RESERVA),
  itens: z.array(z.object({
    produtoId: z.string().trim().min(1, "Escolha o material."),
    quantidade: z.union([z.number(), z.string()], { errorMap: () => ({ message: MSG_QUANTIDADE_RESERVA }) }).transform((v, ctx) => {
      const x = lerNumero(v);
      if (x === null || x <= 0 || x > 1e7) { ctx.addIssue({ code: "custom", message: MSG_QUANTIDADE_RESERVA }); return z.NEVER; }
      return arred(x);
    }),
  })).min(1, "Escolha pelo menos um material.").max(300)
    .refine((l) => new Set(l.map((i) => i.produtoId)).size === l.length, "Cada material aparece uma vez."),
});
export type SepararEtapaInput = z.infer<typeof separarEtapaSchema>;
