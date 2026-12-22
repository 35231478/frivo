import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { enviarLote } from "@/lib/nfse/lote-server";
import { limparDestinatarios } from "@/lib/nfse/lote";
import { PARAMS_PERIODO } from "@/lib/periodo";
import { guardaDoLote, respostaDoErro } from "@/lib/nfse/lote-rota";

export const maxDuration = 300;

const schema = z.object({
  /** Os parâmetros de período da tela (mes, de, ate, periodo, ref): só esses passam */
  periodo: z.record(z.string(), z.string().max(40)).default({}),
  para: z.union([z.string().max(1200), z.array(z.string().max(200)).max(20)]),
  mensagem: z.string().max(1000).optional().nullable(),
});

/**
 * Frente F, item 2: POST { periodo, para, mensagem? } = monta o zip do período e envia por e-mail (modelo "Notas
 * fiscais ao contador"), com o zip anexo. O registro do envio fica no email_log, com o período.
 */
export async function POST(req: NextRequest) {
  const guard = await guardaDoLote();
  if (guard.erro) return guard.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos." }, { status: 400 });
  const u = guard.session.user!;
  const sp = Object.fromEntries(Object.entries(parsed.data.periodo).filter(([k]) => Object.prototype.hasOwnProperty.call(PARAMS_PERIODO, k)));
  try {
    const r = await enviarLote(u.empresaId, { sp, para: limparDestinatarios(parsed.data.para), mensagem: parsed.data.mensagem, responderPara: u.email });
    return NextResponse.json(r);
  } catch (e) {
    return respostaDoErro(e);
  }
}
