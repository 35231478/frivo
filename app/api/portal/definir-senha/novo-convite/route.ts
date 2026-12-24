import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { conferirBloqueio, ipDaRequisicao, registrarTentativa } from "@/lib/acesso/limite";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { pedirNovoConvite } from "@/lib/portal/recuperacao";

/**
 * Pública: "Pedir novo convite" no link vencido ou trocado (#607, item c). Só com um link que o Frivo assinou, e o convite
 * vai sempre para o e-mail do contato, nunca para um e-mail digitado. O mesmo limite do "Esqueci minha senha", por IP e
 * por e-mail; link recusado conta como tentativa de link inválido.
 */
const schema = z.object({ token: z.string().min(1).max(2000) }).strict();
const MSG_BLOQUEIO = (min: number) => `Muitos pedidos seguidos. Aguarde ${min} min e tente de novo.`;

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Abra o link do e-mail de novo." }, { status: 400 });
  const ip = ipDaRequisicao(req.headers);
  const links = await conferirBloqueio("DEFINIR_SENHA", { ip });
  if (links.bloqueado) return NextResponse.json({ erro: MSG_BLOQUEIO(links.minutos) }, { status: 429 });

  const r = await pedirNovoConvite(parsed.data.token, urlBasePublica(req.nextUrl.origin), async (email) => {
    const b = await conferirBloqueio("ESQUECI_SENHA", { email, ip });
    if (b.bloqueado) return MSG_BLOQUEIO(b.minutos);
    await registrarTentativa("ESQUECI_SENHA", { email, ip });
    return null;
  });
  if (r.ok) return NextResponse.json({ ok: true, mensagem: r.mensagem });
  if (r.status === 400) await registrarTentativa("DEFINIR_SENHA", { ip });
  return NextResponse.json({ erro: r.erro }, { status: r.status });
}
