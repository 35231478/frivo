/**
 * PROJETOS / OBRAS (O-3, PR A) — as necessidades de material da obra. Regras PURAS (sem banco).
 *
 * DE ONDE VEM — nada é digitado de novo:
 *  - PREVISTO: os itens da planilha de custo ligados a um produto do catálogo (fora a mão de obra), por etapa quando o
 *    item tem etapa;
 *  - EM ESTOQUE: o saldo disponível do produto (o do Estoque, já líquido das reservas de todas as OS);
 *  - RESERVADO: o separado para as OS da obra e ainda não usado nem devolvido (a separação da OS);
 *  - SOLICITADO / COMPRADO: o que falta chegar dos pedidos de compra da obra (Solicitado; Em cotação ou Parcial);
 *  - RECEBIDO: os itens das notas de compra lançadas ligados à obra (na unidade do produto);
 *  - USADO: o consumo nas OS da obra (a separação consumida e o material lançado em campo fora da separação);
 *  - SALDO: previsto − usado.
 *
 * FALTA — o que ainda precisa ser comprado, por etapa, na ordem em que as etapas começam (a sem data e a sem etapa
 * primeiro): o que resta usar em cada etapa (previsto − usado) é coberto, em ordem, pelo reservado, pelo estoque e pelo
 * que já está a caminho nos pedidos. O produto que não controla estoque não tem estoque: o recebido dele cobre direto.
 *
 * O FILTRO "próximas semanas" olha só as etapas que começam até o fim do horizonte (a já começada, a sem data e a sem
 * etapa entram sempre). "Solicitar compra dos faltantes" pede exatamente a falta do horizonte escolhido.
 */
import { z } from "zod";
import { lerNumero } from "@/lib/projetos/planilha";

const arred = (v: number) => Math.round(v * 1000) / 1000;
const n = (v: unknown) => { const x = typeof v === "number" ? v : Number(v ?? NaN); return Number.isFinite(x) ? x : 0; };

/** Os horizontes do filtro (semanas); 0 = a obra inteira */
export const HORIZONTES = [0, 2, 4, 8] as const;
export type Horizonte = (typeof HORIZONTES)[number];
export const LABEL_HORIZONTE: Record<Horizonte, string> = {
  0: "Toda a obra", 2: "Falta nas próximas 2 semanas", 4: "Falta nas próximas 4 semanas", 8: "Falta nas próximas 8 semanas",
};
export const lerHorizonte = (v: unknown): Horizonte => {
  const x = Number(v);
  return (HORIZONTES as readonly number[]).includes(x) ? (x as Horizonte) : 0;
};

export interface EtapaMaterial { id: string; nome: string; ordem: number; dataInicio: string | null }
export interface ItemPrevisto { produtoId: string; etapaId: string | null; quantidade: unknown }
export interface ProdutoMaterial { id: string; nome: string; unidade: string; codigo: number | null; controlaEstoque: boolean; saldo: number | null }
/** O que veio do estoque e das compras, por produto da obra (o usado vem por etapa) */
export interface MovimentoMaterial {
  produtoId: string;
  reservado?: number; solicitado?: number; comprado?: number; recebido?: number;
  /** usado por etapa: chave = id da etapa ("" = OS sem etapa) */
  usado?: Record<string, number>;
  /** o mesmo reservado, por etapa da OS (mesma chave) */
  reservadoPor?: Record<string, number>;
}

export interface EtapaDaLinha { etapaId: string | null; nome: string; dataInicio: string | null; previsto: number; usado: number; restante: number; falta: number; noHorizonte: boolean;
  /** O que a etapa ainda usa e nenhuma OS dela reservou */
  aReservar: number;
}

export interface LinhaMaterial {
  /** O produto; no material fora do catálogo lançado em campo, "texto:<descrição>" */
  produtoId: string;
  /** O-3 (PR B): usado na obra e fora da planilha de custo */
  naoPrevisto: boolean;
  descricao: string;
  codigo: number | null;
  unidade: string;
  controlaEstoque: boolean;
  previsto: number;
  /** null = o produto não controla estoque (ou o módulo Estoque está desligado) */
  emEstoque: number | null;
  reservado: number;
  solicitado: number;
  comprado: number;
  recebido: number;
  usado: number;
  /** previsto − usado (negativo = usou mais que o previsto) */
  saldo: number;
  /** o que falta comprar para a obra inteira */
  falta: number;
  /** o que falta comprar para as etapas do horizonte */
  faltaHorizonte: number;
  etapas: EtapaDaLinha[];
}

