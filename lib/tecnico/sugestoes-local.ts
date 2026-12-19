/**
 * Teste de campo 19/12 (app-07): as sugestões de Sala e Setor no cadastro em campo. A barra do teclado do iPhone mostra
 * as opções do nosso datalist (só as 3 primeiras): a ordem decide. Ordem: os usados por último nesta OS e neste local
 * (o último, depois o penúltimo), depois os mais usados; filtradas pelo que já foi digitado; a Sala só com as salas do
 * Setor escolhido; quando o último nome tem número, a primeira é o próximo (Contêiner 02 fundo → Contêiner 03 fundo).
 * Só regras (sem React): o mesmo cálculo serve a datalist e os chips logo abaixo do campo.
 */
import { chaveComparacao } from "@/lib/texto/comparar";

/** Um uso de nome no local: um equipamento com a sala e o setor dele e quando foi cadastrado */
export interface UsoNome {
  id?: string;
  setor?: string | null;
  ambiente?: string | null;
  /** Quando foi cadastrado (ISO); ausente = não se sabe (retrato antigo): vai para o fim dos recentes */
  em?: string | null;
  /** Cadastrado nesta OS (em campo, nesta atividade): vem antes dos outros do local */
  nestaOs?: boolean;
}

/** Quantos chips logo abaixo do campo (a barra do iPhone mostra 3) */
export const CHIPS_SUGESTAO = 3;
/** Quantos os "usados por último" que vêm antes dos mais usados (o último e o penúltimo) */
const RECENTES = 2;
const MAX_LISTA = 40;

/**
 * O próximo nome da sequência: o ÚLTIMO número do nome sobe um, com os mesmos zeros à esquerda
 * ("Contêiner 02 fundo" → "Contêiner 03 fundo", "Sala 01" → "Sala 02", "Sala 9" → "Sala 10"). Sem número, null.
 */
export function proximoDaSequencia(nome: string): string | null {
  const v = nome.trim();
  const m = /(\d+)(?!.*\d)/.exec(v);
  if (!m) return null;
  const n = String(Number(m[1]) + 1).padStart(m[1].length, "0");
  return v.slice(0, m.index) + n + v.slice(m.index + m[1].length);
}

const tempo = (u: UsoNome) => (u.em ? Date.parse(u.em) || 0 : 0);
/** O mais recente primeiro; os desta OS antes dos outros do local */
const maisRecente = (a: UsoNome, b: UsoNome) => Number(!!b.nestaOs) - Number(!!a.nestaOs) || tempo(b) - tempo(a);
const natural = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });

interface Grupo { nome: string; chave: string; n: number; primeiro: number }

/** Os nomes distintos (a grafia do uso mais recente), na ordem: os 2 mais recentes, depois os mais usados */
function ordenar(usos: readonly UsoNome[], campo: "ambiente" | "setor"): Grupo[] {
  const recentes = [...usos].filter((u) => (u[campo] ?? "").trim()).sort(maisRecente);
  const grupos = new Map<string, Grupo>();
  recentes.forEach((u, i) => {
    const nome = (u[campo] ?? "").trim();
    const chave = chaveComparacao(nome);
    const g = grupos.get(chave);
    if (g) g.n++; else grupos.set(chave, { nome, chave, n: 1, primeiro: i });
  });
  const todos = [...grupos.values()]; // já na ordem do mais recente
  const resto = todos.slice(RECENTES).sort((a, b) => b.n - a.n || a.primeiro - b.primeiro || natural(a.nome, b.nome));
  return [...todos.slice(0, RECENTES), ...resto];
}

/**
 * Bate com o digitado: começa com ele primeiro, depois contém; o igual ao digitado sai (já está no campo). O campo com
 * um nome inteiro que o local já usa (escolhido num chip, ou o Setor que já veio aberto) não filtra: os outros continuam
 * à mão para trocar.
 */
