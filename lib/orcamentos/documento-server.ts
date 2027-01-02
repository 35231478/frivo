import type { Prisma } from "@prisma/client";
import { ordenarAnexos, SELECT_ANEXO_ORCAMENTO, type AnexoOrcamentoMeta } from "@/lib/orcamentos/anexos-server";
import type { AnexoDocumento } from "@/components/orcamento/orcamento-documento";
import { tituloArquivoOrcamento } from "@/lib/orcamentos/proposta";
import type { EquipamentoDoDocumento } from "@/lib/orcamentos/equipamentos-do-documento";
import { equipamentosDasLinhas } from "@/lib/orcamentos/equipamentos-do-item";
import { prisma } from "@/lib/prisma";
import { metadataDoRascunho } from "@/lib/publico/rascunho-server";
import { orcamentoCancelado, TITULO_CANCELADO } from "@/lib/publico/cancelado";
import { textoEmRevisao, textoLinkVencido } from "@/lib/publico/textos-do-link";
import { orcamentoVencidoNoLink, SELECT_VALIDADE_ORCAMENTO } from "@/lib/publico/validade-server";
import { travaDoDesconto } from "@/lib/orcamentos/aprovacao-desconto";

/** Material do serviço no documento do cliente: sem o custo (custoUnit fica de fora de propósito). */
export const SELECT_MATERIAL_DOCUMENTO = {
  descricao: true, unidade: true, quantidade: true, comportamento: true, ordem: true,
  // ESTOQUE-CONTAGEM (parte 2): a unidade de uso do produto (o cliente vê em metro, não em kg). Nunca valor nem custo
  produto: { select: { unidadeUso: true, fatorUso: true } },
} satisfies Prisma.OrcamentoMaterialSelect;

/** A "versão do cliente" da OS: o relatório GERAL (link público com token), o mais recente. */
export const SELECT_RELATORIO_CLIENTE_OS = {
  where: { escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, take: 1,
  select: { tokenPublico: true, escopo: true, empresaId: true },
} satisfies Prisma.OrdemServico$relatoriosArgs;

/**
 * O que o documento do orçamento precisa — UMA definição para o link público, a impressão e a tela
 * interna (o mesmo estado nos três): timbre (empresa), "Para:" (cliente, unidade e contato A/C),
 * RT, itens e os anexos (só metadados; o arquivo é servido à parte).
 */
export const INCLUDE_DOCUMENTO_ORCAMENTO = {
  // A cor do documento é a do portal (lib/documento-cor)
  empresa: { include: { configuracao: { select: { portalCorPrimaria: true } } } },
  cliente: true,
  // Quem assina pela empresa
  vendedor: { select: { id: true, nome: true } },
  criadoPor: { select: { id: true, nome: true } },
  responsavelTecnico: { select: { nome: true, crea: true, formacao: true, registroUf: true, rnp: true } },
  unidade: { select: { nome: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true } },
  contatoCliente: { select: { nome: true, cargo: true, email: true, telefone: true, whatsapp: true } },
  anexos: { select: SELECT_ANEXO_ORCAMENTO },
  // O nome ATUAL do catálogo: o documento separa "Nome — descrição cadastrada" em nome + descrição discreta.
  // Os materiais de cada serviço, só o que o cliente pode ver (descrição e quantidade) — nunca valor nem custo
  // ("Orçamento E"). Aparecem no documento com a opção "Mostrar materiais" (lib/orcamentos/documento-opcoes).
  servicos: {
    orderBy: { ordem: "asc" },
    include: { servico: { select: { nome: true, unidade: true } }, materiais: { orderBy: { ordem: "asc" }, select: SELECT_MATERIAL_DOCUMENTO } },
  },
  produtos: { orderBy: { ordem: "asc" }, include: { produto: { select: { nome: true, unidade: true } } } },
  // Parte 18c: as despesas (3ª tabela da aba Itens; no documento, depois dos produtos)
  despesas: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }] },
  // OS vinculadas: o número sai no cabeçalho do documento (lib/orcamentos/proposta → numerosOsDoDocumento)
  // e vira link para a "versão do cliente" da OS (relatório GERAL, /relatorio/os/<token>) quando ela existe
  ordensServico: { select: { ordemServico: { select: { numero: true, criadoEm: true, empresaId: true, relatorios: SELECT_RELATORIO_CLIENTE_OS } } } },
} satisfies Prisma.OrcamentoInclude;

