import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { consultarCnpj } from "@/lib/cnpj/consulta";

type Params = { params: Promise<{ cnpj: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });

  const { cnpj } = await params;
  const r = await consultarCnpj(cnpj.replace(/\D/g, ""));
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