function filtrar(nomes: string[], digitado: string): string[] {
  const d = chaveComparacao(digitado);
  if (!d) return nomes;
  if (nomes.some((n) => chaveComparacao(n) === d)) return nomes.filter((n) => chaveComparacao(n) !== d);
  const comeca = nomes.filter((n) => chaveComparacao(n).startsWith(d) && chaveComparacao(n) !== d);
  const contem = nomes.filter((n) => !chaveComparacao(n).startsWith(d) && chaveComparacao(n).includes(d));
  return [...comeca, ...contem];
}

const semRepetir = (nomes: string[]) => {
  const vistos = new Set<string>();
  return nomes.filter((n) => { const c = chaveComparacao(n); if (!c || vistos.has(c)) return false; vistos.add(c); return true; });
};

/**
 * As salas sugeridas: só as do Setor escolhido (setor vazio = todas). A primeira é o próximo da sequência do último
 * nome usado (o primeiro livre: o 03 já existe, vai o 04), depois os 2 usados por último e os mais usados.
 */
export function sugestoesSala(usos: readonly UsoNome[], digitado: string, setor: string, max = MAX_LISTA): string[] {
  const s = chaveComparacao(setor);
  const doSetor = s ? usos.filter((u) => chaveComparacao(u.setor) === s) : usos;
  const ordem = ordenar(doSetor, "ambiente");
  const existe = new Set(ordem.map((g) => g.chave));
  let proximo = ordem[0] ? proximoDaSequencia(ordem[0].nome) : null;
  for (let i = 0; proximo && existe.has(chaveComparacao(proximo)) && i < 500; i++) proximo = proximoDaSequencia(proximo);
  return filtrar(semRepetir([...(proximo ? [proximo] : []), ...ordem.map((g) => g.nome)]), digitado).slice(0, max);
}

/** Os setores sugeridos: os 2 usados por último (desta OS primeiro), depois os mais usados no local */
export function sugestoesSetor(usos: readonly UsoNome[], digitado: string, max = MAX_LISTA): string[] {
  return filtrar(ordenar(usos, "setor").map((g) => g.nome), digitado).slice(0, max);
}

/** O Setor com que o cadastro já abre: o último usado nesta OS (nenhum = vazio) */
export function setorInicial(usos: readonly UsoNome[]): string {
  return ([...usos].filter((u) => u.nestaOs && (u.setor ?? "").trim()).sort(maisRecente)[0]?.setor ?? "").trim();
}

type ComNome = { id: string; setor?: string | null; ambiente?: string | null };

/**
 * Os usos que a tela conhece: os do servidor (`cadastro.usos`) e os cadastros desta atividade ainda na fila do aparelho
 * (os mais novos de todos, nesta OS, na ordem em que foram feitos). Retrato antigo (sem `usos`): os equipamentos do
 * local sem data (a ordem fica a dos mais usados).
 */
export function usosDaTela(
  doServidor: readonly UsoNome[] | undefined, daUnidade: readonly ComNome[], daAtividade: readonly { equipamento: ComNome; pendente?: boolean }[],
  /** Retrato antigo: as listas de setores e salas que ele já trazia também entram (sem data) */
  listas?: { setores?: readonly string[]; ambientes?: readonly string[] } | null, agora = Date.now(),
): UsoNome[] {
  const base: UsoNome[] = doServidor ? [...doServidor] : [
    ...daUnidade.map((e) => ({ id: e.id, setor: e.setor, ambiente: e.ambiente })),
    ...(listas?.setores ?? []).map((setor) => ({ setor })), ...(listas?.ambientes ?? []).map((ambiente) => ({ ambiente })),
  ];
  const conhecidos = new Set(base.map((u) => u.id));
  const naFila = daAtividade.filter((e) => e.pendente && !conhecidos.has(e.equipamento.id))
    .map((e, i) => ({ id: e.equipamento.id, setor: e.equipamento.setor, ambiente: e.equipamento.ambiente, em: new Date(agora + i).toISOString(), nestaOs: true }));
  return [...naFila, ...base];
}

export const ROTULO_SUGESTOES_SALA = "Sugestões de sala";
export const ROTULO_SUGESTOES_SETOR = "Sugestões de setor";
