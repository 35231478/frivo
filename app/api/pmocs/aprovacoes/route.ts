import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { mesaDoRt } from "@/lib/pmoc-mesa-rt-server";

/** A mesa do RT: os meses encerrados dos planos dele (ou de todos, para o escritório). Só lê. */
export async function GET() {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  return NextResponse.json(await mesaDoRt(u.empresaId, u.tecnicoId ?? null), { headers: { "Cache-Control": "private, no-store" } });
}
