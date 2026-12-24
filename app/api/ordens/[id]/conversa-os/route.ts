import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoDaSessao } from "@/lib/tecnico/escopo";
import { comentarioSchema } from "@/lib/tecnico/comentarios";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { configConversaOs, conversaOsEscritorio, escreverNaConversaOs } from "@/lib/chat/conversa-os-servidor";
import { lerAte } from "@/lib/chat/rotas-server";

type Params = { params: Promise<{ id: string }> };
const MSG_APP = "No modo técnico, a conversa da OS é pelo app.";
const SEM_CACHE = { "Cache-Control": "private, no-store" };

/**
 * A26: GET /api/ordens/[id]/conversa-os[?ate=<mensagem>] — a conversa da OS entre as equipes (todos que tiveram
 * atividade na OS e o escritório). Ler marca como lida. Desligada na empresa: `{ ativa: false }` (a tela some).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  if (escopoDaSessao(guard.session).restrito) return NextResponse.json({ erro: MSG_APP }, { status: 403 });
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const empresaId = guard.session.user.empresaId;
  if (!(await configConversaOs(empresaId)).ativa) return NextResponse.json({ ativa: false, mensagens: [] }, { headers: SEM_CACHE });
  const r = await conversaOsEscritorio(empresaId, id, guard.session.user.id, new Date(), { ate: lerAte(req.url) });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  const { mensagens, estado, nome } = r.dados;
  return NextResponse.json({ ativa: true, nome, somenteLeitura: estado.somenteLeitura, diasLeitura: estado.diasLeitura, mensagens }, { headers: SEM_CACHE });
}

/** POST { clientId?, texto, foto?, miniatura?, respostaA? } — o escritório escreve na conversa da OS (quem edita a OS). */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  if (escopoDaSessao(guard.session).restrito) return NextResponse.json({ erro: MSG_APP }, { status: 403 });
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404 (antes de ler o corpo)
  if (foraDoEscopo) return foraDoEscopo;
  const bruto = await req.json().catch(() => null);
  const parsed = comentarioSchema.safeParse(bruto && typeof bruto === "object" ? { clientId: randomUUID().replace(/-/g, ""), ...bruto, canal: "OS" } : bruto);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await escreverNaConversaOs({ empresaId: guard.session.user.empresaId, usuarioId: guard.session.user.id, origem: "ESCRITORIO", osId: id, d: parsed.data });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  // `mensagem`: o mesmo nome da conversa da tela Conversas (o componente do escritório é um só)
  return NextResponse.json({ mensagem: r.dados.comentario }, { status: r.status });
}
