import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { REPETIDA } from "@/lib/ao-mesmo-tempo/repetida";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { ErroTransferencia, transferirManual } from "@/lib/estoque/veiculos-server";

type Params = { params: Promise<{ veiculoId: string }> };

const schema = z.object({
  produtoId: z.string().min(1).max(64),
  quantidade: z.coerce.number().positive("A quantidade precisa ser maior que zero.").max(1_000_000),
  sentido: z.enum(["PARA_VEICULO", "PARA_ALMOXARIFADO"]),
  observacao: z.string().max(300).nullable().optional(),
  /** Outro lançamento igual de propósito (lib/ao-mesmo-tempo/repetida) */
  confirmarRepetida: z.boolean().optional(),
}).strict();

/**
 * Frente F, item 2: a transferência manual entre o almoxarifado e o veículo (Estoque › Gerenciar).
 *   POST { produtoId, quantidade, sentido: PARA_VEICULO | PARA_ALMOXARIFADO, observacao? } → 201 { id, criadoEm, saldoVeiculo }
 * O saldo da empresa não muda (o material continua da empresa); o do veículo sobe ou desce.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const semModulo = await exigirModuloNaApi(u.empresaId, "estoque");
  if (semModulo) return semModulo;
  const p = schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { veiculoId } = await params;
  try {
    const r = await transferirManual(u.empresaId, u.id, { veiculoId, ...p.data });
    return NextResponse.json(r, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof ErroTransferencia) return NextResponse.json({ erro: e.message, ...(e.repetida && REPETIDA) }, { status: e.status });
    throw e;
  }
}
