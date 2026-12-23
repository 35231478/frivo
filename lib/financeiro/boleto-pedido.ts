/**
 * O pedido de boleto ao Inter, regra PURA (docs/financeiro/boleto-inter-correcao.md, pontos 1, 2 e 5): em que pé está,
 * quando a rotina olha de novo, o que cada resposta do banco quer dizer e o que a busca encontrou. Sem rede e sem banco
 * de dados. Só vale com a chave geral do ambiente (BOLETO_INTER_CONFIRMAR=1) e a chave da empresa ligadas.
 *
 * A regra do banco (documentação da Cobrança v3): número, valor, vencimento e documento iguais em menos de 30 minutos
 * não geram outra cobrança. Por isso:
 *  - sem resposta, a rotina procura pelo número; achou uma, adota; achou mais de uma, só avisa;
 *  - nada encontrado e ainda dentro do prazo do banco: repete com os MESMOS dados;
 *  - passado o prazo, só procura (1 h e 3 h). Outro pedido, só por clique depois das 3 h ou na manhã seguinte, e
 *    sempre depois de procurar mais uma vez;
 *  - resposta estranha a um pedido repetido volta para a procura: nunca vira dado errado.
 */
import { chaveDiaBR, horaBR, instanteBR, partesBR } from "@/lib/fuso";
import { formatarData, formatarMoeda } from "@/lib/utils";

/**
 * A chave geral, antes das chaves de cada empresa. Sem ela, nada consulta o banco de dados: a rotina responde na hora e a
 * emissão nem lê as chaves (a consulta de 15 em 15 minutos manteria o Neon acordado o dia todo).
 */
export const pedidoConfirmadoNoAmbiente = () => process.env.BOLETO_INTER_CONFIRMAR === "1";

export const SITUACOES_PEDIDO = ["ENVIANDO", "A_CONFIRMAR", "DOIS", "DIVERGE", "FILA", "NOVA_TENTATIVA", "FALHOU", "RECUSADO"] as const;
export type SituacaoPedido = (typeof SITUACOES_PEDIDO)[number];
/** As que a rotina de 15 em 15 minutos olha (a que falhou, foi recusada ou diverge espera a pessoa) */
export const PEDIDOS_DA_ROTINA = ["ENVIANDO", "A_CONFIRMAR", "DOIS", "FILA", "NOVA_TENTATIVA"] as const;
/** O banco pode ter criado o boleto: nunca pede outro sem procurar antes */
export const emDuvida = (s: string | null | undefined) => s === "ENVIANDO" || s === "A_CONFIRMAR" || s === "DOIS";

const MIN = 60_000;
/** De quanto em quanto tempo a rotina roda (vercel.json) */
export const PASSO_ROTINA_MIN = 15;
/** A rotina roda das 6h à meia-noite de Brasília (vercel.json) */
export const HORA_INICIO_ROTINA = 6;
/** A primeira procura: a partir daqui, na próxima passada da rotina (cai entre 10 e 25 minutos) */
export const PRIMEIRA_PROCURA_MS = 10 * MIN;
/** Até quando repetir com os mesmos dados: o banco garante 30 minutos; a folga cobre a viagem do pedido */
export const PRAZO_REPETIR_MS = 27 * MIN;
/** As procuras seguintes, contadas do primeiro pedido */
export const PROCURAS_MS = [60 * MIN, 180 * MIN] as const;
/** Depois disso sem achar nada, a pessoa é avisada e pode emitir de novo */
export const PRAZO_AVISO_MS = 180 * MIN;
/** Falha passageira que com certeza não criou o boleto: 15 min, 1 h e 3 h, contados da primeira falha */
export const NOVAS_TENTATIVAS_MS = [15 * MIN, 60 * MIN, 180 * MIN] as const;
/** Horas em que a rotina pede de novo ao banco. Não é o horário de atendimento da empresa, que vem da configuração dela */
export const JANELA_DE_PEDIDOS = { de: 8, ate: 18 } as const;
/** Quanto tempo uma rotina ou um clique segura o pedido (maior que as duas chamadas de 20 s ao banco) */
export const POSSE_MS = 90_000;
/** No máximo tantas emissões por vez em cada empresa */
export const EMISSOES_POR_VEZ = 5;
/**
 * Chamadas por minuto que a fila usa. O banco aceita 120 (Produção) e 10 (Sandbox). A contagem é por minuto corrido
 * desde a primeira chamada: na virada, dois minutos cheios podem se encostar, então o teto é menos da metade.
 */
