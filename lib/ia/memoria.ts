/**
 * Memória da empresa (docs/frivo-ia/memoria-da-empresa.md): as regras puras. A Frivo IA aprende com a correção feita no
 * cartão: três iguais seguidas, da mesma pessoa, viram uma pergunta, e só o Sim grava. Nada aqui treina modelo.
 *
 * A lista de tipos é fechada, no código e no banco: preço, senha e dado bancário não têm onde entrar.
 */
import { normalizarFala } from "@/lib/ia/entender";
import { FORMAS_DA_PARCELA } from "@/lib/financeiro/parcelas";
import { vencimentoAvulso } from "@/lib/faturamento/fatura";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";

export const TIPOS_MEMORIA = ["cliente", "produto", "equipe", "vencimento", "forma_pagamento"] as const;
export type TipoMemoria = (typeof TIPOS_MEMORIA)[number];
/** Os que se guardam pelo nome dito; os outros, pelo cliente */
export type TipoApelido = "cliente" | "produto";
export type TipoPadrao = Exclude<TipoMemoria, TipoApelido>;
export type SituacaoMemoria = "ATIVA" | "RECUSADA";

export const ehTipoMemoria = (v: unknown): v is TipoMemoria => (TIPOS_MEMORIA as readonly unknown[]).includes(v);
export const ehApelido = (t: TipoMemoria): t is TipoApelido => t === "cliente" || t === "produto";

export const ROTULO_MEMORIA: Record<TipoMemoria, string> = {
  cliente: "Outro nome do cliente", produto: "Outro nome do produto", equipe: "Equipe", vencimento: "Vencimento", forma_pagamento: "Forma de pagamento",
};
export const ONDE_MEMORIA: Record<TipoMemoria, string> = {
  cliente: "Cartões e consultas do chat", produto: "Fechar a OS, material, e orçamento", equipe: "Abrir OS", vencimento: "Fechar a OS, fatura", forma_pagamento: "Fechar a OS, fatura",
};

/** Quantas correções iguais seguidas levam à pergunta */
export const VEZES_PARA_PERGUNTAR = 3;
/** A pessoa deixou o valor do cartão: a sequência recomeça */
export const MANTIDO = "=";
/** O nome que ainda não foi resolvido, com as opções mostradas ("?a,b") */
export const PENDENTE = "?";

/* ───────── o gatilho ───────── */

export const TODOS = "todos";
export const doClienteId = (clienteId: string) => `cliente:${clienteId}`;

const SOBRAS = /^(?:(?:o|a|os|as|do|da|dos|das|de|no|na|para|cliente)\s+)+/;
/** O nome dito, do jeito que a regra guarda: sem acento, sem maiúscula, sem o artigo da frente */
export const gatilhoDoNome = (dito: string) => normalizarFala(dito).replace(SOBRAS, "").trim();

const SENSIVEL = /\b(senha|password|pin|cvv|token|chave|agencia|conta|banco|iban|cartao|cpf|cnpj|rg|reais|r\$)\b|@|r\$/;
/** O nome pode virar regra? Número longo (documento, conta, telefone), valor em dinheiro, e-mail e senha ficam de fora */
export function nomeQuePodeAprender(dito: string | null | undefined): dito is string {
  if (!dito) return false;
  const plano = dito.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""), g = gatilhoDoNome(dito);
  return g.length >= 2 && dito.trim().length <= 60 && /[a-z]/.test(g) && plano.replace(/\D/g, "").length <= 5 && !SENSIVEL.test(plano) && !/\d,\d{2}\b/.test(plano);
}

/* ───────── o valor ───────── */

const DIAS_MAX = 180;
const inteiro = (s: string) => (/^\d{1,3}$/.test(s) ? Number(s) : NaN);

/** "dias:30" (dias depois da fatura) ou "dia:10" (o próximo dia 10) */
export function lerRegraDeVencimento(valor: string): { modo: "dias" | "dia"; n: number } | null {
  const [modo, s, sobra] = valor.split(":");
  const n = inteiro(s ?? "");
  if (sobra !== undefined || Number.isNaN(n)) return null;
  if (modo === "dias" && n <= DIAS_MAX) return { modo, n };
  // Até 28, como o Dia de faturamento do cliente: todo mês tem
  return modo === "dia" && n >= 2 && n <= 28 ? { modo, n } : null;
}

/** O vencimento pela regra, em dia civil (AAAA-MM-DD). Nunca nasce vencido */
export function vencimentoDaRegra(valor: string, hoje: string): string | null {
  const r = lerRegraDeVencimento(valor);
  if (!r) return null;
  const [ano, m, dia] = hoje.split("-").map(Number);
  const d = r.modo === "dias" ? new Date(Date.UTC(ano, m - 1, dia + r.n)) : vencimentoAvulso(r.n, { ano, mes0: m - 1, dia });
  return d.toISOString().slice(0, 10);
}

