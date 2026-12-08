import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { municipiosDaUf, todosOsMunicipios } from "@/lib/municipios/municipios-server";
import { ufDaBusca } from "@/lib/municipios/municipios";

/**
 * Lista nacional de municípios (IBGE), para o campo de cidade: todos, ou os de uma UF (?uf=SP). Dado de referência,
 * igual para todas as empresas: basta estar logado. A lista não muda, então o navegador guarda por um dia (lista vazia
 * = a carga ainda não rodou: não guarda).
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  const ufPedida = req.nextUrl.searchParams.get("uf");
  const uf = ufDaBusca(ufPedida);
  if (ufPedida && !uf) return NextResponse.json({ erro: "UF inválida." }, { status: 400 });
  const lista = uf ? await municipiosDaUf(uf) : await todosOsMunicipios();
  return NextResponse.json(lista, {
    headers: { "Cache-Control": lista.length ? "private, max-age=86400" : "no-store" },
  });
}
