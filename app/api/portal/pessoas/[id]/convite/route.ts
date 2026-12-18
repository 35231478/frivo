import { NextRequest, NextResponse } from "next/server";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { ehFalha, reenviarConvite } from "@/lib/portal/pessoas-server";
import { portaDasPessoas, respostaDaFalha } from "@/lib/portal/pessoas-api";

type Params = { params: Promise<{ id: string }> };

/** Reenvia o convite (link novo; o anterior deixa de valer). Para quem está inativo, reativa se houver vaga */
export async function POST(req: NextRequest, { params }: Params) {
  const p = await portaDasPessoas();
  if ("resposta" in p) return p.resposta;
  const { id } = await params;
  const r = await reenviarConvite(p.user, id, urlBasePublica(req.nextUrl.origin));
  return ehFalha(r) ? respostaDaFalha(r) : NextResponse.json(r);
}
