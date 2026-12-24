import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { respostaFoto, validarFoto } from "@/lib/anexos-server";
import { fotoDoUsuario } from "@/lib/usuario/foto-server";

/**
 * A foto do próprio usuário logado, como imagem (menu lateral e cabeçalho): a do perfil ou, sem ela, a da ficha do
 * colaborador com o mesmo e-mail (lib/usuario/foto-server). Só a da própria sessão; o tipo sai dos bytes.
 */
export async function GET() {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  return respostaFoto(await fotoDoUsuario(session.user!.empresaId, session.user!.id));
}

// Recebe a imagem como data URL (jpg/png). O client já redimensiona p/ ~256px,
// então o payload é pequeno; ainda assim limitamos por segurança (~700 KB base64).
const schema = z.object({
  imagem: z.string().max(700_000, "Imagem muito grande"),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ erro: parsed.error.errors[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  }
  // O tipo é decidido pelos BYTES (HTML/SVG disfarçado é recusado); grava o data URL normalizado
  const foto = validarFoto(parsed.data.imagem);
  if (!foto.ok) return NextResponse.json({ erro: foto.erro }, { status: 400 });
  parsed.data.imagem = foto.arquivo.conteudo;

  await prisma.usuario.update({
    where: { id: session.user.id },
    data: { avatar: parsed.data.imagem },
  });

  return NextResponse.json({ ok: true, avatar: parsed.data.imagem });
}

/** CE-16: remove a foto do perfil. O menu volta à foto da ficha do colaborador, se houver, ou às iniciais */
export async function DELETE() {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  await prisma.usuario.updateMany({ where: { id: session.user!.id, empresaId: session.user!.empresaId }, data: { avatar: null } });
  return NextResponse.json({ ok: true, avatar: null });
}
