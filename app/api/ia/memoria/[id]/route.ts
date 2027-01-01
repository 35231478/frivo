import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { editarRegra, excluirRegra, type ResultadoMemoria } from "@/lib/ia/memoria-server";

/**
 * Memória da empresa (Configurações › Memória da empresa): corrigir e excluir uma regra.
 *   PUT { valor?, dito?, usar? }   muda o que a regra usa ou o nome dito; `usar` liga uma regra recusada
 *   DELETE                         exclui a regra e as correções que levaram a ela
 * Só "Configurações › Gerenciar", com o módulo Frivo IA ligado. A empresa é sempre a da sessão.
 */
async function quem() {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return { resposta: guard.resposta };
  const u = guard.session.user;
  const desligado = await exigirModuloNaApi(u.empresaId, MODULO_IA);
  return desligado ? { resposta: desligado } : { autor: { empresaId: u.empresaId, usuarioId: u.id } };
}
const responder = (r: ResultadoMemoria) => (r.ok ? NextResponse.json({ id: r.id }) : NextResponse.json({ erro: r.erro }, { status: r.status }));

const corpo = z.object({ valor: z.string().max(100).optional(), dito: z.string().max(60).optional(), usar: z.literal(true).optional() }).strict();

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const q = await quem();
  if (!q.autor) return q.resposta;
  const d = corpo.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return responder(await editarRegra(q.autor, (await params).id, d.data));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const q = await quem();
  return q.autor ? responder(await excluirRegra(q.autor, (await params).id)) : q.resposta;
}