interface LinhaComEquipamento { descricao: string; equipamentoIds?: string[] }

const SELECT_EQUIPAMENTO_DOCUMENTO = {
  id: true, nome: true, tipo: true, capacidade: true, fluido: true, tensao: true, localizacao: true, setor: true,
  tipoEquipamento: { select: { nome: true } }, unidade: { select: { nome: true } },
} satisfies Prisma.EquipamentoSelect;

/**
 * Os equipamentos que o documento mostra: os cobertos pela proposta ou os das linhas do orçamento, só os da empresa. O
 * excluído não volta, e o documento segue sem ele.
 */
export async function equipamentosDoDocumento(
  o: { empresaId: string; tipo: string; equipamentosCobertos: string[]; servicos: readonly LinhaComEquipamento[]; produtos: readonly LinhaComEquipamento[] },
): Promise<EquipamentoDoDocumento[]> {
  const ids = o.tipo === "PROPOSTA_CONTRATO" ? o.equipamentosCobertos : equipamentosDasLinhas([...o.servicos, ...o.produtos]);
  if (!ids.length) return [];
  const lidos = await prisma.equipamento.findMany({ where: { id: { in: ids }, empresaId: o.empresaId }, select: SELECT_EQUIPAMENTO_DOCUMENTO });
  const porId = new Map(lidos.map((e) => [e.id, e]));
  return ids.flatMap((id) => porId.get(id) ?? []);
}

/** Título da página do documento (= nome sugerido ao salvar em PDF): "Orçamento 2026-0015 - Cliente" */
export async function metadataDocumentoOrcamento(token: string) {
  const o = await prisma.orcamento.findUnique({ where: { tokenPublico: token }, select: { ...SELECT_VALIDADE_ORCAMENTO, codigo: true, status: true, dataVenda: true, descontoAprovacao: true, cliente: { select: { nome: true } } } });
  // SEG-12: cancelado, nem o título da aba leva o nome do cliente
  if (o && orcamentoCancelado(o.status)) return { title: { absolute: TITULO_CANCELADO } };
  if (await metadataDoRascunho("orcamento", token)) return { title: { absolute: textoEmRevisao().titulo } };
  if (o && travaDoDesconto(o)) return { title: { absolute: textoEmRevisao().titulo } };
  if (o && await orcamentoVencidoNoLink(o)) return { title: { absolute: textoLinkVencido().titulo } };
  // "absolute": sem o " | Frivo" do layout — o título vira o nome do arquivo como está
  return { title: { absolute: o ? tituloArquivoOrcamento(o.codigo, o.cliente?.nome, !!o.dataVenda) : "Orçamento" } };
}

/**
 * Os anexos no formato do documento, com o link de cada um: no link público
 * `/api/publico/orcamentos/<token>/anexos`, na tela interna `/api/orcamentos/<id>/anexos`.
 */
export function anexosDoDocumento(anexos: AnexoOrcamentoMeta[], base: string): AnexoDocumento[] {
  return ordenarAnexos(anexos).map((a) => ({
    id: a.id, tipo: a.tipo === "FOTO" ? "FOTO" : "ARQUIVO", nome: a.nome, mime: a.mime, tamanho: a.tamanho,
    legenda: a.legenda, origem: a.origem, equipamentoId: a.equipamentoId, url: `${base}/${a.id}`,
  }));
}
