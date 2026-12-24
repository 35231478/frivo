/**
 * PMOC — a RELAÇÃO DOS AMBIENTES CLIMATIZADOS (Portaria GM/MS 3.523/1998, anexo I, item 4). Regras puras: sem banco.
 *
 * O ambiente acha os equipamentos do plano pelo par setor + localização do cadastro do equipamento, comparados sem
 * espaços nas pontas, sem diferença de maiúsculas e sem acento; setor vazio é igual a setor nenhum. Equipamento sem
 * localização usa o setor como ambiente (como em lib/equipamento/rotulo-sala). A capacidade instalada é a soma das
 * capacidades desses equipamentos, calculada aqui (nunca gravada); a que não dá para ler fica de fora e é apontada.
 */
import { z } from "zod";

/* ───────── comparação ───────── */

/** "  Recepção  Principal " → "recepcao principal" */
export function normalizar(v: string | null | undefined): string {
  return (v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}
/** O texto como vai para o banco: sem espaços sobrando; setor vazio é "" */
export const limpar = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

/** A chave que identifica o ambiente no plano */
export const chaveAmbiente = (a: { setor?: string | null; nome: string }) => `${normalizar(a.setor)}|${normalizar(a.nome)}`;

export interface EquipamentoDoAmbiente {
  id: string; patrimonio: string | null; nome?: string | null; marca?: string | null; modelo?: string | null;
  capacidade: string | null; setor: string | null; localizacao: string | null;
}

/** O ambiente do equipamento pelo cadastro: a localização (com o setor); sem ela, o setor faz as vezes do ambiente */
export function ambienteDoEquipamento(e: Pick<EquipamentoDoAmbiente, "setor" | "localizacao">): { setor: string; nome: string } | null {
  const local = limpar(e.localizacao), setor = limpar(e.setor);
  if (local) return { setor, nome: local };
  return setor ? { setor: "", nome: setor } : null;
}

export function equipamentosDoAmbiente<E extends EquipamentoDoAmbiente>(a: { setor?: string | null; nome: string }, equipamentos: E[]): E[] {
  const chave = chaveAmbiente(a);
  return equipamentos.filter((e) => { const x = ambienteDoEquipamento(e); return !!x && chaveAmbiente(x) === chave; });
}

/* ───────── capacidade ───────── */

/** BTU/h de uma tonelada de refrigeração */
export const BTUH_POR_TR = 12_000;

/** "12.000", "12,000" (milhar) e "3,5" / "3.5" (decimal) */
function numeroDaCapacidade(t: string): number {
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ""));
  return Number(t.replace(",", "."));
}

/**
 * A capacidade escrita no cadastro em BTU/h: "12000", "12.000", "12.000 BTU/h", "18.000 btus", "12k", "3 TR" (36.000),
 * "7,5 TR". Sem unidade, só vale número de BTU/h (a partir de 1.000: "3" sozinho não diz o que é). Fora disso: null.
 */
export function capacidadeBtuh(texto: string | null | undefined): number | null {
  const t = normalizar(texto).replace(/\s+/g, "");
  if (!t) return null;
  const m = /^(\d+(?:[.,]\d+)*)(k)?(tr|trs|btus?(?:\/h|\/hr|h)?)?$/.exec(t);
  if (!m) return null;
  const n = numeroDaCapacidade(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const mil = m[2] ? 1000 : 1;
  if (m[3]?.startsWith("tr")) return m[2] ? null : Math.round(n * BTUH_POR_TR);
  const btu = Math.round(n * mil);
  return !m[3] && !m[2] && btu < 1000 ? null : btu;
}

export interface CapacidadeInstalada {
  /** A soma do que deu para ler (null = nenhum equipamento com capacidade legível) */
  btuh: number | null;
  /** Os equipamentos que ficaram fora da soma (capacidade vazia ou que não dá para ler) */
  naoSomados: { id: string; rotulo: string; capacidade: string | null }[];
}

const rotulo = (e: EquipamentoDoAmbiente) => limpar(e.patrimonio) || limpar(e.nome) || [e.marca, e.modelo].map(limpar).filter(Boolean).join(" ") || "Equipamento";

export function capacidadeInstalada(equipamentos: EquipamentoDoAmbiente[]): CapacidadeInstalada {
  let btuh: number | null = null;
  const naoSomados: CapacidadeInstalada["naoSomados"] = [];
  for (const e of equipamentos) {
    const c = capacidadeBtuh(e.capacidade);
    if (c === null) naoSomados.push({ id: e.id, rotulo: rotulo(e), capacidade: limpar(e.capacidade) || null });
    else btuh = (btuh ?? 0) + c;
  }
  return { btuh, naoSomados };
}

/* ───────── o ambiente ───────── */

export interface AmbienteDados {
  id: string; nome: string; setor: string; areaM2: number | null; areaEstimada: boolean;
  ocupantesFixos: number | null; ocupantesFlutuantes: number | null; atividade: string | null; cargaTermicaBtuh: number | null;
}

export interface LinhaAmbiente extends AmbienteDados {
  /** As TAGs (sem TAG: o nome) dos equipamentos do plano neste ambiente */
  equipamentos: string[];
  capacidade: CapacidadeInstalada;
}

const ordenar = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });
export const ordenarAmbientes = <A extends { setor: string; nome: string }>(l: A[]) => [...l].sort((a, b) => ordenar(a.setor, b.setor) || ordenar(a.nome, b.nome));

