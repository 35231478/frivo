import { NextRequest, NextResponse } from "next/server";
import { guardaDoDono } from "@/lib/anotacoes/guarda";
import { anexarImagem } from "@/lib/anotacoes/imagens-servidor";

type Params = { params: Promise<{ id: string }> };

/**
 * ANOTAÇÕES INTERNAS — anexa UMA imagem à anotação (botão "Anexar imagem" ou Ctrl+V), em multipart: o campo
 * `arquivo` (já reduzido no navegador) e, se o navegador souber, `largura` e `altura`.
 *
 * Atrás da guarda do dono (403 para quem não é SUPER_ADMIN) e presa a (empresa, usuário) da SESSÃO: anotação de
 * outra empresa ou de outro dono → 404. Tipo pelos BYTES (400), acima de 2 MB (413), mais de 4 por anotação (400).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const g = await guardaDoDono();
  if (g.erro) return g.resposta;
  const { id } = await params;
  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!form || !(arquivo instanceof File)) return NextResponse.json({ erro: "Nenhuma imagem enviada." }, { status: 400 });
  const r = await anexarImagem(g.quem, id, arquivo, { largura: form.get("largura"), altura: form.get("altura") });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ imagem: r.imagem }, { status: 201 });
}
