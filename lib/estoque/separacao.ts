import { z } from "zod";
import { arred, formatarQtd, numeroBr, temAteTresCasas } from "@/lib/estoque/regras";

/**
 * Estoque E4.1/E4.2 — separação e consumo de material para a OS: regras PURAS (sem banco).
 *
 * Cada material da OS (snapshot os_materiais) guarda quanto já foi SEPARADO (= reservado no razão, movimentações
 * RESERVA com ref_id = OS), quanto foi CONSUMIDO (= saiu de verdade: SAIDA no razão) e o estado: null (nada separado),
 * SEPARADO (prestação de contas pendente: consumo ainda não informado), CONSUMIDO (consumo informado; a sobra
 * separada − consumida continua reservada, "pendente de devolução" até a E4.3), DEVOLVIDO (E4.3).
 *
 * Separação: dita pelo ALVO (quanto, no total, fica separado): subir gera RESERVA (−), baixar gera o estorno
 * (RESERVA +), alvo 0 desfaz. Separar menos do que o necessário é permitido (faltou no estoque); a OS continua na fila
 * "A separar" enquanto faltar algo.
 * Consumo (E4.2): dito pela quantidade consumida de verdade. A RESERVA já tirou do saldo na separação: no consumo a
 * reserva da parte consumida vira SAIDA (estorno RESERVA + e SAIDA −: líquido zero), e o que passou do separado é
 * SAIDA a mais (baixa adicional). Nada baixa duas vezes. Desfazer o consumo estorna a SAIDA e volta à reserva.
 */

export type EstadoSeparacao = "SEPARADO" | "CONSUMIDO" | "DEVOLVIDO";
export const LABEL_ESTADO_SEPARACAO: Record<EstadoSeparacao, string> = { SEPARADO: "Separado", CONSUMIDO: "Consumido", DEVOLVIDO: "Devolvido" };

/**
 * De onde veio o material: a linha da OS e, quando for outro, o kit (a linha do próprio kit não repete o nome). O produto
 * lançado sozinho tem o próprio nome na linha: com `descricao`, ele não se repete ("" = nada a mostrar)
 */
export function origemDoMaterial(item: string, kitNome: string | null | undefined, descricao?: string): string {
  const kit = kitNome ? (/^kit\b/i.test(kitNome) ? kitNome : `Kit ${kitNome}`) : "";
  if (descricao != null && item.split("\n")[0].trim().toLowerCase() === descricao.trim().toLowerCase()) return kit;
  return !kit || kitNome === item ? item : `${item} · ${kit}`;
}

export interface MaterialSeparavel {
  id: string;
  /** null = o produto saiu do cadastro: não dá para separar (aparece como "sem produto") */
  produtoId: string | null;
  descricao: string;
  unidade: string;
  /** Quantidade necessária (do snapshot) */
  quantidade: number;
  quantidadeSeparada: number;
  /** E4.2: quanto saiu de verdade (vale com estado CONSUMIDO); ausente = 0 */
  quantidadeConsumida?: number;
  /** E4.3: quanto voltou ao estoque (vale com estado DEVOLVIDO); ausente = 0 */
  quantidadeDevolvida?: number;
  /** E4.3: o consumo chegou a ser informado (mesmo que zero) — decide para onde "desfazer a devolução" volta */
  consumoInformado?: boolean;
  estadoSeparacao: EstadoSeparacao | null;
}

const fechado = (m: Pick<MaterialSeparavel, "estadoSeparacao">) => m.estadoSeparacao === "CONSUMIDO" || m.estadoSeparacao === "DEVOLVIDO";
const consumida = (m: MaterialSeparavel) => m.quantidadeConsumida ?? 0;
const devolvida = (m: MaterialSeparavel) => m.quantidadeDevolvida ?? 0;

/** Quanto ainda falta separar (0 quando não dá: sem produto, já consumido/devolvido, ou tudo separado). */
export function faltaSeparar(m: MaterialSeparavel): number {
  if (!m.produtoId || fechado(m)) return 0;
  return Math.max(0, arred(m.quantidade - m.quantidadeSeparada));
}
/** O material ainda tem o que separar (é isto que põe a OS na fila "A separar"). */
export const precisaSeparar = (m: MaterialSeparavel) => faltaSeparar(m) > 0;

