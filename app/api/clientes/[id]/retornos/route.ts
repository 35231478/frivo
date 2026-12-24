import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { retornoSchema } from "@/lib/retornos/regras";
import { pode } from "@/lib/permissoes";
import { clienteTemContratoAtivo, criarRetorno, opcoesDoRetorno, retornosDoCliente } from "@/lib/retornos/servidor";

/**
 * RETORNO PROGRAMADO do cliente (a próxima manutenção combinada). GET: Retorno programado › visualizar.
 * POST: Retorno programado › gerenciar. Cliente de outra empresa: 404. Módulo desligado: 403 (exigirPermissao).
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("retornos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  // As opções do formulário (locais, equipamentos e serviços) só para quem pode combinar
  const gerencia = pode(guard.session.user!.permissoes, "retornos", "gerenciar", guard.session.user!.role);
  const [retornos, comContrato, opcoes] = await Promise.all([
    retornosDoCliente(empresaId, id), clienteTemContratoAtivo(empresaId, id), gerencia ? opcoesDoRetorno(empresaId, id) : null,
  ]);
  return NextResponse.json({ retornos, comContrato, opcoes });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("retornos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const u = guard.session.user!;
  const parsed = retornoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const r = await criarRetorno({ empresaId: u.empresaId, nome: u.name ?? "Usuário" }, id, parsed.data);
  if (!r.ok) return r.campo ? erroNoCampo(r.campo, r.erro, r.status) : NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r.retorno, { status: 201 });
}
