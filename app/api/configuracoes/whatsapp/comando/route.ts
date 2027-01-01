import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { temModulo } from "@/lib/modulos/servidor";
import { desconectar, tabelasProntas } from "@/lib/whatsapp/comando/numero-server";
import { comandoAtivo, gravarComandoAtivo } from "@/lib/whatsapp/comando/regras";
import { contaDaEmpresa } from "@/lib/whatsapp/conta-server";
import { formatarTelefone } from "@/lib/whatsapp/telefone";

/**
 * Configurações › WhatsApp › Pedidos da equipe: a chave da empresa (nasce DESLIGADA) e os celulares conectados. Só
 * "Atendimento pelo WhatsApp › Gerenciar". A chave fica na `config` da conta; sem número conectado, 404.
 *  - GET: a chave, o que impede de ligar e os celulares. PUT { ativo }: liga ou desliga. DELETE { usuarioId }: desconecta.
 */
const MSG_SEM_CONTA = "Conecte o número antes.";

async function estado(empresaId: string, config: unknown) {
  const [pronto, ia] = await Promise.all([tabelasProntas(), temModulo(empresaId, MODULO_IA)]);
  const celulares = pronto ? await prisma.whatsappNumero.findMany({
    where: { empresaId, confirmadoEm: { not: null } }, orderBy: { confirmadoEm: "desc" }, select: { usuarioId: true, telefone: true, confirmadoEm: true, usuario: { select: { nome: true } } },
  }) : [];
  return {
    ativo: comandoAtivo(config),
    impedimento: !pronto ? "Ainda não disponível nesta empresa." : !ia ? "Ligue o módulo Frivo IA antes, em Configurações." : null,
    celulares: celulares.map((c) => ({ usuarioId: c.usuarioId, nome: c.usuario.nome, telefone: formatarTelefone(c.telefone ?? ""), desde: c.confirmadoEm })),
  };
}

export async function GET() {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { empresaId } = guard.session.user;
  const conta = await contaDaEmpresa(empresaId);
  if (!conta) return NextResponse.json({ erro: MSG_SEM_CONTA }, { status: 404 });
  return NextResponse.json(await estado(empresaId, conta.config), { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { empresaId } = guard.session.user;
  const p = z.object({ ativo: z.boolean() }).strict().safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: "Dados inválidos. Atualize a página e tente de novo." }, { status: 400 });
  const conta = await contaDaEmpresa(empresaId);
  if (!conta) return NextResponse.json({ erro: MSG_SEM_CONTA }, { status: 404 });
  const config = gravarComandoAtivo(conta.config, p.data.ativo);
  const novo = await estado(empresaId, config);
  if (p.data.ativo && novo.impedimento) return NextResponse.json({ erro: novo.impedimento }, { status: 409 });
  await prisma.whatsappConta.update({ where: { id: conta.id }, data: { config: config as object } });
  return NextResponse.json(novo);
}

export async function DELETE(req: NextRequest) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const p = z.object({ usuarioId: z.string().min(1).max(100) }).strict().safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: "Dados inválidos. Atualize a página e tente de novo." }, { status: 400 });
  const saiu = await desconectar({ usuarioId: p.data.usuarioId, empresaId: guard.session.user.empresaId });
  return saiu ? NextResponse.json({ ok: true }) : NextResponse.json({ erro: "Este celular já foi desconectado." }, { status: 404 });
}
