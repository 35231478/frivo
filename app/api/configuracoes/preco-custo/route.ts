import { conferirConfig, lerEnvioDaRota } from "@/lib/ao-mesmo-tempo/config-rota";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { conferirConfigPreco } from "@/lib/ia/orcamento/preco";
import { custoHoraDaEquipe, lerConfigPreco, salvarConfigPreco } from "@/lib/ia/orcamento/preco-server";

/**
 * Configurações › Orçamentos e propostas › Formação de preço: margem, impostos, custo da hora, por km e por visita. Vale
 * no cadastro do serviço e na lista lida dos documentos do orçamento. Ler: quem vê Configurações e pode ver custo de compra. Salvar: Configurações › gerenciar e ver
 * custo de compra. A empresa vem da sessão, nunca do corpo.
 */

// Uma resposta nova a cada negativa: o corpo de uma Response só se lê uma vez (a constante do módulo, devolvida
// de novo, quebrava da segunda negativa em diante)
const semCusto = () => NextResponse.json({ erro: "Sem permissão para ver custo. Fale com o administrador." }, { status: 403 });

export async function GET() {
  const g = await exigirPermissao("configuracoes", "visualizar");
  if (g.erro) return g.resposta;
  if (!usuarioVeCustoDeCompra(g.session.user)) return semCusto();
  const { empresaId } = g.session.user;
  // `equipe`: o custo-hora médio do Custo de pessoal, o que vale quando a empresa não informa o dela
  const [config, equipe] = await Promise.all([lerConfigPreco(empresaId), custoHoraDaEquipe(empresaId)]);
  return NextResponse.json({ config, equipe });
}

const numero = z.number().finite();
const corpoSchema = z.object({
  margemPct: numero, impostosPct: numero, custoKm: numero.nullable(), custoVisita: numero.nullable(), custoHora: numero.nullable(), kmVisita: numero.nullable(),
}).strict();

export async function PUT(req: NextRequest) {
  const g = await exigirPermissao("configuracoes", "gerenciar");
  if (g.erro) return g.resposta;
  if (!usuarioVeCustoDeCompra(g.session.user)) return semCusto();
  const envio = await lerEnvioDaRota(req);
  const parsed = corpoSchema.safeParse(envio.corpo);
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const erro = conferirConfigPreco(parsed.data);
  if (erro) return NextResponse.json({ erro }, { status: 400 });
  const { dados, recusa } = conferirConfig(envio, parsed.data, await lerConfigPreco(g.session.user.empresaId),
    { margemPct: "Margem padrão (%)", impostosPct: "Impostos sobre a venda (%)", custoKm: "Custo por km (R$)", custoVisita: "Custo fixo por visita (R$)", custoHora: "Custo da hora por pessoa (R$)", kmVisita: "Km por visita (ida e volta)" }, (v) => corpoSchema.safeParse(v).data);
  if (recusa) return recusa;
  const u = g.session.user;
  return NextResponse.json({ config: await salvarConfigPreco(u.empresaId, u.id, dados) });
}
