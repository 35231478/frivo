/**
 * O cadastro que a Frivo IA pode pôr num orçamento: usado pela lista dos documentos (itens-server) e pelo orçamento pela
 * conversa (lib/ia/orcar-server). Arquivo só com a consulta: quem o importa não carrega a leitura de documentos.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ItemDoCadastro } from "@/lib/ia/orcamento/itens";
import { itemDisponivelParaCliente } from "@/lib/precos/catalogo-cliente";
import { SERVICO_VENDIDO } from "@/lib/servicos/tipo";

export interface CadastroDoOrcamento {
  produtos: (ItemDoCadastro & { valorPadrao: number | null })[];
  servicos: (ItemDoCadastro & { valorPadrao: number | null })[];
}

/** O cadastro que o cliente com esta tabela de preço pode usar (o orçamento ainda não existe na conversa da Frivo IA) */
export async function cadastroParaCliente(empresaId: string, tabela: string | null): Promise<CadastroDoOrcamento> {
  const select = { id: true, codigo: true, nome: true, unidade: true, valorPadrao: true, tabelaExclusivaId: true } as const;
  const [produtos, servicos] = await Promise.all([
    prisma.produto.findMany({ where: { empresaId, ativo: true }, select }),
    prisma.servico.findMany({ where: { empresaId, ativo: true, ...SERVICO_VENDIDO }, select }),
  ]);
  type Linha = { id: string; codigo: string | number | null; nome: string; unidade: string; valorPadrao: Prisma.Decimal | null; tabelaExclusivaId: string | null };
  const paraCasar = (l: Linha[]) => l
    .filter((c) => itemDisponivelParaCliente(c, tabela))
    .map((c) => ({ id: c.id, codigo: c.codigo, nome: c.nome, unidade: c.unidade, valorPadrao: c.valorPadrao == null ? null : Number(c.valorPadrao) }));
  return { produtos: paraCasar(produtos), servicos: paraCasar(servicos) };
}