/** Cada ambiente com os equipamentos do plano que estão nele e a capacidade instalada, em ordem de setor e nome */
export function linhasDosAmbientes(ambientes: AmbienteDados[], equipamentos: EquipamentoDoAmbiente[]): LinhaAmbiente[] {
  return ordenarAmbientes(ambientes).map((a) => {
    const doAmbiente = equipamentosDoAmbiente(a, equipamentos);
    return { ...a, equipamentos: doAmbiente.map(rotulo).sort(ordenar), capacidade: capacidadeInstalada(doAmbiente) };
  });
}

export interface TotaisAmbientes {
  /** A soma das áreas informadas (null = nenhuma) */
  areaM2: number | null;
  /** Alguma área da soma foi estimada */
  areaEstimada: boolean;
  ocupantesFixos: number; ocupantesFlutuantes: number;
}

export function totaisDosAmbientes(ambientes: Pick<AmbienteDados, "areaM2" | "areaEstimada" | "ocupantesFixos" | "ocupantesFlutuantes">[]): TotaisAmbientes {
  let area: number | null = null, estimada = false, fixos = 0, flutuantes = 0;
  for (const a of ambientes) {
    if (a.areaM2 !== null) { area = (area ?? 0) + a.areaM2; if (a.areaEstimada) estimada = true; }
    fixos += a.ocupantesFixos ?? 0;
    flutuantes += a.ocupantesFlutuantes ?? 0;
  }
  return { areaM2: area === null ? null : Math.round(area * 100) / 100, areaEstimada: estimada, ocupantesFixos: fixos, ocupantesFlutuantes: flutuantes };
}

/**
 * Os ambientes que os equipamentos do plano sugerem e ainda não estão cadastrados (um por par setor + localização,
 * com a escrita do primeiro equipamento), em ordem de setor e nome.
 */
export function sugestoesDeAmbientes(ambientes: { setor?: string | null; nome: string }[], equipamentos: Pick<EquipamentoDoAmbiente, "setor" | "localizacao">[]): { setor: string; nome: string }[] {
  const ja = new Set(ambientes.map(chaveAmbiente));
  const novos = new Map<string, { setor: string; nome: string }>();
  for (const e of equipamentos) {
    const a = ambienteDoEquipamento(e);
    if (!a) continue;
    const k = chaveAmbiente(a);
    if (!ja.has(k) && !novos.has(k)) novos.set(k, a);
  }
  return ordenarAmbientes([...novos.values()]);
}

/* ───────── formulário ───────── */

/** "12,5" / "1.234,5" / "12.5" → número; vazio → null; o resto → NaN */
export function numeroBR(texto: string | null | undefined): number | null {
  const t = (texto ?? "").replace(/\s+/g, "");
  if (!t) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(",", "."));
  return Number.NaN;
}

/** 36000 → "36.000" */
export const textoBtuh = (n: number | null | undefined) => (n === null || n === undefined ? "—" : Math.round(n).toLocaleString("pt-BR"));
/** 25.5 → "25,5"; 120 → "120" */
export const textoArea = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));

const inteiro = (rotulo: string, max: number) => z.number({ invalid_type_error: `${rotulo}: informe um número.` }).int(`${rotulo}: número inteiro.`)
  .min(0, `${rotulo}: não pode ser negativo. Informe zero ou mais.`).max(max, `${rotulo}: valor alto demais.`).nullable().default(null);

export const ambienteSchema = z.object({
  nome: z.string({ required_error: "Informe o nome do ambiente." }).transform(limpar).pipe(z.string().min(1, "Informe o nome do ambiente.").max(120, "Nome do ambiente: até 120 caracteres.")),
  setor: z.string().nullish().transform(limpar).pipe(z.string().max(120, "Setor: até 120 caracteres.")),
  areaM2: z.number({ invalid_type_error: "Área: informe um número." }).min(0, "Área: não pode ser negativa. Informe zero ou mais.").max(99_999_999, "Área: valor alto demais.").nullable().default(null)
    .transform((v) => (v === null ? null : Math.round(v * 100) / 100)),
  areaEstimada: z.boolean().default(false),
  ocupantesFixos: inteiro("Ocupantes fixos", 1_000_000),
  ocupantesFlutuantes: inteiro("Ocupantes flutuantes", 1_000_000),
  atividade: z.string().nullish().transform((v) => limpar(v) || null).pipe(z.string().max(200, "Atividade: até 200 caracteres.").nullable()),
  cargaTermicaBtuh: inteiro("Carga térmica", 2_000_000_000),
}).transform((d) => ({ ...d, areaEstimada: d.areaEstimada && d.areaM2 !== null })); // sem área, não há o que estimar
export type AmbienteInput = z.infer<typeof ambienteSchema>;
