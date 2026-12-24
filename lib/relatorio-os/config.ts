/**
 * Configuração de impressão do relatório da OS (por empresa, em Configuracao.relatorioOsConfig).
 * Arquivo puro: servidor e tela.
 *
 * Relatório único (decisão do Edione, 21/12): uma OS = um relatório, e o que o cliente vê é exatamente o que a
 * empresa vê (tela, link, portal e PDF). Não há mais versão interna nem versão do cliente: cada seção aparece ou não.
 * O valor salvo continua com as duas chaves antigas (`ativo` e `cliente`); a seção aparece quando as duas estão
 * ligadas, ou seja, o relatório único é o que o cliente já via (nada novo chega a ele). A tela grava as duas juntas.
 * O cabeçalho (empresa, nº da OS, tipo, situação e datas) sai sempre: identifica o documento.
 *
 * Só as seções que já têm dado hoje. Materiais/valores, saúde do equipamento, recomendações,
 * resumo IA e QR/GPS entram aqui quando existirem.
 *
 * R4 (teste de campo 05/12): as seções do RELATÓRIO DA ATIVIDADE (o documento que o cliente recebe pelo link e no PDF)
 * ficam em SECOES_ATIVIDADE, na mesma configuração: as de todos os tipos de OS e as de cada modelo (lib/relatorio-os/
 * modelos: vistoria, higienização).
 */
import { z } from "zod";
import type { ModeloRelatorioId } from "@/lib/relatorio-os/modelos";

export const SECOES_RELATORIO = [
  { id: "resultado", label: "Resultado do atendimento", dica: "Linha de resumo no topo: situação, equipamentos atendidos e o que foi feito." },
  // A25: seção nova; quem salva sem ela (a tela aberta antes da atualização) fica com o padrão
  { id: "previstoVinculado", label: "Previstos e vinculados", dica: "Aviso no topo quando os equipamentos previstos na OS são diferentes dos vinculados, como em \"Previstos 16, vinculados 15\". OS sem previsto não mostra.", opcional: true },
  { id: "clienteLocal", label: "Cliente e local", dica: "Cliente, documento, endereço e o local atendido." },
  { id: "equipe", label: "Equipe, técnicos e veículo", dica: "Quem executou e o veículo usado em cada atividade." },
  { id: "equipamentos", label: "Equipamentos atendidos", dica: "Um bloco por equipamento: local, equipamento + TAG e o checklist daquele equipamento." },
  { id: "fotos", label: "Fotos da execução", dica: "As fotos tiradas na visita: do checklist (antes/depois e dos itens) e as fotos do serviço com legenda." },
  { id: "adicionais", label: "Serviços adicionais", dica: "Serviço extra pedido na visita, em destaque como “Adicional” (na versão interna, com a situação da cobrança)." },
  { id: "checklistGeral", label: "Formulário geral da atividade", dica: "Respostas e fotos que não são de um equipamento (formulário da atividade)." },
  { id: "naoAtendidos", label: "Equipamentos não atendidos", dica: "Equipamentos da OS que não foram marcados como feitos." },
  { id: "tempos", label: "Horários e duração", dica: "Início e duração de cada atividade. No PDF, a data da visita sai sempre, e as horas também até a primeira escolha salva." },
  { id: "observacoes", label: "Observações", dica: "Observações da OS e do relatório." },
  { id: "totais", label: "Valores (serviços + produtos = total)", dica: "A linha de totais, como no Field: a soma das abas Serviços e Produtos da OS e o total. OS sem nenhuma linha de valor não mostra. No PDF, só sai depois de salvar esta tela.", opcional: true },
  { id: "assinaturas", label: "Assinaturas", dica: "Assinaturas coletadas e campos para assinatura do responsável e do cliente." },
  { id: "executadoPor", label: "Executado por", dica: "No fim do relatório: assinatura, nome, função e registro de cada técnico que executou, com a data da conclusão. No relatório da atividade e no PDF, o fecho é o Responsável técnico: a assinatura só quando foi capturada." },
] as const;

