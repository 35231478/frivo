import { prisma } from "@/lib/prisma";
import { calcularStatusFinanceiroDetalhado } from "@/lib/status-financeiro";
import { contatoSeguro } from "@/lib/contato-cliente";
import { perdasRecentesDoCliente } from "@/lib/financeiro/perda-estorno-server";
import { satisfacaoDosClientes } from "@/lib/clientes/satisfacao-server";
import { SEM_AVALIACAO } from "@/lib/clientes/satisfacao";
import type { QuemVe } from "@/lib/escopo/proprios";
import { impactoCliente } from "@/lib/inativacao-server";
import { obrasEntreguesDoCliente } from "@/lib/projetos/entrega-server";
import { SELECT_PADRAO_FORNECEDOR } from "@/lib/clientes/padrao-fornecedor-server";

/**
 * O cliente como a ficha e a edição precisam: o mesmo carregamento nas duas telas (/clientes/[id] em
 * consulta e /clientes/[id]/editar). Sempre filtrado pela empresa da sessão; null se não for dela.
 */
export async function carregarFichaCliente(id: string, empresaId: string, quem?: QuemVe | null) {
  const cliente = await prisma.cliente.findFirst({
    where: { id, empresaId },
    include: {
      responsavelTecnico: { select: { id: true, nome: true, crea: true } },
      relatorioModelo: { select: { id: true, nome: true } },
      tabelaPreco: { select: { nome: true, ativo: true } },
      unidades: { where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }] },
      anexos: { select: { id: true, nome: true, tipo: true, tamanho: true, criadoEm: true }, orderBy: { criadoEm: "desc" } },
      contatosCliente: { where: { ativo: true }, orderBy: [{ principal: "desc" }, { nome: "asc" }] },
      _count: { select: { contratos: { where: { status: "ATIVO" } } } },
      // Frente F, item 5: o perfil Fornecedor (o fornecedor ligado)
      fornecedor: { select: { id: true, nome: true, perfilFornecedor: true, ...SELECT_PADRAO_FORNECEDOR } },
      marcadores: { select: { marcador: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } },
    },
  });
  if (!cliente) return null;

  const [{ status, totalProximos30Dias, valorEmAtraso }, perdas12m, satisfacao, unidadesInativas, contatosInativos, obrasEntregues, impacto] = await Promise.all([
    calcularStatusFinanceiroDetalhado(id, empresaId),
    perdasRecentesDoCliente(id, empresaId),
    // PJ4.2 (decisão 14): com "Ver só os próprios" em OS, o selo conta só as OS da pessoa
    satisfacaoDosClientes(empresaId, [id], quem),
    // Os inativos vão à parte: a seção "Inativos" da edição reativa por aqui (o resto do sistema só vê os ativos)
    prisma.unidade.findMany({ where: { clienteId: id, empresaId, ativo: false }, orderBy: { nome: "asc" } }),
    prisma.contatoCliente.findMany({ where: { clienteId: id, empresaId, ativo: false }, orderBy: { nome: "asc" } }),
    // Projetos O-5 (PR C): as obras entregues e a garantia de cada uma (tolerante: sem a tabela no banco, a ficha abre)
    obrasEntreguesDoCliente(empresaId, id).catch(() => []),
    // Inativo: o que ainda segue em andamento aparece no alto da ficha
    cliente.ativo ? null : impactoCliente(id, empresaId),
  ]);
  // Contatos vão para o client sem hash/senha do portal
  const dados = { ...cliente, contatosCliente: cliente.contatosCliente.map(contatoSeguro), unidadesInativas, contatosInativos: contatosInativos.map(contatoSeguro), obrasEntregues, pendencias: impacto?.avisos };
  return { dados, status, totalProximos30Dias, valorEmAtraso, perdas12m, satisfacao: satisfacao.get(id) ?? SEM_AVALIACAO };
}