/**
 * O mesmo produto em duas linhas da OS (um ambiente em cada: 8 m no salão, 5 m na recepção) conta junto:
 *  - `faltaPorProduto`: o que falta separar, na ordem das linhas, sem repetir o nome;
 *  - `produtosSemSaldo`: os produtos cujo saldo não cobre a SOMA do que vai ser separado agora (linha a linha,
 *    10 m em estoque pareciam cobrir 8 m e 5 m).
 */
export function faltaPorProduto(materiais: readonly MaterialSeparavel[]): { descricao: string; falta: number; unidade: string }[] {
  const por = new Map<string, { descricao: string; falta: number; unidade: string }>();
  for (const m of materiais) {
    const falta = faltaSeparar(m), chave = `${m.produtoId}|${m.unidade}`, ja = por.get(chave);
    if (falta <= 0) continue;
    if (ja) ja.falta = arred(ja.falta + falta);
    else por.set(chave, { descricao: m.descricao, falta, unidade: m.unidade });
  }
  return [...por.values()];
}
export function produtosSemSaldo(linhas: readonly { produtoId: string | null; descricao: string; saldo: number | null; agora: number }[]): string[] {
  const por = new Map<string, { descricao: string; saldo: number; agora: number }>();
  for (const l of linhas) {
    if (!l.produtoId || l.saldo == null || !(l.agora > 0)) continue;
    const ja = por.get(l.produtoId);
    if (ja) ja.agora = arred(ja.agora + l.agora);
    else por.set(l.produtoId, { descricao: l.descricao, saldo: l.saldo, agora: l.agora });
  }
  return [...por.values()].filter((p) => p.saldo < p.agora).map((p) => p.descricao);
}

/** E4.2: a sobra separada que ainda não voltou ao estoque (separado − consumido, com o consumo já informado). A E4.3 devolve. */
export function pendenteDevolucao(m: MaterialSeparavel): number {
  if (m.estadoSeparacao !== "CONSUMIDO") return 0;
  return Math.max(0, arred(m.quantidadeSeparada - consumida(m) - devolvida(m)));
}

/**
 * E4.3: o que volta ao estoque nesta OS — a sobra pendente (consumo informado) ou, na OS CANCELADA, todo o material
 * ainda só separado (reservado sem consumo): nada vai ser executado, o estoque precisa ser liberado.
 */
export function aDevolver(m: MaterialSeparavel, osCancelada: boolean): number {
  if (!m.produtoId) return 0;
  if (m.estadoSeparacao === "CONSUMIDO") return pendenteDevolucao(m);
  if (osCancelada && m.estadoSeparacao === "SEPARADO") return Math.max(0, arred(m.quantidadeSeparada - devolvida(m)));
  return 0;
}

export type SituacaoMaterial = "sem-produto" | "pendente" | "parcial" | "separado" | "consumido" | "devolvido";
export const LABEL_SITUACAO_MATERIAL: Record<SituacaoMaterial, string> = {
  "sem-produto": "Sem produto no cadastro", pendente: "A separar", parcial: "Separado em parte", separado: "Separado", consumido: "Consumido", devolvido: "Devolvido",
};
/** QA-46: o selo do material da OS com todo consumo informado e nenhuma sobra pendente (aba Materiais e tela Devolver) */
export const ROTULO_CONTAS_PRESTADAS = "Contas prestadas";
/** QA-46: o título das telas de separação e devolução, "Separar material da OS-1234" (sem o "·" solto) */
export const tituloTelaMaterial = (acao: "Separar" | "Devolver") => `${acao} material da`;
export function situacaoDoMaterial(m: MaterialSeparavel): SituacaoMaterial {
  if (m.estadoSeparacao === "CONSUMIDO") return "consumido";
  if (m.estadoSeparacao === "DEVOLVIDO") return "devolvido";
  if (!m.produtoId) return "sem-produto";
  if (m.quantidadeSeparada <= 0) return "pendente";
  return m.quantidadeSeparada < m.quantidade ? "parcial" : "separado";
}

