import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { ModeloCadastro } from "@/lib/cadastros/registro";

/**
 * Tudo o que aponta para um cadastro, lido do próprio schema: antes de EXCLUIR de vez, nenhuma tabela pode ter o id
 * dele. O impacto da inativação conta só o que interessa avisar (em geral, o que está ativo); aqui conta tudo, até o
 * histórico, porque excluir apagaria ou soltaria o vínculo. Tabela nova com chave para o cadastro entra sozinha.
 */

/** Os cadastros do motor e o local do cliente */
type ModeloComVinculo = ModeloCadastro | "unidade";

/** As linhas que são do próprio cadastro (itens do kit, etapas do modelo): saem junto com ele e não contam como uso */
const PROPRIAS: Partial<Record<ModeloComVinculo, readonly string[]>> = {
  servico: ["ServicoMaterial", "ServicoMaterialEquipamento"],
  tabelaPreco: ["TabelaPrecoItem"],
  prazoTemplate: ["PrazoEtapaTemplate"],
  kitMaterial: ["KitMaterialItem"],
  unidade: ["ContatoClienteLocal"],
};
/** Colunas que guardam o id sem chave estrangeira no banco */
const SEM_CHAVE: Partial<Record<ModeloComVinculo, readonly [modelo: string, campo: string, lista?: boolean][]>> = {
  produto: [["OrcamentoIaItem", "produtoId"]],
  servico: [["OrcamentoIaItem", "servicoId"], ["Contrato", "servicosNFSeIds", true]],
  categoriaProduto: [["ContagemEstoque", "categoriaProdutoId"]],
  tipoOs: [["ContratoRecorrenciaLocal", "tipoOsId"]],
  unidade: [["ContratoRecorrenciaLocal", "unidadeId"]],
};

/** Nome de cada tabela para quem lê o aviso: [um, vários]. O que não estiver aqui soma em "outro registro" */
const NOMES: Record<string, [string, string]> = {
  AtividadeMaterial: ["material de atividade", "materiais de atividade"], AtividadeOs: ["atividade de OS", "atividades de OS"],
  AtividadePausa: ["pausa registrada", "pausas registradas"], Cliente: ["cliente", "clientes"],
  ChecklistModelo: ["modelo de checklist", "modelos de checklist"], ChecklistTipoItem: ["item de checklist", "itens de checklist"],
  ColaboradorFolha: ["colaborador", "colaboradores"], ComissaoRegra: ["regra de comissão", "regras de comissão"], ComissaoTeto: ["teto de comissão", "tetos de comissão"],
  ContaPagar: ["conta a pagar", "contas a pagar"], ContaPagarRecorrencia: ["despesa que se repete", "despesas que se repetem"],
  ContagemEstoque: ["contagem de estoque", "contagens de estoque"], ContagemEstoqueItem: ["item de contagem", "itens de contagem"],
  Contrato: ["contrato", "contratos"], ContratoItem: ["item de contrato", "itens de contrato"], ContratoRecorrenciaLocal: ["recorrência de contrato", "recorrências de contrato"],
  CotacaoCompra: ["cotação", "cotações"], DocumentoEmitido: ["documento emitido", "documentos emitidos"], Equipamento: ["equipamento", "equipamentos"],
  EstoqueTransferencia: ["transferência de estoque", "transferências de estoque"], FormTypeMapping: ["vínculo de formulário", "vínculos de formulário"],
  FormularioTemplate: ["formulário", "formulários"], FormularioVinculo: ["vínculo de formulário", "vínculos de formulário"],
  KitMaterialItem: ["kit de material", "kits de material"], MedicaoItem: ["item de medição", "itens de medição"],
  MovimentacaoEstoque: ["movimentação de estoque", "movimentações de estoque"], NotaCompra: ["nota de compra", "notas de compra"], NotaCompraItem: ["item de nota de compra", "itens de nota de compra"],
  NotaFiscalItem: ["item de nota fiscal", "itens de nota fiscal"], NotaRecebida: ["nota recebida", "notas recebidas"],
  OrcamentoIaItem: ["sugestão de orçamento", "sugestões de orçamento"], OrcamentoMaterial: ["material de orçamento", "materiais de orçamento"],
  OrcamentoProduto: ["item de orçamento", "itens de orçamento"], OrcamentoServico: ["item de orçamento", "itens de orçamento"],
  OrdemServico: ["OS", "OS"], OsItemOrcamento: ["item de OS", "itens de OS"], OsMaterial: ["material de OS", "materiais de OS"], OsPrazo: ["etapa de OS", "etapas de OS"],
  PedidoCompraInterno: ["pedido de compra", "pedidos de compra"], PedidoCompraItem: ["item de pedido de compra", "itens de pedido de compra"],
  PedidoCompraRecorrencia: ["compra que se repete", "compras que se repetem"], PedidoCompraRecorrenciaItem: ["item de compra que se repete", "itens de compra que se repete"],
  PmocCronograma: ["cronograma de PMOC", "cronogramas de PMOC"], Produto: ["produto", "produtos"], ProjetoComposicaoItem: ["composição de projeto", "composições de projeto"],
  ProjetoEtapa: ["etapa de projeto", "etapas de projeto"], ProjetoItem: ["item de projeto", "itens de projeto"], ProjetoModeloEtapa: ["etapa de modelo de projeto", "etapas de modelo de projeto"],
  RegraFiscalProduto: ["regra fiscal", "regras fiscais"], RetornoProgramado: ["retorno programado", "retornos programados"], Servico: ["serviço", "serviços"],
  ServicoMaterial: ["serviço (materiais padrão)", "serviços (materiais padrão)"], ServicoMaterialEquipamento: ["serviço (material por equipamento)", "serviços (material por equipamento)"],
  TabelaPrecoItem: ["tabela de preços", "tabelas de preços"], TabelaPrecoReajuste: ["reajuste registrado", "reajustes registrados"], Tecnico: ["colaborador", "colaboradores"],
  // As que apontam para o local do cliente
  ContratoUnidade: ["contrato", "contratos"], Orcamento: ["orçamento", "orçamentos"], Pmoc: ["PMOC", "PMOC"], Projeto: ["obra", "obras"],
  ArtItem: ["ART", "ART"], LaudoQualidadeAr: ["laudo da qualidade do ar", "laudos da qualidade do ar"], PmocOcorrencia: ["ocorrência de PMOC", "ocorrências de PMOC"],
  TipoProblema: ["tipo de problema", "tipos de problema"], Usuario: ["usuário", "usuários"],
};
const OUTRO: [string, string] = ["outro registro", "outros registros"];

