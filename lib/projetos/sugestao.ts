/**
 * PROJETOS / OBRAS (O-5, PR D) — a SUGESTÃO DE CONTRATO OU PMOC depois da entrega. Regras PURAS (sem banco, sem React):
 * quando sugerir, o que sugerir, o que conta como equipamento coberto, a dispensa ("Agora não") e os links que abrem a
 * tela de criação já preenchida. O sistema só sugere: nada é criado sem o clique de salvar de quem usa.
 * O banco está em lib/projetos/sugestao-server.ts.
 */
import { formatarCapacidade } from "@/lib/equipamento-descricao";

/** A obra só recebe a sugestão depois de entregue (ou encerrada) */
export const SITUACOES_SUGESTAO = ["ENTREGUE", "ENCERRADO"] as const;

/**
 * Os contratos que cobrem o local: os de manutenção (e a assistência técnica) ativos, em renovação ou aguardando a
 * assinatura. Instalação e locação não cobrem a manutenção.
 */
export const TIPOS_CONTRATO_MANUTENCAO = ["MANUTENCAO_PREVENTIVA", "MANUTENCAO_CORRETIVA", "MANUTENCAO_COMPLETA", "ASSISTENCIA_TECNICA"] as const;
export const STATUS_CONTRATO_COBRE = ["ATIVO", "EM_RENOVACAO", "AGUARDANDO_ASSINATURA"] as const;

/** A trilha da dispensa: a ação e o começo do texto que o carregamento procura */
export const ACAO_SUGESTAO = "SUGESTAO";
export const PREFIXO_DISPENSA = "Dispensou";

export const MSG_SEM_SUGESTAO = "Não há sugestão para esta obra.";

/* ───────── a cobertura ───────── */

export interface PmocDoEquipamento { ativo: boolean; clienteId: string; dataExpiracao: string }
export interface ContratoDoLocal { status: string; tipo: string; dataFim: string | null }

/**
 * O plano cobre o equipamento: ativo, ainda não expirado (o dia da expiração vale) e do mesmo cliente do equipamento.
 * O rascunho conta: é o plano em preparo (o que a própria sugestão abre).
 */
export function pmocCobre(p: PmocDoEquipamento, clienteIdDoEquipamento: string, hoje: string): boolean {
  return p.ativo && p.clienteId === clienteIdDoEquipamento && p.dataExpiracao.slice(0, 10) >= hoje;
}

/** O contrato cobre o local: de manutenção, numa situação que vale e sem fim antes de hoje */
export function contratoCobre(c: ContratoDoLocal, hoje: string): boolean {
  return (TIPOS_CONTRATO_MANUTENCAO as readonly string[]).includes(c.tipo)
    && (STATUS_CONTRATO_COBRE as readonly string[]).includes(c.status)
    && (!c.dataFim || c.dataFim.slice(0, 10) >= hoje);
}

/* ───────── a regra ───────── */

export interface EquipamentoDaObra {
  id: string; unidadeId: string; ativo: boolean; criadoEm: string;
  /** Os planos em que o equipamento está */
  pmocs: PmocDoEquipamento[];
}

export interface EntradaSugestao {
  situacao: string; ativo: boolean; clienteId: string;
  /** Os equipamentos instalados pela obra (equipamento.projetoId = obra) */
  equipamentos: EquipamentoDaObra[];
  /** Os contratos do cliente ligados a cada local (unidadeId → contratos) */
  contratosPorLocal: Record<string, ContratoDoLocal[]>;
  /** O instante (ISO) da dispensa mais recente, ou nada */
  dispensadaEm: string | null;
  hoje: string;
}

export interface Sugestao {
  contrato: boolean;
  pmoc: boolean;
  /** A regra que obriga o PMOC: só no local que atinge o limite da lei (obrigatoriedadePmoc). O PMOC é sempre sugerido junto. */
  motivoPmoc?: string;
  /** Quantos equipamentos ativos a obra instalou */
  equipamentos: number;
  /** Os que não estão cobertos nem por plano PMOC nem por contrato de manutenção do local */
  semCobertura: string[];
}

export const equipamentoCoberto = (e: EquipamentoDaObra, clienteId: string, contratosPorLocal: Record<string, ContratoDoLocal[]>, hoje: string) =>
  e.pmocs.some((p) => pmocCobre(p, clienteId, hoje)) || localComContrato(e.unidadeId, contratosPorLocal, hoje);

export const localComContrato = (unidadeId: string, contratosPorLocal: Record<string, ContratoDoLocal[]>, hoje: string) =>
  (contratosPorLocal[unidadeId] ?? []).some((c) => contratoCobre(c, hoje));