export type SituacaoSeparacao = "sem-material" | "pendente" | "parcial" | "completa";
export const LABEL_SITUACAO_SEPARACAO: Record<SituacaoSeparacao, string> = {
  "sem-material": "Sem material", pendente: "A separar", parcial: "Separação parcial", completa: "Tudo separado",
};
export interface ResumoSeparacao {
  /** Materiais físicos (quantidade > 0, com produto) */
  total: number;
  /** Ainda com algo a separar (pendentes + parciais) */
  aSeparar: number;
  pendentes: number;
  parciais: number;
  separados: number;
  semProduto: number;
  situacao: SituacaoSeparacao;
  /** E4.2: separados cujo consumo ainda não foi informado (o Portão 1 olha isto) */
  consumoPendente: number;
  /** E4.2: consumo informado */
  consumidos: number;
  /** E4.2: com sobra separada ainda reservada (a E4.3 devolve) */
  pendentesDevolucao: number;
  /** E4.3: devolução feita */
  devolvidos: number;
  /** E4.3: materiais com algo a devolver nesta OS (sobra, ou reservado de OS cancelada) */
  aDevolver: number;
  /** Há material separado sem consumo informado, ou sobra sem devolução — o gancho das amarras (E4.2/E4.3) */
  prestacaoPendente: boolean;
  /** E4.3: material 100% prestado contas — todo consumo informado e nenhuma sobra pendente (nada mais a separar) */
  prestado: boolean;
}
/** Material separado (de verdade) cujo consumo ainda não foi informado. */
export const semConsumoInformado = (materiais: MaterialSeparavel[]) =>
  materiais.filter((m) => m.quantidade > 0 && !!m.produtoId && m.estadoSeparacao === "SEPARADO" && m.quantidadeSeparada > 0);

export function resumoSeparacao(materiais: MaterialSeparavel[], osCancelada = false): ResumoSeparacao {
  const fisicos = materiais.filter((m) => m.quantidade > 0);
  const comProduto = fisicos.filter((m) => m.produtoId);
  const sit = comProduto.map(situacaoDoMaterial);
  const pendentes = sit.filter((s) => s === "pendente").length;
  const parciais = sit.filter((s) => s === "parcial").length;
  const separados = sit.filter((s) => s === "separado").length;
  const aSeparar = comProduto.filter(precisaSeparar).length;
  const situacao: SituacaoSeparacao = comProduto.length === 0 ? "sem-material" : aSeparar === 0 ? "completa" : aSeparar < comProduto.length || parciais > 0 ? "parcial" : "pendente";
  // OS cancelada: nada vai ser executado — não há consumo a informar; o que está reservado vai para a devolução
  const consumoPendente = osCancelada ? 0 : semConsumoInformado(materiais).length;
  const pendentesDevolucao = materiais.filter((m) => pendenteDevolucao(m) > 0).length;
  const devolvidos = sit.filter((s) => s === "devolvido").length;
  const consumidos = sit.filter((s) => s === "consumido").length;
  const aDev = materiais.filter((m) => aDevolver(m, osCancelada) > 0).length;
  const prestacaoPendente = consumoPendente > 0 || aDev > 0;
  return {
    total: comProduto.length, aSeparar, pendentes, parciais, separados, semProduto: fisicos.length - comProduto.length, situacao,
    consumoPendente, consumidos, pendentesDevolucao, devolvidos, aDevolver: aDev, prestacaoPendente,
    prestado: comProduto.length > 0 && !prestacaoPendente && consumidos + devolvidos === comProduto.length,
  };
}

export type PlanoSeparacao =
  | { ok: true; /** Lançamento no razão: − separa, + estorna, 0 nada */ delta: number; quantidadeSeparada: number; estado: EstadoSeparacao | null }
  | { ok: false; erro: string };

