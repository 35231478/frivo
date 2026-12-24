import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { acumuladoDoIndice, INDICES_PUBLICADOS, type IndicePublicado } from "@/lib/contratos/indice-reajuste";

/** GET ?indice=IPCA|IGPM|INPC: o acumulado dos últimos 12 meses publicados (Banco Central), como sugestão do percentual */
export async function GET(req: Request) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const indice = new URL(req.url).searchParams.get("indice") as IndicePublicado;
  if (!INDICES_PUBLICADOS.includes(indice)) return NextResponse.json({ erro: "Índice inválido. Escolha outro." }, { status: 400 });
  const a = await acumuladoDoIndice(indice);
  return a ? NextResponse.json(a) : NextResponse.json({ erro: "O Banco Central não respondeu. Digite o percentual." }, { status: 502 });
}
