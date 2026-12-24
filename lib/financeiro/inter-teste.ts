/**
 * O teste da emissão do Inter dentro do Frivo, regra PURA (docs/financeiro/boleto-inter-teste-e-chaves.md): qual é o
 * próximo passo, quando ele sai, o que o resultado quer dizer e o que a pessoa lê. Sem rede e sem banco de dados.
 *
 * O que a documentação do Inter não diz, e o teste mede: em quanto tempo a busca mostra o boleto e o que o banco
 * responde ao pedido repetido em menos de 30 minutos. Só o resultado aprovado libera as chaves da correção da emissão
 * (lib/financeiro/boleto-pedido).
 *
 * Passos: pedir um boleto → procurar até aparecer → repetir o pedido uma vez, na mesma hora em que a rotina repetiria
 * (10 a 27 minutos) → contar quantos o banco tem → cancelar todos. Nada anda sem a janela aberta. Quem volta depois do
 * prazo de repetir ganha um pedido novo, uma vez só: no pior caso são três boletos.
 */
import type { DadosEmissao } from "@/lib/bancos/tipos";
import { PRAZO_AVISO_MS, PRAZO_REPETIR_MS, PRIMEIRA_PROCURA_MS, type TipoFalha } from "@/lib/financeiro/boleto-pedido";
import { chaveHojeBR, partesBR } from "@/lib/fuso";

const SEG = 1000, MIN = 60_000;
export const VALOR_TESTE = 2.5;
export const MAXIMO_BOLETOS_TESTE = 3;
/** O vencimento do boleto de teste, em dias */
export const VENCE_EM_DIAS = 10;
/** Depois de tantas tentativas (de cada boleto, e da última busca), o teste termina e a janela mostra o que sobrou */
export const TENTATIVAS_DE_CANCELAR = 5;

export interface RepeticaoTeste { em: string; codigo?: string; status?: number | null; tipo?: TipoFalha; erro?: string }
export interface PedidoTeste {
  seuNumero: string;
  vencimento: string;
  /** Gravado ANTES da chamada: se tudo cair no meio, o pedido conta como sem resposta */
  em: string | null;
  codigo?: string | null;
  falha?: { tipo: TipoFalha; texto: string };
  buscaEm?: string;
  /** A última busca falhou: nunca conta como vazia */
  erroBusca?: string;
  ultimaVaziaEm?: string;
  achouEm?: string;
  repeticao?: RepeticaoTeste;
  /** O banco nem avaliou a repetição (limite de chamadas, acesso): tenta de novo no prazo */
  repetirDepoisDe?: string;
  conferidoEm?: string;
  quantos?: number;
}
export type SituacaoBoletoTeste = "ABERTO" | "CANCELADO" | "PAGO" | "SEM_VALOR";
export interface BoletoTeste { codigo: string; seuNumero: string; situacao: SituacaoBoletoTeste; erro?: string; vezes?: number; tentouEm?: string }
export type VereditoTeste = "PODE" | "NAO_PODE" | "SEM_CONCLUSAO";
export interface DadosTeste {
  /** Impressão da credencial usada: trocada no meio, os boletos ficaram na outra conta */
  credencial: string;
  pagador: DadosEmissao["pagador"];
  pedidos: PedidoTeste[];
  boletos: BoletoTeste[];
  /** Só os NOMES dos campos da busca, nunca os valores */
  campos?: { faltam: string[]; vieram: string[] };
  fim?: { veredito: VereditoTeste; motivos: string[] };
  /** Última busca pelos números do teste, antes de cancelar (o boleto que o banco criou e o Frivo não soube) */
  varredura?: { feita: boolean; vezes: number; em: string };
}

// ---------------------------------------------------------------------------------------------------------------------
// O número reservado

