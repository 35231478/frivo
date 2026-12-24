import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroEmissao } from "@/lib/nfse/emissao-server";
import { MAX_EMAILS_NOTA } from "@/lib/nfse/emails";
import { destinosDaNota, enviarNotaPorEmail } from "@/lib/nfse/envio-email-server";

type Params = { params: Promise<{ id: string }> };

/**
 * "Enviar por e-mail" da NFS-e autorizada (Frente F, item 3b): o PDF e o XML em anexo. Financeiro › Fiscal; empresa da
 * sessão (outra = 404). Não fala com a prefeitura.
 *   GET                 os e-mails da nota (os da emissão; nas notas de antes, os de cobrança do cliente)
 *   POST { emails? }    envia; os e-mails da tela passam a ser os da nota
 */
const schema = z.object({ emails: z.array(z.string().max(254)).min(1).max(MAX_EMAILS_NOTA).optional() }).strict();

function erro(e: unknown) {
  if (e instanceof ErroEmissao) return NextResponse.json({ erro: e.message }, { status: e.status });
  throw e;
}

export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  try {
    const { emails } = await destinosDaNota(guard.session.user!.empresaId, id);
    return NextResponse.json({ emails });
  } catch (e) { return erro(e); }
}

export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  try {
    const r = await enviarNotaPorEmail(guard.session.user!.empresaId, id, parsed.data.emails);
    return NextResponse.json(r);
  } catch (e) { return erro(e); }
}
