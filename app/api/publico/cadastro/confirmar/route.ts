import { NextRequest, NextResponse } from "next/server";
import { ipDaRequisicao } from "@/lib/acesso/limite";
import { cadastroPublicoLigado, conferirLink, confirmarCadastro } from "@/lib/cadastro-publico/servidor";

const desligado = () => NextResponse.json({ erro: "Não encontrado." }, { status: 404 });

/** Cadastro público, passo 2: o que o link mostra antes de pedir a senha. */
export async function GET(req: NextRequest) {
  if (!cadastroPublicoLigado()) return desligado();
  const r = await conferirLink(req.nextUrl.searchParams.get("token"), ipDaRequisicao(req.headers));
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  const { ok: _ok, ...dados } = r;
  return NextResponse.json(dados);
}

/** Cria a senha: nascem a empresa, o 1º administrador e o teste grátis. A tela entra em seguida com a senha. */
export async function POST(req: NextRequest) {
  if (!cadastroPublicoLigado()) return desligado();
  const corpo = await req.json().catch(() => ({}));
  const r = await confirmarCadastro(corpo ?? {}, ipDaRequisicao(req.headers));
  if (!r.ok) return NextResponse.json({ erro: r.erro, ...(r.erros ? { campos: r.erros } : {}) }, { status: r.status });
  return NextResponse.json({ ok: true, email: r.email, destino: r.destino });
}