/**
 * R4: as seções do relatório da ATIVIDADE. `modelo` null = todos os tipos de OS; senão, só no relatório do tipo de OS
 * com aquele modelo. Os modelos ainda não implementados (preventiva, corretiva, instalação) não têm seção aqui.
 */
export const SECOES_ATIVIDADE = [
  { id: "situacaoEquipamento", modelo: null, label: "Situação por equipamento", dica: "Normal, atenção ou parado, com o que foi encontrado e o que cada equipamento precisa. Vai no resumo do topo e no bloco do equipamento." },
  // Anotação 07/12: a foto de perfil de cada técnico presente, ao lado do nome e da função, em "Quem atendeu"
  { id: "fotoQuemAtendeu", modelo: null, label: "Foto de quem atendeu", dica: "A foto de perfil de cada técnico presente, ao lado do nome e da função. Sem foto no cadastro, as iniciais. Desligada, só os nomes." },
  { id: "acompanhante", modelo: null, label: "Quem acompanhou no local", dica: "Nome e função de quem acompanhou o serviço pelo cliente." },
  { id: "conclusao", modelo: null, label: "Conclusão e próximo passo", dica: "Sai das situações dos equipamentos (ex.: 31 funcionando, 1 parado e o que ele tem; próximo passo: orçamento de reparo). O escritório pode escrever outro na OS, aba Relatórios." },
  // R12 (REL-4453): o "Produto aplicado" sai em qualquer tipo de OS que tenha produto com registro lançado ou informado
  { id: "higienizacaoProduto", modelo: null, label: "Produto aplicado", dica: "Produto, fabricante e registro Anvisa: o informado na OS ou o material lançado com registro. Na higienização, o padrão da empresa vale quando a OS não tem nenhum." },
  { id: "higienizacaoMetodo", modelo: "HIGIENIZACAO", label: "Método", dica: "Como a higienização foi feita." },
] as const satisfies readonly { id: string; modelo: ModeloRelatorioId | null; label: string; dica: string }[];

export type SecaoOsId = (typeof SECOES_RELATORIO)[number]["id"];
export type SecaoAtividadeId = (typeof SECOES_ATIVIDADE)[number]["id"];
export type SecaoRelatorioId = SecaoOsId | SecaoAtividadeId;
export interface SecaoConfig { ativo: boolean; cliente: boolean }
export type ConfigRelatorioOs = Record<SecaoRelatorioId, SecaoConfig>;

const TODAS: readonly { id: SecaoRelatorioId }[] = [...SECOES_RELATORIO, ...SECOES_ATIVIDADE];

/** Padrão: tudo ligado e visível ao cliente, menos o que é operação interna. */
export const CONFIG_RELATORIO_PADRAO: ConfigRelatorioOs = {
  resultado: { ativo: true, cliente: true },
  // A25: conferência do escritório; a empresa marca "cliente vê" se quiser
  previstoVinculado: { ativo: true, cliente: false },
  clienteLocal: { ativo: true, cliente: true },
  equipe: { ativo: true, cliente: true },
  equipamentos: { ativo: true, cliente: true },
  fotos: { ativo: true, cliente: true },
  adicionais: { ativo: true, cliente: true },
  checklistGeral: { ativo: true, cliente: true },
  naoAtendidos: { ativo: true, cliente: false },
  tempos: { ativo: true, cliente: false },
  observacoes: { ativo: true, cliente: true },
  // OS igual ao Field (pergunta 13): a linha de totais sai também para o cliente; a empresa desliga se não quiser
  totais: { ativo: true, cliente: true },
  assinaturas: { ativo: true, cliente: true },
  executadoPor: { ativo: true, cliente: true },
  // R4: relatório da atividade
  situacaoEquipamento: { ativo: true, cliente: true },
  fotoQuemAtendeu: { ativo: true, cliente: true },
  acompanhante: { ativo: true, cliente: true },
  conclusao: { ativo: true, cliente: true },
  higienizacaoProduto: { ativo: true, cliente: true },
  higienizacaoMetodo: { ativo: true, cliente: true },
};

