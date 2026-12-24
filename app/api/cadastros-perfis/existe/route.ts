import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { podeVerClientes, podeVerFornecedores } from "@/lib/clientes/perfis";
import { cadastroComMesmoDocumento } from "@/lib/clientes/cadastro-existente-server";

/**
 * O cadastro da empresa com este CPF/CNPJ (o formulário avisa e oferece abrir, sem criar outro). Quem não vê o lado
 * do cadastro achado fica sabendo que existe, sem o nome nem o link.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  const p = (m: string, a: Parameters<typeof pode>[2]) => pode(u.permissoes, m, a, u.role);
  const ve = { clientes: podeVerClientes(p), fornecedores: podeVerFornecedores(p) };
  if (!ve.clientes && !ve.fornecedores) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const sp = new URL(req.url).searchParams;
  const tipo = sp.get("excetoTipo");
  const exceto = (tipo === "cliente" || tipo === "fornecedor") && sp.get("excetoId") ? { tipo, id: sp.get("excetoId")! } as const : undefined;
  const e = await cadastroComMesmoDocumento(u.empresaId, sp.get("documento") ?? "", exceto);
  if (!e) return NextResponse.json({ existente: null });
  const visivel = e.tipo === "fornecedor" ? ve.fornecedores : ve.clientes || (ve.fornecedores && e.etiquetas.includes("Fornecedor"));
  return NextResponse.json({ existente: visivel ? e : { tipo: e.tipo, oculto: true } });
}