/** 15 números que nenhuma conta a receber alcança: 99, a data com a hora e a ordem do pedido no teste */
export function numeroDeTeste(agora: Date, ordem: number): string {
  const p = partesBR(agora);
  const d = (n: number) => String(n).padStart(2, "0");
  return `99${d(p.ano % 100)}${d(p.mes + 1)}${d(p.dia)}${d(p.hora)}${d(p.minuto)}${d(agora.getUTCSeconds())}${ordem}`;
}
export const novoPedido = (agora: Date, ordem: number): PedidoTeste =>
  ({ seuNumero: numeroDeTeste(agora, ordem), vencimento: chaveHojeBR(VENCE_EM_DIAS, agora), em: null });

export const envioDoPedido = (d: DadosTeste, p: PedidoTeste): DadosEmissao => ({
  seuNumero: p.seuNumero, valorNominal: VALOR_TESTE, dataVencimento: p.vencimento, mensagem: "Teste de emissão. Não pagar.", pagador: d.pagador,
});

// ---------------------------------------------------------------------------------------------------------------------
// Os campos da busca

const ESPERADOS = ["codigoSolicitacao", "seuNumero", "valorNominal", "situacao"] as const;
/** Os campos que a leitura da busca precisa e o banco não mandou; null = a busca veio vazia (nada a conferir) */
export function camposDaBusca(json: unknown): { faltam: string[]; vieram: string[] } | null {
  const j = (json ?? {}) as Record<string, any>;
  if (!Array.isArray(j.cobrancas)) return { faltam: ["cobrancas"], vieram: typeof json === "object" ? Object.keys(j).sort() : [] };
  const item = j.cobrancas[0];
  if (!item || typeof item !== "object") return Number(j.totalElementos ?? 0) > 0 ? { faltam: ["cobrancas"], vieram: Object.keys(j).sort() } : null;
  const c = item.cobranca ?? item;
  const faltam = ESPERADOS.filter((k) => c?.[k] == null && !(k === "codigoSolicitacao" && item[k] != null));
  const vieram = Object.entries(item).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v).map((x) => `${k}.${x}`) : [k])).sort();
  return { faltam: [...faltam], vieram };
}

// ---------------------------------------------------------------------------------------------------------------------
// O próximo passo

export type PassoTeste = "PEDIR" | "PROCURAR" | "REPETIR" | "CONFERIR" | "DECIDIR" | "CANCELAR" | "ACABOU";
const ms = (s: string | undefined | null) => (s ? new Date(s).getTime() : 0);
export const pedidoAtual = (d: DadosTeste): PedidoTeste => d.pedidos[d.pedidos.length - 1];
/** De quanto em quanto tempo procurar, pela idade do pedido */
export const intervaloDaBusca = (idade: number) => (idade < 20 * MIN ? 30 * SEG : idade < 60 * MIN ? 2 * MIN : 10 * MIN);
const falhouComCerteza = (p: PedidoTeste) => !!p.falha && p.falha.tipo !== "SEM_CERTEZA";
/** Quanto a busca demorou, no pior caso medido */
const demora = (p: PedidoTeste) => ms(p.achouEm) - ms(p.em);
export const boletosAbertos = (d: DadosTeste) => d.boletos.filter((b) => b.situacao === "ABERTO");

const aCancelar = (b: BoletoTeste) => b.situacao === "ABERTO" && (b.vezes ?? 0) < TENTATIVAS_DE_CANCELAR;
const varrer = (d: DadosTeste) => !d.varredura || (!d.varredura.feita && d.varredura.vezes < TENTATIVAS_DE_CANCELAR);
/** Na etapa de cancelar: a última busca ou o próximo boleto (um por passo) */
export function paraCancelar(d: DadosTeste, agora: Date): "VARRER" | BoletoTeste | null {
  const venceu = (em?: string) => !em || ms(em) + MIN <= agora.getTime();
  const b = d.boletos.find((x) => aCancelar(x) && venceu(x.tentouEm));
  if (!d.varredura) return "VARRER";
  return b ?? (varrer(d) && venceu(d.varredura.em) ? "VARRER" : null);
}

