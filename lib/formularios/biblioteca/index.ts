/**
 * Biblioteca de formulários de climatização: 7 equipamentos x 9 serviços.
 * O modelo é só código: a empresa importa e recebe um formulário NOVO dela (perguntas e condições com ids próprios).
 * Mudar um modelo aqui (e subir a `versao` do equipamento) nunca muda a cópia: a importação não guarda ligação, só o
 * registro de onde veio (formulario_templates.origem_biblioteca).
 */
import { CASSETE, PISO_TETO, SPLIT } from "./splits";
import { CHILLER, SPLITAO, VRF } from "./centrais";
import { CAMARA_FRIA } from "./camara";
import { testeDaInstalacao } from "./comum";
import type { DefinicaoEquipamento } from "./definicao";
import { daRotina, montar, type EquipamentoId, type ModeloBiblioteca, type P, type ServicoId } from "./tipos";
import type { FonteId } from "./fontes";

export { FONTES, type FonteId } from "./fontes";
export type { EquipamentoId, ModeloBiblioteca, PerguntaBiblioteca, ServicoId } from "./tipos";

const DEFINICOES: readonly DefinicaoEquipamento[] = [SPLIT, PISO_TETO, CASSETE, VRF, SPLITAO, CHILLER, CAMARA_FRIA];

export const EQUIPAMENTOS: readonly { id: EquipamentoId; nome: string }[] = DEFINICOES.map(({ id, nome }) => ({ id, nome }));

interface Servico { id: ServicoId; nome: string; descricao: string; de: (d: DefinicaoEquipamento) => readonly [readonly P[], readonly FonteId[]] }
export const SERVICOS: readonly Servico[] = [
  { id: "preventiva-mensal", nome: "Preventiva mensal", descricao: "Limpeza, inspeção e medições do mês", de: (d) => [daRotina(d.rotina, "M"), d.fontesRotina] },
  { id: "preventiva-trimestral", nome: "Preventiva trimestral", descricao: "A mensal e os itens de cada três meses", de: (d) => [daRotina(d.rotina, "T"), d.fontesRotina] },
  { id: "preventiva-semestral", nome: "Preventiva semestral", descricao: "A trimestral e os itens de cada seis meses", de: (d) => [daRotina(d.rotina, "S"), d.fontesRotina] },
  { id: "preventiva-anual", nome: "Preventiva anual", descricao: "A rotina completa do ano", de: (d) => [daRotina(d.rotina, "A"), d.fontesRotina] },
  { id: "higienizacao", nome: "Higienização", descricao: "Limpeza completa, com fotos de antes e depois", de: (d) => [d.higienizacao, d.fontesHigienizacao] },
  { id: "corretiva", nome: "Corretiva", descricao: "Defeito, causa, reparo e medições finais", de: (d) => [d.corretiva, d.fontesCorretiva] },
  { id: "instalacao", nome: "Instalação com start-up", descricao: "Montagem, testes, partida e entrega", de: (d) => [d.instalacao, d.fontesInstalacao] },
  { id: "teste", nome: "Teste de pressão e vácuo", descricao: "Estanqueidade, vácuo e fotos dos instrumentos", de: (d) => [testeDaInstalacao(d.instalacao), d.fontesInstalacao] },
  { id: "vistoria", nome: "Vistoria técnica", descricao: "Identificação, estado e recomendação", de: (d) => [d.vistoria, d.fontesVistoria] },
];

export const BIBLIOTECA: readonly ModeloBiblioteca[] = DEFINICOES.flatMap((d) => SERVICOS.map((s): ModeloBiblioteca => {
  const [perguntas, fontes] = s.de(d);
  return { id: `${d.id}/${s.id}`, versao: d.versao, equipamento: d.id, servico: s.id, nome: `${d.nome}: ${s.nome}`, descricao: s.descricao, perguntas: montar(perguntas), fontes: [...fontes] };
}));

export const modeloDaBiblioteca = (id: string) => BIBLIOTECA.find((m) => m.id === id) ?? null;

/** O que fica gravado na cópia: "split/preventiva-mensal@1" */
export const origemDoModelo = (m: Pick<ModeloBiblioteca, "id" | "versao">) => `${m.id}@${m.versao}`;
/** O modelo de uma origem gravada (sem a versão) */
export const modeloDaOrigem = (origem: string | null | undefined) => (origem ? origem.replace(/@\d+$/, "") : null);

const FOTO = new Set(["FOTO", "MULTIPLAS_IMAGENS"]);
export const resumoDoModelo = (m: ModeloBiblioteca) => ({
  perguntas: m.perguntas.length,
  fotos: m.perguntas.filter((p) => FOTO.has(p.tipo)).length,
  medicoes: m.perguntas.filter((p) => p.tipo === "NUMERO").length,
  condicionais: m.perguntas.filter((p) => p.condicao).length,
});

/** O nome da cópia: o do modelo, ou com (2), (3)… quando a empresa já tem um formulário com esse nome */
export function nomeLivre(nome: string, existentes: readonly string[]): string {
  const usados = new Set(existentes.map((n) => n.trim().toLowerCase()));
  if (!usados.has(nome.toLowerCase())) return nome;
  let n = 2;
  while (usados.has(`${nome} (${n})`.toLowerCase())) n++;
  return `${nome} (${n})`;
}
