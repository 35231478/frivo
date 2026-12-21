/**
 * Teste de campo 19/12 (app-06): "+ Adicionar equipamento" na atividade, com três caminhos claros, o "Cadastrar outro
 * igual" depois do cadastro e o aviso de nome repetido no mesmo local. Só regras e textos (sem React).
 */
import { chaveComparacao } from "@/lib/texto/comparar";

export const ROTULO_ADICIONAR_EQUIPAMENTO = "Adicionar equipamento";
export const OPCAO_ESCANEAR = "Escanear etiqueta";
export const DESC_ESCANEAR = "QR da Frivo, código de barras ou foto da etiqueta.";
export const OPCAO_DO_LOCAL = "Escolher dos equipamentos deste local";
export const OPCAO_CADASTRAR_NOVO = "Cadastrar equipamento novo";
export const DESC_CADASTRAR_NOVO = "Não está no local: cadastra aqui, já nesta atividade.";
export const DESC_CADASTRAR_LOCAL_VAZIO = "Este local ainda não tem equipamento cadastrado.";

/** Quantos equipamentos do local ainda estão fora desta atividade (a linha de baixo do "Escolher") */
export function descDoLocal(n: number): string {
  if (n <= 0) return "Nenhum outro equipamento neste local.";
  return n === 1 ? "1 equipamento ainda fora desta atividade." : `${n} equipamentos ainda fora desta atividade.`;
}

// Depois de salvar o cadastro
export const TITULO_CADASTRADO = "Equipamento cadastrado";
export const ROTULO_ABRIR_CADASTRADO = "Abrir o equipamento";
export const ROTULO_OUTRO_IGUAL = "Cadastrar outro igual";
export const DESC_OUTRO_IGUAL = "Mesmo tipo, marca, modelo, capacidade e setor.";
export const ROTULO_VOLTAR_ATIVIDADE_CADASTRO = "Voltar para a atividade";

/** O que o "Cadastrar outro igual" leva para o próximo cadastro (a sala e o nº de série, não: cada aparelho tem o seu) */
export interface BaseIgual {
  tipo: string; marca: string; modelo: string; capacidade: string; unidadeCap: string; setor: string;
}

/** Um nome que já existe no local (o equipamento cadastrado ou um da fila deste aparelho) */
export interface NomeNoLocal { ambiente?: string | null; setor?: string | null }

/**
 * O próximo nome da sequência: o ÚLTIMO número do nome sobe um, com os mesmos zeros à esquerda
 * ("Contêiner 02 fundo" → "Contêiner 03 fundo", "Sala 9" → "Sala 10"). Sem número, null.
 */
export function proximoNomeNumerado(nome: string): string | null {
  const v = nome.trim();
  const m = /(\d+)(?!.*\d)/.exec(v);
  if (!m) return null;
  const n = String(Number(m[1]) + 1).padStart(m[1].length, "0");
  return v.slice(0, m.index) + n + v.slice(m.index + m[1].length);
}

const mesmoSetor = (a?: string | null, b?: string | null) => chaveComparacao(a) === chaveComparacao(b);

/** Quantos do local já têm esta sala no mesmo setor (sala vazia nunca repete) */
export function contarNomeRepetido(ambiente: string, setor: string, existentes: readonly NomeNoLocal[]): number {
  const chave = chaveComparacao(ambiente);
  if (!chave) return 0;
  return existentes.filter((e) => chaveComparacao(e.ambiente) === chave && mesmoSetor(e.setor, setor)).length;
}

/**
 * O nome diferente sugerido: o próximo número livre da sequência; sem número no nome, o nome com " 2", " 3"...
 * (o primeiro que ninguém do local usa no mesmo setor).
 */
export function sugerirNomeDiferente(ambiente: string, setor: string, existentes: readonly NomeNoLocal[]): string {
  const base = ambiente.trim();
  let candidato = proximoNomeNumerado(base) ?? `${base} 2`;
  for (let i = 0; i < 200 && contarNomeRepetido(candidato, setor, existentes) > 0; i++) {
    candidato = proximoNomeNumerado(candidato) ?? `${candidato} 2`;
  }
  return candidato;
}

export function msgNomeRepetido(ambiente: string, n: number): string {
  const quantos = n === 1 ? "Já existe um equipamento" : `Já existem ${n} equipamentos`;
  return `${quantos} com a sala "${ambiente.trim()}" neste local. Diferencie para não confundir no relatório.`;
}
export const rotuloUsarSugestao = (s: string) => `Usar "${s}"`;
