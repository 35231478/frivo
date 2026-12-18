import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { convitePessoaPortalSchema } from "@/lib/validations";
import { convidarPessoa, ehFalha, pessoasDoCliente } from "@/lib/portal/pessoas-server";
import { portaDasPessoas, respostaDaFalha } from "@/lib/portal/pessoas-api";

/** Pessoas no portal (#607, item c): os Usuários de local do cliente, os locais e o limite de acessos */
export async function GET() {
  const p = await portaDasPessoas();
  if ("resposta" in p) return p.resposta;
  return NextResponse.json(await pessoasDoCliente(p.user));
}

/** Convida um Usuário de local: o convite vai por e-mail, e o link volta para mandar também pelo WhatsApp */
export async function POST(req: NextRequest) {
  const p = await portaDasPessoas();
  if ("resposta" in p) return p.resposta;
  const parsed = convitePessoaPortalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const r = await convidarPessoa(p.user, parsed.data, urlBasePublica(req.nextUrl.origin));
  if (ehFalha(r)) return respostaDaFalha(r);
  return NextResponse.json(r, { status: 201 });
}
