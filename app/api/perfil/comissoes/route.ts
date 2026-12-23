import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { empresaUsaComissao, extratoDoUsuario, papeisDoUsuario } from "@/lib/comissoes/servidor";
import { temModulo } from "@/lib/modulos/servidor";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { CABECALHO_APP, extratoSemCliente } from "@/lib/tecnico/comissao";

/**
 * COM-1 — "Minhas comissões": o extrato da PRÓPRIA pessoa (prevista, liberada, paga) por orçamento/OS. Qualquer
 * usuário logado vê só o dele; nunca vai custo, margem nem a base em reais. Empresa sem comissão: nada.
 * N1: pedido pelo app do técnico (cabeçalho `x-frivo-app`) com "Exibir dados do cliente" desligado, o nome do cliente
 * nem sai do servidor (como no chat do app). O Perfil web pede sem o cabeçalho e continua igual.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  const { empresaId, id } = session.user;
  // Comissões andam com o Desempenho (Loja de Módulos): desligado, o perfil e o app não mostram a aba —
  // o "não" é a mesma resposta de quem não usa comissão, nunca 403 (o Perfil é do núcleo)
  if (!(await temModulo(empresaId, "desempenho")) || !(await empresaUsaComissao(empresaId))) return NextResponse.json({ ativo: false, vendas: [], totais: { prevista: 0, liberada: 0, paga: 0 } });
  // `?so=ativo`: só saber se a aba aparece (sem recalcular nada)
  if (req.nextUrl.searchParams.get("so") === "ativo") return NextResponse.json({ ativo: true });
  const extrato = await extratoDoUsuario(empresaId, id);
  const doApp = req.headers.get(CABECALHO_APP) === "1";
  const visivel = doApp && !(await carregarConfigApp(empresaId)).exibirDadosCliente ? extratoSemCliente(extrato) : extrato;
  // Extrato vazio: os papéis dela (o texto "ela nasce quando…" fala do que ela faz: vender, executar ou os dois)
  const papeis = visivel.vendas.length ? null : await papeisDoUsuario(empresaId, id);
  return NextResponse.json({ ativo: true, ...visivel, papeis });
}
