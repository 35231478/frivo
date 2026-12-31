import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { validarArquivoUpload, decodificarDataUrl } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import {
  ANEXOS_MAX_COMENTARIO, TAMANHO_MAX_ANEXO_COMENTARIO, TEXTO_MAX_COMENTARIO, destinatariosEscolhidos, erroDoComentario,
} from "@/lib/os/ficha/comentarios-externos";
import { comentariosExternosDaOs, destinatariosDaOs, enviarComentarioAoCliente } from "@/lib/os/comentarios-externos-server";

type Params = { params: Promise<{ id: string }> };

/**
 * OS igual ao Field, parte 5 — a COMUNICAÇÃO EXTERNA da aba Comentários (a conversa com o cliente). GET: os comentários
 * e o "Comentar para" (os e-mails do cliente). O técnico não usa esta rota (modo técnico bloqueado).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const { empresaId, id: usuarioId } = guard.session.user;
  if (!(await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true } }))) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  const [comentarios, destinatarios] = await Promise.all([comentariosExternosDaOs(empresaId, id, usuarioId), destinatariosDaOs(empresaId, id)]);
  return NextResponse.json({ comentarios, destinatarios }, { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * POST (multipart): texto, para (um e-mail da lista ou "todos") e até 10 arquivos "anexos" de até 2 MB. Grava, manda o
 * e-mail ao cliente e registra no histórico com os destinatários. Sem e-mail configurado, o comentário fica (o cliente
 * vê no portal) e a resposta avisa.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return bloqueio;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id);
  if (foraDoEscopo) return foraDoEscopo;
  const { empresaId, id: usuarioId } = guard.session.user;
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId }, select: { id: true, numero: true, chamadoNumero: true, cliente: { select: { nome: true, nomeFantasia: true } } } });
  if (!os) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const texto = String(form.get("texto") ?? "").trim().slice(0, TEXTO_MAX_COMENTARIO + 1);
  const arquivos = form.getAll("anexos").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f);
  const erro = erroDoComentario(texto, arquivos.map((f) => ({ tamanho: f.size })));
  if (erro) return NextResponse.json({ erro }, { status: 400 });
  const opcoes = await destinatariosDaOs(empresaId, id);
  const para = destinatariosEscolhidos(opcoes, String(form.get("para") ?? ""));

  // Cada arquivo: o tipo pelo conteúdo (bloqueia HTML/SVG/scripts) e até 2 MB
  const validados = [];
  for (const f of arquivos.slice(0, ANEXOS_MAX_COMENTARIO)) {
    const v = await validarArquivoUpload(f, { tamanhoMax: TAMANHO_MAX_ANEXO_COMENTARIO });
    if (!v.ok) return NextResponse.json({ erro: `${f.name}: ${v.erro}` }, { status: 400 });
    validados.push(v.arquivo);
  }
  // Fora do banco, como os anexos da OS (sem armazenamento, fica no banco marcado para migrar)
  const guardados = await Promise.all(validados.map(async (a) => {
    const bytes = decodificarDataUrl(a.conteudo) ?? new Uint8Array();
    return { a, bytes, g: await guardar(empresaId, "os-anexo", bytes, a.tipo) };
  }));

  const autor = guard.session.user.name ?? "Equipe";
  const criado = await criarComArquivo(guardados.map((x) => (x.g.ok ? x.g : null)), () => prisma.$transaction(async (tx) => {
    const c = await tx.osComentarioExterno.create({
      data: {
        empresaId, ordemServicoId: id, usuarioId, autorNome: autor, texto, destinatarios: para,
        anexos: { create: guardados.map(({ a, g }) => ({ empresaId, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, ...camposDoArquivo(g, a.conteudo) })) },
      },
      select: { id: true },
    });
    await tx.osHistorico.create({
      data: {
        ordemServicoId: id, usuarioId, acao: "Comentário externo",
        detalhes: [texto.slice(0, 200), guardados.length ? `${guardados.length} anexo${guardados.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · "),
        alteracoes: { destinatarios: para },
      },
    });
    return c;
  }));

  const email = await enviarComentarioAoCliente(empresaId, {
    osId: id, numeroOs: os.chamadoNumero || os.numero, clienteNome: os.cliente?.nomeFantasia || os.cliente?.nome || "", autor, texto, para,
    anexos: guardados.map(({ a, bytes }) => ({ nome: a.nome, conteudo: bytes })),
  }).catch((e) => {
    // O detalhe do provedor fica no registro do servidor; a tela recebe a frase pronta
    console.error("[comentário externo] e-mail não enviado:", e);
    return { ok: false, erro: "O e-mail não foi enviado. Tente de novo." };
  });

  const [comentario] = (await comentariosExternosDaOs(empresaId, id, usuarioId)).filter((c) => c.id === criado.id);
  return NextResponse.json({ comentario, email: { enviado: email.ok, para, erro: email.ok ? null : email.erro ?? null } }, { status: 201 });
}
