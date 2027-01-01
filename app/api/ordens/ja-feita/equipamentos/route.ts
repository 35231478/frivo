import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { SEM_CACHE, portaDaLeitura } from "@/lib/os/ja-feita/guarda";

/** Os equipamentos do cliente, para escolher no cartão pelo app do técnico (lá, /api/equipamentos não abre). Só lê */
export async function GET(req: NextRequest) {
  const porta = await portaDaLeitura();
  if ("resposta" in porta) return porta.resposta;
  const clienteId = new URL(req.url).searchParams.get("clienteId"), { empresaId } = porta.ctx;
  if (!clienteId || !(await temModulo(empresaId, "equipamentos"))) return NextResponse.json([], { headers: SEM_CACHE });
  return NextResponse.json(await prisma.equipamento.findMany({
    where: { empresaId, ativo: true, unidade: { clienteId } },
    select: {
      id: true, nome: true, tipo: true, marca: true, modelo: true, capacidade: true, potencia: true, patrimonio: true, numeroSerie: true, setor: true, localizacao: true, ativo: true, unidadeId: true,
      unidade: { select: { id: true, nome: true } }, tipoEquipamento: { select: { id: true, nome: true } },
    },
    orderBy: { criadoEm: "desc" },
  }), { headers: SEM_CACHE });
}
