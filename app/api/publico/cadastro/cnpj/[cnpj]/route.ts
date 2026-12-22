import { NextRequest, NextResponse } from "next/server";
import { ipDaRequisicao } from "@/lib/acesso/limite";
import { cadastroPublicoLigado, consultarCnpjDoCadastro } from "@/lib/cadastro-publico/servidor";

type Params = { params: Promise<{ cnpj: string }> };

/** Cadastro público: a Receita preenche razão social, e-mail e telefone (com limite por IP). */
export async function GET(req: NextRequest, { params }: Params) {
  if (!cadastroPublicoLigado()) return NextResponse.json({ erro: "Não encontrado." }, { status: 404 });
  const { cnpj } = await params;
  const r = await consultarCnpjDoCadastro(cnpj, ipDaRequisicao(req.headers));
  return r.ok ? NextResponse.json(r.dados) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