/** O que fazer agora e a partir de quando */
export function proximoPasso(d: DadosTeste, agora: Date): { passo: PassoTeste; em: Date } {
  const t = agora.getTime();
  const ja = (passo: PassoTeste) => ({ passo, em: agora });
  const quando = (passo: PassoTeste, m: number) => ({ passo, em: new Date(Math.max(m, t)) });
  if (d.fim) {
    if (!d.varredura) return ja("CANCELAR");
    const horas = d.boletos.filter(aCancelar).map((b) => (b.tentouEm ? ms(b.tentouEm) + MIN : t));
    if (varrer(d)) horas.push(ms(d.varredura.em) + MIN);
    return horas.length ? quando("CANCELAR", Math.min(...horas)) : ja("ACABOU");
  }
  const p = pedidoAtual(d);
  if (!p.em) return ja("PEDIR");
  if (falhouComCerteza(p) || d.campos?.faltam.length) return ja("DECIDIR");
  const pedidoEm = ms(p.em), idade = t - pedidoEm;
  const busca = p.buscaEm ? ms(p.buscaEm) + intervaloDaBusca(idade) : t;

  if (!p.repeticao) {
    const repetir = Math.max(pedidoEm + PRIMEIRA_PROCURA_MS, ms(p.repetirDepoisDe) + (p.repetirDepoisDe ? MIN : 0));
    // Voltou depois do prazo do banco: a repetição criaria outro boleto de qualquer jeito e não diria nada
    if (idade > PRAZO_REPETIR_MS) return ja(d.pedidos.length < 2 ? "PEDIR" : "DECIDIR");
    if (!p.achouEm && busca < repetir) return quando("PROCURAR", busca);
    return quando("REPETIR", repetir);
  }
  if (p.repeticao.codigo && p.codigo && p.repeticao.codigo !== p.codigo) return ja("DECIDIR");
  if (!p.achouEm) return idade >= PRAZO_AVISO_MS && ms(p.ultimaVaziaEm) - pedidoEm >= PRAZO_AVISO_MS ? ja("DECIDIR") : quando("PROCURAR", busca);
  if (p.conferidoEm) return ja("DECIDIR");
  // Um segundo boleto demora para aparecer tanto quanto o primeiro
  const espera = Math.max(MIN, Math.min(demora(p), PRAZO_AVISO_MS));
  return quando("CONFERIR", Math.max(ms(p.repeticao.em) + espera, ms(p.buscaEm) + 30 * SEG));
}

// ---------------------------------------------------------------------------------------------------------------------
// O resultado, em português

/** "40 segundos", "3 minutos", "1 h 20 min" */
export function duracao(m: number): string {
  const s = Math.max(1, Math.round(m / SEG));
  if (s < 90) return s === 1 ? "1 segundo" : `${s} segundos`;
  const min = Math.round(s / 60);
  if (min < 90) return `${min} minutos`;
  const h = Math.floor(min / 60), r = min % 60;
  return r ? `${h} h ${r} min` : `${h} horas`;
}
const semPonto = (s: string) => s.replace(/[.\s]+$/, "");

/** Em quanto tempo a busca mostrou o boleto; null = ainda não mostrou */
export function textoDaBusca(p: PedidoTeste): string | null {
  if (!p.achouEm || !p.em) return null;
  const ate = demora(p), de = p.ultimaVaziaEm ? ms(p.ultimaVaziaEm) - ms(p.em) : 0;
  if (!p.ultimaVaziaEm) return `O boleto apareceu na busca em até ${duracao(ate)}.`;
  // A janela ficou fechada entre uma busca e outra: só se sabe o intervalo
  return ate - de <= 3 * MIN ? `O boleto apareceu na busca em ${duracao(ate)}.` : `O boleto apareceu na busca entre ${duracao(de)} e ${duracao(ate)}.`;
}