export const CHAMADAS_POR_MINUTO = { PRODUCAO: 50, SANDBOX: 5 } as const;
/** O que uma emissão reserva: o pedido e as duas primeiras consultas dos códigos */
export const CHAMADAS_POR_EMISSAO = 3;

/** A próxima passada da rotina em `t` ou depois */
export function passadaDaRotina(t: Date): Date {
  const passo = PASSO_ROTINA_MIN * MIN;
  const d = new Date(Math.ceil(t.getTime() / passo) * passo);
  const p = partesBR(d);
  return p.hora < HORA_INICIO_ROTINA ? instanteBR(p.ano, p.mes, p.dia, HORA_INICIO_ROTINA) : d;
}

const manhaSeguinte = (t: Date) => { const p = partesBR(t); return instanteBR(p.ano, p.mes, p.dia + 1, JANELA_DE_PEDIDOS.de); };

/** Fora da janela de pedidos, fica para as 8h */
export function naJanelaDePedidos(t: Date): Date {
  const p = partesBR(t);
  if (p.hora < JANELA_DE_PEDIDOS.de) return instanteBR(p.ano, p.mes, p.dia, JANELA_DE_PEDIDOS.de);
  return p.hora >= JANELA_DE_PEDIDOS.ate ? manhaSeguinte(t) : t;
}

/** Quando procurar de novo no banco: ~15 min, 1 h e 3 h depois do pedido; depois, todo dia às 8h */
export function proximaProcura(pedidoEm: Date, agora: Date): Date {
  for (const ms of [PRIMEIRA_PROCURA_MS, ...PROCURAS_MS]) {
    const t = new Date(pedidoEm.getTime() + ms);
    if (t > agora) return passadaDaRotina(t);
  }
  return manhaSeguinte(agora);
}

/** A nova tentativa depois da falha número `falhas` (1 = a primeira); null = acabaram as do dia */
export function proximaTentativa(primeiraFalha: Date, falhas: number, agora: Date): Date | null {
  const ms = NOVAS_TENTATIVAS_MS[falhas - 1];
  if (ms === undefined) return null;
  const t = new Date(Math.max(primeiraFalha.getTime() + ms, agora.getTime() + MIN));
  return passadaDaRotina(naJanelaDePedidos(passadaDaRotina(t)));
}

export type Quem = "ROTINA" | "CLIQUE";
/** REPETIR = os mesmos dados, dentro do prazo do banco; PEDIR = um pedido novo; ESPERAR = só procurar mais tarde */
export type Passo = "REPETIR" | "PEDIR" | "ESPERAR";
/** A busca veio vazia: o que fazer agora */
export function depoisDaBuscaVazia(pedidoEm: Date, agora: Date, quem: Quem, dadosIguais: boolean): Passo {
  const idade = agora.getTime() - pedidoEm.getTime();
  if (idade <= PRAZO_REPETIR_MS) return idade >= PRIMEIRA_PROCURA_MS && dadosIguais ? "REPETIR" : "ESPERAR";
  if (idade < PRAZO_AVISO_MS) return "ESPERAR";
  if (quem === "CLIQUE") return "PEDIR";
  return chaveDiaBR(pedidoEm) < chaveDiaBR(agora) && partesBR(agora).hora >= JANELA_DE_PEDIDOS.de ? "PEDIR" : "ESPERAR";
}

