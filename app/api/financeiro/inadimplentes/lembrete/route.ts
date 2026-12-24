import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { registrarLembreteCliente } from "@/lib/financeiro/inadimplentes-server";
import { MSG_INADIMPLENTES } from "@/lib/financeiro/inadimplentes";

const corpo = z.object({
  clienteId: z.string().min(1),
  contas: z.array(z.string().min(1)).max(500),
  canal: z.enum(["whatsapp", "email"]),
  enviar: z.boolean().optional(),
});

/**
 * Enviar lembrete (Inadimplentes): registra a cobrança nas contas escolhidas do cliente. O WhatsApp quem abre é a tela;
 * o e-mail sai pelo Frivo (`enviar`, com o e-mail da empresa ativo) ou, sem ele, pelo programa que a tela abre. A permissão do Contas a receber; conta de outra empresa ou de outro
 * cliente não conta.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const d = corpo.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (!d.data.contas.length) return NextResponse.json({ erro: MSG_INADIMPLENTES.nadaEscolhido }, { status: 400 });
  const { registradas, para, erro } = await registrarLembreteCliente({
    empresaId: guard.session.user.empresaId, usuarioId: guard.session.user.id, ...d.data,
  });
  if (erro) return NextResponse.json({ erro }, { status: 422 });
  if (!registradas) return NextResponse.json({ erro: "Nenhuma dessas contas está em aberto." }, { status: 404 });
  return NextResponse.json({ registradas, ...(para && { para }) });
}
