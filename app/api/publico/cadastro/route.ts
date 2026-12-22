import { NextRequest, NextResponse } from "next/server";
import { ipDaRequisicao } from "@/lib/acesso/limite";
import { cadastroPublicoLigado, pedirCadastro } from "@/lib/cadastro-publico/servidor";

/** Cadastro público da empresa, passo 1: guarda o pedido e manda o link de confirmação (lib/cadastro-publico/servidor). */
export async function POST(req: NextRequest) {
  if (!cadastroPublicoLigado()) return NextResponse.json({ erro: "Não encontrado." }, { status: 404 });
  const corpo = await req.json().catch(() => null);
  const r = await pedirCadastro(corpo, ipDaRequisicao(req.headers));
  if (!r.ok) return NextResponse.json({ erro: r.erro, ...(r.erros ? { campos: r.erros } : {}) }, { status: r.status });
  return NextResponse.json({ ok: true, ...(r.linkDeTeste ? { linkDeTeste: r.linkDeTeste } : {}) });
}
