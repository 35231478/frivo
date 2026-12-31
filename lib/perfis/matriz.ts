/**
 * Matriz de permissões do editor de perfil (Configurações › Perfis de acesso). Puro: só decide o que marcar, a tela
 * desenha. Nada aqui inventa permissão: as linhas são os módulos de `SECOES` e as ações são as de cada módulo.
 *
 * Regras:
 *  - colunas fixas Ver, Criar, Editar, Excluir; o resto das ações do módulo ("especiais") fica recolhido na linha;
 *  - marcar a linha ou a coluna liga/desliga só as ações que o módulo TEM; as que restringem ("Ver só os próprios")
 *    ficam desligadas no marcar e no desmarcar em massa (acesso total nunca nasce limitado — a regra do antigo
 *    "Selecionar tudo"); ligar uma delas é sempre à mão;
 *  - toda mudança copia o objeto e mexe só nas chaves pedidas: chaves que o editor não mostra passam intactas
 *    (quem filtra módulo que não existe mais é o servidor, ao gravar — `soModulosConhecidos`).
 */
import { SECOES, ehRestritiva, rotuloDaAcao, type Acao, type ModuloDef, type Permissoes, type SecaoDef } from "@/lib/permissoes";

/** As colunas da matriz, na ordem. "visualizar" aparece como "Ver". */
export const COLUNAS_MATRIZ: { acao: Acao; rotulo: string }[] = [
  { acao: "visualizar", rotulo: "Ver" },
  { acao: "criar", rotulo: "Criar" },
  { acao: "editar", rotulo: "Editar" },
  { acao: "excluir", rotulo: "Excluir" },
];
const BASE = new Set<Acao>(COLUNAS_MATRIZ.map((c) => c.acao));

/** Rótulo curto de uma ação na matriz (Ver em vez de Visualizar; o resto, o do cadastro de perfis). */
export const rotuloAcao = (a: Acao, modulo = "") => COLUNAS_MATRIZ.find((c) => c.acao === a)?.rotulo ?? rotuloDaAcao(modulo, a);

/** As ações do módulo fora das quatro colunas (ficam recolhidas na linha). */
export const especiais = (m: ModuloDef): Acao[] => m.acoes.filter((a) => !BASE.has(a));

export type Estado = "todas" | "algumas" | "nenhuma";

const ligada = (p: Permissoes, modulo: string, a: Acao) => p[modulo]?.[a] === true;

function estadoDe(marcas: boolean[]): Estado {
  if (marcas.length === 0) return "nenhuma";
  const n = marcas.filter(Boolean).length;
  return n === 0 ? "nenhuma" : n === marcas.length ? "todas" : "algumas";
}

/** A linha está toda marcada? (conta só as ações que liberam; "Ver só os próprios" não entra) */
export const estadoLinha = (p: Permissoes, m: ModuloDef): Estado =>
  estadoDe(m.acoes.filter((a) => !ehRestritiva(a)).map((a) => ligada(p, m.id, a)));

/** A coluna está toda marcada, entre os módulos dados que têm a ação? */
export const estadoColuna = (p: Permissoes, acao: Acao, modulos: readonly ModuloDef[]): Estado =>
  estadoDe(modulos.filter((m) => m.acoes.includes(acao)).map((m) => ligada(p, m.id, acao)));

/** Liga/desliga UMA ação de UM módulo. Só a chave pedida muda. */
export function marcarAcao(p: Permissoes, modulo: string, acao: Acao, v: boolean): Permissoes {
  return { ...p, [modulo]: { ...p[modulo], [acao]: v } };
}

/** Marca/desmarca a linha inteira: todas as ações do módulo (a restritiva fica desligada). */
export function marcarLinha(p: Permissoes, m: ModuloDef, v: boolean): Permissoes {
  const linha = { ...p[m.id] };
  for (const a of m.acoes) linha[a] = v && !ehRestritiva(a);
  return { ...p, [m.id]: linha };
}

