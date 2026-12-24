import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { decodificarDataUrl, validarArquivoUpload } from "@/lib/anexos-server";
import { camposDoArquivo, criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { limparLegenda } from "@/lib/os/galeria";
import {
  MAX_ANEXOS_ORCAMENTO, MSG_LIMITE_ANEXOS, MSG_SO_RASCUNHO, SELECT_ANEXO_ORCAMENTO,
  orcamentoParaAnexos, ordenarAnexos, proximaOrdem, tipoAnexoPorMime,
} from "@/lib/orcamentos/anexos-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { anexoRepetido } from "@/lib/anexos-excluidos-server";
import { MSG_HEIC_NAO_ABRE } from "@/lib/anexos";

type Params = { params: Promise<{ id: string }> };

/** Anexos da proposta (só metadados; o arquivo é servido em /anexos/[anexoId]). */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("orcamentos", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const orc = await orcamentoParaAnexos(empresaId, id);
  if (!orc) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
  const anexos = await prisma.orcamentoAnexo.findMany({ where: { orcamentoId: id, empresaId }, select: SELECT_ANEXO_ORCAMENTO });
  return NextResponse.json(ordenarAnexos(anexos), { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * Envia um arquivo para a proposta (datasheet, catálogo, foto). Tipo decidido pelos BYTES (bloqueia
 * HTML/SVG/scripts); imagem vira FOTO (registro fotográfico do documento), o resto ARQUIVO.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const empresaId = session.user!.empresaId;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const orc = await orcamentoParaAnexos(empresaId, id);
  if (!orc) return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
  if (orc.status !== "RASCUNHO") return NextResponse.json({ erro: MSG_SO_RASCUNHO }, { status: 409 });
  if (orc._count.anexos >= MAX_ANEXOS_ORCAMENTO) return NextResponse.json({ erro: MSG_LIMITE_ANEXOS }, { status: 400 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("arquivo");
  if (!(file instanceof File)) return NextResponse.json({ erro: "Nenhum arquivo enviado." }, { status: 400 });
  const v = await validarArquivoUpload(file);
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  // A foto vai no documento do cliente: a HEIC não abre no navegador dele nem entra no PDF (a tela converte antes)
  if (v.arquivo.tipo === "image/heic") return NextResponse.json({ erro: MSG_HEIC_NAO_ABRE }, { status: 400 });
  const igual = await anexoRepetido("ORCAMENTO", empresaId, id, v.arquivo);
  if (igual) return NextResponse.json({ ...(await prisma.orcamentoAnexo.findUnique({ where: { id: igual }, select: SELECT_ANEXO_ORCAMENTO })), repetido: true });

  // Fotos fora do banco (b): o arquivo vai para o armazenamento e o banco guarda só a chave; sem armazenamento (ou se
  // falhar agora), fica no banco como antes, marcado para migrar. Se a linha não for criada, o arquivo é apagado.
  const g = await guardar(empresaId, "orcamento-anexo", decodificarDataUrl(v.arquivo.conteudo) ?? new Uint8Array(), v.arquivo.tipo);
  const anexo = await criarComArquivo([g.ok ? g : null], async () => prisma.orcamentoAnexo.create({
    data: {
      empresaId, orcamentoId: id, tipo: tipoAnexoPorMime(v.arquivo.tipo), nome: v.arquivo.nome, mime: v.arquivo.tipo,
      tamanho: v.arquivo.tamanho, legenda: limparLegenda(form!.get("legenda")),
      ordem: await proximaOrdem(id), criadoPorId: session.user!.id, ...camposDoArquivo(g, v.arquivo.conteudo),
    },
    select: SELECT_ANEXO_ORCAMENTO,
  }));
  return NextResponse.json(anexo, { status: 201 });
}