/** O último dia do horizonte (AAAA-MM-DD): hoje + semanas × 7; null = a obra inteira */
export function fimDoHorizonte(hoje: string, semanas: number): string | null {
  if (!semanas) return null;
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + semanas * 7);
  return d.toISOString().slice(0, 10);
}

/**
 * As linhas da aba Materiais: uma por produto previsto, com as etapas dela; o produto usado na obra e fora da planilha
 * não entra aqui (é o "Não previsto", do consumo). Ordem: a planilha (o primeiro item de cada produto).
 */
export function necessidadesDaObra(
  itens: readonly ItemPrevisto[],
  etapas: readonly EtapaMaterial[],
  produtos: readonly ProdutoMaterial[],
  movimentos: readonly MovimentoMaterial[],
  opcoes: { fimHorizonte: string | null; inicioObra?: string | null; livres?: readonly ProdutoMaterial[] },
): LinhaMaterial[] {
  const etapaDe = new Map(etapas.map((e) => [e.id, e]));
  const produtoDe = new Map(produtos.map((p) => [p.id, p]));
  const movDe = new Map(movimentos.map((m) => [m.produtoId, m]));
  // Produto → etapa → previsto (na ordem da planilha)
  const previsto = new Map<string, Map<string, number>>();
  for (const i of itens) {
    const q = n(i.quantidade);
    if (!produtoDe.has(i.produtoId) || q <= 0) continue;
    const chave = i.etapaId && etapaDe.has(i.etapaId) ? i.etapaId : "";
    const m = previsto.get(i.produtoId) ?? new Map<string, number>();
    m.set(chave, arred((m.get(chave) ?? 0) + q));
    previsto.set(i.produtoId, m);
  }
  const linhas: LinhaMaterial[] = [];
  for (const [produtoId, porEtapa] of previsto) {
    const p = produtoDe.get(produtoId)!;
    const mov = movDe.get(produtoId) ?? { produtoId };
    const usadoPor = mov.usado ?? {};
    const emEstoque = p.controlaEstoque && p.saldo !== null ? arred(p.saldo) : null;
    const reservado = arred(n(mov.reservado)), solicitado = arred(n(mov.solicitado)), comprado = arred(n(mov.comprado)), recebido = arred(n(mov.recebido));
    // As etapas da linha, na ordem em que começam (a sem data e a sem etapa primeiro; empate pela ordem da etapa)
    const linhasEtapa: EtapaDaLinha[] = [...porEtapa.entries()].map(([chave, q]) => {
      const e = chave ? etapaDe.get(chave)! : null;
      const inicio = e ? e.dataInicio : (opcoes.inicioObra ?? null);
      return {
        etapaId: e?.id ?? null, nome: e?.nome ?? "Sem etapa", dataInicio: e?.dataInicio ?? null, previsto: q, usado: arred(n(usadoPor[chave])),
        restante: 0, falta: 0, aReservar: 0, noHorizonte: opcoes.fimHorizonte === null || !inicio || inicio <= opcoes.fimHorizonte,
      };
    });
    const ordemDe = (l: EtapaDaLinha) => (l.etapaId ? etapaDe.get(l.etapaId)!.ordem : -1);
    linhasEtapa.sort((a, b) => (a.dataInicio ?? "").localeCompare(b.dataInicio ?? "") || ordemDe(a) - ordemDe(b));
    // O usado em etapa que não prevê este produto (ou em OS sem etapa, quando a planilha não tem "Sem etapa") abate a
    // primeira etapa que ainda tem o que usar
    const usadoTotal = arred(Object.values(usadoPor).reduce((s, v) => s + n(v), 0));
    let solto = arred(usadoTotal - linhasEtapa.reduce((s, l) => s + l.usado, 0));
    for (const l of linhasEtapa) {
      let r = Math.max(0, arred(l.previsto - l.usado));
      const abate = Math.min(r, Math.max(0, solto));
      r = arred(r - abate); solto = arred(solto - abate);
      l.restante = r;
    }
    // O reservado abate a etapa da OS que o separou; o que sobra (OS sem etapa ou além do previsto), as primeiras etapas
    const reservadoPor = mov.reservadoPor ?? { "": reservado };
    let reservaSolta = 0;
    for (const l of linhasEtapa) {
      const daEtapa = n(reservadoPor[l.etapaId ?? ""]);
      l.aReservar = Math.max(0, arred(l.restante - daEtapa));
      reservaSolta += Math.max(0, daEtapa - l.restante);
    }
    const daLinha = new Set(linhasEtapa.map((l) => l.etapaId ?? ""));
    for (const [chave, v] of Object.entries(reservadoPor)) if (!daLinha.has(chave)) reservaSolta += n(v);
    for (const l of linhasEtapa) {
      const abate = Math.min(l.aReservar, reservaSolta);
      l.aReservar = arred(l.aReservar - abate); reservaSolta = arred(reservaSolta - abate);
    }
    // A cobertura, em ordem: reservado, estoque, a caminho (o recebido só cobre quem não passa pelo estoque)
    let cobre = arred(reservado + Math.max(0, emEstoque ?? 0) + solicitado + comprado + (emEstoque === null ? recebido : 0));
    for (const l of linhasEtapa) {
      const usa = Math.min(l.restante, cobre);
      cobre = arred(cobre - usa);
      l.falta = arred(l.restante - usa);
    }
    const prev = arred(linhasEtapa.reduce((s, l) => s + l.previsto, 0));
    linhas.push({
      produtoId, naoPrevisto: false, descricao: p.nome, codigo: p.codigo, unidade: p.unidade || "un", controlaEstoque: p.controlaEstoque,
      previsto: prev, emEstoque, reservado, solicitado, comprado, recebido, usado: usadoTotal, saldo: arred(prev - usadoTotal),
      falta: arred(linhasEtapa.reduce((s, l) => s + l.falta, 0)),
      faltaHorizonte: arred(linhasEtapa.filter((l) => l.noHorizonte).reduce((s, l) => s + l.falta, 0)),
      etapas: linhasEtapa,
    });
  }
  // O-3 (PR B): o usado na obra que a planilha não prevê — "Não previsto" (o produto do catálogo e o material digitado em
  // campo), por último, com o usado por etapa
  for (const mov of movimentos) {
    if (previsto.has(mov.produtoId)) continue;
    const usadoPor = mov.usado ?? {};
    const usado = arred(Object.values(usadoPor).reduce((s, v) => s + n(v), 0));
    if (!(usado > 0)) continue;
    const p = produtoDe.get(mov.produtoId) ?? (opcoes.livres ?? []).find((l) => l.id === mov.produtoId);
    if (!p) continue;
    const etapasUso: EtapaDaLinha[] = Object.entries(usadoPor).filter(([, v]) => n(v) > 0).map(([chave, v]) => {
      const e = chave ? etapaDe.get(chave) : undefined;
      return { etapaId: e?.id ?? null, nome: e?.nome ?? "Sem etapa", dataInicio: e?.dataInicio ?? null, previsto: 0, usado: arred(n(v)), restante: 0, falta: 0, aReservar: 0, noHorizonte: true };
    });
    linhas.push({
      produtoId: mov.produtoId, naoPrevisto: true, descricao: p.nome, codigo: p.codigo, unidade: p.unidade || "un", controlaEstoque: p.controlaEstoque,
      previsto: 0, emEstoque: p.controlaEstoque && p.saldo !== null ? arred(p.saldo) : null, reservado: arred(n(mov.reservado)), solicitado: arred(n(mov.solicitado)),
      comprado: arred(n(mov.comprado)), recebido: arred(n(mov.recebido)), usado, saldo: arred(-usado), falta: 0, faltaHorizonte: 0, etapas: etapasUso,
    });
  }
  return linhas;
}

