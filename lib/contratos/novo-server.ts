import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { rotuloDaJornada } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { catalogoServicosDoContrato } from "@/lib/contratos/itens-server";
import { categoriaPadraoDoContrato } from "@/lib/financeiro/plano-categorias-server";
import { espiarProximo } from "@/lib/numeracao-server";
import { vendaParaOFormulario } from "@/lib/orcamentos/venda-server";

/**
 * O que o contrato novo mostra ao abrir, em /contratos/novo e na Nova venda (Venda recorrente): o próximo número, o
 * vendedor (quem cria, ou o do orçamento), o catálogo, a categoria padrão e a regra de materiais da empresa.
 */
export async function dadosDoNovoContrato(
  u: { id?: string | null; empresaId: string; role: string; permissoes?: unknown },
  o: { vendedorId?: string | null } = {},
) {
  const { empresaId } = u;
  const podeTrocar = pode(u.permissoes as Permissoes, "orcamentos", "trocarVendedor", u.role);
  const [horarioComercial, cfg, catalogoServicos, categoriaPadrao, novo] = await Promise.all([
    jornadaDaEmpresa(prisma, empresaId).then(rotuloDaJornada),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { orcamentoCobrancaMateriais: true } }),
    catalogoServicosDoContrato(empresaId),
    categoriaPadraoDoContrato(empresaId),
    espiarProximo(empresaId, "contrato").then((codigo) => vendaParaOFormulario(empresaId, { vendedorId: o.vendedorId ?? u.id ?? null, podeTrocar, codigo })),
  ]);
  return { horarioComercial, regraMateriaisEmpresa: (cfg?.orcamentoCobrancaMateriais ?? "INCLUSO") as "INCLUSO" | "A_PARTE", catalogoServicos, categoriaPadrao, novo };
}
export type DadosDoNovoContrato = Awaited<ReturnType<typeof dadosDoNovoContrato>>;
