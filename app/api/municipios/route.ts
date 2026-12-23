import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { garantirTabelaUmaVez, municipiosDaUf, todosOsMunicipios } from "@/lib/municipios/municipios-server";
import { ufDaBusca } from "@/lib/municipios/municipios";

/**
 * Lista nacional de municípios (IBGE), para o campo de cidade: todos, ou os de uma UF (?uf=SP). Dado de referência,
 * igual para todas as empresas: basta estar logado. A lista vem do código e não muda: o navegador guarda por um dia.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const ufPedida = req.nextUrl.searchParams.get("uf");
  const uf = ufDaBusca(ufPedida);
  if (ufPedida && !uf) return NextResponse.json({ erro: "UF inválida. Confira o campo." }, { status: 400 });
  // A tabela no banco acompanha a lista do código (uma vez por processo; a rotina diária garante também)
  await garantirTabelaUmaVez();
  const lista = uf ? await municipiosDaUf(uf) : await todosOsMunicipios();
  return NextResponse.json(lista, { headers: { "Cache-Control": "private, max-age=86400" } });
}
