import { NextResponse } from "next/server";
import { exigirLocal, localDaEmpresa } from "@/lib/localizacoes/anexos-server";
import { historicoDoLocal } from "@/lib/localizacoes/alteracoes-server";

/** O Histórico do local: quem mudou o cadastro, com cada campo de e para. Só leitura. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirLocal("visualizar");
  if ("resposta" in g) return g.resposta;
  const { id } = await params;
  const local = await localDaEmpresa(g.usuario.empresaId, id);
  if (!local) return NextResponse.json({ erro: "Local não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ registros: await historicoDoLocal(g.usuario.empresaId, local) }, { headers: { "Cache-Control": "private, no-store" } });
}
