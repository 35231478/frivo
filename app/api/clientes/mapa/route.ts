import { BUSCA_SEM_ACENTO } from "@/lib/busca-sem-acento";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { whereClientes } from "@/lib/listas/filtros";
import { pontosDoMapaDeClientes } from "@/lib/clientes/mapa";

/**
 * O "Mapa" da lista de clientes (como no Field): os locais com coordenada dos clientes que a lista mostra, com os
 * mesmos filtros do endereço (busca, segmento, inadimplentes, inativos). Só leitura, só da empresa da sessão.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const { permissoes, role, empresaId } = session.user!;
  if (!pode(permissoes, "clientes", "visualizar", role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams.entries());
  const { where } = whereClientes(empresaId, sp, sp.busca ? await BUSCA_SEM_ACENTO.clientes(empresaId, sp.busca) : []);
  const clientes = await prisma.cliente.findMany({
    where,
    select: {
      id: true, nome: true, nomeFantasia: true,
      unidades: { where: { ativo: true }, select: { id: true, nome: true, principal: true, logradouro: true, numero: true, bairro: true, cidade: true, estado: true, latitude: true, longitude: true } },
    },
    take: 2000,
  });
  return NextResponse.json(pontosDoMapaDeClientes(clientes));
}
