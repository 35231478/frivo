/**
 * A24 (segunda rodada, item 11) — CORRIGIR os dados do equipamento pela ficha do app. Módulo PURO (sem Prisma): as
 * mesmas regras no aparelho (sem sinal também), no servidor e nos testes.
 *
 * O que se corrige: tipo, sala (o ambiente), setor, marca, modelo, capacidade, nº de série e as fotos do cadastro.
 * Unidade, PMOC, contrato e QR NUNCA: ficam com o escritório (nem aparecem como editáveis).
 *
 * O que a correção faz depende da EMPRESA (Configuracao.appCorrigirEquipamento, padrão de fábrica "SUGERIR"):
 *  - CONFERENCIA: vale na hora (sem sinal também, pela fila do aparelho) e fica marcada para o escritório conferir;
 *  - SUGERIR: não muda o cadastro; vira uma sugestão que o escritório aceita ou recusa;
 *  - NAO: o "Corrigir" da ficha não aparece e o servidor recusa.
 * O servidor confere o modo de novo e não confia no aparelho: vale o mais restrito dos dois.
 *
 * Cada campo leva o `antes` (o que o aparelho mostrava) e o `depois`. O campo que o escritório mudou depois do que o
 * técnico via não é trocado (vale o do escritório) — a mesma regra no aparelho e no servidor.
 */
