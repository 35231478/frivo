/**
 * Histórico de alterações do formulário (padrão do Field): cada mudança vira uma entrada com "antes" e "depois".
 * Funções puras (sem banco): o servidor grava o que elas devolvem em `formulario_historico`.
 */
import { TIPOS_PERGUNTA } from "@/lib/formularios/perguntas";

export interface EntradaHistorico { acao: string; descricao: string; antes?: string | string[] | null; depois?: string | string[] | null }

type Visibilidade = "PUBLICO" | "INTERNO";
const ROTULO_VISIBILIDADE: Record<Visibilidade, string> = { PUBLICO: "Público", INTERNO: "Interno" };
const simNao = (v: boolean) => (v ? "Sim" : "Não");

export interface GeraisHistorico { nome: string; descricao: string | null; visibilidade: Visibilidade; avaliado: boolean; ativo: boolean }

/** As mudanças nas definições gerais (só o que veio e mudou) */
export function mudancasGerais(antes: GeraisHistorico, depois: Partial<GeraisHistorico>): EntradaHistorico[] {
  const r: EntradaHistorico[] = [];
  if (depois.nome !== undefined && depois.nome !== antes.nome) {
    r.push({ acao: "nome", descricao: "alterou o nome do formulário", antes: antes.nome, depois: depois.nome });
  }
  if (depois.descricao !== undefined && (depois.descricao ?? "") !== (antes.descricao ?? "")) {
    r.push({ acao: "descricao", descricao: "alterou a descrição do formulário", antes: antes.descricao ?? "", depois: depois.descricao ?? "" });
  }
  if (depois.visibilidade !== undefined && depois.visibilidade !== antes.visibilidade) {
    r.push({ acao: "visibilidade", descricao: "alterou a visibilidade do formulário", antes: ROTULO_VISIBILIDADE[antes.visibilidade], depois: ROTULO_VISIBILIDADE[depois.visibilidade] });
  }
  if (depois.avaliado !== undefined && depois.avaliado !== antes.avaliado) {
    r.push({ acao: "avaliado", descricao: "alterou o formulário avaliado", antes: simNao(antes.avaliado), depois: simNao(depois.avaliado) });
  }
  if (depois.ativo !== undefined && depois.ativo !== antes.ativo) {
    r.push(depois.ativo
      ? { acao: "desarquivado", descricao: "desarquivou o formulário" }
      : { acao: "arquivado", descricao: "arquivou o formulário" });
  }
  return r;
}

export interface PerguntaHistorico { label: string; tipo: string; obrigatorio: boolean }
const rotuloTipo = (t: string) => TIPOS_PERGUNTA.find((x) => x.id === t)?.rotulo ?? t;

/** Uma linha por pergunta, na ordem: "1. Dreno ok (Sim / Não) *" */
export const linhasDasPerguntas = (l: readonly PerguntaHistorico[]) =>
  l.map((p, i) => `${i + 1}. ${p.label} (${rotuloTipo(p.tipo)})${p.obrigatorio ? " *" : ""}`);

/** As perguntas mudaram? Uma entrada só, com a lista antes e depois (texto, tipo, obrigatória e ordem) */
export function mudancaDasPerguntas(antes: readonly PerguntaHistorico[], depois: readonly PerguntaHistorico[]): EntradaHistorico | null {
  const a = linhasDasPerguntas(antes);
  const d = linhasDasPerguntas(depois);
  if (a.length === d.length && a.every((x, i) => x === d[i])) return null;
  return { acao: "perguntas", descricao: "alterou as perguntas do formulário", antes: a, depois: d };
}

export interface VinculoHistorico { tipoEquipamento: string; tipoOs: string; obrigatorioConcluir: boolean; obrigatorioImpedimento: boolean }
const linhasDoVinculo = (v: VinculoHistorico) => [
  `Tipo de equipamento: ${v.tipoEquipamento}`, `Tipo de OS: ${v.tipoOs}`,
  `Obrigatório ao concluir: ${simNao(v.obrigatorioConcluir)}`,
  // "Ao impedir" não tem efeito nem tela: só entra quando está gravado
  ...(v.obrigatorioImpedimento ? ["Obrigatório ao impedir: Sim"] : []),
];

export function mudancaDoVinculo(antes: VinculoHistorico | null, depois: VinculoHistorico | null): EntradaHistorico | null {
  if (!antes && depois) return { acao: "vinculo_incluido", descricao: `vinculou o tipo de equipamento ${depois.tipoEquipamento}`, antes: null, depois: linhasDoVinculo(depois) };
  if (antes && !depois) return { acao: "vinculo_excluido", descricao: `desvinculou o tipo de equipamento ${antes.tipoEquipamento}`, antes: linhasDoVinculo(antes), depois: null };
  if (!antes || !depois) return null;
  const a = linhasDoVinculo(antes), d = linhasDoVinculo(depois);
  if (a.every((x, i) => x === d[i])) return null;
  return { acao: "vinculo_alterado", descricao: `alterou o vínculo do tipo de equipamento ${depois.tipoEquipamento}`, antes: a, depois: d };
}

export interface VinculoTipoOsHistorico { tipoOs: string; obrigatorioIniciar: boolean; obrigatorioConcluir: boolean; obrigatorioImpedir: boolean }
const linhasDoVinculoTipoOs = (v: VinculoTipoOsHistorico) => [
  `Tipo de OS: ${v.tipoOs}`, `Obrigatório ao iniciar: ${simNao(v.obrigatorioIniciar)}`,
  `Obrigatório ao concluir: ${simNao(v.obrigatorioConcluir)}`, `Obrigatório ao impedir: ${simNao(v.obrigatorioImpedir)}`,
];

/** O vínculo do formulário com o tipo de OS (uma vez por atividade) */
export function mudancaDoVinculoTipoOs(antes: VinculoTipoOsHistorico | null, depois: VinculoTipoOsHistorico | null): EntradaHistorico | null {
  if (!antes && depois) return { acao: "vinculo_incluido", descricao: `vinculou o tipo de OS ${depois.tipoOs}`, antes: null, depois: linhasDoVinculoTipoOs(depois) };
  if (antes && !depois) return { acao: "vinculo_excluido", descricao: `desvinculou o tipo de OS ${antes.tipoOs}`, antes: linhasDoVinculoTipoOs(antes), depois: null };
  if (!antes || !depois) return null;
  const a = linhasDoVinculoTipoOs(antes), d = linhasDoVinculoTipoOs(depois);
  if (a.every((x, i) => x === d[i])) return null;
  return { acao: "vinculo_alterado", descricao: `alterou o vínculo do tipo de OS ${depois.tipoOs}`, antes: a, depois: d };
}
