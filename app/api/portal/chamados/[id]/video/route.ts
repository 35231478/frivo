import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getPortalSession } from "@/lib/auth-portal";
import { prisma } from "@/lib/prisma";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { escopoDasOs } from "@/lib/portal-server";
import { nomeSeguro } from "@/lib/anexos";
import { armazenamentoLigado } from "@/lib/arquivos/armazenamento";
import { apagarPartes, guardarParte, juntarPartes } from "@/lib/arquivos/partes";
import { criarComArquivo, guardar, respostaDoArquivo } from "@/lib/arquivos/servidor";
import { conferirBloqueio, registrarTentativa } from "@/lib/acesso/limite";
import { agendarPush, notificarRespostaPortal } from "@/lib/push/eventos";
import {
  ENVIO_VALIDO, MARCA_VIDEO, MSG_VIDEO_DESLIGADO, MSG_VIDEO_GRANDE, MSG_VIDEO_INCOMPLETO, MSG_VIDEO_TIPO, VIDEO_MAX_BYTES, VIDEO_MAX_PARTES, VIDEO_PARTE_BYTES, tipoDeVideo,
} from "@/lib/portal/video";
import { abrirEnvio, envioAberto } from "@/lib/portal/limite-video-server";

type Params = { params: Promise<{ id: string }> };
/** Montar o vídeo (ler as partes, conferir e gravar) leva mais que uma rota comum */
export const maxDuration = 60;

const erro = (mensagem: string, status: number) => NextResponse.json({ erro: mensagem }, { status });

/** O chamado do contato (a mesma regra da página): só OS do cliente da sessão e dentro dos locais dele */
async function chamadoDoContato(params: Params["params"]) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return { resposta: erro("Sessão encerrada. Entre de novo.", 401) };
  if (sessao.user.trocarSenha) return { resposta: erro(MSG_TROCA_PENDENTE_PORTAL, 403) };
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return { resposta: semModulo };
  const p = sessao.user.permissoes;
  if (!p?.verOS && !p?.abrirChamados) return { resposta: erro("Sem permissão para ver os chamados. Fale com a empresa.", 403) };
  const { empresaId, clienteId } = sessao.user;
  const { id } = await params;
  const os = await prisma.ordemServico.findFirst({ where: { id, empresaId, clienteId, ...escopoDasOs(sessao.user) }, select: { id: true, status: true } });
  if (!os) return { resposta: erro("Chamado não encontrado. Atualize a página.", 404) };
  return { os, empresaId, clienteId, contatoId: sessao.user.id, autor: sessao.user.name?.trim() || sessao.user.clienteNome || "Cliente" };
}

