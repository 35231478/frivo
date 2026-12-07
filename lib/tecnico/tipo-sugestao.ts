/**
 * A16 (segunda rodada, item 8) — o TIPO do equipamento no cadastro em campo: confirmação só na dúvida.
 * Módulo PURO (sem Prisma): as mesmas regras no aparelho (sem sinal também), no servidor e nos testes. Os itens que
 * vêm depois (A23 etiqueta sem sinal, A24 corrigir dados) usam estas mesmas funções.
 *
 * De onde sai a certeza (cada uma liga e desliga por empresa, em `RegrasTipoEquipamento`):
 *  - o MODELO já conhecido na empresa: a correção feita por um técnico neste modelo (vale por cima de tudo do
 *    modelo) ou, sem ela, o tipo dos equipamentos da empresa com a mesma marca + modelo, quando um tipo tem pelo
 *    menos `concordanciaMinimaPct` deles;
 *  - a ETIQUETA lida pela IA, quando ela diz o tipo sem marcar como duvidoso;
 *  - a FOTO DO APARELHO lida pela IA, quando ela diz o tipo.
 * Tudo o que diz um tipo tem de dizer o MESMO tipo, e ele tem de ser coerente com a capacidade (`faixasCapacidade`).
 * Senão é dúvida: o campo fica vazio e saem 2 a 3 sugestões (o que os sinais disseram, depois os tipos mais usados
 * na empresa que combinam com a capacidade).
 *
 * O aprendizado é SÓ da empresa: o que vem do servidor é dela (empresaId) e o aparelho soma os cadastros que ele
 * mesmo ainda tem na fila.
 */
import { z } from "zod";
import { chaveComparacao } from "@/lib/texto/comparar";

/** Modelo com menos caracteres que isso (depois de normalizado) não identifica nada: coincidência demais */
export const MODELO_MIN = 3;
/** Quantas sugestões na dúvida (a especificação pede 2 a 3; o A23 pede 3 a 4 e passa o seu) */
export const SUGESTOES_PADRAO = 3;
/** Teto de modelos que vão para o aparelho (os mais cadastrados; os corrigidos vão sempre) */
export const LIMITE_MODELOS = 2000;
export const MSG_FOTO_TIPO_DESLIGADA = "A leitura do tipo pela foto está desligada nesta empresa.";
/** 1 TR = 12.000 BTU/h */
const BTU_POR_TR = 12000;

/* ───────────────────────── regras da empresa ───────────────────────── */

/** A capacidade que combina com um tipo, em BTU/h. Vazio = sem limite daquele lado. */
export interface FaixaCapacidade { tipo: string; minBtu: number | null; maxBtu: number | null }

export interface RegrasTipoEquipamento {
  /** Desligado: o tipo é escolhido como sempre foi (lista em ordem alfabética, sem sugestões e sem aprender) */
  ligado: boolean;
  /** O modelo já cadastrado na empresa (e a correção feita nele) decide o tipo */
  modeloConhecido: boolean;
  /** A leitura da etiqueta decide o tipo quando a IA não marca o tipo como duvidoso */
  etiqueta: boolean;
  /** A foto do aparelho é lida pela IA para dizer o tipo (só na dúvida e com sinal) */
  fotoDoAparelho: boolean;
  /** Dos equipamentos da empresa com o mesmo modelo, quantos % têm de ser do mesmo tipo (50 a 100) */
  concordanciaMinimaPct: number;
  /** Capacidade coerente por tipo (o valor do seletor: chave do tipo padrão ou "custom:<id>") */
  faixasCapacidade: FaixaCapacidade[];
}

/**
 * Padrão de fábrica das faixas: só os limites físicos claros (um hi-wall de 120.000 BTU/h é engano de digitação ou de
 * tipo). Os demais tipos ficam sem faixa. A empresa troca a lista inteira pela rota de configuração.
 */
export const FAIXAS_PADRAO: readonly FaixaCapacidade[] = [
  { tipo: "AR_CONDICIONADO_SPLIT", minBtu: 7000, maxBtu: 36000 },
  { tipo: "AR_CONDICIONADO_JANELA", minBtu: 5000, maxBtu: 36000 },
  { tipo: "AR_CONDICIONADO_PORTATIL", minBtu: 5000, maxBtu: 24000 },
  { tipo: "CASSETE", minBtu: 9000, maxBtu: 60000 },
  { tipo: "PISO_TETO", minBtu: 9000, maxBtu: 80000 },
  { tipo: "SELF_CONTAINED", minBtu: 24000, maxBtu: null },
  { tipo: "CHILLER", minBtu: 36000, maxBtu: null },
];