/**
 * O que a falha quer dizer:
 *  - SEM_CERTEZA: o banco pode ter criado (sem resposta, erro 5xx, resposta sem o código);
 *  - PASSAGEIRA: com certeza não criou e costuma passar (limite de chamadas, banco fora do ar antes do pedido);
 *  - RECUSA: o banco leu e recusou o dado;
 *  - CONEXAO: credencial, permissão ou certificado.
 */
export type TipoFalha = "SEM_CERTEZA" | "PASSAGEIRA" | "RECUSA" | "CONEXAO";
export class FalhaDoBanco extends Error {
  constructor(message: string, public tipo: TipoFalha, public status: number | null = null) { super(message); }
}
/** A resposta do pedido de emissão que não trouxe o boleto */
export function tipoDaResposta(status: number): TipoFalha {
  if (status === 429) return "PASSAGEIRA";
  if (status === 401 || status === 403) return "CONEXAO";
  if (status === 400 || status === 404 || status === 422) return "RECUSA";
  return "SEM_CERTEZA"; // 5xx, 408, 409 e o que mais vier: na dúvida, procura
}

/** Uma cobrança da busca do banco, já lida */
export interface CobrancaAchada {
  codigo: string;
  seuNumero: string | null;
  valor: number | null;
  documento: string | null;
  situacao: string;
}
/** O que o Frivo mandou (os quatro campos que o banco usa para não repetir) */
export interface EnviadoAoBanco { seuNumero: string; valorNominal: number; dataVencimento: string; pagador: { cpfCnpj: string } }

const so = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const centavos = (n: number) => Math.round(n * 100);
/** O boleto que não vale mais no banco (cancelado, expirado ou que o banco não conseguiu criar) */
const SEM_VALOR = new Set(["CANCELADO", "EXPIRADO", "FALHA_EMISSAO"]);

/** Lê a página da busca. null = a resposta não dá para confiar (nunca conta como "nada encontrado") */
export function lerBusca(json: unknown): { cobrancas: CobrancaAchada[]; paginas: number } | null {
  const j = json as Record<string, any> | null;
  if (!j || typeof j !== "object" || !Array.isArray(j.cobrancas)) return null;
  const lista: CobrancaAchada[] = [];
  for (const item of j.cobrancas) {
    const c = item?.cobranca ?? item;
    const codigo = c?.codigoSolicitacao ?? item?.codigoSolicitacao;
    if (!codigo) return null;
    const valor = Number(c.valorNominal);
    lista.push({
      codigo: String(codigo),
      seuNumero: c.seuNumero == null ? null : String(c.seuNumero).trim(),
      valor: c.valorNominal == null || !Number.isFinite(valor) ? null : valor,
      documento: so(c.pagador?.cpfCnpj) || null,
      situacao: String(c.situacao ?? "").trim().toUpperCase(),
    });
  }
  if (Number(j.totalElementos ?? lista.length) > 0 && !lista.length) return null;
  return { cobrancas: lista, paginas: Math.max(1, Number(j.totalPaginas ?? 1) || 1) };
}

/**
 * As cobranças que são deste pedido e ainda valem no banco: mesmo número, valor e documento. Campo que o banco não
 * mandou conta como igual (na dúvida, é dele). `ignorar`: os códigos que já são de outra conta ou de um boleto antigo.
 */
export function doPedido(achadas: readonly CobrancaAchada[], e: EnviadoAoBanco, ignorar: ReadonlySet<string> = new Set()): CobrancaAchada[] {
  const vistos = new Set<string>();
  return achadas.filter((c) => {
    if (vistos.has(c.codigo) || ignorar.has(c.codigo) || SEM_VALOR.has(c.situacao)) return false;
    vistos.add(c.codigo);
    return (c.seuNumero === null || c.seuNumero === e.seuNumero)
      && (c.valor === null || centavos(c.valor) === centavos(e.valorNominal))
      && (c.documento === null || c.documento === so(e.pagador.cpfCnpj));
  });
}

