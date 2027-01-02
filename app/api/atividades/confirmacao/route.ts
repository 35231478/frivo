import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { MAX_LOTE_ATIVIDADES } from "@/lib/despacho/regras";
import { pedirConfirmacoes, previaDosPedidos } from "@/lib/visitas/confirmacao-server";

export const maxDuration = 60;

const id = z.string().min(1).max(40);
const idsSchema = z.array(id).min(1).max(MAX_LOTE_ATIVIDADES);
const corpoSchema = z.object({
  ids: idsSchema,
  canal: z.enum(["EMAIL", "WHATSAPP"]),
  /** "Enviar de novo": sem isto, a visita que já tem pedido fica como está */
  deNovo: z.boolean().optional(),
}).strict().refine((c) => c.canal === "EMAIL" || c.ids.length === 1);

/** "ordens › editar", de quem já agenda; o painel do técnico não pede confirmação */
async function quemPede() {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return { resposta: guard.resposta };
  const bloqueio = bloqueioPainelTecnico(guard.session);
  if (bloqueio) return { resposta: bloqueio };
  const u = guard.session.user!;
  return { ator: { empresaId: u.empresaId, usuarioId: u.id!, quem: u } };
}

/** Para quem vai cada pedido, antes de enviar. Não envia nada */
export async function GET(req: NextRequest) {
  const q = await quemPede();
  if (!q.ator) return q.resposta;
  const ids = idsSchema.safeParse([...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").filter(Boolean))]);
  if (!ids.success) return NextResponse.json({ erro: "Marque as visitas e tente de novo." }, { status: 400 });
  return NextResponse.json({ itens: await previaDosPedidos(q.ator, ids.data) }, { headers: { "Cache-Control": "private, no-store" } });
}

/**
 * PEDIR CONFIRMAÇÃO DA VISITA (lib/visitas/confirmacao): por e-mail, de uma ou de várias; por WhatsApp, a mensagem pronta de
 * uma visita. Cada visita volta com o resultado dela. De outra empresa ou fora do escopo = "não encontrada".
 */
export async function POST(req: NextRequest) {
  const q = await quemPede();
  if (!q.ator) return q.resposta;
  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const itens = await pedirConfirmacoes(q.ator, [...new Set(lido.data.ids)], lido.data.canal, { deNovo: lido.data.deNovo });
  return NextResponse.json({ itens });
}