export const REGRAS_TIPO_PADRAO: RegrasTipoEquipamento = {
  ligado: true,
  modeloConhecido: true,
  etiqueta: true,
  fotoDoAparelho: true,
  concordanciaMinimaPct: 80,
  faixasCapacidade: FAIXAS_PADRAO.map((f) => ({ ...f })),
};

const btuSchema = z.number().int().min(0).max(10_000_000).nullable();
const faixaSchema = z.object({ tipo: z.string().trim().min(1).max(80), minBtu: btuSchema, maxBtu: btuSchema }).strict()
  .refine((f) => f.minBtu == null || f.maxBtu == null || f.minBtu <= f.maxBtu, { message: "A capacidade mínima passa da máxima." });

/** O que a rota de configuração aceita: tudo opcional (o que não vem fica como está); `null` volta ao padrão de fábrica */
export const regrasTipoSchema = z.object({
  ligado: z.boolean().optional(),
  modeloConhecido: z.boolean().optional(),
  etiqueta: z.boolean().optional(),
  fotoDoAparelho: z.boolean().optional(),
  concordanciaMinimaPct: z.number().int().min(50, "A concordância vai de 50 a 100%").max(100, "A concordância vai de 50 a 100%").optional(),
  faixasCapacidade: z.array(faixaSchema).max(100).optional()
    .refine((fs) => !fs || new Set(fs.map((f) => f.tipo)).size === fs.length, { message: "Um tipo aparece duas vezes nas faixas." }),
}).strict();
export type RegrasTipoEntrada = z.infer<typeof regrasTipoSchema>;

/** A coluna da empresa (JSON) → as regras. Nula, ou com lixo: o padrão de fábrica no que faltar. */
export function lerRegrasTipo(json: unknown): RegrasTipoEquipamento {
  const r = regrasTipoSchema.safeParse(json && typeof json === "object" ? json : {});
  const d = r.success ? r.data : {};
  return {
    ligado: d.ligado ?? REGRAS_TIPO_PADRAO.ligado,
    modeloConhecido: d.modeloConhecido ?? REGRAS_TIPO_PADRAO.modeloConhecido,
    etiqueta: d.etiqueta ?? REGRAS_TIPO_PADRAO.etiqueta,
    fotoDoAparelho: d.fotoDoAparelho ?? REGRAS_TIPO_PADRAO.fotoDoAparelho,
    concordanciaMinimaPct: d.concordanciaMinimaPct ?? REGRAS_TIPO_PADRAO.concordanciaMinimaPct,
    faixasCapacidade: (d.faixasCapacidade ?? REGRAS_TIPO_PADRAO.faixasCapacidade).map((f) => ({ tipo: f.tipo, minBtu: f.minBtu, maxBtu: f.maxBtu })),
  };
}

/** Junta a mudança pedida às regras atuais (o que não veio fica como está) */
export function mesclarRegrasTipo(atual: RegrasTipoEquipamento, mudanca: RegrasTipoEntrada): RegrasTipoEquipamento {
  return lerRegrasTipo({ ...atual, ...Object.fromEntries(Object.entries(mudanca).filter(([, v]) => v !== undefined)) });
}

/* ───────────────────────── o que a empresa já sabe ───────────────────────── */

/** Um modelo da empresa: as chaves normalizadas (lib/texto/comparar), quantos de cada tipo e a correção, se houver */
export interface ModeloConhecido {
  /** Marca normalizada; vazia = equipamento cadastrado sem marca */
  marca: string;
  modelo: string;
  /** valor do seletor → quantos equipamentos da empresa */
  tipos: Record<string, number>;
  /** O tipo que um técnico deixou ao corrigir o app neste modelo (vale por cima da contagem) */
  corrigido?: string | null;
}

/** O que vai no retrato da atividade (campo `cadastro.sugestaoTipo`). Ausente ou null = como sempre foi. */
export interface ConhecimentoTipos {
  regras: RegrasTipoEquipamento;
  /** valor do seletor → equipamentos ATIVOS da empresa com esse tipo (a ordem da lista) */
  uso: Record<string, number>;
  modelos: ModeloConhecido[];
}

/** Um cadastro que o aparelho ainda tem na fila (o servidor ainda pode não ter contado) */
export interface CadastroLocal { marca?: string | null; modelo?: string | null; tipo: string; tipoCorrigidoDe?: string | null }

/** As chaves do modelo; sem modelo que identifique, null (não dá para aprender nem consultar) */
export function chaveModelo(marca: string | null | undefined, modelo: string | null | undefined): { marca: string; modelo: string } | null {
  const m = chaveComparacao(modelo);
  return m.length >= MODELO_MIN ? { marca: chaveComparacao(marca), modelo: m } : null;
}

/** Mesma marca? Vazio de um dos lados não impede (muita etiqueta sai sem a marca) */
const marcaCombina = (a: string, b: string) => !a || !b || a === b;