/** A linha vista por uma etapa só (o filtro Etapa): o previsto, o usado e a falta dela; o resto é da obra */
export function linhaDaEtapa(l: LinhaMaterial, etapaId: string): LinhaMaterial | null {
  const e = l.etapas.find((x) => (x.etapaId ?? "") === etapaId);
  if (!e) return null;
  return { ...l, previsto: e.previsto, usado: e.usado, saldo: arred(e.previsto - e.usado), falta: e.falta, faltaHorizonte: e.noHorizonte ? e.falta : 0, etapas: [e] };
}

/**
 * Quanto a OS ainda precisa separar do material: o que a etapa dela usa e ninguém reservou, até onde o estoque cobre. A OS
 * de etapa que não prevê o material vale pelo previsto sem etapa; sem ele, nada a sugerir.
 */
export function quantidadeDaReserva(l: Pick<LinhaMaterial, "etapas" | "emEstoque">, etapaId: string | null): number {
  const e = l.etapas.find((x) => x.etapaId === etapaId) ?? l.etapas.find((x) => x.etapaId === null);
  if (!e) return 0;
  return l.emEstoque === null ? e.aReservar : Math.max(0, Math.min(e.aReservar, l.emEstoque));
}

/** A OS que vem marcada em Reservar: a primeira (pela data) da etapa escolhida, ou da etapa que ainda tem o que separar */
export function osDaReserva<O extends { etapaId: string | null }>(l: Pick<LinhaMaterial, "etapas">, osAbertas: readonly O[], etapa: string): O | undefined {
  const aReservar = (o: O) => l.etapas.find((e) => e.etapaId === o.etapaId)?.aReservar;
  return (etapa ? osAbertas.find((o) => o.etapaId === etapa) : undefined)
    ?? osAbertas.find((o) => (aReservar(o) ?? 0) > 0) ?? osAbertas.find((o) => aReservar(o) !== undefined) ?? osAbertas[0];
}

