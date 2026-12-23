import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { empresaTemModulo } from "@/lib/modulos/catalogo";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { ErroFila, lerDocumento } from "@/lib/importacoes/servidor";

// A leitura de PDF e foto: até 2 tentativas de 55 s (uma fatura inteira demora mais que uma nota)
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/contas-pagar/importacoes/[id]/ler — lê o documento da fila (o mesmo "Ler documento" da Nova despesa) e grava
 * a leitura. XML sem IA; PDF e foto só com o módulo Frivo IA ligado (sem ele, o documento fica para preencher à mão).
 * A falha de leitura não é erro do pedido: volta em `erro` e fica na linha. Documento de outra empresa: 404.
 */
export async function POST(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const comIa = empresaTemModulo(await modulosDesligados(u.empresaId), MODULO_IA);
  try {
    return NextResponse.json(await lerDocumento(u.empresaId, u.id!, id, { comIa }));
  } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