export interface SaberDoModelo { tipos: Record<string, number>; total: number; corrigido: string | null }

/**
 * O que a empresa sabe do modelo: soma as linhas do mesmo modelo (marca igual ou vazia) e os cadastros da fila.
 * A correção mais recente vence: a do aparelho (o que está na fila) por cima da do servidor; no servidor, a da marca
 * exata por cima da linha sem marca.
 */
export function saberDoModelo(c: Pick<ConhecimentoTipos, "modelos"> | null | undefined, marca: string | null | undefined, modelo: string | null | undefined, locais: readonly CadastroLocal[] = []): SaberDoModelo | null {
  const k = chaveModelo(marca, modelo);
  if (!k) return null;
  const tipos: Record<string, number> = {};
  let corrigido: string | null = null, corrigidoExato = false;
  for (const m of c?.modelos ?? []) {
    if (m.modelo !== k.modelo || !marcaCombina(m.marca, k.marca)) continue;
    for (const [t, n] of Object.entries(m.tipos)) tipos[t] = (tipos[t] ?? 0) + (Number(n) || 0);
    if (m.corrigido && (!corrigido || (!corrigidoExato && m.marca === k.marca))) { corrigido = m.corrigido; corrigidoExato = m.marca === k.marca; }
  }
  for (const l of locais) {
    const lk = chaveModelo(l.marca, l.modelo);
    if (!lk || lk.modelo !== k.modelo || !marcaCombina(lk.marca, k.marca)) continue;
    tipos[l.tipo] = (tipos[l.tipo] ?? 0) + 1;
    if (l.tipoCorrigidoDe && l.tipoCorrigidoDe !== l.tipo) corrigido = l.tipo; // a fila está em ordem: a última vence
  }
  const total = Object.values(tipos).reduce((s, n) => s + n, 0);
  return total || corrigido ? { tipos, total, corrigido } : null;
}

/* ───────────────────────── capacidade ───────────────────────── */

/** "12000 BTU/h", "12.000", "5 TR", "2,5 TR" → BTU/h. Sem número: null (nada a conferir). */
export function capacidadeEmBtu(cap: string | null | undefined): number | null {
  const m = /^\s*([\d.,]+)\s*(BTU\/h|BTU|TR)?\s*$/i.exec(cap ?? "");
  if (!m) return null;
  const tr = (m[2] ?? "").toUpperCase() === "TR";
  // "12.000" (milhar) × "2,5" (decimal): ponto só é decimal com 1 ou 2 casas depois dele
  const bruto = /^\d{1,3}(\.\d{3})+$/.test(m[1]) ? m[1].replace(/\./g, "") : m[1].replace(",", ".");
  const n = Number(bruto);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(tr ? n * BTU_POR_TR : n);
}

/** O tipo combina com a capacidade? Sem capacidade, ou tipo sem faixa: combina. */
export function coerenteComCapacidade(regras: Pick<RegrasTipoEquipamento, "faixasCapacidade">, tipo: string, btu: number | null): boolean {
  if (btu == null) return true;
  const f = regras.faixasCapacidade.find((x) => x.tipo === tipo);
  if (!f) return true;
  return (f.minBtu == null || btu >= f.minBtu) && (f.maxBtu == null || btu <= f.maxBtu);
}

/* ───────────────────────── a decisão ───────────────────────── */

export type FonteTipo = "corrigido" | "modelo" | "etiqueta" | "foto";
/** Por que ficou na dúvida: os sinais discordam, o tipo não combina com a capacidade, o modelo está dividido, ou nada */
export type MotivoDuvida = "conflito" | "incoerente" | "modeloDividido" | "semDados";

export interface SinaisTipo {
  marca?: string | null;
  modelo?: string | null;
  /** Como vai gravada: "12000 BTU/h", "5 TR" */
  capacidade?: string | null;
  /** O tipo que a leitura da etiqueta trouxe (e se a IA marcou como duvidoso) */
  etiqueta?: { tipo: string | null; duvidoso?: boolean } | null;
  /** O tipo que a leitura da foto do aparelho trouxe (e se a IA ficou na dúvida) */
  foto?: { tipo: string | null; duvidoso?: boolean } | null;
}

export interface DecisaoTipo {
  /** Preenchido = sem dúvida: o campo já vem com ele, sem perguntar */
  tipo: string | null;
  fonte: FonteTipo | null;
  duvida: boolean;
  motivo: MotivoDuvida | null;
  /** Na dúvida: os botões (valores do seletor), o mais provável primeiro */
  sugestoes: string[];
}

/** A lista inteira pelo uso da empresa (mais usado primeiro); empate e sem uso: a ordem que veio */
export function ordenarPorUso<T extends { valor: string }>(tipos: readonly T[], uso: Record<string, number> | null | undefined): T[] {
  if (!uso) return [...tipos];
  return tipos.map((t, i) => ({ t, i, n: Number(uso[t.valor]) || 0 })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.t);
}