import { z } from "zod";
import { ambienteEquipamento, descricaoEquipamento, fabricanteModelo } from "@/lib/equipamento-descricao";
import { chaveModelo, saberDoModelo, type CadastroLocal, type ConhecimentoTipos } from "@/lib/tecnico/tipo-sugestao";
import type { TipoCadastro } from "@/lib/tecnico/cadastro-equipamento";
import type { EquipamentoInfo, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/* ───────────────────────── o modo da empresa ───────────────────────── */

export const MODOS_CORRECAO = ["CONFERENCIA", "SUGERIR", "NAO"] as const;
export type ModoCorrecao = (typeof MODOS_CORRECAO)[number];
/** Padrão de fábrica: só sugere (nada muda no cadastro sem o escritório) */
export const CORRECAO_PADRAO: ModoCorrecao = "SUGERIR";
export const modoCorrecaoSchema = z.enum(MODOS_CORRECAO, { errorMap: () => ({ message: "Opção de correção do equipamento inválida." }) });

export const ROTULO_CORRECAO: Record<ModoCorrecao, string> = {
  CONFERENCIA: "Corrige, com conferência do escritório",
  SUGERIR: "Só sugere: o escritório aceita ou recusa",
  NAO: "Não corrige",
};

/** Valor do banco (texto) → modo; estranho ou vazio = o padrão de fábrica. */
export function modoCorrecao(v: unknown): ModoCorrecao {
  return typeof v === "string" && (MODOS_CORRECAO as readonly string[]).includes(v) ? (v as ModoCorrecao) : CORRECAO_PADRAO;
}

/** O que o servidor faz: o mais restrito entre o da empresa (agora) e o que o aparelho mostrou ao técnico */
export function modoEfetivo(empresa: ModoCorrecao, aparelho: "CONFERENCIA" | "SUGERIR"): "CONFERENCIA" | "SUGESTAO" | null {
  if (empresa === "NAO") return null;
  return empresa === "CONFERENCIA" && aparelho === "CONFERENCIA" ? "CONFERENCIA" : "SUGESTAO";
}

export const MSG_CORRECAO_DESLIGADA = "A correção do equipamento pelo app está desligada nesta empresa.";
export const MSG_NADA_A_CORRIGIR = "Nada para corrigir.";
export const MSG_ESCRITORIO_MUDOU = "O escritório já mudou estes dados do cadastro: nada foi trocado.";

/* ───────────────────────── os campos ───────────────────────── */

export const CAMPOS_CORRECAO = [
  { campo: "tipo", rotulo: "Tipo", max: 80 },
  { campo: "ambiente", rotulo: "Sala", max: 80 },
  { campo: "setor", rotulo: "Setor", max: 80 },
  { campo: "marca", rotulo: "Marca", max: 80 },
  { campo: "modelo", rotulo: "Modelo", max: 120 },
  { campo: "capacidade", rotulo: "Capacidade", max: 40 },
  { campo: "numeroSerie", rotulo: "Nº de série", max: 80 },
] as const;
export type CampoCorrecao = (typeof CAMPOS_CORRECAO)[number]["campo"];
export const ROTULO_CAMPO: Record<CampoCorrecao | "fotos", string> = {
  ...(Object.fromEntries(CAMPOS_CORRECAO.map((c) => [c.campo, c.rotulo])) as Record<CampoCorrecao, string>),
  fotos: "Fotos",
};
/** O que NUNCA se corrige pelo app: é do escritório (o schema da fila recusa qualquer campo fora da lista) */
export const NAO_CORRIGIVEIS = ["unidade", "pmoc", "contrato", "qr"] as const;

/** Fotos novas numa correção; e o teto de fotos do cadastro (o mesmo do escritório) */
export const MAX_FOTOS_NOVAS_CORRECAO = 3;
export const MAX_FOTOS_EQUIPAMENTO = 5;

/** A identificação de uma foto do cadastro: o id da foto "arquivo:" (32 hex) ou o md5 da data URL antiga */
export const refFotoSchema = z.string().regex(/^(?:[0-9a-f]{32}|md5:[0-9a-f]{32})$/, "Foto inválida.");

const par = (max: number) => z.object({
  /** O que o aparelho mostrava (o servidor confere: mudou no escritório depois, não troca) */
  antes: z.string().max(500).nullable(),
  depois: z.string().trim().max(max, "Texto muito longo.").nullable(),
}).strict();

export const correcaoEquipamentoSchema = z.object({
  /** O que o técnico viu acontecer (o servidor confere de novo e vale o mais restrito) */
  modo: z.enum(["CONFERENCIA", "SUGERIR"]),
  campos: z.object({
    tipo: par(80), ambiente: par(80), setor: par(80), marca: par(80), modelo: par(120), capacidade: par(40), numeroSerie: par(80),
  }).partial().strict(),
  fotos: z.object({
    /** Data URLs tiradas pela câmera do app (a primeira vira a capa) */
    novas: z.array(z.string().min(30)).max(MAX_FOTOS_NOVAS_CORRECAO, `No máximo ${MAX_FOTOS_NOVAS_CORRECAO} fotos novas.`),
    remover: z.array(refFotoSchema).max(MAX_FOTOS_EQUIPAMENTO),
  }).strict().optional(),
}).strict()
  .refine((d) => Object.keys(d.campos).length > 0 || !!d.fotos?.novas.length || !!d.fotos?.remover.length, { message: MSG_NADA_A_CORRIGIR })
  .refine((d) => !d.campos.tipo || !!(d.campos.tipo.depois ?? "").trim(), { message: "O tipo não pode ficar vazio." });
export type CorrecaoEquipamento = z.infer<typeof correcaoEquipamentoSchema>;

/** Os tipos e o que a empresa sabe deles, para a correção: os do cadastro em campo, senão os que vieram para ela */
export function dadosDaCorrecao(r: Pick<RetratoAtividade, "cadastro" | "correcao">): { tipos: TipoCadastro[]; conhecimento: ConhecimentoTipos | null } {
  return {
    tipos: r.cadastro?.tipos ?? r.correcao?.tipos ?? [],
    conhecimento: (r.cadastro ? r.cadastro.sugestaoTipo : r.correcao?.sugestaoTipo) ?? null,
  };
}

/* ───────────────────────── valores ───────────────────────── */

/** Espaços simples, sem as pontas; vazio = null */
export const aparado = (v: string | null | undefined): string | null => (v ?? "").replace(/\s+/g, " ").trim() || null;
export const mesmoValor = (a: string | null | undefined, b: string | null | undefined) => aparado(a) === aparado(b);

/** O valor do seletor do tipo do equipamento (chave do tipo padrão ou "custom:<id>"), pelo que o aparelho sabe */
export function valorTipo(e: Pick<EquipamentoInfo, "tipo" | "tipoChave">, tipos: readonly TipoCadastro[]): string | null {
  const porId = e.tipo?.id ? tipos.find((t) => t.tipoEquipamentoId === e.tipo!.id) : null;
  if (porId) return porId.valor;
  if (e.tipoChave && e.tipoChave !== "OUTRO") return e.tipoChave;
  return e.tipo?.id ? `custom:${e.tipo.id}` : e.tipoChave ?? null;
}

export type ValoresCorrecao = Record<CampoCorrecao, string | null>;

/** O que o cadastro tem hoje, campo a campo, como o aparelho mostra */
export function valoresDoEquipamento(e: EquipamentoInfo, tipos: readonly TipoCadastro[]): ValoresCorrecao {
  return {
    tipo: valorTipo(e, tipos),
    ambiente: aparado(e.ambiente), setor: aparado(e.setor), marca: aparado(e.marca), modelo: aparado(e.modelo),
    capacidade: aparado(e.capacidade), numeroSerie: aparado(e.numeroSerie),
  };
}

/** "12000 BTU/h" → { valor: "12000", unidade: "BTU/h" }; o que não dá para separar: o texto inteiro no valor */
export function separarCapacidade(cap: string | null | undefined): { valor: string; unidade: "BTU/h" | "TR" } {
  const txt = (cap ?? "").trim();
  const m = /^([\d.,]+)\s*(BTU\/h|BTU|TR)?$/i.exec(txt);
  if (!m) return { valor: txt, unidade: "BTU/h" };
  return { valor: m[1], unidade: (m[2] ?? "").toUpperCase() === "TR" ? "TR" : "BTU/h" };
}

/**
 * A correção a enviar: só os campos que o técnico deixou DIFERENTES do cadastro (com o `antes` que a tela mostrava) e
 * as fotos. Nada mudou: null (o botão fica apagado).
 */
export function montarCorrecao(
  modo: "CONFERENCIA" | "SUGERIR", atuais: ValoresCorrecao, editados: Partial<Record<CampoCorrecao, string | null>>,
  fotos?: { novas: readonly string[]; remover: readonly string[] },
): CorrecaoEquipamento | null {
  const campos: CorrecaoEquipamento["campos"] = {};
  for (const { campo } of CAMPOS_CORRECAO) {
    if (!(campo in editados)) continue;
    const depois = aparado(editados[campo]);
    if (campo === "tipo" && !depois) continue;
    if (!mesmoValor(depois, atuais[campo])) campos[campo] = { antes: atuais[campo], depois };
  }
  const novas = [...(fotos?.novas ?? [])];
  const remover = [...new Set(fotos?.remover ?? [])];
  if (!Object.keys(campos).length && !novas.length && !remover.length) return null;
  return { modo, campos, ...((novas.length || remover.length) && { fotos: { novas, remover } }) };
}

/**
 * Os campos que VALEM: o `depois` de cada campo cujo `antes` ainda é o do cadastro e que muda de fato. O que o
 * escritório mudou depois do que o técnico via vai em `ignorados` (vale o do escritório). A mesma regra no aparelho e
 * no servidor.
 */
export function camposQueValem(atuais: ValoresCorrecao, d: Pick<CorrecaoEquipamento, "campos">): { vale: Partial<ValoresCorrecao>; ignorados: CampoCorrecao[] } {
  const vale: Partial<ValoresCorrecao> = {};
  const ignorados: CampoCorrecao[] = [];
  for (const { campo } of CAMPOS_CORRECAO) {
    const p = d.campos[campo];
    if (!p) continue;
    if (mesmoValor(p.depois, atuais[campo])) continue; // já está assim (reenvio, ou o escritório fez o mesmo)
    if (!mesmoValor(p.antes, atuais[campo])) { ignorados.push(campo); continue; }
    vale[campo] = aparado(p.depois);
  }
  return { vale, ignorados };
}

/** A correção que o aparelho guardou para a tela (a ficha diz "No aparelho, sem envio" e mostra a foto nova) */
export interface CorrecaoLocal {
  modo: "CONFERENCIA" | "SUGERIR";
  em: string;
  /** Os rótulos do que foi corrigido ("Tipo", "Sala", "Fotos") */
  campos: string[];
  /** Com conferência: as fotos novas (a primeira é a capa) e as tiradas (ref) */
  fotosNovas: string[];
  fotosRemovidas: string[];
}

/**
 * Como o equipamento fica NA TELA do aparelho depois da correção (sem sinal também). Com conferência: os campos que
 * valem (a regra do servidor), o nome, a descrição e o local refeitos com as mesmas regras do servidor. Sugestão: o
 * cadastro fica como está (só a marca de que foi enviada).
 */
export function aplicarCorrecaoNaTela(e: EquipamentoInfo, d: CorrecaoEquipamento, tipos: readonly TipoCadastro[], em: string): EquipamentoInfo {
  const rotulos = [...CAMPOS_CORRECAO.filter((c) => d.campos[c.campo]).map((c) => c.rotulo), ...(d.fotos?.novas.length || d.fotos?.remover.length ? [ROTULO_CAMPO.fotos] : [])];
  const anterior = e.correcaoLocal;
  const marca: CorrecaoLocal = {
    modo: d.modo, em,
    campos: [...new Set([...(anterior?.campos ?? []), ...rotulos])],
    fotosNovas: d.modo === "CONFERENCIA" ? [...(d.fotos?.novas ?? []), ...(anterior?.fotosNovas ?? [])] : anterior?.fotosNovas ?? [],
    fotosRemovidas: d.modo === "CONFERENCIA" ? [...new Set([...(anterior?.fotosRemovidas ?? []), ...(d.fotos?.remover ?? [])])] : anterior?.fotosRemovidas ?? [],
  };
  if (d.modo !== "CONFERENCIA") return { ...e, correcaoLocal: marca };
  const atuais = valoresDoEquipamento(e, tipos);
  const { vale } = camposQueValem(atuais, d);
  const v = { ...atuais, ...vale };
  const tipo = vale.tipo ? tipos.find((t) => t.valor === vale.tipo) ?? null : null;
  const tipoChave = vale.tipo ? (vale.tipo.startsWith("custom:") ? "OUTRO" : vale.tipo) : e.tipoChave ?? null;
  const tipoInfo = vale.tipo ? (tipo?.tipoEquipamentoId ? { id: tipo.tipoEquipamentoId, nome: tipo.nome } : null) : e.tipo;
  const base = { tipo: tipoChave ?? "OUTRO", tipoLabel: tipo?.nome ?? tipoInfo?.nome ?? null, capacidade: v.capacidade, marca: v.marca, modelo: v.modelo };
  const descricao = descricaoEquipamento(base);
  const amb = ambienteEquipamento({ localizacao: v.ambiente, setor: v.setor }, null);
  return {
    ...e,
    // Sem nome próprio, o título é a descrição (a regra do servidor): refeita com o tipo e a capacidade novos
    titulo: e.titulo === e.descricao ? descricao : e.titulo,
    descricao,
    fabricante: fabricanteModelo(base),
    numeroSerie: v.numeroSerie,
    local: [amb.principal, amb.complemento].filter(Boolean).join(" · ") || null,
    tipo: tipoInfo,
    tipoChave,
    marca: v.marca, modelo: v.modelo, capacidade: v.capacidade, setor: v.setor, ambiente: v.ambiente,
    correcaoLocal: marca,
  };
}

/* ───────────────────────── "mesmo modelo cadastrado como outro tipo" ───────────────────────── */

/**
 * O aviso curto (sem trava) quando o técnico corrige o tipo ou o modelo para uma combinação em que o MESMO modelo já
 * está cadastrado na empresa com OUTRO tipo (os equipamentos da empresa e a correção guardada por modelo, A16). O
 * próprio equipamento não conta (ele está contado com o tipo de antes). Sem nada a dizer: null.
 */
export function avisoMesmoModelo(
  c: Pick<ConhecimentoTipos, "modelos"> | null | undefined, tipos: readonly TipoCadastro[],
  original: { marca: string | null; modelo: string | null; tipo: string | null },
  novo: { marca: string | null; modelo: string | null; tipo: string | null },
  locais: readonly CadastroLocal[] = [],
): string | null {
  if (!c || !novo.tipo) return null;
  const saber = saberDoModelo(c, novo.marca, novo.modelo, locais);
  if (!saber) return null;
  const contagem: Record<string, number> = { ...saber.tipos };
  const k = chaveModelo(novo.marca, novo.modelo)!;
  const ko = chaveModelo(original.marca, original.modelo);
  if (ko && ko.modelo === k.modelo && (!ko.marca || !k.marca || ko.marca === k.marca) && original.tipo && contagem[original.tipo]) contagem[original.tipo] -= 1;
  const conhecido = (t: string) => !tipos.length || tipos.some((x) => x.valor === t);
  const nome = (t: string) => tipos.find((x) => x.valor === t)?.nome ?? t;
  const outros = Object.entries(contagem).filter(([t, n]) => t !== novo.tipo && n > 0 && conhecido(t)).sort((a, b) => b[1] - a[1]).slice(0, 2);
  if (outros.length) return `Mesmo modelo já cadastrado como ${outros.map(([t, n]) => `${nome(t)} (${n})`).join(" e ")}.`;
  if (saber.corrigido && saber.corrigido !== novo.tipo && conhecido(saber.corrigido)) return `Mesmo modelo corrigido antes como ${nome(saber.corrigido)}.`;
  return null;
}

/* ───────────────────────── o histórico ───────────────────────── */

/** Uma linha do histórico da correção (o que fica gravado, campo a campo) */
export interface CampoRegistrado {
  campo: CampoCorrecao | "fotos";
  rotulo: string;
  /** O valor guardado (tipo: o valor do seletor; fotos: a lista de fotos) */
  antes: string | null | string[];
  depois: string | null | string[];
  /** Como se lê ("Split", "Sala 2", "2 fotos") */
  antesTexto: string | null;
  depoisTexto: string | null;
  /** Fotos: as imagens novas (a primeira vira a capa) e as tiradas (pela identificação) */
  novas?: string[];
  remover?: string[];
  /** Campo não trocado (o escritório mudou depois): o que está no cadastro */
  noCadastro?: string | null;
}

export const textoFotos = (n: number) => (n === 0 ? "sem foto" : n === 1 ? "1 foto" : `${n} fotos`);

/** "Tipo: Split → Cassete; Sala: vazio → Sala 2" — a linha do histórico da OS */
export function linhaDasMudancas(campos: readonly Pick<CampoRegistrado, "rotulo" | "antesTexto" | "depoisTexto">[]): string {
  return campos.map((c) => `${c.rotulo}: ${c.antesTexto ?? "vazio"} → ${c.depoisTexto ?? "vazio"}`).join("; ");
}