/** Os quatro campos do banco continuam iguais (a conta não mudou desde o pedido) */
export const mesmoPedido = (a: EnviadoAoBanco, b: EnviadoAoBanco) =>
  a.seuNumero === b.seuNumero && centavos(a.valorNominal) === centavos(b.valorNominal) && a.dataVencimento === b.dataVencimento
  && so(a.pagador.cpfCnpj) === so(b.pagador.cpfCnpj);

// ---------------------------------------------------------------------------------------------------------------------
// O que a pessoa lê (na linha, no detalhe, no sino e na janela)

export const ROTULO_PEDIDO: Record<SituacaoPedido, string> = {
  ENVIANDO: "Enviando ao banco",
  A_CONFIRMAR: "A confirmar no banco",
  DOIS: "Dois boletos no banco",
  DIVERGE: "Boleto a conferir",
  FILA: "Na fila do banco",
  NOVA_TENTATIVA: "Nova tentativa",
  FALHOU: "Boleto não saiu",
  RECUSADO: "Boleto recusado",
};
export const TEXTO_PEDIDO = {
  enviando: "O boleto está sendo enviado ao banco.",
  procurando: "O banco não confirmou o boleto. A busca no banco continua.",
  naoAchou: "O banco não confirmou o boleto até agora. Emitir de novo procura no banco antes de pedir. Sem isso, a busca segue pela manhã.",
  fila: "O boleto está na fila do banco e sai sozinho.",
  adotado: "Boleto encontrado no banco.",
  recusado: "O banco recusou os dados. Corrija e emita de novo.",
  falhou: "O boleto não saiu. Emita de novo.",
} as const;
export const textoDois = (codigos: readonly string[]) =>
  `O banco tem ${codigos.length} boletos desta conta: ${codigos.join(" e ")}. Cancele o que sobra no Internet Banking do Inter.`;
export const textoContaFechada = (codigo: string) =>
  `A conta saiu da cobrança e o boleto ${codigo} vale no banco. Cancele o boleto.`;
export const textoValorDiferente = (noBanco: number, naConta: number) =>
  `O boleto no banco é de ${formatarMoeda(noBanco)} e a conta está em ${formatarMoeda(naConta)}. Confira o valor.`;
export const textoRespostaDoBanco = (erro: string) => `Resposta do banco: ${erro.replace(/[.\s]+$/, "")}.`;

/** "às 09:15" hoje; "em 24/12 às 08:00" outro dia */
export function quando(d: Date, agora: Date): string {
  return chaveDiaBR(d) === chaveDiaBR(agora) ? `às ${horaBR(d)}` : `em ${formatarData(chaveDiaBR(d))} às ${horaBR(d)}`;
}

export interface ContaComPedido {
  status?: string | null;
  boletoPedidoSituacao?: string | null;
  boletoPedidoEm?: Date | string | null;
  boletoPedidoAte?: Date | string | null;
  boletoPedidoProxima?: Date | string | null;
  boletoPedidoAviso?: string | null;
  boletoStatus?: string | null;
}
export interface PedidoNaTela {
  situacao: SituacaoPedido;
  /** Na linha: "A confirmar no banco", "Nova tentativa às 09:15" */
  rotulo: string;
  /** No detalhe e na janela */
  texto: string;
  /** Pede que a pessoa olhe (o sino conta) */
  atencao: boolean;
  /** O botão: PROCURAR (antes das 3 h), EMITIR (de novo) ou nenhum */
  botao: "PROCURAR" | "EMITIR" | null;
}

/**
 * Sem boleto no banco (com certeza), o pedido só interessa à conta em aberto e sem boleto: recebida em dinheiro,
 * cancelada ou emitida pelo caminho de sempre, o selo e o aviso somem. Os em dúvida continuam: o boleto pode existir.
 */
const SEM_BOLETO_NO_BANCO: readonly SituacaoPedido[] = ["FILA", "NOVA_TENTATIVA", "FALHOU", "RECUSADO"];
const EM_ABERTO = ["A_RECEBER", "ATRASADO"] as const;

