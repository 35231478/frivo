import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { osDaEmpresa } from "@/lib/os-server";
import { respostaDoArquivo, CACHE_ARQUIVO_FIXO_SEGUNDOS } from "@/lib/arquivos/servidor";
import { nomeEquipamento } from "@/lib/execucao/vinculos";
import { ehImagem } from "@/lib/os/galeria";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { excluirAnexo } from "@/lib/anexos-excluidos-server";

type Params = { params: Promise<{ id: string; anexoId: string }> };

/** Baixa o anexo (?inline=1 abre no navegador — só imagem comum/PDF; o resto é sempre download). */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, anexoId } = await params;
  // COM-1: "Ver só os próprios" → 404. SEG-17: o app do colaborador mostra as fotos da OS por aqui
  const foraDoEscopo = await escopoBarra("ordem", id, { appDoColaborador: true });
  if (foraDoEscopo) return foraDoEscopo;
  if (!(await osDaEmpresa(id, guard.session.user!.empresaId))) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });

  const anexo = await prisma.osAnexo.findFirst({ where: { id: anexoId, ordemServicoId: id } });
  if (!anexo) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

  // Do banco (data URL) ou do armazenamento (pela chave, só da empresa); o tipo servido vem dos bytes, não do gravado
  // O arquivo de um anexo não muda: o navegador guarda a foto já vista (a galeria não relê do banco a cada visita)
  return respostaDoArquivo(guard.session.user!.empresaId, anexo, req.nextUrl.searchParams.get("inline") === "1", { cacheSegundos: CACHE_ARQUIVO_FIXO_SEGUNDOS, miniatura: req.nextUrl.searchParams.get("tam") === "mini" });
}

/** Exclui a foto/documento enviado à OS (exige editar a OS; registra no histórico quem excluiu). */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id, anexoId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  if (!(await osDaEmpresa(id, session.user!.empresaId))) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });

  const anexo = await prisma.osAnexo.findFirst({
    where: { id: anexoId, ordemServicoId: id },
    select: { id: true, nome: true, tipo: true, legenda: true, equipamento: { select: { nome: true, marca: true, modelo: true } } },
  });
  if (!anexo) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });

  // ARQUIVOS FORA DO BANCO (Fase 1): apaga a linha, NÃO o arquivo no armazenamento — o que já foi referenciado nunca se
  // apaga nesta fase (dá para desfazer e conferir; a limpeza é decisão de uma fase futura)
  // A linha fica 30 dias em "Excluídos" (lib/anexos-excluidos-server). Dois cliques: só um exclui e registra
  if (!(await excluirAnexo({ origem: "OS", empresaId: session.user!.empresaId, donoId: id, anexoId, usuarioId: session.user!.id }))) return NextResponse.json({ erro: "Anexo não encontrado. Atualize a página." }, { status: 404 });
  // Quem excluiu fica no histórico (o usuário da sessão), com o que era a foto/documento
  const foto = ehImagem(anexo.tipo);
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: id, usuarioId: session.user!.id,
      acao: foto ? "Foto excluída" : "Documento excluído",
      detalhes: foto
        ? `${anexo.legenda ?? anexo.nome} — ${anexo.equipamento ? nomeEquipamento(anexo.equipamento) : "Geral da OS"}`
        : anexo.nome,
    },
  });
  return NextResponse.json({ ok: true });
}