/**
 * O que a empresa NOVA já nasce com (lib/empresa/criar-empresa): "Horários e duração" ligado, para o cliente ver a data, o
 * início, o fim e a duração de cada visita, como no Field. As empresas que já existem não mudam: sem nada gravado, vale
 * CONFIG_RELATORIO_PADRAO; com a configuração gravada, vale a delas.
 */
export const CONFIG_RELATORIO_EMPRESA_NOVA: Pick<ConfigRelatorioOs, "tempos"> = { tempos: { ativo: true, cliente: true } };

const ehSecao = (k: string): k is SecaoRelatorioId => TODAS.some((s) => s.id === k);

/** Valor salvo (JSON qualquer) + padrões = config completa. Chaves desconhecidas são ignoradas. */
export function mesclarConfigRelatorio(salvo: unknown): ConfigRelatorioOs {
  const out = Object.fromEntries(TODAS.map((s) => [s.id, { ...CONFIG_RELATORIO_PADRAO[s.id] }])) as ConfigRelatorioOs;
  if (!salvo || typeof salvo !== "object") return out; // array: as chaves ("0"…) não são seções
  for (const [k, v] of Object.entries(salvo as Record<string, unknown>)) {
    if (!ehSecao(k) || !v || typeof v !== "object") continue;
    const { ativo, cliente } = v as Partial<SecaoConfig>;
    if (typeof ativo === "boolean") out[k].ativo = ativo;
    if (typeof cliente === "boolean") out[k].cliente = cliente;
  }
  return out;
}

/** A seção aparece no relatório? As duas chaves salvas ligadas (a antiga "só interno" não aparece mais para ninguém). */
export function mostraSecao(config: ConfigRelatorioOs, secao: SecaoRelatorioId): boolean {
  const c = config[secao];
  return c.ativo && c.cliente;
}

/** Cada seção ligada ou não, já com as duas chaves conferidas: vai para o gerador do PDF e entra na versão do PDF guardado */
export type SecoesLigadas = Record<SecaoRelatorioId, boolean>;
export const secoesLigadas = (config: ConfigRelatorioOs): SecoesLigadas =>
  Object.fromEntries(TODAS.map((s) => [s.id, mostraSecao(config, s.id)])) as SecoesLigadas;
/** A empresa já salvou Impressão da OS? A nova nasce só com "Horários e duração" gravado; o salvar grava todas as seções */
export const telaJaSalva = (salvo: unknown): boolean => !!(salvo as Partial<ConfigRelatorioOs> | null)?.equipe;

/**
 * As seções no PDF. Empresa que nunca salvou "Horários e duração" ou "Valores" segue com o PDF de sempre: com as horas da
 * visita e sem os valores. Salvou a tela, vale a escolha de cada uma.
 */
export function secoesNoPdf(config: ConfigRelatorioOs, salvo: unknown): SecoesLigadas {
  const escolhidas = (salvo ?? {}) as Partial<ConfigRelatorioOs>;
  return { ...secoesLigadas(config), ...(!escolhidas.tempos && { tempos: true }), ...(!escolhidas.totais && { totais: false }) };
}

const secaoSchema = z.object({ ativo: z.boolean(), cliente: z.boolean() }).strict();
/**
 * Corpo do PUT: todas as seções do relatório da OS, cada uma { ativo, cliente } booleanos; nada além disso. As do
 * relatório da atividade (R4) e as seções novas marcadas `opcional` (A25) são opcionais: quem não manda fica com o padrão.
 */
export const configRelatorioSchema = z.object({
  ...(Object.fromEntries(SECOES_RELATORIO.map((s) => [s.id, "opcional" in s && s.opcional ? secaoSchema.optional() : secaoSchema])) as Record<SecaoOsId, typeof secaoSchema>),
  ...(Object.fromEntries(SECOES_ATIVIDADE.map((s) => [s.id, secaoSchema.optional()])) as Record<SecaoAtividadeId, z.ZodOptional<typeof secaoSchema>>),
}).strict();

