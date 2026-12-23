import { NextRequest, NextResponse, after } from "next/server";
import { exigirAdminEncerramento } from "@/lib/encerramento/guarda";
import { reativarConta } from "@/lib/encerramento/servidor";
import { enviarDoEncerramento } from "@/lib/encerramento/email";
import { regravarSessaoAtual } from "@/lib/acesso/sessao-cookie";

export const dynamic = "force-dynamic";

/** Reativar a conta em encerramento, em um clique: a empresa volta como estava (lib/encerramento/servidor) */
export async function POST(req: NextRequest) {
  const g = await exigirAdminEncerramento();
  if (!g.ok) return g.resposta;
  const r = await reativarConta({ empresaId: g.empresaId, usuario: g.usuario });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  const { empresaId, usuario } = g;
  after(() => enviarDoEncerramento(empresaId, { tipo: "reativada", por: usuario.nome }));
  const res = NextResponse.json({ ok: true }, { headers: { "Cache-Control": "private, no-store" } });
  await regravarSessaoAtual(req, res, (t) => ({ ...t, contaEncerrando: false }));
  return res;
}