/** O pedido como a tela mostra; null = nenhum (toda conta de quem está com a chave desligada) */
export function pedidoNaTela(c: ContaComPedido, agora = new Date()): PedidoNaTela | null {
  let s = c.boletoPedidoSituacao as SituacaoPedido | null | undefined;
  if (!s || !SITUACOES_PEDIDO.includes(s)) return null;
  // O aviso do boleto já gravado só vale enquanto ele está em aberto no banco
  if (s === "DIVERGE" && c.boletoStatus !== "EMITIDO") return null;
  const aberta = !c.status || (EM_ABERTO as readonly string[]).includes(c.status);
  if (SEM_BOLETO_NO_BANCO.includes(s) && (!aberta || c.boletoStatus === "EMITIDO" || c.boletoStatus === "PAGO")) return null;
  // Quem segurava o pedido caiu no meio: ninguém sabe se o banco criou
  if (s === "ENVIANDO" && c.boletoPedidoAte && new Date(c.boletoPedidoAte) <= agora) s = "A_CONFIRMAR";
  const proxima = c.boletoPedidoProxima ? new Date(c.boletoPedidoProxima) : null;
  const futura = proxima && proxima > agora ? proxima : null;
  const passou = !!c.boletoPedidoEm && agora.getTime() - new Date(c.boletoPedidoEm).getTime() >= PRAZO_AVISO_MS;
  const aviso = c.boletoPedidoAviso?.trim() || null;
  const junta = (...t: (string | null | false)[]) => t.filter(Boolean).join(" ");
  const base = { situacao: s, rotulo: ROTULO_PEDIDO[s] };
  switch (s) {
    case "ENVIANDO": return { ...base, texto: TEXTO_PEDIDO.enviando, atencao: false, botao: null };
    case "A_CONFIRMAR": return passou
      ? { ...base, texto: junta(TEXTO_PEDIDO.naoAchou, aviso), atencao: true, botao: aberta ? "EMITIR" : "PROCURAR" }
      : { ...base, texto: junta(TEXTO_PEDIDO.procurando, futura && `Próxima busca ${quando(futura, agora)}.`, aviso), atencao: false, botao: "PROCURAR" };
    case "DOIS": return { ...base, texto: aviso ?? ROTULO_PEDIDO.DOIS, atencao: true, botao: "PROCURAR" };
    case "DIVERGE": return { ...base, texto: aviso ?? ROTULO_PEDIDO.DIVERGE, atencao: true, botao: null };
    case "FILA": return { ...base, texto: TEXTO_PEDIDO.fila, atencao: false, botao: null };
    case "NOVA_TENTATIVA": return { ...base, rotulo: futura ? `${ROTULO_PEDIDO.NOVA_TENTATIVA} ${quando(futura, agora)}` : ROTULO_PEDIDO.NOVA_TENTATIVA, texto: aviso ?? TEXTO_PEDIDO.falhou, atencao: false, botao: "EMITIR" };
    case "FALHOU": return { ...base, texto: junta(TEXTO_PEDIDO.falhou, aviso), atencao: true, botao: "EMITIR" };
    case "RECUSADO": return { ...base, texto: junta(TEXTO_PEDIDO.recusado, aviso), atencao: true, botao: "EMITIR" };
  }
}

/** As mesmas contas de `atencao`, como condição do Prisma (o sino e o filtro "Boleto › Com problema") */
export function condPedidoComAtencao(agora = new Date()) {
  return {
    OR: [
      { boletoPedidoSituacao: "DOIS" },
      { boletoPedidoSituacao: { in: ["FALHOU", "RECUSADO"] }, status: { in: [...EM_ABERTO] }, OR: [{ boletoStatus: null }, { boletoStatus: { notIn: ["EMITIDO" as const, "PAGO" as const] } }] },
      { boletoPedidoSituacao: "DIVERGE", boletoStatus: "EMITIDO" as const },
      { boletoPedidoSituacao: { in: ["ENVIANDO", "A_CONFIRMAR"] }, boletoPedidoEm: { lte: new Date(agora.getTime() - PRAZO_AVISO_MS) } },
    ],
  };
}