/**
 * A dispensa vale até entrar equipamento novo na obra: o "Agora não" esconde o cartão, e o equipamento cadastrado
 * depois dele traz o cartão de volta.
 */
export function dispensaValendo(dispensadaEm: string | null, equipamentos: readonly { criadoEm: string }[]): boolean {
  if (!dispensadaEm) return false;
  const maisNovo = equipamentos.reduce((m, e) => (e.criadoEm > m ? e.criadoEm : m), "");
  return !(maisNovo && Date.parse(maisNovo) > Date.parse(dispensadaEm));
}

/**
 * Sugerir, e o quê. Só quando: a obra foi entregue (ou encerrada), está ativa, tem ao menos um equipamento ativo
 * instalado por ela e nem todos estão cobertos. A dispensa esconde até entrar equipamento novo.
 */
export function sugestaoDaEntrega(d: EntradaSugestao): Sugestao | null {
  if (!(SITUACOES_SUGESTAO as readonly string[]).includes(d.situacao)) return null;
  if (!d.ativo) return null;
  const ativos = d.equipamentos.filter((e) => e.ativo);
  if (!ativos.length) return null;
  const semCobertura = ativos.filter((e) => !equipamentoCoberto(e, d.clienteId, d.contratosPorLocal, d.hoje));
  if (!semCobertura.length) return null;
  if (dispensaValendo(d.dispensadaEm, ativos)) return null;
  const contrato = semCobertura.some((e) => !localComContrato(e.unidadeId, d.contratosPorLocal, d.hoje));
  return { contrato, pmoc: true, equipamentos: ativos.length, semCobertura: semCobertura.map((e) => e.id) };
}

/* ───────── a capacidade do local e o PMOC obrigatório por lei ───────── */

/** 1 TR (tonelada de refrigeração) = 12.000 BTU/h */
export const BTUH_POR_TR = 12_000;
/** Lei 13.589/2018 e Portaria 3.523/1998: o PMOC é obrigatório a partir desta capacidade instalada no local (5 TR) */
export const LIMITE_PMOC_OBRIGATORIO_BTUH = 60_000;

export const ROTULO_PMOC_OBRIGATORIO = "Obrigatório por lei";
export const DICA_PMOC_OBRIGATORIO = `Lei 13.589/2018 e Portaria 3.523/1998: sistemas a partir de ${formatarCapacidade(String(LIMITE_PMOC_OBRIGATORIO_BTUH))} precisam de PMOC.`;

/** "12.000" e "1.234,5" (milhar com ponto), "7,5" e "7.5" (decimal) */
function numeroDaCapacidade(t: string): number {
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^\d+([.,]\d+)?$/.test(t)) return Number(t.replace(",", "."));
  return NaN;
}

/**
 * A capacidade de refrigeração em BTU/h, lida do texto livre do cadastro: "12.000 BTU/h", "12000 btu", "18.000 Btus",
 * "5 TR", "7,5 TR". O número sem unidade é BTU/h (a mesma leitura de formatarCapacidade). Outra unidade (kW, kcal/h),
 * texto ilegível, vazio ou zero: nada.
 */