/** Como levar a quantidade separada do material ao alvo (0 = desfazer; no máximo o necessário). */
export function planoSeparacao(m: MaterialSeparavel, alvo: number): PlanoSeparacao {
  if (!m.produtoId) return { ok: false, erro: "Material sem produto no cadastro não pode ser separado." };
  if (fechado(m)) return { ok: false, erro: `Material já ${LABEL_ESTADO_SEPARACAO[m.estadoSeparacao!].toLowerCase()}: a separação não muda mais.` };
  if (!Number.isFinite(alvo) || alvo < 0) return { ok: false, erro: "A quantidade separada não pode ser negativa. Informe zero ou mais." };
  if (!temAteTresCasas(alvo)) return { ok: false, erro: "Use no máximo 3 casas decimais." };
  const a = arred(alvo);
  if (a > arred(m.quantidade)) return { ok: false, erro: `A separação não pode passar do necessário (${formatarQtd(m.quantidade)} ${m.unidade}).` };
  const delta = arred(a - m.quantidadeSeparada);
  return { ok: true, delta: delta === 0 ? 0 : -delta, quantidadeSeparada: a, estado: a > 0 ? "SEPARADO" : null };
}

/* ───────── E4.2: consumo ───────── */
export type PlanoConsumo =
  | { ok: true; /** Reserva convertida em saída (RESERVA +): a parte consumida que já estava separada */ estorno: number; /** SAIDA − do consumido inteiro (o que passou do separado é baixa a mais) */ saida: number; quantidadeConsumida: number; pendenteDevolucao: number }
  | { ok: false; erro: string };

/**
 * Como baixar o consumo informado, sem contar duas vezes: a parte já separada vira SAIDA pelo estorno da reserva
 * (líquido zero no saldo); o que passou do separado é SAIDA a mais. O que sobrou fica reservado (pendente de devolução).
 */
export function planoConsumo(m: MaterialSeparavel, consumido: number): PlanoConsumo {
  if (!m.produtoId) return { ok: false, erro: "Material sem produto no cadastro não pode ser baixado." };
  if (m.estadoSeparacao === "CONSUMIDO") return { ok: false, erro: "Consumo já informado: desfaça para informar de novo." };
  if (m.estadoSeparacao === "DEVOLVIDO") return { ok: false, erro: "Material já devolvido." };
  if (!Number.isFinite(consumido) || consumido < 0) return { ok: false, erro: "A quantidade consumida não pode ser negativa. Informe zero ou mais." };
  if (!temAteTresCasas(consumido)) return { ok: false, erro: "Use no máximo 3 casas decimais." };
  const c = arred(consumido);
  if (c === 0 && m.quantidadeSeparada <= 0) return { ok: false, erro: "Nada a baixar: material não separado e consumo zero." };
  const estorno = arred(Math.min(c, m.quantidadeSeparada));
  return { ok: true, estorno, saida: c, quantidadeConsumida: c, pendenteDevolucao: arred(m.quantidadeSeparada - estorno) };
}

/** O consumo informado menos o que o app já baixou da mesma peça: o resto baixa como sempre; tudo pelo app, nada baixa */
export function consumoAlemDoApp(informado: Extract<PlanoConsumo, { ok: true }>, separada: number, peloApp: number): Extract<PlanoConsumo, { ok: true }> {
  const c = arred(Math.max(0, informado.quantidadeConsumida - peloApp));
  const estorno = arred(Math.min(c, separada));
  return { ok: true, estorno, saida: c, quantidadeConsumida: c, pendenteDevolucao: arred(separada - estorno) };
}

export type PlanoDesfazerConsumo =
  | { ok: true; /** SAIDA + (estorno da baixa) */ estornoSaida: number; /** RESERVA − (volta à reserva a parte que estava separada) */ reserva: number; estado: EstadoSeparacao | null }
  | { ok: false; erro: string };

/** Desfazer o consumo: estorna a SAIDA inteira e volta à reserva a parte que estava separada; estado volta a SEPARADO. */
export function planoDesfazerConsumo(m: MaterialSeparavel): PlanoDesfazerConsumo {
  if (m.estadoSeparacao !== "CONSUMIDO") return { ok: false, erro: "Consumo não informado: nada a desfazer." };
  const c = consumida(m);
  return { ok: true, estornoSaida: c, reserva: arred(Math.min(c, m.quantidadeSeparada)), estado: m.quantidadeSeparada > 0 ? "SEPARADO" : null };
}