/**
 * POST /api/portal/chamados/[id]/video?envio=&parte=&partes=&nome= — o cliente envia um VÍDEO do problema, em partes de
 * até 3 MB (corpo: os bytes da parte). Reenviar a mesma parte, ou a última depois de pronta, não duplica nada. Com a
 * última, o vídeo é montado, conferido pelo conteúdo e entra nos anexos da OS; a empresa recebe o aviso.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const c = await chamadoDoContato(params);
  if (c.resposta) return c.resposta;
  const { os, empresaId, clienteId, contatoId, autor } = c;
  if (os.status === "CANCELADA") return erro("Este chamado foi cancelado e não recebe vídeo.", 409);
  if (!(await armazenamentoLigado())) return erro(MSG_VIDEO_DESLIGADO, 409);

  const q = req.nextUrl.searchParams;
  const envio = q.get("envio") ?? "", parte = Number(q.get("parte")), partes = Number(q.get("partes"));
  if (!ENVIO_VALIDO.test(envio) || !Number.isInteger(parte) || !Number.isInteger(partes) || parte < 0 || partes < 1 || parte >= partes) return erro("Dados inválidos. Confira os campos e tente de novo.", 400);
  if (partes > VIDEO_MAX_PARTES) return erro(MSG_VIDEO_GRANDE, 413);

  const clientId = `${MARCA_VIDEO}${contatoId}:${os.id}:${envio}`;
  const gravado = () => prisma.osAnexo.findFirst({ where: { clientId, ordemServicoId: os.id }, select: { id: true } });
  const pronto = await gravado();
  if (pronto) return NextResponse.json({ id: pronto.id, repetido: true });

  if (Number(req.headers.get("content-length") ?? 0) > VIDEO_PARTE_BYTES) return erro(MSG_VIDEO_GRANDE, 413);
  const bytes = new Uint8Array(await req.arrayBuffer().catch(() => new ArrayBuffer(0)));
  if (!bytes.length) return erro("Vídeo vazio.", 400);
  if (bytes.length > VIDEO_PARTE_BYTES) return erro(MSG_VIDEO_GRANDE, 413);
  if (parte === 0) {
    if (!tipoDeVideo(bytes)) return erro(MSG_VIDEO_TIPO, 400);
    const bloqueio = await conferirBloqueio("PORTAL_VIDEO", { usuarioId: contatoId });
    if (bloqueio.bloqueado) return erro(`Muitos vídeos em sequência. Tente de novo em ${bloqueio.minutos} min.`, 429);
    await registrarTentativa("PORTAL_VIDEO", { usuarioId: contatoId });
    const vaga = await abrirEnvio({ empresaId, clienteId, contatoId, ordemServicoId: os.id, clientId, partes });
    if (!vaga.ok) return erro(vaga.erro, 429);
  } else if (!(await envioAberto(clientId, partes))) return NextResponse.json({ erro: MSG_VIDEO_INCOMPLETO, recomecar: true }, { status: 409 });
  if (!(await guardarParte(empresaId, clientId, parte, bytes))) return erro("O vídeo não foi enviado. Tente de novo.", 503);
  if (parte < partes - 1) return NextResponse.json({ recebida: parte });

  const video = await juntarPartes(empresaId, clientId, partes);
  if (!video) return NextResponse.json({ erro: MSG_VIDEO_INCOMPLETO, recomecar: true }, { status: 409 });
  const tipo = tipoDeVideo(video);
  if (!tipo || video.length > VIDEO_MAX_BYTES) {
    await apagarPartes(empresaId, clientId, partes);
    return tipo ? erro(MSG_VIDEO_GRANDE, 413) : erro(MSG_VIDEO_TIPO, 400);
  }
  const g = await guardar(empresaId, "os-anexo", video, tipo);
  if (!g.ok) return erro("O vídeo não foi enviado. Tente de novo.", 503);

  // O Histórico pede um usuário: o gestor da empresa é só o dono técnico do registro (o texto diz quem enviou)
  const gestor = await prisma.usuario.findFirst({ where: { empresaId, ativo: true, role: { in: ["ADMIN", "GERENTE"] } }, select: { id: true }, orderBy: { criadoEm: "asc" } })
    ?? await prisma.usuario.findFirst({ where: { empresaId, ativo: true }, select: { id: true } });
  let anexoId: string;
  try {
    const criado = await criarComArquivo([g], () => prisma.$transaction(async (tx) => {
      const a = await tx.osAnexo.create({
        data: { ordemServicoId: os.id, clientId, nome: nomeSeguro(q.get("nome") || "video.mp4"), tipo, tamanho: video.length, legenda: `Vídeo enviado por ${autor}`.slice(0, 120), conteudo: "", chaveArquivo: g.chave, sha256: g.sha256 },
        select: { id: true },
      });
      await tx.portalVideoEnvio.updateMany({ where: { clientId }, data: { concluidoEm: new Date() } });
      // Na conversa do chamado: é por ela que o vídeo aparece no sino e na ficha da OS
      await tx.osComentarioExterno.create({
        data: { empresaId, ordemServicoId: os.id, usuarioId: null, autorNome: autor, texto: "Enviou um vídeo.", destinatarios: [], doCliente: true, contatoClienteId: contatoId },
      });
      if (gestor) await tx.osHistorico.create({ data: { ordemServicoId: os.id, usuarioId: gestor.id, acao: "Vídeo do cliente (portal)", detalhes: autor } });
      return a;
    }));
    anexoId = criado.id;
  } catch (e) {
    // Dois envios da última parte ao mesmo tempo: o id do envio é único, e vale o que gravou primeiro
    const outro = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" ? await gravado() : null;
    if (!outro) throw e;
    return NextResponse.json({ id: outro.id, repetido: true });
  }
  await apagarPartes(empresaId, clientId, partes);
  // O vídeo que veio junto da abertura não avisa de novo: o "Chamado novo" acabou de sair
  if (q.get("abertura") !== "1") agendarPush(() => notificarRespostaPortal(empresaId, os.id, `video-${anexoId}`, "Enviou um vídeo"));
  return NextResponse.json({ id: anexoId }, { status: 201 });
}

/** GET ?anexo=<id> — o vídeo que o cliente enviou, para assistir no portal. Outro chamado ou anexo da equipe: 404 */
export async function GET(req: NextRequest, { params }: Params) {
  const c = await chamadoDoContato(params);
  if (c.resposta) return c.resposta;
  const a = await prisma.osAnexo.findFirst({
    where: { id: req.nextUrl.searchParams.get("anexo") ?? "", ordemServicoId: c.os.id, clientId: { startsWith: MARCA_VIDEO } },
    select: { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true },
  });
  return a ? respostaDoArquivo(c.empresaId, a, true) : erro("Vídeo não encontrado. Atualize a página.", 404);
}
