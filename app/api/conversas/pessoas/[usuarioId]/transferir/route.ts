import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pessoasDaEmpresa, podeConversas } from "@/lib/chat/pessoas-servidor";
import { MSG_SEM_CONVERSA, MSG_SEM_PERMISSAO_CONVERSAS } from "@/lib/chat/regras";
import { guardaEscritorio, SEM_CACHE } from "@/lib/chat/rotas-server";
import { MOTIVO_MAX, transferirConversa } from "@/lib/chat/setores-servidor";
import { agendarPush, notificarTransferencia } from "@/lib/push/eventos";

type Params = { params: Promise<{ usuarioId: string }> };

const corpo = z.object({
  /** De onde: a conversa principal (null) ou um setor */
  deSetorId: z.string().min(1).max(64).nullable(),
  /** Para onde: a principal (null) ou um setor ativo */
  paraSetorId: z.string().min(1).max(64).nullable(),
  motivo: z.string().max(MOTIVO_MAX, `No máximo ${MOTIVO_MAX} caracteres.`).optional(),
}).strict();

/**
 * POST /api/conversas/pessoas/[usuarioId]/transferir { deSetorId, paraSetorId, motivo? } — CHAT-2 (PR B): passa a
 * conversa de um técnico de um canal para outro (a principal ou um setor). Pede "Conversas › Enviar"; de um setor, só
 * quem o atende (ou o admin). Registra de/para/quem/quando; o aviso aparece nas duas conversas; quem atende o setor de
 * destino recebe o aviso no celular. As mensagens antigas ficam onde estão.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const g = await guardaEscritorio("visualizar", [["conversas", "enviar"]]);
  if (g.resposta) return g.resposta;
  if (!podeConversas(g.quem, "enviar")) return NextResponse.json({ erro: MSG_SEM_PERMISSAO_CONVERSAS }, { status: 403 });
  const { usuarioId } = await params;
  const pessoa = (await pessoasDaEmpresa(g.quem.empresaId)).find((p) => p.usuarioId === usuarioId);
  if (!pessoa) return NextResponse.json({ erro: MSG_SEM_CONVERSA }, { status: 404 });
  const d = corpo.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ erro: d.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await transferirConversa({
    empresaId: g.quem.empresaId, usuarioId: g.quem.id, role: g.quem.role, dono: usuarioId,
    de: { setorId: d.data.deSetorId }, para: { setorId: d.data.paraSetorId }, motivo: d.data.motivo,
  });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  // D6: a transferência repetida (clique duplo) devolve a mesma, sem outro aviso no celular
  if (d.data.paraSetorId && r.status === 201) {
    const setorId = d.data.paraSetorId;
    agendarPush(() => notificarTransferencia({ empresaId: g.quem.empresaId, autorId: g.quem.id, dono: usuarioId, tecnico: pessoa.nome, setorId }));
  }
  return NextResponse.json({ aviso: r.dados.aviso }, { status: r.status, headers: SEM_CACHE });
}