/** Marca/desmarca a coluna nos módulos dados (os da busca, na tela) que têm a ação. */
export function marcarColuna(p: Permissoes, acao: Acao, modulos: readonly ModuloDef[], v: boolean): Permissoes {
  const n = { ...p };
  for (const m of modulos) if (m.acoes.includes(acao)) n[m.id] = { ...n[m.id], [acao]: v && !ehRestritiva(acao) };
  return n;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Busca: o módulo aparece se o nome dele, o da seção ou o de alguma ação casar. `abrir` = casou numa ação especial
 * (a linha abre para mostrar).
 */
export function filtrarMatriz(busca: string, secoes: readonly SecaoDef[] = SECOES) {
  const q = semAcento(busca.trim());
  return secoes.map((s) => {
    const modulos = s.modulos.flatMap((m) => {
      if (!q || semAcento(m.label).includes(q) || semAcento(s.label).includes(q)) return [{ modulo: m, abrir: false }];
      const casaEspecial = especiais(m).some((a) => semAcento(rotuloDaAcao(m.id, a)).includes(q));
      const casaBase = m.acoes.some((a) => BASE.has(a) && (semAcento(rotuloAcao(a)).includes(q) || semAcento(rotuloDaAcao(m.id, a)).includes(q)));
      return casaEspecial || casaBase ? [{ modulo: m, abrir: casaEspecial }] : [];
    });
    return { secao: s, modulos };
  }).filter((g) => g.modulos.length > 0);
}

export interface ResumoPerfil {
  /** Ações ligadas que liberam algo */
  permissoes: number;
  /** Módulos com alguma ação ligada */
  modulos: { id: string; label: string; acoes: string[]; limitado: boolean }[];
}

/** O que o perfil pode: por módulo, as ações ligadas (e se está limitado a "só os próprios"). */
export function resumoDoPerfil(p: Permissoes, secoes: readonly SecaoDef[] = SECOES): ResumoPerfil {
  const modulos = secoes.flatMap((s) => s.modulos).flatMap((m) => {
    const acoes = m.acoes.filter((a) => !ehRestritiva(a) && ligada(p, m.id, a));
    if (acoes.length === 0) return [];
    return [{ id: m.id, label: m.label, acoes: acoes.map((a) => rotuloAcao(a, m.id)), limitado: m.acoes.some((a) => ehRestritiva(a) && ligada(p, m.id, a)) }];
  });
  return { permissoes: modulos.reduce((t, m) => t + m.acoes.length, 0), modulos };
}

/**
 * As seções da matriz SEM as permissões de módulos que a empresa desligou (Loja de Módulos).
 *
 * `oculta(modulo, acao)` diz se a caixa sai da tela — quem responde é `permissaoDeModuloDesligado`, a mesma
 * ponte RBAC → módulo do gate da API. A ação some da linha; a linha sem nenhuma ação some; a seção vazia
 * some. As funções de marcar recebem estes módulos já filtrados, então marcar a linha ou a coluna NUNCA
 * mexe na permissão escondida — e como toda mudança copia o objeto, o valor guardado no perfil passa
 * intacto ao salvar. Religando o módulo, a caixa volta como estava.
 */
export function secoesVisiveis(oculta: (modulo: string, acao: Acao) => boolean, secoes: readonly SecaoDef[] = SECOES): SecaoDef[] {
  return secoes
    .map((s) => ({
      ...s,
      modulos: s.modulos
        .map((m) => ({ ...m, acoes: m.acoes.filter((a) => !oculta(m.id, a)) }))
        .filter((m) => m.acoes.length > 0),
    }))
    .filter((s) => s.modulos.length > 0);
}

/** Quantas permissões LIGADAS o perfil guarda em módulos desligados (a tela avisa que ficam guardadas). */
export function guardadasEmModuloDesligado(p: Permissoes, oculta: (modulo: string, acao: Acao) => boolean): number {
  return SECOES.flatMap((s) => s.modulos).reduce(
    (t, m) => t + m.acoes.filter((a) => !ehRestritiva(a) && oculta(m.id, a) && ligada(p, m.id, a)).length, 0);
}
