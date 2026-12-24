import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { osDaEmpresa } from "@/lib/os-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { MSG_TIPO_NAO_PERMITIDO, nomeSeguro } from "@/lib/anexos";
import { armazenamentoLigado } from "@/lib/arquivos/armazenamento";
import { apagarPartes, guardarParte, juntarPartes } from "@/lib/arquivos/partes";
import { criarComArquivo, guardar } from "@/lib/arquivos/servidor";
import { documentoDeAnexo, SELECT_ANEXO_GALERIA } from "@/lib/os/galeria-server";
import { ehVideo } from "@/lib/portal/video";
import {
  ENVIO_VALIDO, MSG_ANEXO_VAZIO, MSG_SEM_ARMAZENAMENTO, MSG_VIDEO_OS_GRANDE, PARTE_BYTES, PARTES_MAX, passouDoLimite, tipoDoAnexoGrande,
} from "@/lib/os/anexo-tamanho";

type Params = { params: Promise<{ id: string }> };
/** Montar o arquivo (ler as partes, conferir e gravar) leva mais que uma rota comum */
export const maxDuration = 60;

const erro = (mensagem: string, status: number) => NextResponse.json({ erro: mensagem }, { status });
const MSG_NAO_ENVIADO = "Não foi possível enviar o arquivo. Tente de novo.";

/**
 * POST /api/ordens/[id]/anexos/partes?envio=&parte=&partes=&nome= — o escritório anexa um VÍDEO (até 50 MB) ou um DOCUMENTO
 * grande (até 10 MB) à OS, em partes de até 3 MB (corpo: os bytes da parte). Reenviar a mesma parte, ou a última depois de
 * pronta, não duplica nada. Com a última, o arquivo é montado, conferido pelo conteúdo e entra nos anexos e no histórico.
 * A foto continua na rota de sempre (equipamento e legenda obrigatórios).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { empresaId, id: usuarioId } = guard.session.user!;
  const { id: osId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", osId); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  if (!(await osDaEmpresa(osId, empresaId))) return erro("OS não encontrada. Atualize a página.", 404);
  if (!(await armazenamentoLigado())) return erro(MSG_SEM_ARMAZENAMENTO, 409);

  const q = req.nextUrl.searchParams;
  const envio = q.get("envio") ?? "", parte = Number(q.get("parte")), partes = Number(q.get("partes"));
  const nome = nomeSeguro(q.get("nome") || "arquivo");
  if (!ENVIO_VALIDO.test(envio) || !Number.isInteger(parte) || !Number.isInteger(partes) || parte < 0 || partes < 1 || parte >= partes) return erro("Dados inválidos. Confira os campos e tente de novo.", 400);
  if (partes > PARTES_MAX) return erro(MSG_VIDEO_OS_GRANDE, 413);

  const clientId = `os-anexo:${usuarioId}:${osId}:${envio}`;
  const gravado = () => prisma.osAnexo.findFirst({ where: { clientId, ordemServicoId: osId }, select: SELECT_ANEXO_GALERIA });
  const pronto = await gravado();
  if (pronto) return NextResponse.json({ tipo: "documento", documento: documentoDeAnexo(osId, pronto), repetido: true });

  if (Number(req.headers.get("content-length") ?? 0) > PARTE_BYTES) return erro("Dados inválidos. Confira os campos e tente de novo.", 413);
  const bytes = new Uint8Array(await req.arrayBuffer().catch(() => new ArrayBuffer(0)));
  if (!bytes.length) return erro(MSG_ANEXO_VAZIO, 400);
  if (bytes.length > PARTE_BYTES) return erro("Dados inválidos. Confira os campos e tente de novo.", 413);
  if (parte === 0) {
    // Recusa já na primeira parte: o tipo pelos bytes e, no documento, a conta das partes contra o limite de 10 MB
    const tipo = tipoDoAnexoGrande(bytes, nome);
    if (!tipo) return erro(MSG_TIPO_NAO_PERMITIDO, 400);
    const grande = passouDoLimite(tipo, (partes - 1) * PARTE_BYTES);
    if (grande) return erro(grande, 413);
  }
  if (!(await guardarParte(empresaId, clientId, parte, bytes))) return erro(MSG_NAO_ENVIADO, 503);
  if (parte < partes - 1) return NextResponse.json({ recebida: parte });

  const arquivo = await juntarPartes(empresaId, clientId, partes);
  if (!arquivo) return NextResponse.json({ erro: "O arquivo chegou incompleto. Envie de novo.", recomecar: true }, { status: 409 });
  const tipo = tipoDoAnexoGrande(arquivo, nome);
  const grande = tipo ? passouDoLimite(tipo, arquivo.length) : null;
  if (!tipo || grande) {
    await apagarPartes(empresaId, clientId, partes);
    return tipo ? erro(grande!, 413) : erro(MSG_TIPO_NAO_PERMITIDO, 400);
  }
  const g = await guardar(empresaId, "os-anexo", arquivo, tipo);
  if (!g.ok) return erro(MSG_NAO_ENVIADO, 503);

  let anexo: NonNullable<Awaited<ReturnType<typeof gravado>>>;
  try {
    anexo = await criarComArquivo([g], () => prisma.$transaction(async (tx) => {
      const a = await tx.osAnexo.create({
        data: { ordemServicoId: osId, clientId, nome, tipo, tamanho: arquivo.length, criadoPorId: usuarioId, conteudo: "", chaveArquivo: g.chave, sha256: g.sha256, arquivoPendente: false },
        select: SELECT_ANEXO_GALERIA,
      });
      await tx.osHistorico.create({ data: { ordemServicoId: osId, usuarioId: usuarioId!, acao: ehVideo(tipo) ? "Vídeo adicionado" : "Documento adicionado", detalhes: nome } });
      return a;
    }));
  } catch (e) {
    // Dois envios da última parte ao mesmo tempo: o id do envio é único, e vale o que gravou primeiro
    const outro = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" ? await gravado() : null;
    if (!outro) throw e;
    return NextResponse.json({ tipo: "documento", documento: documentoDeAnexo(osId, outro), repetido: true });
  }
  await apagarPartes(empresaId, clientId, partes);
  return NextResponse.json({ tipo: "documento", documento: documentoDeAnexo(osId, anexo) }, { status: 201 });
}
