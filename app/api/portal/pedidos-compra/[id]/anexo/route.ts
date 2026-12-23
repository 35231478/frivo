import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { respostaAnexo } from "@/lib/anexos-server";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { podePedidoNoPortal } from "@/lib/pedido-cliente/lembretes";

/**
 * O arquivo que o próprio cliente enviou pelo portal (PDF ou foto do pedido de compra). Só da empresa E do cliente
 * da sessão, e só o que veio do portal: o id de outro cliente (ou um pedido lançado pelo escritório) dá 404.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  // Loja de Módulos: portal desligado pela empresa = 403 com o módulo
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId);
  if (semModulo) return semModulo;
  const { id } = await params;
  // Acessos por local (#607): o pedido de compra é do cliente inteiro, fora do Usuário de local (404, como o de outro cliente)
  if (sessao.user.papel === "LOCAL") return NextResponse.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  // Caçada PC-3: o arquivo do pedido é de quem pode mandar pedido (a mesma regra do envio e da tela); antes, qualquer
  // contato do cliente com o id baixava o PDF com os valores
  const cliente = await prisma.cliente.findFirst({ where: { id: sessao.user.clienteId, empresaId: sessao.user.empresaId }, select: { comprasEmail: true } });
  if (!cliente || !podePedidoNoPortal(sessao.user, cliente.comprasEmail)) return NextResponse.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  const p = await prisma.pedidoCliente.findFirst({
    where: { id, empresaId: sessao.user.empresaId, clienteId: sessao.user.clienteId, origem: "PORTAL" },
    select: { anexo: true, anexoNome: true },
  });
  if (!p?.anexo) return NextResponse.json({ erro: "Arquivo não encontrado. Atualize a página." }, { status: 404 });
  return respostaAnexo({ nome: p.anexoNome ?? "pedido", conteudo: p.anexo }, req.nextUrl.searchParams.get("inline") === "1");
}