export function capacidadeBtuh(texto: string | null | undefined): number | null {
  const m = /^([\d.,]+)\s*(btu\s*\/?\s*h|btus?|trs?)?$/i.exec((texto ?? "").trim());
  if (!m) return null;
  const n = numeroDaCapacidade(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(/^tr/i.test(m[2] ?? "") ? n * BTUH_POR_TR : n);
}

export interface CapacidadeDoLocal {
  /** A soma das capacidades legíveis, em BTU/h */
  capacidadeBtuh: number;
  /** Quantos equipamentos sem capacidade legível (ficam fora da soma) */
  semCapacidade: number;
}

/** A soma da capacidade instalada num local: recebe a capacidade de cada equipamento ativo do cliente no local */
export function capacidadeDoLocal(capacidades: readonly (string | null | undefined)[]): CapacidadeDoLocal {
  let total = 0, sem = 0;
  for (const c of capacidades) {
    const btuh = capacidadeBtuh(c);
    if (btuh === null) sem++;
    else total += btuh;
  }
  return { capacidadeBtuh: total, semCapacidade: sem };
}

export const pmocObrigatorioPorLei = (btuh: number) => btuh >= LIMITE_PMOC_OBRIGATORIO_BTUH;

export interface ObrigatoriedadePmoc extends CapacidadeDoLocal {
  /** O local do plano PMOC atinge o limite da lei */
  pmocObrigatorio: boolean;
  motivoPmoc?: string;
}

/** O que o cartão mostra do local do PMOC. O motivo só existe quando obrigatório. */
export function obrigatoriedadePmoc(c: CapacidadeDoLocal): ObrigatoriedadePmoc {
  const pmocObrigatorio = pmocObrigatorioPorLei(c.capacidadeBtuh);
  return { pmocObrigatorio, capacidadeBtuh: c.capacidadeBtuh, semCapacidade: c.semCapacidade, ...(pmocObrigatorio ? { motivoPmoc: DICA_PMOC_OBRIGATORIO } : {}) };
}

/**
 * O local do plano PMOC: o da obra, quando tem equipamento sem cobertura, ou o que tem mais equipamentos sem cobertura.
 * Se esse local não atinge o limite da lei e outro local da sugestão atinge, vai para ele (o de maior capacidade).
 */
export function localDoPmoc(d: { unidadeIdObra: string | null; semCobertura: readonly { unidadeId: string }[]; capacidadePorLocal: Record<string, CapacidadeDoLocal> }): string {
  const conta = new Map<string, number>();
  for (const e of d.semCobertura) conta.set(e.unidadeId, (conta.get(e.unidadeId) ?? 0) + 1);
  const padrao = d.unidadeIdObra && conta.has(d.unidadeIdObra) ? d.unidadeIdObra : [...conta.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const btuh = (u: string) => d.capacidadePorLocal[u]?.capacidadeBtuh ?? 0;
  if (pmocObrigatorioPorLei(btuh(padrao))) return padrao;
  const obrigados = [...conta.keys()].filter((u) => pmocObrigatorioPorLei(btuh(u))).sort((a, b) => btuh(b) - btuh(a));
  return obrigados[0] ?? padrao;
}

export const textoTotalLocal = (btuh: number) => `Total no local: ${formatarCapacidade(String(btuh))}`;
export const textoSemCapacidade = (n: number) => `${n} ${n === 1 ? "equipamento sem capacidade em BTU/h ou TR" : "equipamentos sem capacidade em BTU/h ou TR"}`;

/* ───────── o texto e os links ───────── */

/** "3 equipamentos instalados sem contrato de manutenção nem plano PMOC" ("2 de 5 …" quando parte está coberta) */
export function textoSugestao(s: Pick<Sugestao, "contrato" | "pmoc" | "equipamentos" | "semCobertura">): string {
  const n = s.semCobertura.length;
  const quantos = n < s.equipamentos ? `${n} de ${s.equipamentos} equipamentos instalados` : `${n} ${n === 1 ? "equipamento instalado" : "equipamentos instalados"}`;
  const falta = s.contrato && s.pmoc ? "sem contrato de manutenção nem plano PMOC" : s.contrato ? "sem contrato de manutenção" : "sem plano PMOC";
  return `${quantos} ${falta}`;
}

export const textoDispensa = (n: number) => `${PREFIXO_DISPENSA} a sugestão de contrato de manutenção ou plano PMOC (${n} ${n === 1 ? "equipamento sem cobertura" : "equipamentos sem cobertura"}).`;

const q = encodeURIComponent;

/** A tela do contrato novo com o cliente, os locais e a obra de origem */
export function linkContrato(d: { clienteId: string; unidadeIds: readonly string[]; numero: string }): string {
  return `/contratos/novo?clienteId=${q(d.clienteId)}&unidadeIds=${d.unidadeIds.map(q).join(",")}&origemObra=${q(d.numero)}`;
}

/** A tela do PMOC novo com o cliente, o local, os equipamentos e a obra de origem */
export function linkPmoc(d: { clienteId: string; unidadeId: string; equipamentoIds: readonly string[]; numero: string }): string {
  return `/pmoc/novo?clienteId=${q(d.clienteId)}&unidadeId=${q(d.unidadeId)}&equipamentoIds=${d.equipamentoIds.map(q).join(",")}&origemObra=${q(d.numero)}`;
}

/** A lista "a,b,c" da URL: sem vazios, sem repetidos, só o formato de um id */
export function idsDaUrl(v: string | string[] | null | undefined): string[] {
  const t = Array.isArray(v) ? v.join(",") : v ?? "";
  return [...new Set(t.split(",").map((x) => x.trim()).filter((x) => /^[\w-]{1,64}$/.test(x)))];
}

/** O número da obra de origem, só quando tem o formato de um número ("OBR-12", "OBR-2027-0012") */
export const origemObraDaUrl = (v: string | null | undefined) => (v && /^[A-Za-z0-9][\w./-]{0,39}$/.test(v.trim()) ? v.trim() : null);

export const descricaoContratoDaObra = (numero: string) => `Manutenção dos equipamentos da obra ${numero}`;
