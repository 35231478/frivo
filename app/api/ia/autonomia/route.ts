import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { MODULO_IA } from "@/lib/ia/ferramentas";
import { autonomiaDaEmpresa, mudarAutonomia } from "@/lib/ia/autonomia-server";

/**
 * Frivo IA, Fase 6: os níveis de autonomia da empresa (Configurações › Frivo IA).
 *   GET                        os níveis que valem (com o teto já aplicado) e se o SQL já foi aplicado
 *   PUT { tipo, nivel }        muda um tipo; o teto (dinheiro, nota, boleto e mensagem: 2) é conferido aqui e no banco
 * Quem configura a empresa ("Configurações › Gerenciar"), com o módulo Frivo IA ligado. A empresa é sempre a da sessão.
 * A mudança fica registrada em ia_uso (origem "ia_autonomia").
 */
export async function GET() {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const desligado = await exigirModuloNaApi(guard.session.user.empresaId, MODULO_IA);
  if (desligado) return desligado;
  return NextResponse.json(await autonomiaDaEmpresa(guard.session.user.empresaId));
}

const corpo = z.object({ tipo: z.string().max(40), nivel: z.number().int() }).strict();

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user;
  const desligado = await exigirModuloNaApi(u.empresaId, MODULO_IA);
  if (desligado) return desligado;
  const d = corpo.safeParse(await req.json().catch(() => null));
  if (!d.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await mudarAutonomia({ empresaId: u.empresaId, usuarioId: u.id }, d.data.tipo, d.data.nivel);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ niveis: r.niveis });
}
