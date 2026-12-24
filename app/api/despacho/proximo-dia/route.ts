import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { chaveHojeBR } from "@/lib/fuso";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { proximoDiaUtil } from "@/lib/calendario/fila-de-visitas";

/** CHUVA: o próximo dia com expediente depois de `depois` (o dia das visitas marcadas), nunca antes de amanhã */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const hoje = chaveHojeBR(), pedido = req.nextUrl.searchParams.get("depois") ?? "";
  const depois = /^\d{4}-\d{2}-\d{2}$/.test(pedido) && !Number.isNaN(Date.parse(pedido)) && pedido > hoje ? pedido : hoje;
  return NextResponse.json({ dia: proximoDiaUtil(depois, await jornadaDaEmpresa(prisma, guard.session.user!.empresaId)) });
}
