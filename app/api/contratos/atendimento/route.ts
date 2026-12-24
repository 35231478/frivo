import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { contratoDoChamado } from "@/lib/contratos/contrato-do-chamado-server";
import { rotuloContrato } from "@/lib/contratos/contrato-do-chamado";

/**
 * Portal rodada 2 (PR D): o contrato do atendimento de um cliente num local, pela regra única de
 * lib/contratos/contrato-do-chamado ("travado" com um só vigente, "escolher" com sugestão, "sem-contrato").
 * Usado pelo aceite na gaveta de Solicitações e pela tela Nova OS. Multiempresa: o cliente e o local têm de
 * ser da empresa da sessão (senão, 404). Módulo Contratos desligado: 403. Só leitura.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["ordens", "criar"], ["ordens", "editar"]]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  // Loja de Módulos: sem Contratos, a regra não existe (a Nova OS nem pergunta)
  const semModulo = await exigirModuloNaApi(empresaId, "contratos");
  if (semModulo) return semModulo;
  const { searchParams } = new URL(req.url);
  const clienteId = searchParams.get("clienteId") ?? "";
  const unidadeId = searchParams.get("unidadeId") || null;
  if (!clienteId || !(await prisma.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { id: true } })))
    return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  if (unidadeId && !(await prisma.unidade.findFirst({ where: { id: unidadeId, clienteId, empresaId }, select: { id: true } })))
    return NextResponse.json({ erro: "Endereço não encontrado para este cliente. Atualize a página." }, { status: 404 });

  const r = await contratoDoChamado(empresaId, clienteId, unidadeId);
  return NextResponse.json({ modo: r.modo, contratoId: r.contratoId, opcoes: r.opcoes.map((c) => ({ id: c.id, numero: rotuloContrato(c) })) });
}
