import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { destinatariosNfe, enviarNfePorEmail } from "@/lib/nfe/arquivos-nfe-server";

/**
 * NF-e de produto (PR5): o envio do DANFE e do XML ao cliente pelo PlugNotas (sandbox). GET devolve os e-mails
 * sugeridos (o contato de faturamento do cliente) e os últimos envios; POST envia. Financeiro › Emitir NF-e;
 * sempre a empresa da sessão.
 *
 *   GET  /api/fiscal/nfe/{id}/email
 *   POST /api/fiscal/nfe/{id}/email { para: "a@x.com, b@y.com" }
 */
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  try {
    return NextResponse.json(await destinatariosNfe(guard.session.user!.empresaId, id));
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

export async function POST(req: Request, { params }: Ctx) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const corpo = (await req.json().catch(() => null)) as { para?: unknown } | null;
  if (typeof corpo?.para !== "string") return NextResponse.json({ erro: "Informe ao menos um e-mail." }, { status: 400 });
  const { id } = await params;
  const user = guard.session.user!;
  try {
    return NextResponse.json(await enviarNfePorEmail(user.empresaId, id, user.id ?? null, corpo.para));
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