/* ───────── E4.3: devolução ───────── */
export type PlanoDevolucao =
  | { ok: true; /** DEVOLUCAO + no razão */ quantidade: number; quantidadeDevolvida: number }
  | { ok: false; erro: string };

/** Devolve TUDO o que há a devolver do material (a sobra, ou o reservado da OS cancelada). */
export function planoDevolucao(m: MaterialSeparavel, osCancelada: boolean): PlanoDevolucao {
  if (!m.produtoId) return { ok: false, erro: "Material sem produto no cadastro não pode ser devolvido." };
  if (m.estadoSeparacao === "DEVOLVIDO") return { ok: false, erro: "Devolução já feita: desfaça para devolver de novo." };
  if (m.estadoSeparacao === "SEPARADO" && !osCancelada) return { ok: false, erro: "Informe o consumo antes: a sobra é o que ficou depois do consumo." };
  const q = aDevolver(m, osCancelada);
  if (!(q > 0)) return { ok: false, erro: "Nada a devolver." };
  return { ok: true, quantidade: q, quantidadeDevolvida: arred(devolvida(m) + q) };
}

export type PlanoDesfazerDevolucao =
  | { ok: true; /** DEVOLUCAO − no razão (estorno) */ quantidade: number; estado: EstadoSeparacao }
  | { ok: false; erro: string };

/** Desfazer a devolução: estorna a DEVOLUCAO inteira; o estado volta a CONSUMIDO (consumo informado) ou SEPARADO (OS cancelada). */
export function planoDesfazerDevolucao(m: MaterialSeparavel): PlanoDesfazerDevolucao {
  if (m.estadoSeparacao !== "DEVOLVIDO") return { ok: false, erro: "Devolução não feita: nada a desfazer." };
  const q = devolvida(m);
  if (!(q > 0)) return { ok: false, erro: "Devolução sem quantidade: nada a desfazer." };
  return { ok: true, quantidade: q, estado: m.consumoInformado ? "CONSUMIDO" : "SEPARADO" };
}

/**
 * Portões 2/3 (E4.3): o texto do que falta para o material estar 100% prestado contas — consumo não informado
 * (Portão 1) e sobra não devolvida (Portão 2); null = nada falta. Na OS cancelada não há o que cobrar: null.
 */
export function textoPortaoPrestacao(materiais: MaterialSeparavel[]): string | null {
  const partes: string[] = [];
  const semConsumo = semConsumoInformado(materiais);
  if (semConsumo.length) partes.push(`informar o consumo de ${semConsumo.map((m) => `${m.descricao} ${formatarQtd(m.quantidadeSeparada)} ${m.unidade}`).join(", ")}`);
  const sobras = materiais.filter((m) => m.quantidade > 0 && aDevolver(m, false) > 0);
  if (sobras.length) partes.push(`devolver ao estoque ${sobras.map((m) => `${m.descricao} ${formatarQtd(aDevolver(m, false))} ${m.unidade}`).join(", ")}`);
  return partes.length ? `${partes.join(" e ")} — aba Movimentações` : null;
}

/** Portão 1 (E4.2): o texto do que falta quando há material separado sem consumo informado; null = nada falta. */
export function textoPortaoConsumo(materiais: MaterialSeparavel[]): string | null {
  const l = semConsumoInformado(materiais);
  if (!l.length) return null;
  return `informar o consumo do material separado (${l.map((m) => `${m.descricao} ${formatarQtd(m.quantidadeSeparada)} ${m.unidade}`).join(", ")}) — aba Movimentações`;
}

