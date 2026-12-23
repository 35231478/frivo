/**
 * Fase 8: grava o uso de um serviço pago que antes não ficava em lugar nenhum (uso_servicos_frivo). Nunca derruba
 * quem chamou: sem a tabela (SQL ainda não aplicado) ou com o banco ocupado, o uso se perde e o serviço segue.
 */
import { prisma } from "@/lib/prisma";
import type { Tokens } from "@/lib/custos/itens";

/** Os itens que gravam aqui (lib/custos/itens.ts) */
export type ItemRegistrado = "leitura-foto" | "email-frivo";

export async function registrarUsoServico(p: { empresaId: string; item: ItemRegistrado; quantidade?: number; tokens?: Tokens }) {
  try {
    await prisma.usoServicoFrivo.create({
      data: {
        empresaId: p.empresaId, item: p.item, quantidade: p.quantidade ?? 1,
        tokensEntrada: p.tokens?.entrada ?? 0, tokensSaida: p.tokens?.saida ?? 0,
        tokensCacheLeitura: p.tokens?.cacheLeitura ?? 0, tokensCacheEscrita: p.tokens?.cacheEscrita ?? 0,
      },
    });
  } catch (e) {
    console.error("[custos] uso não gravado:", e instanceof Error ? e.message.slice(0, 200) : e);
  }
}
