import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardaDoAceite } from "@/lib/os/aceite-rotas";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ErroCompartilhar, compartilharOs, linkDaOsNoServidor, paraQuemVai, urlDoLink } from "@/lib/os/compartilhar-server";
import { lerCanal } from "@/lib/os/ficha/compartilhar";

const SEM_CACHE = { "Cache-Control": "private, no-store" };

/**
 * COMPARTILHAR A OS (OS igual ao Field, parte 6): o "Link da OS" para o cliente.
 *  - GET (OS › Visualizar): qual é o link (para Copiar) ou por que ainda não há; para quem pode enviar (OS › Editar),
 *    também para quem o e-mail vai;
 *  - POST { canal: "email" | "whatsapp" } (OS › Editar): manda por e-mail (o envio da empresa) ou devolve o WhatsApp
 *    com a mensagem pronta, e registra no histórico para quem foi.
 * Empresa da sessão, "Ver só os próprios" e o técnico só nas OS dele, como o aceite.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const { ator, resposta } = await guardaDoAceite(id, "visualizar");
  if (!ator) return resposta;
  if (!(await prisma.ordemServico.findFirst({ where: { id, empresaId: ator.empresaId }, select: { id: true } }))) {
    return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  }
  const [link, podeEnviar] = await Promise.all([linkDaOsNoServidor(ator.empresaId, id), exigirPermissao("ordens", "editar").then((g) => !g.erro)]);
  const para = podeEnviar && link.tipo !== "nenhum" ? await paraQuemVai(ator, id) : null;
  const corpo = link.tipo === "nenhum" ? { link: null, tipo: null, motivo: link.motivo } : { link: urlDoLink(new URL(req.url).origin, link), tipo: link.tipo, motivo: null };
  return NextResponse.json({ ...corpo, para }, { headers: SEM_CACHE });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const { ator, resposta } = await guardaDoAceite(id, "editar");
  if (!ator) return resposta;
  const canal = lerCanal((await req.json().catch(() => ({})))?.canal);
  if (!canal) return NextResponse.json({ erro: "Escolha e-mail ou WhatsApp." }, { status: 400 });
  try {
    return NextResponse.json(await compartilharOs(ator, id, new URL(req.url).origin, canal), { headers: SEM_CACHE });
  } catch (e) {
    if (e instanceof ErroCompartilhar) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
