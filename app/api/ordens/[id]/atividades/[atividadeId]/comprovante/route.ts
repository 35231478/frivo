import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { guardaDoEnvio } from "@/lib/relatorio-envio/rotas";
import { linkDeCopiar } from "@/lib/relatorio-envio/server";
import { emailConfigAtiva, enviarEmail } from "@/lib/email";
import { destinatariosDaOs, whatsappParaAviso } from "@/lib/execucao/aviso-cliente";
import { MOTIVO_EMPRESA_SEM_EMAIL } from "@/lib/os/aviso-chegada";
import { whatsappLink } from "@/lib/utils";
import { linhasDoComprovante, passosDaVisita, temProva, textoDasFotos, textoDoComprovante, textoDoLugar } from "@/lib/os/comprovante-visita";
import { comprovanteDaVisita } from "@/lib/os/comprovante-visita-server";

type Params = { params: Promise<{ id: string; atividadeId: string }> };
const corpoSchema = z.object({ canal: z.enum(["email", "whatsapp", "copiar"]) }).strict();
const NAO_ACHEI = "Atividade não encontrada. Atualize a página.";
const ACAO = "Comprovante da visita enviado";

async function abrir(params: Params["params"], acao: "visualizar" | "enviarRelatorio") {
  const { id, atividadeId } = await params;
  const { ator, resposta } = await guardaDoEnvio(id, acao);
  if (!ator) return { resposta };
  const sessao = await auth(), u = sessao!.user!;
  const bloqueio = bloqueioPainelTecnico(sessao!);
  if (bloqueio) return { resposta: bloqueio };
  // A posição do aparelho só para quem vê o Mapa (Equipes › Gerenciar)
  const c = await comprovanteDaVisita(ator.empresaId, id, atividadeId, { verPosicao: pode(u.permissoes, "equipes", "gerenciar", u.role) });
  return c ? { id, atividadeId, ator, c } : { resposta: NextResponse.json({ erro: NAO_ACHEI }, { status: 404 }) };
}

/** "NINGUÉM FOI": a hora, o lugar e as fotos da visita numa tela só (lib/os/comprovante-visita). Ordens › Visualizar */
export async function GET(_: NextRequest, { params }: Params) {
  const a = await abrir(params, "visualizar");
  if (!a.c) return a.resposta!;
  const d = a.c.dados;
  return NextResponse.json({ ...d, passos: passosDaVisita(d), textoLugar: textoDoLugar(d), textoFotos: textoDasFotos(d), prova: temProva(d) }, { headers: { "Cache-Control": "private, no-store" } });
}

/** Manda o comprovante: e-mail aos contatos de OS, texto pronto no WhatsApp ou para copiar. Ordens › Enviar relatório ao cliente */
export async function POST(req: NextRequest, { params }: Params) {
  const a = await abrir(params, "enviarRelatorio");
  if (!a.c) return a.resposta!;
  const { id, atividadeId, ator, c: { dados, concluida } } = a;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos." }, { status: 400 });
  if (!temProva(dados)) return NextResponse.json({ erro: "Esta visita não tem registro de chegada, serviço nem foto." }, { status: 422 });
  const os = await prisma.ordemServico.findFirst({
    where: { id, empresaId: ator.empresaId },
    select: {
      id: true, numero: true, clienteId: true, unidadeId: true, empresa: { select: { nome: true, nomeFantasia: true } },
      cliente: { select: { id: true, nome: true, nomeFantasia: true, celular: true, emailReceberOs: true, emailsCopia: true } }, contatoOrigem: { select: { nome: true, email: true, whatsapp: true, ativo: true } },
    },
  });
  if (!os) return NextResponse.json({ erro: NAO_ACHEI }, { status: 404 });
  const link = concluida ? (await linkDeCopiar(ator, id, atividadeId, new URL(req.url).origin)).link : null;
  const texto = textoDoComprovante(dados, os.empresa.nomeFantasia?.trim() || os.empresa.nome, link);
  const registrar = (canal: string, para: string[]) => prisma.osHistorico.create({ data: { ordemServicoId: id, usuarioId: ator.usuarioId, acao: ACAO, detalhes: `"${dados.titulo}": por ${canal}`, alteracoes: { destinatarios: para } } });
  if (lido.data.canal === "copiar") return NextResponse.json({ texto });
  if (lido.data.canal === "whatsapp") {
    const numero = await whatsappParaAviso(os);
    if (!numero) return NextResponse.json({ erro: "O cliente não tem WhatsApp cadastrado. Copie o texto." }, { status: 422 });
    await registrar("WhatsApp", [`WhatsApp ${numero}`]);
    return NextResponse.json({ texto, whatsappUrl: whatsappLink(numero, texto) });
  }
  const dest = await destinatariosDaOs(os);
  if ("motivo" in dest) return NextResponse.json({ erro: `E-mail não enviado: ${dest.motivo}.` }, { status: 422 });
  if (!(await emailConfigAtiva(ator.empresaId))) return NextResponse.json({ erro: `E-mail não enviado: ${MOTIVO_EMPRESA_SEM_EMAIL}.` }, { status: 422 });
  const envio = await enviarEmail(ator.empresaId, {
    tipo: "COMPROVANTE_VISITA", para: dest.para, cc: dest.cc, referenciaId: id, referenciaTipo: "OrdemServico",
    variaveis: { cliente_nome: os.cliente.nomeFantasia?.trim() || os.cliente.nome, numero_os: os.numero, link_documento: link ?? "" }, dados: linhasDoComprovante(dados),
  }).catch((e) => { console.error("[comprovante da visita] falha ao enviar o e-mail", e); return { ok: false, erro: "erro inesperado" }; });
  if (!envio.ok) return NextResponse.json({ erro: `E-mail não enviado: ${envio.erro ?? "falha no envio"}.` }, { status: 502 });
  await registrar("e-mail", [dest.para, ...(dest.cc ?? [])]);
  return NextResponse.json({ para: dest.para });
}
