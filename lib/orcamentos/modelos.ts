import { z } from "zod";
import { materialMudado, type MaterialOrcamento } from "@/lib/orcamentos/materiais";
import { marcarAlteracao, materiaisDaLinha, type MetrosDaLinha } from "@/lib/orcamentos/metros-linha";

/**
 * MODELO DE ORÇAMENTO: um orçamento guardado para começar outros por ele. Regra pura; o banco fica em
 * lib/orcamentos/modelos-server.
 *
 * O que o modelo guarda: os itens (o vínculo com o cadastro, a descrição, a quantidade, a observação, o pavimento, o
 * ambiente, os metros e só os materiais mudados à mão), o prazo, as garantias, o não incluso e as normas.
 * O que NUNCA guarda: preço, custo, desconto, cliente, equipamento. Ao usar, o preço é o do cadastro de hoje e a tabela do
 * cliente escolhido vale como num item novo. Item livre, inativo ou excluído volta sem preço, para a pessoa informar.
 */
export const MAX_ITENS_MODELO = 500;
export const MAX_NOME_MODELO = 80;
export const NOME_REPETIDO = "Já existe um modelo com este nome. Informe outro nome.";

const texto = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const quantidade = z.number({ invalid_type_error: "Quantidade inválida. Confira o campo." }).positive("A quantidade tem de ser maior que zero.").max(9_999_999);

const material = z.object({ produtoId: z.string().min(1).max(40), descricao: z.string().max(500), quantidade: z.number().min(0).max(9_999_999), avulso: z.boolean().default(false) });
const item = z.object({
  tipo: z.enum(["SERVICO", "PRODUTO"]),
  catalogoId: z.string().max(40).nullish().transform((v) => v || null),
  descricao: z.string().trim().min(1, "Informe a descrição do item.").max(2000),
  quantidade,
  observacao: texto(2000), pavimento: texto(200), ambiente: texto(200),
  metrosLinha: z.number().min(0).max(99_999).nullish().transform((v) => v ?? null),
  materiais: z.array(material).max(200).default([]),
});
// zod tira o que não está na lista: preço, custo e desconto enviados por engano não chegam ao banco
export const conteudoDoModeloSchema = z.object({
  prazoExecucao: texto(200), garantiaServico: texto(200), garantiaPecas: texto(200), naoIncluso: texto(4000),
  normas: z.array(z.string().max(60)).max(50).default([]),
  itens: z.array(item).min(1, "O modelo precisa de pelo menos um item.").max(MAX_ITENS_MODELO),
});
export const nomeDoModeloSchema = z.string({ required_error: "Informe o nome do modelo." }).trim().min(1, "Informe o nome do modelo.").max(MAX_NOME_MODELO, `Nome com até ${MAX_NOME_MODELO} caracteres.`);

export type ConteudoDoModelo = z.infer<typeof conteudoDoModeloSchema>;
export type ItemDoModelo = ConteudoDoModelo["itens"][number];

interface LinhaDoOrcamento {
  catalogoId?: string | null; descricao: string; quantidade: number; observacao?: string | null; pavimento?: string | null; ambiente?: string | null;
  ordem?: number | null; metrosLinha?: number | null; materiais?: Pick<MaterialOrcamento, "produtoId" | "descricao" | "quantidade" | "quantidadePadrao" | "alteradoMao" | "origem">[];
}
interface OrcamentoDoModelo {
  prazoExecucao?: string | null; garantiaServico?: string | null; garantiaPecas?: string | null; naoIncluso?: string | null; normas?: string[];
  servicos: LinhaDoOrcamento[]; produtos: LinhaDoOrcamento[];
}

/** Do orçamento (lib/orcamentos/inicial-server) ao conteúdo do modelo, na ordem da tela */
export function conteudoDoOrcamento(o: OrcamentoDoModelo): unknown {
  const linha = (tipo: ItemDoModelo["tipo"]) => (l: LinhaDoOrcamento, i: number) => ({
    ordem: l.ordem ?? i, tipo, catalogoId: l.catalogoId, descricao: l.descricao, quantidade: l.quantidade, observacao: l.observacao, pavimento: l.pavimento, ambiente: l.ambiente,
    metrosLinha: l.metrosLinha,
    // Os da composição vêm do cadastro de hoje: guarda só o que a pessoa mudou e os avulsos
    materiais: (l.materiais ?? []).flatMap((m) => (m.produtoId && (m.origem === "AVULSO" || materialMudado(m))
      ? [{ produtoId: m.produtoId, descricao: m.descricao, quantidade: m.quantidade, avulso: m.origem === "AVULSO" }] : [])),
  });
  const itens = [...o.servicos.map(linha("SERVICO")), ...o.produtos.map(linha("PRODUTO"))].sort((a, b) => a.ordem - b.ordem).map(({ ordem: _o, ...l }) => l);
  return { prazoExecucao: o.prazoExecucao, garantiaServico: o.garantiaServico, garantiaPecas: o.garantiaPecas, naoIncluso: o.naoIncluso, normas: o.normas ?? [], itens };
}

/** O cadastro de hoje de um serviço: a composição (por uma unidade), os metros do kit */
export interface ComposicaoDeHoje { materiais: MaterialOrcamento[]; metros: MetrosDaLinha | null }

/** Os materiais da linha: os da composição de hoje, com as quantidades mudadas à mão no modelo, mais os avulsos */
export function materiaisDoModelo(l: ItemDoModelo, hoje: ComposicaoDeHoje, avulsos: ReadonlyMap<string, MaterialOrcamento>): { materiais: MaterialOrcamento[]; metros: MetrosDaLinha; fora: string[] } {
  const metros: MetrosDaLinha = hoje.metros ? { ...hoje.metros, metrosLinha: l.metrosLinha ?? hoje.metros.metrosPadrao } : {};
  const mudados = l.materiais.filter((m) => !m.avulso);
  const materiais = materiaisDaLinha(hoje.materiais, { ...metros, quantidade: l.quantidade }).map((m) => {
    const i = mudados.findIndex((x) => x.produtoId === m.produtoId);
    return i < 0 ? m : marcarAlteracao(m, mudados.splice(i, 1)[0].quantidade);
  });
  const fora: string[] = [];
  for (const a of l.materiais) {
    if (!a.avulso) continue;
    const m = avulsos.get(a.produtoId);
    if (m) materiais.push({ ...m, quantidade: a.quantidade }); else fora.push(a.descricao);
  }
  return { materiais, metros, fora };
}

/** "3 itens sem preço no cadastro. Informe o valor de cada um." */
export const avisoSemPreco = (n: number) => (n === 1 ? "1 item sem preço no cadastro. Informe o valor." : `${n} itens sem preço no cadastro. Informe o valor de cada um.`);
