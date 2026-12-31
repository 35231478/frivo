/**
 * A24/A30 (segunda rodada, item 5): os dados do equipamento ALTERADOS EM CAMPO pelo técnico e o que o escritório faz
 * com eles. Módulo PURO (servidor, escritório, app e testes):
 *  - a configuração "O técnico corrige dados do equipamento" (Equipes › App do colaborador): com conferência (grava na
 *    hora e o escritório confere), só sugere (o escritório aplica) ou não;
 *  - os campos que dá para corrigir em campo e o que mudou de fato (antes e depois);
 *  - as ações do escritório em Equipamentos › Conferir cadastro: Manter ou Voltar ao anterior (já gravado), Aplicar ou
 *    Descartar (sugestão);
 *  - a lista "Mesmo modelo com tipos diferentes" e os filtros "Sem unidade externa" e "Falta nº de série, marca ou modelo".
 */
import { z } from "zod";
import { chaveComparacao, mesmaChave } from "@/lib/texto/comparar";
import { CAMPO_ILEGIVEL, ehAvisoDeEtiqueta } from "@/lib/equipamento/etiqueta-ilegivel";
import { CAMPO_QR_INATIVO, ehAvisoDeQrInativo } from "@/lib/equipamento/etiqueta-inativo";

// ── Configuração ───────────────────────────────────────────────────────────────────────────────────────────────────

export const MODOS_CORRECAO = ["CONFERENCIA", "SUGERE", "NAO"] as const;
export type ModoCorrecao = (typeof MODOS_CORRECAO)[number];
/** Padrão de fábrica: grava na hora e o escritório confere */
export const MODO_CORRECAO_PADRAO: ModoCorrecao = "CONFERENCIA";
export const ROTULO_MODO_CORRECAO: Record<ModoCorrecao, string> = {
  CONFERENCIA: "Sim, com conferência do escritório",
  SUGERE: "Só sugere (o escritório aplica)",
  NAO: "Não",
};
export const DICA_MODO_CORRECAO =
  "Marca, modelo, número de série, tipo e os outros dados da ficha que o técnico confere na frente do equipamento. " +
  "Com conferência: o app grava na hora e o escritório confere em Equipamentos › Conferir cadastro, podendo voltar ao anterior. " +
  "Só sugere: o cadastro não muda até o escritório aplicar. Não: o app não oferece a correção.";
/** Qualquer valor fora da lista volta ao padrão de fábrica */
export function modoCorrecao(v: unknown): ModoCorrecao {
  return typeof v === "string" && (MODOS_CORRECAO as readonly string[]).includes(v) ? (v as ModoCorrecao) : MODO_CORRECAO_PADRAO;
}

export const MSG_CORRECAO_DESLIGADA = "Nesta empresa o técnico não corrige dados do equipamento: avise o escritório pela conversa da OS.";

/** A página Equipamentos › Conferir cadastro (o número do menu é o das alterações a conferir) */
export const ROTA_CONFERIR_CADASTRO = "/equipamentos/conferir";

// ── Campos ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Os campos do cadastro que o técnico corrige em campo (nunca cliente, unidade, garantia, fotos ou observações) */
export const CAMPOS_CORRIGIVEIS = {
  tipoEquipamentoId: { rotulo: "Tipo", max: 64, etiqueta: false },
  marca: { rotulo: "Marca", max: 80, etiqueta: true },
  modelo: { rotulo: "Modelo", max: 120, etiqueta: true },
  numeroSerie: { rotulo: "Nº de série", max: 80, etiqueta: true },
  capacidade: { rotulo: "Capacidade", max: 60, etiqueta: true },
  fluido: { rotulo: "Fluido refrigerante", max: 40, etiqueta: true },
  tensao: { rotulo: "Tensão", max: 40, etiqueta: true },
  patrimonio: { rotulo: "Patrimônio / TAG", max: 60, etiqueta: false },
  setor: { rotulo: "Setor", max: 120, etiqueta: false },
  localizacao: { rotulo: "Ambiente", max: 120, etiqueta: false },
  externaMarca: { rotulo: "Marca da unidade externa", max: 80, etiqueta: true },
  externaModelo: { rotulo: "Modelo da unidade externa", max: 120, etiqueta: true },
  externaNumeroSerie: { rotulo: "Nº de série da unidade externa", max: 80, etiqueta: true },
  externaLocal: { rotulo: "Local da unidade externa", max: 120, etiqueta: false },
  // Item 12 (A31): a capacidade, o fluido e a tensão da externa (colunas externa_capacidade/_fluido/_tensao), da etiqueta
  // da condensadora; o mesmo limite do cadastro em campo (lib/equipamento-externa › unidadeExternaSchema)
  externaCapacidade: { rotulo: "Capacidade da unidade externa", max: 40, etiqueta: true },
  externaFluido: { rotulo: "Fluido refrigerante da unidade externa", max: 40, etiqueta: true },
  externaTensao: { rotulo: "Tensão da unidade externa", max: 40, etiqueta: true },
} as const;
export type CampoCorrigivel = keyof typeof CAMPOS_CORRIGIVEIS;
export const LISTA_CAMPOS_CORRIGIVEIS = Object.keys(CAMPOS_CORRIGIVEIS) as CampoCorrigivel[];
/** Os campos que vêm da etiqueta (as alterações de campo que Conferir cadastro mostra) */
export const CAMPOS_ETIQUETA = LISTA_CAMPOS_CORRIGIVEIS.filter((c) => CAMPOS_CORRIGIVEIS[c].etiqueta);
/** Os que o cadastro exige preenchidos (marca e modelo): corrigir não apaga */
const OBRIGATORIOS: ReadonlySet<CampoCorrigivel> = new Set(["marca", "modelo", "tipoEquipamentoId"]);

