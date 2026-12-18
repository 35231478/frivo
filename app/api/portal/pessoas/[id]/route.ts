import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { locaisPessoaPortalSchema } from "@/lib/validations";
import { ehFalha, inativarPessoa, trocarLocaisDaPessoa } from "@/lib/portal/pessoas-server";
import { portaDasPessoas, respostaDaFalha } from "@/lib/portal/pessoas-api";

type Params = { params: Promise<{ id: string }> };

/** Troca os locais de um Usuário de local deste cliente */
export async function PATCH(req: NextRequest, { params }: Params) {
  const p = await portaDasPessoas();
  if ("resposta" in p) return p.resposta;
  const { id } = await params;
  const parsed = locaisPessoaPortalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const r = await trocarLocaisDaPessoa(p.user, id, parsed.data.locais, parsed.data.localPadrao);
  return ehFalha(r) ? respostaDaFalha(r) : NextResponse.json(r);
}

/** Inativa: o acesso sai e a vaga volta (o cadastro, o papel e os locais ficam, para reativar com um convite novo) */
export async function DELETE(_: NextRequest, { params }: Params) {
  const p = await portaDasPessoas();
  if ("resposta" in p) return p.resposta;
  const { id } = await params;
  const r = await inativarPessoa(p.user, id);
  return ehFalha(r) ? respostaDaFalha(r) : NextResponse.json(r);
}