const OUTRO = "O pedido repetido criou outro boleto. Ligar poderia cobrar o cliente em dobro.";
/** O teste chegou ao fim: pode ligar ou não, e por quê */
export function decidir(d: DadosTeste): NonNullable<DadosTeste["fim"]> {
  const p = pedidoAtual(d), r = p.repeticao;
  const nao = (...motivos: string[]) => ({ veredito: "NAO_PODE" as const, motivos });
  const semConclusao = (...motivos: string[]) => ({ veredito: "SEM_CONCLUSAO" as const, motivos });
  if (falhouComCerteza(p)) return semConclusao(`O banco não fez o boleto de teste. ${semPonto(p.falha!.texto)}.`);
  if (d.campos?.faltam.length) return nao(
    `A busca do banco veio em outro formato. Campos que faltam: ${d.campos.faltam.join(", ")}.`,
    `Campos recebidos: ${d.campos.vieram.join(", ") || "nenhum"}.`,
  );
  const busca = textoDaBusca(p);
  if ((r?.codigo && p.codigo && r.codigo !== p.codigo) || (p.quantos ?? 0) > 1) return nao(OUTRO, ...(busca ? [busca] : []));
  if (!r) return semConclusao("O pedido repetido não saiu no prazo de 30 minutos do banco. A janela precisa ficar aberta por uns 15 minutos.");
  if (!busca) return nao("O boleto não apareceu na busca em 3 horas. A proteção depende dessa busca.");
  if (demora(p) > PRAZO_AVISO_MS) return semConclusao(busca, "O limite é de 3 horas, e a janela ficou fechada nesse intervalo.");
  if (p.quantos !== 1) return semConclusao(busca, "A última busca não confirmou quantos boletos o banco tem.");
  if (!p.codigo) return semConclusao(busca, "O banco não respondeu ao primeiro pedido. Não dá para saber de qual pedido é o boleto encontrado.");
  if (r.codigo) return { veredito: "PODE", motivos: [busca, "O pedido repetido devolveu o mesmo boleto.", ...lenta(p)] };
  if (r.tipo === "SEM_CERTEZA" || !r.tipo) {
    // 5xx ou sem resposta: o banco pode nem ter lido a repetição
    return semConclusao(busca, `O banco não respondeu direito ao pedido repetido${r.erro ? `: ${semPonto(r.erro)}` : ""}. A última busca mostrou um boleto só.`);
  }
  return { veredito: "PODE", motivos: [busca, `O banco recusou o pedido repetido e não criou outro boleto. ${respostaDoBanco(r.erro)}`, ...lenta(p)] };
}
/** "O banco recusou o boleto (400): X." já começa com o que a frase acabou de dizer: fica só a resposta */
const respostaDoBanco = (erro: string | null | undefined) => `Resposta: ${semPonto((erro ?? "sem motivo").replace(/^O banco recusou o boleto \(\d+\): /, ""))}.`;
const lenta = (p: PedidoTeste) => (demora(p) > PRIMEIRA_PROCURA_MS ? ["A busca pode passar de 10 minutos. A repetição sai antes, e ela não cria outro boleto."] : []);

export const TITULO_VEREDITO: Record<VereditoTeste, string> = {
  PODE: "Pode ligar", NAO_PODE: "Não pode ligar", SEM_CONCLUSAO: "Teste sem conclusão",
};
export const ENCERRADO_ANTES = "O teste foi encerrado antes do fim.";

// ---------------------------------------------------------------------------------------------------------------------
// O que a janela mostra

export interface EtapaNaTela { id: "PEDIR" | "PROCURAR" | "REPETIR" | "CONFERIR" | "CANCELAR"; rotulo: string; estado: "feita" | "atual" | "futura" | "pulada"; texto: string | null }
const ROTULOS = { PEDIR: "Pedir o boleto", PROCURAR: "Encontrar na busca do banco", REPETIR: "Repetir o pedido", CONFERIR: "Contar os boletos", CANCELAR: "Cancelar os boletos de teste" } as const;
const plural = (n: number, um: string, muitos: string) => `${n} ${n === 1 ? um : muitos}`;

