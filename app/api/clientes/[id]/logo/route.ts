import { NextRequest, NextResponse } from "next/server";
import { registrarAlteracaoClienteFora } from "@/lib/clientes/alteracoes-server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { validarArquivoUpload } from "@/lib/anexos-server";
import { TIPOS_IMAGEM } from "@/lib/anexos";
import { bytesDaImagem, CABECALHOS_IMAGEM_PREMIACAO } from "@/lib/desempenho/premiacoes-server";
import { podeVerClientes, podeVerFornecedores } from "@/lib/clientes/perfis";

type Params = { params: Promise<{ id: string }> };

const MAX_LOGO_SIZE = 2 * 1024 * 1024; // 2 MB

/** A imagem da logo, para a lista de clientes não carregar uma imagem inteira por linha. O endereço leva a data da mudança. */
export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const p = (m: Parameters<typeof pode>[1], a: Parameters<typeof pode>[2]) => pode(session.user!.permissoes, m, a, session.user!.role);
  if (!podeVerClientes(p) && !podeVerFornecedores(p)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const cliente = await prisma.cliente.findFirst({ where: { id: (await params).id, empresaId: session.user!.empresaId }, select: { logo: true } });
  const arquivo = cliente?.logo ? bytesDaImagem(cliente.logo) : null;
  if (!arquivo) return NextResponse.json({ erro: "Imagem não encontrada. Atualize a página." }, { status: 404 });
  return new NextResponse(new Uint8Array(arquivo.bytes), { headers: { "Content-Type": arquivo.tipo, "Cache-Control": "private, max-age=86400", ...CABECALHOS_IMAGEM_PREMIACAO } });
}

export async function PUT(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });

  // Corpo que não é formulário, ou texto no lugar do arquivo: 400 com o motivo, nunca erro do servidor
  const file = (await req.formData().catch(() => null))?.get("logo");

  if (!file || typeof file === "string") {
    return NextResponse.json({ erro: "Nenhum arquivo enviado." }, { status: 400 });
  }

  // Tipo decidido pelos BYTES (SVG/HTML disfarçado de imagem é recusado); grava o data URL normalizado
  const r = await validarArquivoUpload(file, {
    tipos: TIPOS_IMAGEM, tamanhoMax: MAX_LOGO_SIZE,
    mensagemTipo: "Envie apenas imagens (PNG, JPG, WEBP).",
  });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: 400 });
  const logo = r.arquivo.conteudo;

  await prisma.cliente.update({ where: { id }, data: { logo } });
  await registrarAlteracaoClienteFora(id, "ATUALIZADO", { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name }, cliente, { logo });

  return NextResponse.json({ logo });
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });

  await prisma.cliente.update({ where: { id }, data: { logo: null } });
  await registrarAlteracaoClienteFora(id, "ATUALIZADO", { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name }, cliente, { logo: null });
  return NextResponse.json({ ok: true });
}
