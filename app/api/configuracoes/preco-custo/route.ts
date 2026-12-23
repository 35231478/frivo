import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { conferirConfigPreco } from "@/lib/ia/orcamento/preco";
import { lerConfigPreco, salvarConfigPreco } from "@/lib/ia/orcamento/preco-server";

/**
 * FRIVO IA, FASE 3 (Entrega C) — Configurações › Orçamentos e propostas › Preço pelo custo: margem, impostos, custo
 * por km e por visita. Ler: quem vê Configurações e pode ver custo de compra. Salvar: Configurações › gerenciar e ver
 * custo de compra. A empresa vem da sessão, nunca do corpo.
 */

// Uma resposta nova a cada negativa: o corpo de uma Response só se lê uma vez (a constante do módulo, devolvida
// de novo, quebrava da segunda negativa em diante)
const semCusto = () => NextResponse.json({ erro: "Sem permissão para ver custo. Fale com o administrador." }, { status: 403 });

export async function GET() {
  const g = await exigirPermissao("configuracoes", "visualizar");
  if (g.erro) return g.resposta;
  if (!usuarioVeCustoDeCompra(g.session.user)) return semCusto();
  return NextResponse.json({ config: await lerConfigPreco(g.session.user.empresaId) });
}

const numero = z.number().finite();
const corpoSchema = z.object({
  margemPct: numero, impostosPct: numero, custoKm: numero.nullable(), custoVisita: numero.nullable(),
}).strict();

export async function PUT(req: NextRequest) {
  const g = await exigirPermissao("configuracoes", "gerenciar");
  if (g.erro) return g.resposta;
  if (!usuarioVeCustoDeCompra(g.session.user)) return semCusto();
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const erro = conferirConfigPreco(parsed.data);
  if (erro) return NextResponse.json({ erro }, { status: 400 });
  const u = g.session.user;
  return NextResponse.json({ config: await salvarConfigPreco(u.empresaId, u.id, parsed.data) });
}
