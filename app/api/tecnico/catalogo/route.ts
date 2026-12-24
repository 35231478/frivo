import { codigoDoProduto } from "@/lib/produtos/codigo";
import { NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { controlaEstoqueDoVeiculo } from "@/lib/estoque/estoque-veiculo";
import type { ProdutoCatalogo } from "@/lib/tecnico/materiais";
import { tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { saldosDoVeiculo, veiculoDoTecnico } from "@/lib/estoque/veiculo";


/**
 * O CATÁLOGO de produtos para o app do técnico registrar o material usado — fica guardado no aparelho, para a
 * busca funcionar sem sinal. Código, nome, unidade, GTIN (o leitor de código de barras do passo Materiais do
 * Concluir) e (D5, A17) o SALDO DO VEÍCULO do técnico, para ver ao escolher se vai ficar negativo. NUNCA preço, custo
 * ou margem (o select abaixo é a garantia). Saldo null (não há o que avisar): produto que não controla estoque,
 * Estoque desligado, "Controlar estoque do veículo" desligado (o padrão), técnico sem veículo ou veículo sem contagem
 * aprovada. Quem grava a execução (OS › Editar ou Concluir).
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["ordens", "editar"], ["ordens", "concluir"]]);
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const empresaId = guard.session.user.empresaId;
  // A17: o saldo (e o aviso "vai ficar negativo") só com o controle de estoque do veículo ligado (lib/estoque/estoque-veiculo)
  const [linhas, comEstoque] = await Promise.all([
    prisma.produto.findMany({
      where: { empresaId, ativo: true, kit: { is: null } },
      orderBy: { nome: "asc" },
      select: { id: true, codigo: true, sku: true, nome: true, unidade: true, gtin: true, controlaEstoque: true, unidadeUso: true, fatorUso: true },
    }),
    Promise.all([temModulo(empresaId, "estoque"), controlaEstoqueDoVeiculo(empresaId)]).then(([m, v]) => m && v),
  ]);
  let saldos = new Map<string, number>();
  if (comEstoque) {
    const tecnico = await tecnicoDaSessao(guard.session);
    const veiculoId = await veiculoDoTecnico(empresaId, tecnico?.id);
    if (veiculoId) saldos = await saldosDoVeiculo(empresaId, veiculoId);
  }
  const produtos: ProdutoCatalogo[] = linhas.map(({ controlaEstoque, unidadeUso, fatorUso, sku, ...p }) => ({
    ...p, codigo: codigoDoProduto({ sku, codigo: p.codigo }), saldo: controlaEstoque ? saldos.get(p.id) ?? null : null, ...(unidadeUso && fatorUso && { unidadeUso, fatorUso: Number(fatorUso) }),
  }));
  return NextResponse.json({ produtos }, { headers: { "Cache-Control": "private, no-store" } });
}
