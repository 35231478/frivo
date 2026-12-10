/**
 * OS IGUAL AO FIELD, PARTE 7 (docs/os-field/igual-ao-field.md e a parte 8 da proposta.md) — regras puras, sem banco:
 *
 *  - o Resumo da OS: a marca do que a IA leu (a OS mudou, a marca muda) e quando refazer sozinho;
 *  - os Marcadores: o nome, a cor (a paleta do seletor) e a pesquisa;
 *  - a Classificação da atividade: o nome;
 *  - o Tipo de OS na OS: o da própria OS; sem ele (as OS de antes), o das atividades;
 *  - o "Visualizado em" de Editar atividade.
 */
import { paletaSelecao } from "@/lib/ui/tokens";
import { formatarDataHora } from "@/lib/utils";
import { tipoDaOs } from "@/lib/os/ficha/geral-field";

/* ───────────── Resumo da OS ───────────── */

/** O tamanho máximo do resumo (o escrito à mão também) */
export const RESUMO_MAX = 4000;

/**
 * A marca do que a IA leu (FNV-1a de 32 bits, em hexadecimal). Não é segurança: só diz se os dados da OS mudaram
 * desde o último resumo. A mesma entrada dá sempre a mesma marca.
 */
export function marcaDoResumo(dados: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < dados.length; i++) {
    h ^= dados.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${dados.length.toString(16)}-${h.toString(16).padStart(8, "0")}`;
}

export interface EstadoResumo { resumo: string | null; resumoEditado: boolean; resumoBase: string | null }

/**
 * Ao abrir a OS, a IA refaz o resumo? Só quando não há resumo ou a OS mudou desde o último. O escrito à mão nunca é
 * trocado sozinho (o "Refazer" pergunta antes).
 */
export function resumoPrecisaRefazer(os: EstadoResumo, marcaAtual: string): boolean {
  if (os.resumoEditado) return false;
  if (!os.resumo?.trim()) return true;
  return os.resumoBase !== marcaAtual;
}

/* ───────────── Marcadores e Classificação ───────────── */

export const MARCADOR_NOME_MAX = 40;
export const CLASSIFICACAO_NOME_MAX = 60;

/** As cores do marcador: a mesma paleta dos outros seletores do Frivo */
export const PALETA_MARCADOR: readonly string[] = paletaSelecao;

/** O nome do cadastro: sem espaço sobrando nas pontas nem repetido no meio */
export const nomeDoCadastro = (nome: unknown): string => String(nome ?? "").replace(/\s+/g, " ").trim();

/** O que falta para criar o marcador (null = pode criar) */
export function erroDoMarcador(m: { nome: unknown; cor: unknown }): string | null {
  const nome = nomeDoCadastro(m.nome);
  if (!nome) return "Escreva o nome do marcador.";
  if (nome.length > MARCADOR_NOME_MAX) return `O nome tem no máximo ${MARCADOR_NOME_MAX} caracteres.`;
  if (typeof m.cor !== "string" || !PALETA_MARCADOR.includes(m.cor)) return "Escolha uma das cores.";
  return null;
}

/** O que falta para criar a classificação (null = pode criar) */
export function erroDaClassificacao(nome: unknown): string | null {
  const n = nomeDoCadastro(nome);
  if (!n) return "Escreva o nome da classificação.";
  if (n.length > CLASSIFICACAO_NOME_MAX) return `O nome tem no máximo ${CLASSIFICACAO_NOME_MAX} caracteres.`;
  return null;
}

/** A pesquisa da lista: sem diferença de maiúscula nem de acento */
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function pesquisarPorNome<T extends { nome: string }>(lista: readonly T[], busca: string): T[] {
  const b = semAcento(busca.trim());
  return b ? lista.filter((x) => semAcento(x.nome).includes(b)) : [...lista];
}

/** Os nomes marcados, para o antes e o depois do Histórico ("Garantia, Urgente"; sem nenhum, "vazio") */
export const nomesNoHistorico = (lista: readonly { nome: string }[]): string =>
  lista.length ? lista.map((m) => m.nome).join(", ") : "vazio";

/* ───────────── Tipo de OS na OS ───────────── */

/**
 * O Tipo de OS de Dados da OS: o da própria OS, com os minutos das atividades; as OS de antes (sem o tipo na OS)
 * continuam mostrando os tipos das atividades.
 */
export function tipoNaOs(os: {
  tipoOs?: { id: string; nome: string } | null;
  atividades?: readonly { status: string; duracaoMin?: number | null; tipoOs?: { id: string; nome: string } | null }[] | null;
}): { nome: string; minutos: number | null; daOs: boolean } | null {
  const dasAtividades = tipoDaOs(os.atividades ?? []);
  if (os.tipoOs) {
    const minutos = (os.atividades ?? []).filter((a) => a.status !== "CANCELADA")
      .reduce((s, a) => s + (a.duracaoMin && a.duracaoMin > 0 ? a.duracaoMin : 0), 0);
    return { nome: os.tipoOs.nome, minutos: minutos > 0 ? minutos : null, daOs: true };
  }
  return dasAtividades ? { ...dasAtividades, daOs: false } : null;
}

/* ───────────── Visualizado em ───────────── */

/** "Visualizado em 10/12/2026 às 08:12" (a primeira vez que o colaborador abriu a atividade no app) */
export function textoVisualizado(d: string | Date | null | undefined): string {
  return d ? `Visualizado em ${formatarDataHora(d)}` : "Ainda não visualizado no app";
}
