import { NextResponse } from "next/server";
import { z } from "zod";
import { exigirAtendimento } from "@/lib/whatsapp/rota-atendimento";
import { painelDoCliente, vincularCliente } from "@/lib/whatsapp/cliente-server";

/** O cliente da conversa (o painel direito): quem é, os cadastros com o mesmo telefone, as OS */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const { id } = await params;
  const painel = await painelDoCliente(g.empresaId, g.papel, g.clientes, id);
  return painel ? NextResponse.json(painel) : NextResponse.json({ erro: "Conversa não encontrada. Atualize a página." }, { status: 404 });
}

const schema = z.object({
  clienteId: z.string().min(1).max(40).nullable(),
  contatoClienteId: z.string().min(1).max(40).nullable().optional(),
  guardarContato: z.boolean().optional(),
});

/** Vincular, trocar (clienteId) ou desvincular (clienteId: null) */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirAtendimento();
  if (g.erro) return g.resposta;
  const corpo = schema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  const { id } = await params;
  const r = await vincularCliente(g.empresaId, g.papel, g.clientes, id, corpo.data, g.nome);
  return r.ok ? NextResponse.json(r.painel) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
