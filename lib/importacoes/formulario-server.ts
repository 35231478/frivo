/**
 * IMPORTAÇÕES — a Nova despesa e a Nova receita abertas pela fila (parcelar, ratear, repetir, reter impostos). As rotas
 * de criar conta recebem `importado` e, na MESMA transação em que a conta nasce, o lançamento sai da fila e o arquivo
 * vira anexo. Se ele já virou conta ou foi descartado, nada é gravado.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { ErroFila, ligarContaAoLancamento } from "@/lib/importacoes/servidor";
import type { LadoLancamento } from "@/lib/importacoes/lancamentos";

export const refImportadoSchema = z.object({ documentoId: z.string().min(1).max(50), lancamentoId: z.string().max(50).nullable().optional() });
export type RefImportado = z.infer<typeof refImportadoSchema>;

/** Sem `importado`, não faz nada (a Nova aberta em branco) */
export async function usarImportado(tx: Prisma.TransactionClient, p: { empresaId: string; usuarioId: string | null; importado: RefImportado | null | undefined; lado: LadoLancamento; contaId: string }) {
  if (p.importado) await ligarContaAoLancamento(tx, { empresaId: p.empresaId, usuarioId: p.usuarioId, ref: p.importado, lado: p.lado, contaId: p.contaId });
}

/** A recusa da fila vira a resposta da rota; outro erro segue */
export async function comRecusaDaFila(gravar: () => Promise<Response>): Promise<Response> {
  try { return await gravar(); } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