const ROTULO_FONTE: Record<FonteTipo, string> = {
  corrigido: "Corrigido antes neste modelo",
  modelo: "Modelo já cadastrado na empresa",
  etiqueta: "Lido da etiqueta",
  foto: "Pela foto do aparelho",
};
/** O rótulo curto embaixo do campo preenchido sozinho */
export const rotuloFonte = (f: FonteTipo) => ROTULO_FONTE[f];

/**
 * Decide o tipo. `c` ausente (retrato antigo, ou a empresa desligou): como sempre foi — o tipo da etiqueta, se for um
 * dos tipos, e nenhuma sugestão.
 */
export function decidirTipo(
  tipos: readonly { valor: string }[], c: ConhecimentoTipos | null | undefined, s: SinaisTipo,
  opcoes: { locais?: readonly CadastroLocal[]; max?: number } = {},
): DecisaoTipo {
  const validos = new Set(tipos.map((t) => t.valor));
  const valido = (v: string | null | undefined): v is string => !!v && validos.has(v);
  if (!c || !c.regras.ligado) {
    const t = valido(s.etiqueta?.tipo) ? s.etiqueta!.tipo! : null;
    return { tipo: t, fonte: t ? "etiqueta" : null, duvida: !t, motivo: t ? null : "semDados", sugestoes: [] };
  }
  const { regras } = c;
  const btu = capacidadeEmBtu(s.capacidade);
  const coerente = (v: string) => coerenteComCapacidade(regras, v, btu);
  const fortes: { fonte: FonteTipo; tipo: string }[] = [];
  const fracos: string[] = [];

  const mod = regras.modeloConhecido ? saberDoModelo(c, s.marca, s.modelo, opcoes.locais) : null;
  let dividido = false;
  if (mod) {
    const porContagem = Object.entries(mod.tipos).filter(([v]) => valido(v)).sort((a, b) => b[1] - a[1]);
    const totalValido = porContagem.reduce((x, [, n]) => x + n, 0);
    if (valido(mod.corrigido)) fortes.push({ fonte: "corrigido", tipo: mod.corrigido });
    else if (porContagem.length && (porContagem[0][1] * 100) / totalValido >= regras.concordanciaMinimaPct) fortes.push({ fonte: "modelo", tipo: porContagem[0][0] });
    else dividido = porContagem.length > 0;
    fracos.push(...porContagem.map(([v]) => v));
  }
  const et = s.etiqueta;
  if (et && valido(et.tipo)) {
    // Etiqueta desligada nas regras ou tipo duvidoso: não decide, mas entra nas sugestões
    if (et.duvidoso || !regras.etiqueta) fracos.push(et.tipo);
    else fortes.push({ fonte: "etiqueta", tipo: et.tipo });
  }
  const ft = s.foto;
  if (ft && valido(ft.tipo)) {
    if (ft.duvidoso || !regras.fotoDoAparelho) fracos.push(ft.tipo);
    else fortes.push({ fonte: "foto", tipo: ft.tipo });
  }

  const distintos = [...new Set(fortes.map((f) => f.tipo))];
  if (distintos.length === 1 && coerente(distintos[0])) return { tipo: distintos[0], fonte: fortes[0].fonte, duvida: false, motivo: null, sugestoes: [] };

  // Dúvida: o que os sinais disseram (os coerentes primeiro), depois os mais usados da empresa que combinam
  const max = Math.max(1, opcoes.max ?? SUGESTOES_PADRAO);
  const dosSinais = [...new Set([...distintos, ...fracos])];
  const porUso = ordenarPorUso([...validos].map((valor) => ({ valor })), c.uso).map((t) => t.valor).filter((v) => (Number(c.uso[v]) || 0) > 0 && coerente(v));
  const sugestoes = [...new Set([...dosSinais.filter(coerente), ...dosSinais.filter((v) => !coerente(v)), ...porUso])].slice(0, max);
  const motivo: MotivoDuvida = distintos.length > 1 ? "conflito" : distintos.length === 1 ? "incoerente" : dividido ? "modeloDividido" : "semDados";
  return { tipo: null, fonte: null, duvida: true, motivo, sugestoes };
}

/**
 * A correção que ENSINA o modelo: o app tinha um tipo sem dúvida e o técnico gravou outro. Devolve o tipo que o app
 * tinha dado (vai no cadastro como `tipoCorrigidoDe`); senão null.
 */
export function tipoCorrigido(decisao: Pick<DecisaoTipo, "tipo">, escolhido: string | null | undefined): string | null {
  return decisao.tipo && escolhido && decisao.tipo !== escolhido ? decisao.tipo : null;
}