export function rotuloCampo(campo: string): string {
  if (campo === CAMPO_ILEGIVEL) return "Etiqueta";
  if (campo === CAMPO_QR_INATIVO) return "Etiqueta QR";
  return (CAMPOS_CORRIGIVEIS as Record<string, { rotulo: string }>)[campo]?.rotulo ?? campo;
}

/** Espaços em excesso fora; vazio vira null */
export function valorLimpo(v: string | null | undefined): string | null {
  return (v ?? "").replace(/\s+/g, " ").trim() || null;
}

const campoTexto = (max: number) => z.string().max(max).nullable().optional();
/** O que o app manda na operação `corrigirEquipamento` (fila): só os campos corrigidos, ao menos um */
export const correcaoEquipamentoSchema = z.object({
  campos: z.object(Object.fromEntries(LISTA_CAMPOS_CORRIGIVEIS.map((c) => [c, campoTexto(CAMPOS_CORRIGIVEIS[c].max)])) as Record<CampoCorrigivel, ReturnType<typeof campoTexto>>)
    .strict()
    .refine((o) => Object.values(o).some((v) => v !== undefined), "Nenhum dado corrigido."),
}).strict();
export type CorrecaoEquipamento = z.infer<typeof correcaoEquipamentoSchema>;

export interface Mudanca { campo: CampoCorrigivel; antes: string | null; depois: string | null }

/**
 * O que mudou de fato: só os campos enviados, com valor diferente do cadastro (maiúsculas, acentos e espaços não contam:
 * "lg" e "LG" é o mesmo). Um campo obrigatório não fica vazio pela correção.
 */
export function mudancasDaCorrecao(atual: Partial<Record<CampoCorrigivel, string | null>>, campos: Partial<Record<CampoCorrigivel, string | null | undefined>>): Mudanca[] {
  const out: Mudanca[] = [];
  for (const campo of LISTA_CAMPOS_CORRIGIVEIS) {
    if (campos[campo] === undefined) continue;
    const depois = valorLimpo(campos[campo]);
    if (!depois && OBRIGATORIOS.has(campo)) continue;
    const antes = valorLimpo(atual[campo]);
    const igual = campo === "tipoEquipamentoId" ? antes === depois : mesmaChave(antes, depois);
    if (!igual) out.push({ campo, antes, depois });
  }
  return out;
}

// ── Situação e decisão do escritório ───────────────────────────────────────────────────────────────────────────────

export const SITUACOES_ALTERACAO = ["PENDENTE", "MANTIDA", "VOLTOU", "APLICADA", "DESCARTADA"] as const;
export type SituacaoAlteracao = (typeof SITUACOES_ALTERACAO)[number];
export const ROTULO_SITUACAO: Record<SituacaoAlteracao, string> = {
  PENDENTE: "A conferir",
  MANTIDA: "Mantida",
  VOLTOU: "Voltou ao anterior",
  APLICADA: "Aplicada",
  DESCARTADA: "Descartada",
};

export type AcaoAlteracao = "manter" | "voltar" | "aplicar" | "descartar";
export const ROTULO_ACAO: Record<AcaoAlteracao, string> = {
  manter: "Manter", voltar: "Voltar ao anterior", aplicar: "Aplicar", descartar: "Descartar",
};
const SITUACAO_DA_ACAO: Record<AcaoAlteracao, SituacaoAlteracao> = {
  manter: "MANTIDA", voltar: "VOLTOU", aplicar: "APLICADA", descartar: "DESCARTADA",
};
export const situacaoDaAcao = (a: AcaoAlteracao) => SITUACAO_DA_ACAO[a];

/** O que o escritório pode fazer: já gravada → Manter ou Voltar ao anterior; sugestão → Aplicar ou Descartar */
export function acoesDaAlteracao(a: { situacao: string; aplicada: boolean; origem?: string | null }): AcaoAlteracao[] {
  if (a.situacao !== "PENDENTE") return [];
  // "Etiqueta ilegível" e a etiqueta de cadastro inativo são avisos: não há valor a desfazer
  if (ehAvisoDeEtiqueta(a) || ehAvisoDeQrInativo(a)) return ["manter"];
  return a.aplicada ? ["manter", "voltar"] : ["aplicar", "descartar"];
}

