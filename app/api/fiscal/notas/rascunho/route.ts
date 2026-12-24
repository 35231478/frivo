import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroEmissao } from "@/lib/nfse/emissao-server";
import { MAX_TEXTO_RASCUNHO } from "@/lib/nfse/rascunho";
import { MAX_EMAILS_NOTA } from "@/lib/nfse/emails";
import { descartarRascunho, salvarRascunho } from "@/lib/nfse/rascunho-server";

/**
 * Rascunho da emissão da NFS-e (Frente F, item 3b). Financeiro › Fiscal, como o "Emitir"; empresa da sessão.
 *   PUT    { medicaoId, discriminacoes, emails? }  guarda as descrições e os e-mails da tela (não envia nada à prefeitura)
 *   DELETE ?medicaoId=…                   descarta o rascunho (a tela volta ao texto sugerido)
 * O rascunho volta na prévia da emissão (GET /api/fiscal/notas?previa=1).
 */
const schema = z.object({
  medicaoId: z.string().min(1).max(40),
  discriminacoes: z.record(z.string().max(500), z.string().max(MAX_TEXTO_RASCUNHO)),
  emails: z.array(z.string().max(254)).max(MAX_EMAILS_NOTA).optional(),
}).strict();

function erro(e: unknown) {
  if (e instanceof ErroEmissao) return NextResponse.json({ erro: e.message }, { status: e.status });
  throw e;
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  try {
    const rascunho = await salvarRascunho({ id: user.id, empresaId: user.empresaId }, parsed.data.medicaoId, parsed.data.discriminacoes, parsed.data.emails);
    return NextResponse.json({ rascunho });
  } catch (e) { return erro(e); }
}

export async function DELETE(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const medicaoId = req.nextUrl.searchParams.get("medicaoId");
  if (!medicaoId || medicaoId.length > 40) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  try {
    await descartarRascunho(guard.session.user!.empresaId, medicaoId);
    return NextResponse.json({ ok: true });
  } catch (e) { return erro(e); }
}
