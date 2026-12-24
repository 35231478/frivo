import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { cancelarPedido, pedirFotos, situacaoDoPedido } from "@/lib/veiculos/pedido-fotos-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Fotos do veículo pelo app — "Pedir fotos ao responsável" (tela do veículo). Multiempresa: o veículo e o responsável
 * são da empresa da sessão (id de outra empresa = 404). Ver: "Veículos › Visualizar"; pedir e cancelar: a permissão
 * que já edita o veículo ("Veículos › Gerenciar"). O módulo Veículos desligado barra tudo (exigirPermissao).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("veiculos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const s = await situacaoDoPedido(guard.session.user.empresaId, id);
  if (!s) return NextResponse.json({ erro: "Veículo não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(s, { headers: { "Cache-Control": "private, no-store" } });
}

/** Cria o pedido para o responsável de agora (já aberto para ele: devolve o mesmo). Corpo opcional: { angulos } */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("veiculos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const corpo = (await req.json().catch(() => null)) as { angulos?: unknown } | null;
  const u = guard.session.user;
  const r = await pedirFotos({ empresaId: u.empresaId, usuarioId: u.id, veiculoId: id, angulos: Array.isArray(corpo?.angulos) ? corpo.angulos : null });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r.dados, { status: r.status });
}

/** "Cancelar pedido": o aberto deixa de valer e some do app */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("veiculos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const r = await cancelarPedido({ empresaId: guard.session.user.empresaId, veiculoId: id });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r.dados);
}