type Contador = { count: (a: object) => Promise<number> };
const contador = (modelo: string) => (prisma as unknown as Record<string, Contador>)[modelo[0].toLowerCase() + modelo.slice(1)];

/** As consultas que respondem "alguém usa este registro?" para um modelo */
export function consultasDeVinculo(modelo: ModeloComVinculo): { modelo: string; where: (id: string) => object }[] {
  const ms = Prisma.dmmf.datamodel.models;
  const alvo = ms.find((m) => m.name.toLowerCase() === modelo.toLowerCase());
  if (!alvo) return [];
  const saida: { modelo: string; where: (id: string) => object }[] = [];
  for (const m of ms) {
    if (PROPRIAS[modelo]?.includes(m.name)) continue;
    for (const f of m.fields) {
      if (f.kind !== "object" || f.type !== alvo.name) continue;
      const fk = f.relationFromFields?.[0];
      if (fk) saida.push({ modelo: m.name, where: (id) => ({ [fk]: id }) });
      // Muitos para muitos (ex.: competências do colaborador): os dois lados são lista
      else if (f.isList && alvo.fields.some((g) => g.relationName === f.relationName && g.type === m.name && g.isList && g !== f))
        saida.push({ modelo: m.name, where: (id) => ({ [f.name]: { some: { id } } }) });
    }
  }
  for (const [m, campo, lista] of SEM_CHAVE[modelo] ?? []) saida.push({ modelo: m, where: (id) => ({ [campo]: lista ? { has: id } : id }) });
  return saida;
}

/** Onde o registro está ligado, em qualquer situação (ativo, cancelado, histórico). Vazio = nada usa */
export async function vinculosDoRegistro(modelo: ModeloComVinculo, id: string): Promise<{ rotulo: string; total: number }[]> {
  const consultas = consultasDeVinculo(modelo);
  const totais = await Promise.all(consultas.map((c) => contador(c.modelo).count({ where: c.where(id) })));
  const soma = new Map<[string, string], number>();
  const porNome = new Map<string, [string, string]>();
  consultas.forEach((c, i) => {
    if (!totais[i]) return;
    const nome = NOMES[c.modelo] ?? OUTRO;
    const chave = porNome.get(nome[0]) ?? nome;
    porNome.set(nome[0], chave);
    soma.set(chave, (soma.get(chave) ?? 0) + totais[i]);
  });
  return [...soma].map(([[um, varios], total]) => ({ rotulo: `${total} ${total === 1 ? um : varios}`, total }));
}
