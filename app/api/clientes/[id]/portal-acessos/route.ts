import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { limiteDoCliente, locaisDoCliente } from "@/lib/portal/limite-acessos-server";
import { registrarNoAcesso } from "@/lib/portal/historico-acesso-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Acessos por local (#607, PR 3; PC2-16): a aba Portal da ficha do cliente. GET = o limite (o da ficha ou o padrão),
 * quantos acessos estão em uso e os locais ativos do cliente. PATCH = trocar o limite (vazio volta ao padrão) e ligar
 * ou desligar a autogestão (#607, item e: o Administrador do cliente gerencia os Usuários de local pelo portal).
 */
export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const [limite, locais, cliente] = await Promise.all([
    limiteDoCliente(empresaId, id), locaisDoCliente(empresaId, id),
    prisma.cliente.findFirst({ where: { id, empresaId }, select: { portalAutogestao: true } }),
  ]);
  if (!limite) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ...limite, locais, autogestao: cliente?.portalAutogestao === true });
}

// Cada campo é opcional (manda-se o que mudou); `limite: null` volta ao padrão
const limiteSchema = z.object({
  limite: z.number({ invalid_type_error: "Informe um número." }).int("Informe um número inteiro.").min(1, "O limite é de pelo menos 1 acesso.").max(500, "O limite é de até 500 acessos.").nullable().optional(),
  autogestao: z.boolean().optional(),
}).refine((d) => d.limite !== undefined || d.autogestao !== undefined, { message: "Nada para salvar." });

export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const semPortal = await exigirModuloNaApi(empresaId, "portal");
  if (semPortal) return semPortal;

  const parsed = limiteSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campo: "limite" }, { status: 400 });
  const { limite, autogestao } = parsed.data;
  const antes = await prisma.cliente.findFirst({ where: { id, empresaId }, select: { portalLimiteAcessos: true, portalAutogestao: true } });
  // Por empresa: um id de cliente de outra empresa não muda nada (404)
  const { count } = await prisma.cliente.updateMany({
    where: { id, empresaId },
    data: { ...(limite !== undefined ? { portalLimiteAcessos: limite } : {}), ...(autogestao !== undefined ? { portalAutogestao: autogestao } : {}) },
  });
  if (!count) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  await registrarNoAcesso({ empresaId, clienteId: id }, { usuarioId: session.user!.id, nome: session.user!.name }, [
    ...(limite !== undefined && limite !== antes?.portalLimiteAcessos ? [{ acao: "TROCOU_LIMITE" as const, detalhe: limite === null ? "Padrão" : String(limite) }] : []),
    ...(autogestao !== undefined && autogestao !== antes?.portalAutogestao ? [{ acao: "AUTOGESTAO" as const, detalhe: autogestao ? "Ligado" : "Desligado" }] : []),
  ]);
  // Baixar o limite não tira o acesso de ninguém: só não entra ninguém novo até liberar vaga. Desligar a autogestão
  // não tira ninguém: só o Administrador deixa de ver "Pessoas" no portal
  const [situacao, cliente] = await Promise.all([
    limiteDoCliente(empresaId, id),
    prisma.cliente.findFirst({ where: { id, empresaId }, select: { portalAutogestao: true } }),
  ]);
  return NextResponse.json({ ...situacao, autogestao: cliente?.portalAutogestao === true });
}