export function etapasNaTela(d: DadosTeste, agora: Date): EtapaNaTela[] {
  const p = pedidoAtual(d);
  const { passo } = proximoPasso(d, agora);
  const r = p.repeticao;
  const etapa = (id: EtapaNaTela["id"], feita: boolean, texto: string | null): EtapaNaTela =>
    ({ id, rotulo: ROTULOS[id], texto, estado: feita ? "feita" : passo === id ? "atual" : d.fim ? "pulada" : "futura" });
  const cancelados = d.boletos.filter((b) => b.situacao === "CANCELADO").length, abertos = boletosAbertos(d).length;
  return [
    etapa("PEDIR", !!p.em, !p.em ? null : p.falha ? `${semPonto(p.falha.texto)}.` : p.codigo ? (d.pedidos.length > 1 ? "Pedido novo feito, para repetir dentro do prazo." : "Boleto pedido.") : "O banco não respondeu. A busca continua."),
    etapa("PROCURAR", !!p.achouEm, textoDaBusca(p) ?? (p.erroBusca ? `${semPonto(p.erroBusca)}.` : null)),
    etapa("REPETIR", !!r, !r ? null : r.codigo ? (r.codigo === p.codigo ? "O banco devolveu o mesmo boleto." : p.codigo ? "O banco criou outro boleto." : "O banco devolveu um boleto.") : r.erro ? `${semPonto(r.erro)}.` : "O banco não respondeu."),
    etapa("CONFERIR", !!p.conferidoEm, p.quantos === undefined ? null : `O banco tem ${plural(p.quantos, "boleto", "boletos")} deste teste.`),
    etapa("CANCELAR", !!d.fim && !!d.varredura?.feita && !abertos, !d.boletos.length ? (d.fim && d.varredura?.feita ? "Nenhum boleto para cancelar." : null)
      : cancelados || abertos ? [cancelados && plural(cancelados, "cancelado", "cancelados"), abertos && d.fim && plural(abertos, "em aberto", "em aberto")].filter(Boolean).join(", ") + "." : null),
  ].map((e) => (e.texto === "." ? { ...e, texto: null } : e));
}

// ---------------------------------------------------------------------------------------------------------------------
// As chaves

export const CHAVES_EMISSAO = {
  confirmar: { coluna: "boletoConfirmar", nome: "Pesquisar no banco antes de repetir", dica: "Quando o banco não responde, o Frivo procura o boleto antes de pedir outro. Evita a cobrança em dobro." },
  novaTentativa: { coluna: "boletoNovaTentativa", nome: "Tentar de novo no mesmo dia", dica: "Falha passageira do banco tem nova tentativa em 15 minutos, 1 hora e 3 horas. Dado errado vira pendência na hora." },
  fila: { coluna: "boletoFila", nome: "Fila para muitos boletos", dica: "No máximo 5 boletos por vez, dentro do limite de chamadas do banco." },
} as const;
export type ChaveEmissao = keyof typeof CHAVES_EMISSAO;
export const IDS_CHAVES = Object.keys(CHAVES_EMISSAO) as [ChaveEmissao, ...ChaveEmissao[]];
export type LigadasEmissao = Record<ChaveEmissao, boolean>;

/** Por que esta chave não pode mudar agora; null = pode */
export function impedimentoDaChave(chave: ChaveEmissao, ligar: boolean, x: { ligadas: LigadasEmissao; geral: boolean; aprovado: boolean; emUso: boolean; esperando: number }): string | null {
  if (ligar) {
    if (!x.aprovado) return "Disponível depois do teste da emissão aprovado.";
    if (!x.geral) return "Falta a chave geral BOLETO_INTER_CONFIRMAR na Vercel.";
    if (!x.emUso) return "Disponível com o Banco Inter ligado em Produção.";
    if (chave !== "confirmar" && !x.ligadas.confirmar) return `Primeiro, "${CHAVES_EMISSAO.confirmar.nome}".`;
    return null;
  }
  if (chave !== "confirmar") return null;
  if (x.ligadas.novaTentativa || x.ligadas.fila) return "Antes, as outras duas precisam estar desligadas.";
  if (x.esperando) return x.esperando === 1 ? "1 boleto espera o banco. Resolva antes de desligar." : `${x.esperando} boletos esperam o banco. Resolva antes de desligar.`;
  return null;
}