/**
 * O pendente de um pedido de compra, item a item: a quantidade pedida − o que já chegou, com nota ou sem ela
 * (nunca negativo). É o que ainda está "a caminho".
 */
export function pendenteDoItem(quantidade: unknown, chegou: unknown): number {
  return Math.max(0, arred(n(quantidade) - n(chegou)));
}

/** Os status do pedido de compra: Solicitado (ainda não foi ao fornecedor) e Comprado (em cotação ou parcial) */
export const STATUS_SOLICITADO = ["SOLICITADO"] as const;
export const STATUS_COMPRADO = ["COTANDO", "PARCIAL", "COMPRADO"] as const;

/** A observação de origem do pedido criado pela obra (aparece no pedido e no PDF interno do comprador) */
export const observacaoDaObra = (numero: string, horizonte: Horizonte) =>
  `Gerado da obra ${numero}: materiais que faltam${horizonte ? ` para as próximas ${horizonte} semanas` : ""}.`;

/** A obra aceita pedido de compra: não cancelada nem encerrada */
export const obraAceitaCompra = (situacao: string) => situacao !== "CANCELADO" && situacao !== "ENCERRADO";

/* ───────── pedidos das telas ───────── */

export const MSG_QUANTIDADE_RESERVA = "Informe a quantidade (maior que zero).";
export const MSG_OS_RESERVA = "Escolha a OS.";

export const compraDaObraSchema = z.object({
  horizonte: z.union([z.number(), z.string(), z.null(), z.undefined()]).transform(lerHorizonte),
});

export const reservaSchema = z.object({
  produtoId: z.string().trim().min(1, "Escolha o material."),
  ordemServicoId: z.string({ required_error: MSG_OS_RESERVA }).trim().min(1, MSG_OS_RESERVA),
  quantidade: z.union([z.number(), z.string()], { errorMap: () => ({ message: MSG_QUANTIDADE_RESERVA }) }).transform((v, ctx) => {
    const x = lerNumero(v);
    if (x === null || x <= 0 || x > 1e7) { ctx.addIssue({ code: "custom", message: MSG_QUANTIDADE_RESERVA }); return z.NEVER; }
    return arred(x);
  }),
});

export const notaObraSchema = z.object({
  itens: z.array(z.object({ id: z.string().min(1), projetoId: z.union([z.string().trim(), z.null()]).transform((v) => v || null) })).min(1).max(500),
});

/** O item da OS que guarda os materiais reservados pela obra (valor zero: a obra é cobrada pelas medições) */
export const descricaoItemMateriais = (numeroObra: string) => `Materiais da obra ${numeroObra}`;

export const sobrasSchema = z.object({
  materiais: z.array(z.string().min(1), { required_error: "Escolha o que devolver." }).min(1, "Escolha o que devolver.").max(500),
});
