import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/lib/auth-portal";
import { prisma } from "@/lib/prisma";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { escopoDasOs } from "@/lib/portal-server";
import { validarArquivoUpload, decodificarDataUrl } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { ANEXOS_MAX_COMENTARIO, TAMANHO_MAX_ANEXO_COMENTARIO, TEXTO_MAX_COMENTARIO, erroDoComentario } from "@/lib/os/ficha/comentarios-externos";
import { comentariosExternosDaOs } from "@/lib/os/comentarios-externos-server";
import { agendarPush, notificarRespostaPortal } from "@/lib/push/eventos";
import { conferirBloqueio, registrarTentativa } from "@/lib/acesso/limite";

type Params = { params: Promise<{ id: string }> };
const MSG_MUITAS_RESPOSTAS = (min: number) => `Muitas respostas em sequência. Tente de novo em ${min} min.`;

/**
 * POST /api/portal/chamados/[id]/comentarios (multipart) — OS igual ao Field, parte 16: o CLIENTE RESPONDE PELO PORTAL.
 * Texto e até 10 anexos de até 2 MB, as mesmas regras do comentário da equipe. Entra na comunicação externa da OS
 * (a aba Comentários do escritório), marcado como do cliente, com o nome do contato; vai para o Histórico e avisa o
 * escritório. Não manda e-mail (quem escreveu é o próprio cliente). Só OS do cliente da sessão (e do contato, sem
 * "Ver OS"), como a página do chamado; OS cancelada não recebe resposta. A conversa interna nunca passa por aqui.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  const p = sessao.user.permissoes;
  if (!p?.verOS && !p?.abrirChamados) return NextResponse.json({ erro: "Sem permissão para responder nos chamados." }, { status: 403 });
  const { empresaId, clienteId, id: contatoId } = sessao.user;
  const { id } = await params;
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId, clienteId, ...escopoDasOs(sessao.user) }, select: { id: true, status: true } });
  if (!os) return NextResponse.json({ erro: "Chamado não encontrado. Atualize a página." }, { status: 404 });
  if (os.status === "CANCELADA") return NextResponse.json({ erro: "Este chamado foi cancelado e não recebe mais respostas." }, { status: 409 });
  // SEG-29: 30 respostas por hora por contato (LIMITES.PORTAL_COMENTARIO); só a resposta gravada conta
  const bloqueio = await conferirBloqueio("PORTAL_COMENTARIO", { usuarioId: contatoId });
  if (bloqueio.bloqueado) return NextResponse.json({ erro: MSG_MUITAS_RESPOSTAS(bloqueio.minutos) }, { status: 429 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Revise os campos e tente de novo." }, { status: 400 });
  const texto = String(form.get("texto") ?? "").trim().slice(0, TEXTO_MAX_COMENTARIO + 1);
  const arquivos = form.getAll("anexos").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
  const erro = erroDoComentario(texto, arquivos.map((f) => ({ tamanho: f.size })));
  if (erro) return NextResponse.json({ erro }, { status: 400 });

  const validados = [];
  for (const f of arquivos.slice(0, ANEXOS_MAX_COMENTARIO)) {
    const v = await validarArquivoUpload(f, { tamanhoMax: TAMANHO_MAX_ANEXO_COMENTARIO });
    if (!v.ok) return NextResponse.json({ erro: `${f.name}: ${v.erro}` }, { status: 400 });
    validados.push(v.arquivo);
  }
  const guardados = await Promise.all(validados.map(async (a) => {
    const bytes = decodificarDataUrl(a.conteudo) ?? new Uint8Array();
    return { a, g: await guardar(empresaId, "os-anexo", bytes, a.tipo) };
  }));

  const autor = sessao.user.name?.trim() || sessao.user.clienteNome || "Cliente";
  // O Histórico pede um usuário: como no chamado novo do portal, o gestor da empresa é só o dono técnico do registro (o
  // texto diz quem escreveu). Sem usuário ativo, a resposta entra do mesmo jeito, sem a linha do Histórico.
  const gestor = await prisma.usuario.findFirst({ where: { empresaId, ativo: true, role: { in: ["ADMIN", "GERENTE"] } }, select: { id: true }, orderBy: { criadoEm: "asc" } })
    ?? await prisma.usuario.findFirst({ where: { empresaId, ativo: true }, select: { id: true } });
  const criado = await criarComArquivo(guardados.map((x) => (x.g.ok ? x.g : null)), () => prisma.$transaction(async (tx) => {
    const c = await tx.osComentarioExterno.create({
      data: {
        empresaId, ordemServicoId: os.id, usuarioId: null, autorNome: autor, texto, destinatarios: [], doCliente: true, contatoClienteId: contatoId,
        anexos: { create: guardados.map(({ a, g }) => ({ empresaId, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, ...camposDoArquivo(g, a.conteudo) })) },
      },
      select: { id: true },
    });
    if (gestor) await tx.osHistorico.create({
      data: {
        ordemServicoId: os.id, usuarioId: gestor.id, acao: "Resposta do cliente (portal)",
        detalhes: [`${autor}: ${texto.slice(0, 200)}`, guardados.length ? `${guardados.length} anexo${guardados.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · "),
      },
    });
    return c;
  }));

  await registrarTentativa("PORTAL_COMENTARIO", { usuarioId: contatoId });
  agendarPush(() => notificarRespostaPortal(empresaId, os.id, criado.id, texto));
  const [comentario] = (await comentariosExternosDaOs(empresaId, os.id, { contatoId })).filter((c) => c.id === criado.id);
  return NextResponse.json({ comentario }, { status: 201 });
}