/** Aviso (não trava) quando o saldo disponível não cobre o que vai ser separado agora. */
export function avisoSaldoSeparacao(saldo: number, separarAgora: number, unidade: string, emOutrosLocais = 0): string | null {
  if (!(separarAgora > 0) || saldo >= separarAgora) return null;
  const un = unidade ? ` ${unidade}` : "";
  const outros = emOutrosLocais > 0 ? ` Em outros locais: ${formatarQtd(emOutrosLocais)}${un}.` : "";
  return (saldo <= 0
    ? `Sem saldo disponível (${formatarQtd(saldo)}${un}): faltam ${formatarQtd(arred(separarAgora - saldo))}${un}.`
    : `Saldo disponível (${formatarQtd(saldo)}${un}) não cobre: faltam ${formatarQtd(arred(separarAgora - saldo))}${un}.`) + outros;
}

/* ───────── Corpos dos POSTs ───────── */
const corpoAlvos = (msgQuantidade: string) => z.object({
  materiais: z.array(z.object({
    id: z.string().trim().min(1, "Material inválido. Escolha outro.").max(40, "Material inválido. Escolha outro."),
    quantidade: numeroBr(msgQuantidade),
  }).strict()).min(1, "Informe ao menos um material.").max(200, "Materiais demais de uma vez."),
}).strict();
/** POST /api/ordens/[id]/separacao — alvo por material: quanto fica separado no total (0 = desfazer) */
export const separacaoSchema = corpoAlvos("Informe a quantidade separada.");
export type CorpoSeparacao = z.infer<typeof separacaoSchema>;
/** POST /api/ordens/[id]/consumo — por material, quanto foi consumido de verdade */
export const consumoSchema = corpoAlvos("Informe a quantidade consumida.");
export type CorpoConsumo = z.infer<typeof consumoSchema>;
/** POST /api/ordens/[id]/devolucao — os materiais a devolver (devolve tudo o que há a devolver de cada um) */
export const devolucaoSchema = z.object({
  materiais: z.array(z.string().trim().min(1, "Material inválido. Escolha outro.").max(40, "Material inválido. Escolha outro.")).min(1, "Informe ao menos um material.").max(200, "Materiais demais de uma vez."),
}).strict();

/**
 * QA-38: o produto avulso da OS (item do catálogo fora de um serviço) entra na separação pelo próprio material
 * (lib/os/materiais-server › materialDoProdutoAvulso). O item lançado antes disso ainda não tem material: a tela lista
 * e diz como incluir. Ficam de fora a peça derivada de um material (`materialId`), o material de campo cobrado
 * (`materialCampoId`) e o produto que não controla estoque.
 */
export interface ItemProdutoDaOs {
  id: string; tipo?: string | null; produtoId?: string | null; materialId?: string | null; materialCampoId?: string | null;
  descricao: string; quantidade: unknown; produto?: { controlaEstoque?: boolean | null; unidade?: string | null } | null;
  /** O material do próprio item: com ele, o produto já está na separação */
  materiais?: readonly unknown[] | null;
}
export interface ProdutoForaDaSeparacao { id: string; descricao: string; quantidade: number; unidade: string }

export function produtosForaDaSeparacao(itens: readonly ItemProdutoDaOs[]): ProdutoForaDaSeparacao[] {
  return itens
    .filter((i) => i.tipo === "PRODUTO" && !!i.produtoId && !i.materialId && !i.materialCampoId && !i.materiais?.length && i.produto?.controlaEstoque !== false && Number(i.quantidade) > 0)
    .map((i) => ({ id: i.id, descricao: i.descricao, quantidade: arred(Number(i.quantidade)), unidade: i.produto?.unidade || "un" }));
}

/** O aviso único (tela de separação e aba Materiais da OS) */
export function avisoProdutosFora(n: number) {
  return n === 1
    ? "Este produto está fora da separação e não sai do estoque. Para incluir, excluir o item e adicionar de novo na aba Produtos da OS."
    : `Estes ${n} produtos estão fora da separação e não saem do estoque. Para incluir, excluir os itens e adicionar de novo na aba Produtos da OS.`;
}

export function mensagemSeparacao(e: z.ZodError) {
  const i = e.issues[0];
  if (!i) return "Dados inválidos. Confira os campos e tente de novo.";
  if (i.code === "unrecognized_keys") return `Campo não permitido: ${i.keys.join(", ")}.`;
  return i.message;
}