export const MSG_JA_DECIDIDA = "Esta alteração já foi conferida. Atualize a página.";
export const msgCampoMudou = (campo: string, agora: string | null) =>
  `${rotuloCampo(campo)} mudou depois da alteração em campo (agora: ${agora ?? "vazio"}). Nada foi trocado: confira o cadastro.`;

/**
 * Pode gravar o valor da decisão? "Voltar ao anterior" só se o cadastro ainda tem o valor de campo; "Aplicar" só se
 * ainda tem o valor que o técnico viu (ou já tem o sugerido). Senão alguém mexeu depois: nada é trocado.
 * `null` = pode; texto = a recusa.
 */
export function conferirDecisao(acao: AcaoAlteracao, a: { campo: string; valorAntes: string | null; valorDepois: string | null }, atual: string | null): string | null {
  const igual = (x: string | null, y: string | null) => (a.campo === "tipoEquipamentoId" ? valorLimpo(x) === valorLimpo(y) : mesmaChave(x, y));
  if (acao === "voltar" && !igual(atual, a.valorDepois) && !igual(atual, a.valorAntes)) return msgCampoMudou(a.campo, atual);
  if (acao === "aplicar" && !igual(atual, a.valorAntes) && !igual(atual, a.valorDepois)) return msgCampoMudou(a.campo, atual);
  return null;
}

/** O valor que a decisão grava no cadastro (undefined = não mexe no cadastro) */
export function valorDaDecisao(acao: AcaoAlteracao, a: { valorAntes: string | null; valorDepois: string | null }): string | null | undefined {
  if (acao === "voltar") return a.valorAntes;
  if (acao === "aplicar") return a.valorDepois;
  return undefined;
}

// ── Mesmo modelo com tipos diferentes ──────────────────────────────────────────────────────────────────────────────

export interface EquipamentoDoModelo { id: string; marca: string; modelo: string; tipoId: string | null; tipoNome: string }
export interface GrupoMesmoModelo {
  chave: string;
  marca: string;
  modelo: string;
  total: number;
  tipos: { tipoId: string | null; tipoNome: string; quantidade: number; ids: string[] }[];
}

/**
 * Os modelos (marca + modelo, sem diferença de maiúsculas, acentos e espaços) cadastrados com mais de um tipo. Modelo
 * vazio não conta. Os tipos do grupo vêm do mais usado para o menos; os grupos, do maior para o menor.
 */
export function gruposMesmoModelo(lista: readonly EquipamentoDoModelo[]): GrupoMesmoModelo[] {
  const grupos = new Map<string, { marca: string; modelo: string; porTipo: Map<string, { tipoId: string | null; tipoNome: string; ids: string[] }> }>();
  for (const e of lista) {
    const modelo = valorLimpo(e.modelo);
    if (!modelo) continue;
    const chave = `${chaveComparacao(e.marca)}|${chaveComparacao(modelo)}`;
    const g = grupos.get(chave) ?? { marca: valorLimpo(e.marca) ?? "", modelo, porTipo: new Map() };
    const t = g.porTipo.get(e.tipoId ?? "") ?? { tipoId: e.tipoId, tipoNome: e.tipoNome, ids: [] };
    t.ids.push(e.id);
    g.porTipo.set(e.tipoId ?? "", t);
    grupos.set(chave, g);
  }
  return [...grupos.entries()]
    .filter(([, g]) => g.porTipo.size > 1)
    .map(([chave, g]) => {
      const tipos = [...g.porTipo.values()].map((t) => ({ ...t, quantidade: t.ids.length })).sort((a, b) => b.quantidade - a.quantidade || a.tipoNome.localeCompare(b.tipoNome));
      return { chave, marca: g.marca, modelo: g.modelo, total: tipos.reduce((s, t) => s + t.quantidade, 0), tipos };
    })
    .sort((a, b) => b.total - a.total || a.modelo.localeCompare(b.modelo));
}

// ── Unidade externa ────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Os tipos que são unidade INTERNA de um split (precisam de uma externa): o filtro "Sem unidade externa" e as ações
 * Ligar / Trocar / Desligar da ficha. Janela, portátil, câmara e os demais não entram.
 */
export const TIPOS_INTERNOS = ["AR_CONDICIONADO_SPLIT", "EVAPORADORA", "CASSETE", "PISO_TETO"] as const;
export function ehUnidadeInterna(tipoEnum: string | null | undefined): boolean {
  return !!tipoEnum && (TIPOS_INTERNOS as readonly string[]).includes(tipoEnum);
}

/** Sem a unidade externa: sem condensadora ligada e sem nenhum dado da externa no próprio cadastro */
export function semUnidadeExterna(e: { tipo: string; ligadaAId?: string | null; externaMarca?: string | null; externaModelo?: string | null; externaNumeroSerie?: string | null }): boolean {
  return ehUnidadeInterna(e.tipo) && !e.ligadaAId && !valorLimpo(e.externaMarca) && !valorLimpo(e.externaModelo) && !valorLimpo(e.externaNumeroSerie);
}