/** O que se guarda de um vencimento escolhido: os dias desde hoje e o dia do mês ("30/14"). null: antes de hoje */
export function vencimentoEscolhido(dia: string, hoje: string): string | null {
  const dias = Math.round((Date.parse(`${dia}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(dias) && dias >= 0 && dias <= DIAS_MAX ? `${dias}/${Number(dia.slice(8))}` : null;
}

/** As regras que explicam TODOS os vencimentos escolhidos. Duas quando a fatura saiu sempre no mesmo dia do mês: quem escolhe é a pessoa */
function regrasDoVencimento(escolhidos: string[]): string[] {
  const l = escolhidos.map((x) => x.split("/").map(Number));
  if (!l.length || l.some((x) => x.length !== 2 || x.some(Number.isNaN))) return [];
  return [
    ...(l.every((x) => x[0] === l[0][0]) ? [`dias:${l[0][0]}`] : []),
    ...(l.every((x) => x[1] === l[0][1]) ? [`dia:${l[0][1]}`] : []),
  ].filter((v) => lerRegraDeVencimento(v));
}

/** O formato do valor de cada tipo. O cadastro é conferido no banco, na empresa */
export function formatoDoValor(tipo: TipoMemoria, valor: unknown): valor is string {
  if (typeof valor !== "string") return false;
  if (tipo === "vencimento") return !!lerRegraDeVencimento(valor);
  if (tipo === "forma_pagamento") return (FORMAS_DA_PARCELA as readonly string[]).includes(valor);
  return /^[\w-]{1,100}$/.test(valor);
}

export function textoDoValor(tipo: TipoMemoria, valor: string, nome?: string | null): string {
  if (tipo === "vencimento") {
    const r = lerRegraDeVencimento(valor);
    return !r ? "" : r.modo === "dia" ? `Todo dia ${r.n}` : r.n === 0 ? "No dia da fatura" : r.n === 1 ? "1 dia depois da fatura" : `${r.n} dias depois da fatura`;
  }
  return tipo === "forma_pagamento" ? LABELS_FORMA_PAGAMENTO[valor] ?? valor : nome ?? "";
}

/* ───────── as três correções ───────── */

export interface Correcao { gatilho: string; valor: string; clienteId: string | null }
export interface Aprendizado { gatilho: string; valores: string[] }

/** O que as correções de UMA pessoa e UM tipo (da mais nova para a mais antiga) já permitem perguntar, pelo gatilho da última */
export function oQueAprendeu(tipo: TipoMemoria, correcoes: readonly Correcao[]): Aprendizado | null {
  const ultima = correcoes[0];
  if (!ultima || ultima.valor === MANTIDO || ultima.valor.startsWith(PENDENTE)) return null;
  const valores = (l: readonly Correcao[]) => {
    if (l.length < VEZES_PARA_PERGUNTAR || l.some((x) => x.valor === MANTIDO)) return [];
    if (tipo === "vencimento") return regrasDoVencimento(l.map((x) => x.valor));
    return l.every((x) => x.valor === l[0].valor) && formatoDoValor(tipo, l[0].valor) ? [l[0].valor] : [];
  };
  const resolvidas = correcoes.filter((x) => !x.valor.startsWith(PENDENTE));
  const doMesmo = valores(resolvidas.filter((x) => x.gatilho === ultima.gatilho).slice(0, VEZES_PARA_PERGUNTAR));
  if (doMesmo.length) return { gatilho: ultima.gatilho, valores: doMesmo };
  if (ehApelido(tipo)) return null;
  // Três clientes diferentes, um depois do outro, com a mesma correção: vale para todos?
  const seguidas = resolvidas.slice(0, VEZES_PARA_PERGUNTAR);
  const geral = new Set(seguidas.map((x) => x.clienteId)).size === VEZES_PARA_PERGUNTAR ? valores(seguidas) : [];
  return geral.length ? { gatilho: TODOS, valores: geral } : null;
}

/* ───────── a pergunta do cartão ───────── */

export interface PerguntaMemoria {
  tipo: TipoMemoria;
  gatilho: string;
  texto: string;
  /** Uma só: o botão é Sim. Mais de uma: um botão para cada */
  opcoes: { valor: string; rotulo: string }[];
  /** Depois de respondida */
  resposta?: string;
}

/** "Usar Condomínio Primavera quando a frase disser "marlene"?" */
export function textoDaPergunta(p: { tipo: TipoMemoria; valores: string[]; dito?: string | null; cliente?: string | null; nome?: string | null }): string {
  const de = p.cliente ? `de ${p.cliente}` : "de todos os clientes";
  if (ehApelido(p.tipo)) return `Usar ${p.nome} quando a frase disser "${p.dito}"?`;
  if (p.tipo === "equipe") return `Usar ${p.nome} nas próximas OS ${de}?`;
  if (p.tipo === "forma_pagamento") return `Usar ${textoDoValor(p.tipo, p.valores[0])} nas próximas faturas ${de}?`;
  if (p.valores.length > 1) return `Qual vencimento usar nas próximas faturas ${de}?`;
  const r = lerRegraDeVencimento(p.valores[0])!;
  return r.modo === "dia" ? `Vencer todo dia ${r.n} nas próximas faturas ${de}?` : `Vencer ${textoDoValor("vencimento", p.valores[0]).toLowerCase()} nas próximas ${de}?`;
}

/** A pergunta que veio do servidor ou da conversa guardada: só os campos conhecidos */
export function perguntaValida(v: unknown): PerguntaMemoria | null {
  const p = v as Record<string, unknown> | null;
  if (!p || typeof p !== "object" || !ehTipoMemoria(p.tipo) || typeof p.gatilho !== "string" || typeof p.texto !== "string" || !Array.isArray(p.opcoes)) return null;
  const tipo = p.tipo;
  const opcoes = p.opcoes.filter((o): o is { valor: string; rotulo: string } => !!o && formatoDoValor(tipo, o.valor) && typeof o.rotulo === "string").slice(0, 2).map((o) => ({ valor: o.valor, rotulo: o.rotulo.slice(0, 80) }));
  return opcoes.length ? { tipo, gatilho: p.gatilho.slice(0, 200), texto: p.texto.slice(0, 300), opcoes, ...(typeof p.resposta === "string" && { resposta: p.resposta.slice(0, 200) }) } : null;
}
