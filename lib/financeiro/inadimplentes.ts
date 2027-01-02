import { compararTexto } from "@/lib/ordem-texto";
import { diasAteVencimento } from "@/lib/financeiro-status";
import type { FormatoTabela, LinhaTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";

import { saudacao } from "@/lib/mensagens/saudacao";
/**
 * Análise de inadimplentes (decisão 2 da docs/financeiro/paridade-passagem.md; também a primeira do Relatórios ▾ do
 * Contas a receber, como no Conta Azul): as contas a receber VENCIDAS em aberto, por cliente, com os dias de atraso.
 *
 * "Vencida" é a mesma régua do card "Vencidos" do Contas a receber (`condStatusVisualReceber("VENCIDO")`): conta
 * liberada (A_RECEBER/ATRASADO) ou de fatura ainda sem a NFS-e, com o vencimento antes de hoje (dia civil de Brasília). O valor é o SALDO (o que falta
 * receber: a recebida em parte entra só com o que falta). Previsão de contrato, perda, renegociada e cancelada ficam
 * fora, como no card. Sem SQL: só lê.
 */

/** As faixas de atraso, da mais nova para a mais antiga */
export const FAIXAS_ATRASO = [
  { id: "ate30", rotulo: "1 a 30 dias", de: 1, ate: 30 },
  { id: "ate60", rotulo: "31 a 60 dias", de: 31, ate: 60 },
  { id: "ate90", rotulo: "61 a 90 dias", de: 61, ate: 90 },
  { id: "mais90", rotulo: "Mais de 90 dias", de: 91, ate: Infinity },
] as const;
export type FaixaAtraso = (typeof FAIXAS_ATRASO)[number]["id"];

export function faixaDoAtraso(dias: number): FaixaAtraso {
  return (FAIXAS_ATRASO.find((f) => dias >= f.de && dias <= f.ate) ?? FAIXAS_ATRASO[FAIXAS_ATRASO.length - 1]).id;
}

export function ehFaixaAtraso(v: unknown): v is FaixaAtraso {
  return FAIXAS_ATRASO.some((f) => f.id === v);
}

/** A conta como o servidor lê (só da empresa) */
export interface ContaInadimplencia {
  /** O link do boleto em aberto, para a mensagem ao cliente */
  linkBoleto?: string | null;
  id: string;
  numero: string;
  descricao: string;
  status: string;
  valor: number;
  valorRecebido: number;
  dataVencimento: Date | string | null;
  clienteId: string;
  clienteNome: string;
  /** C4: os contatos de cobrança do cliente (para o Enviar lembrete) */
  clienteWhatsapp?: string | null;
  clienteEmail?: string | null;
  /** C4: a última cobrança registrada (lembrete, WhatsApp, e-mail) e a data em que o cliente disse que paga */
  ultimaCobrancaEm?: Date | string | null;
  /** O último e-mail desta conta voltou (lib/email-devolvido) */
  emailDevolvido?: boolean;
  previsaoRecebimento?: Date | string | null;
  /** C4: o boleto (o emitido em aberto não deixa marcar perda) */
  boletoStatus?: string | null;
  /** Vem de uma fatura (contaDeFatura): vencida, entra mesmo sem a nota */
  faturada?: boolean;
  /** Da obra (contaDeObra): vencida, entra como qualquer cobrança */
  daObra?: boolean;
  /** Com pílula de categoria ou centro: a parte marcada de um valor da conta com rateio */
  parte?: (v: number, antes?: number) => number;
  semJuros?: string | null;
}

/** C4: por que a parcela vencida está "Em andamento" (a cobrança já começou) */
export interface Andamento { tipo: "COBRADA" | "PROMESSA"; /** AAAA-MM-DD */ em: string; texto: string }

export interface ParcelaVencida {
  /** O link do boleto em aberto, para a mensagem ao cliente */
  linkBoleto?: string | null;
  id: string;
  numero: string;
  descricao: string;
  /** dia civil (AAAA-MM-DD) */
  vencimento: string;
  dias: number;
  faixa: FaixaAtraso;
  saldo: number;
  /** O saldo inteiro da conta, quando `saldo` é só a parte da pílula (a cobrança ao cliente é sempre pelo inteiro) */
  saldoConta?: number;
  /** O último e-mail desta conta voltou: o cliente não recebeu a cobrança */
  emailDevolvido?: boolean;
  /** Caçada da cobrança K-9: o valor e o já recebido da conta (o "Marcar como perda" mostra o que continua recebido) */
  valor?: number;
  valorRecebido?: number;
  /** C4: nulo = atrasada sem cobrança depois do vencimento; senão, o que já foi feito */
  andamento?: Andamento | null;
  boletoStatus?: string | null;
  /** "sem juros até hoje": o boleto venceu em fim de semana ou feriado e ainda pode ser pago sem multa (./dia-util-cobranca) */
  semJuros?: string | null;
  /** A fatura venceu e a NFS-e dela ainda não saiu */
  semNota?: boolean;
}

export interface ClienteInadimplente {
  clienteId: string;
  nome: string;
  whatsapp?: string | null;
  email?: string | null;
  parcelas: ParcelaVencida[];
  total: number;
  maiorAtraso: number;
  /** % do total vencido (1 casa) */
  percentual: number;
}

export interface ResumoFaixa { id: FaixaAtraso; rotulo: string; valor: number; parcelas: number }

export interface AnaliseInadimplentes {
  total: number;
  parcelas: number;
  clientes: ClienteInadimplente[];
  faixas: ResumoFaixa[];
  /** Média dos dias de atraso pesada pelo saldo (arredondada); 0 sem vencidas */
  atrasoMedio: number;
}

const cent = (v: number) => Math.round(v * 100);

/**
 * As vencidas em aberto agrupadas por cliente: o cliente que mais deve primeiro (empate: o de maior atraso, depois o
 * nome); dentro dele, a parcela mais antiga primeiro. O que não está vencido (por segurança, mesmo que o servidor já
 * filtre) ou não tem saldo fica fora.
 */
export function analisarInadimplentes(contas: ContaInadimplencia[], agora: Date = new Date()): AnaliseInadimplentes {
  const porCliente = new Map<string, { nome: string; parcelas: ParcelaVencida[]; centavos: number; whatsapp: string | null; email: string | null }>();
  for (const c of contas) {
    if (c.status !== "A_RECEBER" && c.status !== "ATRASADO" && !(c.status === "PREVISTO" && (c.faturada || c.daObra))) continue;
    const ate = diasAteVencimento(c.dataVencimento, agora);
    if (ate === null || ate >= 0) continue;
    const saldoConta = saldoDaConta({ status: c.status, valor: c.valor, valorRecebido: c.valorRecebido });
    const saldo = c.parte ? c.parte(saldoConta, Number(c.valorRecebido ?? 0)) : saldoConta;
    if (saldo <= 0) continue;
    const dias = -ate;
    const venc = typeof c.dataVencimento === "string" ? c.dataVencimento : c.dataVencimento!.toISOString();
    const g = porCliente.get(c.clienteId) ?? { nome: c.clienteNome, parcelas: [], centavos: 0, whatsapp: c.clienteWhatsapp ?? null, email: c.clienteEmail ?? null };
    const vencimento = venc.slice(0, 10);
    g.parcelas.push({
      ...(c.linkBoleto && { linkBoleto: c.linkBoleto }),
      id: c.id, numero: c.numero, descricao: c.descricao, vencimento, dias, faixa: faixaDoAtraso(dias), saldo, ...(saldo !== saldoConta && { saldoConta }), valor: c.valor, valorRecebido: c.valorRecebido,
      ...(c.emailDevolvido && { emailDevolvido: true }),
      andamento: andamentoDaParcela({ vencimento, ultimaCobrancaEm: c.ultimaCobrancaEm, previsaoRecebimento: c.previsaoRecebimento }, agora),
      boletoStatus: c.boletoStatus ?? null, ...(c.status === "PREVISTO" && c.faturada && { semNota: true }), ...(c.semJuros && { semJuros: c.semJuros }),
    });
    g.centavos += cent(saldo);
    porCliente.set(c.clienteId, g);
  }
  const totalCent = [...porCliente.values()].reduce((s, g) => s + g.centavos, 0);
  const clientes: ClienteInadimplente[] = [...porCliente.entries()].map(([clienteId, g]) => {
    const parcelas = g.parcelas.sort((a, b) => b.dias - a.dias || compararTexto(a.numero, b.numero));
    return {
      clienteId, nome: g.nome, whatsapp: g.whatsapp, email: g.email, parcelas, total: g.centavos / 100, maiorAtraso: parcelas[0].dias,
      percentual: totalCent ? Math.round((g.centavos / totalCent) * 1000) / 10 : 0,
    };
  }).sort((a, b) => b.total - a.total || b.maiorAtraso - a.maiorAtraso || compararTexto(a.nome, b.nome));

  const todas = clientes.flatMap((c) => c.parcelas);
  const faixas: ResumoFaixa[] = FAIXAS_ATRASO.map((f) => {
    const nela = todas.filter((p) => p.faixa === f.id);
    return { id: f.id, rotulo: f.rotulo, parcelas: nela.length, valor: nela.reduce((s, p) => s + cent(p.saldo), 0) / 100 };
  });
  const pesado = todas.reduce((s, p) => s + cent(p.saldo) * p.dias, 0);
  return {
    total: totalCent / 100, parcelas: todas.length, clientes, faixas,
    atrasoMedio: totalCent ? Math.round(pesado / totalCent) : 0,
  };
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * O filtro da tela: a busca (nome do cliente, número ou descrição da conta) e a faixa de atraso (o card clicado).
 * Cliente que fica sem parcela some; o total e o percentual de cada um passam a ser os do filtro.
 */
export function filtrarInadimplentes(a: AnaliseInadimplentes, f: { busca?: string; faixa?: FaixaAtraso | null; aba?: AbaInadimplentes | null }): ClienteInadimplente[] {
  const termo = semAcento((f.busca ?? "").trim());
  const filtrados = a.clientes.flatMap((c) => {
    const nomeBate = !termo || semAcento(c.nome).includes(termo);
    const parcelas = c.parcelas.filter((p) =>
      (!f.faixa || p.faixa === f.faixa)
      && (!f.aba || (f.aba === "andamento") === !!p.andamento)
      && (nomeBate || semAcento(p.numero).includes(termo) || semAcento(p.descricao).includes(termo)));
    if (!parcelas.length) return [];
    const centavos = parcelas.reduce((s, p) => s + cent(p.saldo), 0);
    return [{ ...c, parcelas, total: centavos / 100, maiorAtraso: Math.max(...parcelas.map((p) => p.dias)) }];
  });
  const totalCent = filtrados.reduce((s, c) => s + cent(c.total), 0);
  return filtrados
    .map((c) => ({ ...c, percentual: totalCent ? Math.round((cent(c.total) / totalCent) * 1000) / 10 : 0 }))
    .sort((a, b) => b.total - a.total || b.maiorAtraso - a.maiorAtraso || compararTexto(a.nome, b.nome));
}

/** Sem escolha em "Filtrar período por", o vencimento */
export const BASE_INADIMPLENTES = "vencimento" as const;

/** A tela da análise */
export const URL_INADIMPLENTES = "/financeiro/relatorios/inadimplentes";

/** As vencidas do cliente na lista do Contas a receber (o mesmo card "Vencidos", em todo o período) */
export const hrefVencidasDoCliente = (clienteId: string) =>
  `/financeiro/contas-receber?clienteId=${encodeURIComponent(clienteId)}&card=VENCIDO&periodo=todos`;

/** O Exportar da aba aberta (PDF, planilha e CSV): uma linha por conta vencida, com a faixa e a busca da tela */
export function tabelaInadimplentes(clientes: ClienteInadimplente[], filtros: string[], hoje: string): RelatorioTabela {
  const linhas: LinhaTabela[] = [];
  const porFaixa = new Map<FaixaAtraso, { qtd: number; centavos: number }>();
  let qtd = 0, centavos = 0;
  for (const c of clientes) {
    for (const p of c.parcelas) {
      linhas.push({ celulas: [c.nome, p.numero, p.descricao, diaBR(p.vencimento), p.dias, FAIXAS_ATRASO.find((f) => f.id === p.faixa)!.rotulo, p.saldo] });
      const cent = Math.round(p.saldo * 100), f = porFaixa.get(p.faixa) ?? { qtd: 0, centavos: 0 };
      qtd++; centavos += cent;
      porFaixa.set(p.faixa, { qtd: f.qtd + 1, centavos: f.centavos + cent });
    }
  }
  // Os totais da tela também no arquivo, somados em centavos: o total geral e o de cada faixa de atraso (os cartões)
  const parcelas = (n: number) => `${n} ${n === 1 ? "parcela" : "parcelas"}`;
  if (qtd) {
    linhas.push({ celulas: ["Total", "", parcelas(qtd), "", null, "", centavos / 100], estilo: "total" });
    for (const f of FAIXAS_ATRASO) {
      const t = porFaixa.get(f.id);
      if (t) linhas.push({ celulas: [`Total ${f.rotulo}`, "", parcelas(t.qtd), "", null, f.rotulo, t.centavos / 100], estilo: "secao" });
    }
  }
  return {
    titulo: "Inadimplentes", filtros, arquivo: `inadimplentes-${hoje}`,
    secoes: [{
      titulo: "Contas vencidas", linhas, vazio: "Nenhuma conta a receber vencida em aberto.",
      colunas: [{ titulo: "Cliente", largura: 36 }, { titulo: "Número", largura: 14 }, { titulo: "Descrição", largura: 40 }, { titulo: "Vencimento", largura: 12 },
        { titulo: "Dias de atraso", tipo: "numero" }, { titulo: "Faixa", largura: 18 }, { titulo: "Saldo em aberto", tipo: "valor" }],
    }],
  };
}

/* ───────── C4: Inadimplentes como tela de trabalho ───────── */

/**
 * As abas (como no Conta Azul): "Atrasadas" são as vencidas em aberto em que ninguém mexeu depois do vencimento;
 * "Em andamento", as vencidas em que a cobrança já começou (uma cobrança registrada depois do vencimento, ou o cliente
 * prometeu pagar numa data que ainda não passou); "Resolvidas", as que venceram e foram resolvidas nos últimos
 * JANELA_RESOLVIDAS_DIAS dias (recebidas com atraso, renegociadas ou marcadas como perda). Sem SQL: tudo é lido do
 * que já existe (o histórico da conta e a previsão de recebimento).
 */
export const ABAS_INADIMPLENTES = [
  { id: "atrasadas", rotulo: "Atrasadas" },
  { id: "andamento", rotulo: "Em andamento" },
  { id: "resolvidas", rotulo: "Resolvidas" },
] as const;
export type AbaInadimplentes = (typeof ABAS_INADIMPLENTES)[number]["id"];
export const ehAbaInadimplentes = (v: unknown): v is AbaInadimplentes => ABAS_INADIMPLENTES.some((a) => a.id === v);

/** Quantos dias para trás a aba Resolvidas olha */
export const JANELA_RESOLVIDAS_DIAS = 90;

const diaBR = (iso: string) => iso.split("-").reverse().join("/");
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/**
 * Em andamento? A cobrança registrada no dia do vencimento ou depois conta (a de antes é lembrete, não cobrança do
 * atraso); a promessa conta enquanto a data dela não passou (promessa vencida volta para Atrasadas). Valem as duas:
 * a mais recente explica.
 */
export function andamentoDaParcela(p: { vencimento: string; ultimaCobrancaEm?: Date | string | null; previsaoRecebimento?: Date | string | null }, agora: Date = new Date()): Andamento | null {
  const hoje = chaveDiaBR(agora);
  const cobrada = p.ultimaCobrancaEm ? chaveDiaBR(p.ultimaCobrancaEm) : null;
  const promessa = p.previsaoRecebimento ? chaveDiaCivil(p.previsaoRecebimento) : null;
  const opcoes: Andamento[] = [];
  if (cobrada && cobrada >= p.vencimento) opcoes.push({ tipo: "COBRADA", em: cobrada, texto: `Cobrada em ${diaBR(cobrada)}` });
  if (promessa && promessa >= hoje) opcoes.push({ tipo: "PROMESSA", em: promessa, texto: `Prometeu pagar em ${diaBR(promessa)}` });
  // A promessa (futura) explica melhor o que esperar que a última cobrança
  return opcoes.find((o) => o.tipo === "PROMESSA") ?? opcoes[0] ?? null;
}

/** Quantas parcelas e clientes há em cada aba de vencidas (o número na aba) */
export function contarAbas(a: AnaliseInadimplentes): { atrasadas: number; andamento: number } {
  const todas = a.clientes.flatMap((c) => c.parcelas);
  const andamento = todas.filter((p) => p.andamento).length;
  return { atrasadas: todas.length - andamento, andamento };
}

export type ComoResolveu = "RECEBIDA" | "RENEGOCIADA" | "PERDA";
export const ROTULO_RESOLVEU: Record<ComoResolveu, string> = { RECEBIDA: "Recebida", RENEGOCIADA: "Renegociada", PERDA: "Perda" };

/** A conta como o servidor lê para a aba Resolvidas */
export interface ContaResolvidaBruta {
  id: string; numero: string; descricao: string; status: string; clienteId: string; clienteNome: string;
  valor: number; valorRecebido: number; valorPerda?: number | null;
  dataVencimento: Date | string | null; dataRecebimento?: Date | string | null; perdaEm?: Date | string | null;
  /** A data da renegociação (a conta nova foi criada) */
  renegociadaEm?: Date | string | null;
  parte?: (v: number, antes?: number) => number;
}

export interface ContaResolvida {
  id: string; numero: string; descricao: string; clienteId: string; clienteNome: string;
  /** AAAA-MM-DD */
  vencimento: string; resolvidaEm: string;
  como: ComoResolveu;
  /** Dias de atraso quando foi resolvida */
  dias: number;
  valor: number;
}

/**
 * A aba Resolvidas: só o que estava VENCIDO quando foi resolvido (recebida no dia do vencimento não é inadimplência)
 * e foi resolvido nos últimos `JANELA_RESOLVIDAS_DIAS` dias; a resolvida mais recente primeiro. O valor é o que se
 * resolveu: o recebido, o que virou perda ou o saldo que foi para a renegociação.
 */
export function analisarResolvidas(contas: ContaResolvidaBruta[], agora: Date = new Date()): ContaResolvida[] {
  const hoje = chaveDiaBR(agora);
  const r: ContaResolvida[] = [];
  for (const c of contas) {
    if (!c.dataVencimento) continue;
    const vencimento = chaveDiaCivil(c.dataVencimento);
    let como: ComoResolveu | null = null; let quando: string | null = null; let valor = 0;
    if (c.status === "RECEBIDO" && c.dataRecebimento) { como = "RECEBIDA"; quando = chaveDiaCivil(c.dataRecebimento); valor = c.valorRecebido || c.valor; }
    else if (c.status === "PERDA" && c.perdaEm) { como = "PERDA"; quando = chaveDiaBR(c.perdaEm); valor = Number(c.valorPerda ?? 0) || Math.max(0, c.valor - c.valorRecebido); }
    else if (c.status === "RENEGOCIADO" && c.renegociadaEm) { como = "RENEGOCIADA"; quando = chaveDiaBR(c.renegociadaEm); valor = Math.max(0, c.valor - c.valorRecebido); }
    if (!como || !quando) continue;
    const dias = diasEntre(vencimento, quando);
    if (dias < 1) continue;
    if (c.parte) valor = c.parte(valor);
    if (valor <= 0 && c.parte) continue;
    const ha = diasEntre(quando, hoje);
    if (ha < 0 || ha > JANELA_RESOLVIDAS_DIAS) continue;
    r.push({ id: c.id, numero: c.numero, descricao: c.descricao, clienteId: c.clienteId, clienteNome: c.clienteNome, vencimento, resolvidaEm: quando, como, dias, valor: Math.round(valor * 100) / 100 });
  }
  return r.sort((a, b) => b.resolvidaEm.localeCompare(a.resolvidaEm) || compararTexto(a.clienteNome, b.clienteNome) || compararTexto(a.numero, b.numero));
}

/** O Exportar da aba Resolvidas */
export function tabelaResolvidas(lista: ContaResolvida[], filtros: string[], hoje: string): RelatorioTabela {
  const total = lista.reduce((t, c) => t + Math.round(c.valor * 100), 0) / 100;
  return {
    titulo: "Inadimplentes: resolvidas", filtros, arquivo: `inadimplentes-resolvidas-${hoje}`,
    secoes: [{
      titulo: "Contas resolvidas", vazio: "Nenhuma conta resolvida.",
      colunas: [{ titulo: "Cliente", largura: 36 }, { titulo: "Número", largura: 14 }, { titulo: "Descrição", largura: 40 }, { titulo: "Vencimento", largura: 12 },
        { titulo: "Resolvida em", largura: 14 }, { titulo: "Como", largura: 16 }, { titulo: "Dias de atraso", tipo: "numero" }, { titulo: "Valor", tipo: "valor" }],
      linhas: [
        ...lista.map((c): LinhaTabela => ({ celulas: [c.clienteNome, c.numero, c.descricao, diaBR(c.vencimento), diaBR(c.resolvidaEm), ROTULO_RESOLVEU[c.como], c.dias, c.valor] })),
        ...(lista.length ? [{ celulas: ["Total", "", `${lista.length} ${lista.length === 1 ? "conta" : "contas"}`, "", "", "", null, total], estilo: "total" as const }] : []),
      ],
    }],
  };
}

/** Os filtros da análise em texto, no cabeçalho do Exportar */
export function filtrosInadimplentesEmTexto(o: { aba: AbaInadimplentes; faixa: FaixaAtraso | null; busca: string; hoje: string; periodo?: string | null; pilulas?: readonly string[] }): string[] {
  return [
    `Posição em ${diaBR(o.hoje)}`, ...(o.periodo ? [o.periodo] : []), ...(o.pilulas ?? []), `Situação: ${ABAS_INADIMPLENTES.find((a) => a.id === o.aba)!.rotulo}`,
    ...(o.faixa && o.aba !== "resolvidas" ? [`Faixa: ${FAIXAS_ATRASO.find((f) => f.id === o.faixa)!.rotulo}`] : []),
    ...(o.busca.trim() ? [`Busca: ${o.busca.trim()}`] : []),
  ];
}

/** O endereço do Exportar, com a aba, a faixa, a busca e os filtros da tela (o período, a data e as pílulas) */
export function hrefExportarInadimplentes(o: { aba: AbaInadimplentes; faixa: FaixaAtraso | null; busca: string; filtros?: Record<string, string | null> }, formato: FormatoTabela): string {
  const q = new URLSearchParams({ aba: o.aba, formato });
  if (o.faixa && o.aba !== "resolvidas") q.set("faixa", o.faixa);
  if (o.busca.trim()) q.set("busca", o.busca.trim());
  for (const [k, v] of Object.entries(o.filtros ?? {})) if (v) q.set(k, v);
  return `/api/financeiro/relatorios/inadimplentes?${q}`;
}

/** A busca da aba Resolvidas (cliente, número ou descrição) */
export function filtrarResolvidas(lista: ContaResolvida[], busca: string): ContaResolvida[] {
  const termo = semAcento(busca.trim());
  if (!termo) return lista;
  return lista.filter((c) => [c.clienteNome, c.numero, c.descricao].some((t) => semAcento(t).includes(termo)));
}

/**
 * O lembrete do cliente (Enviar lembrete): uma mensagem só com as vencidas escolhidas, formal como a cobrança da
 * conta (lib/financeiro/mensagem-cobranca.ts): o que está em aberto, o total, como pagar (o link do boleto de cada
 * conta; sem boleto, a chave PIX da empresa) e quem cobra.
 */
export function mensagemLembreteCliente(d: {
  parcelas: Pick<ParcelaVencida, "numero" | "descricao" | "vencimento" | "saldo" | "linkBoleto">[];
  formatar: (v: number) => string; pix?: string | null; empresa?: string | null;
}): string {
  const total = d.parcelas.reduce((s, p) => s + cent(p.saldo), 0) / 100;
  const um = d.parcelas.length === 1;
  const linhas = [
    saudacao(),
    "",
    um ? "Consta em aberto a cobrança abaixo, já vencida:" : `Constam em aberto as ${d.parcelas.length} cobranças abaixo, já vencidas:`,
    "",
    ...d.parcelas.map((p) => `- ${p.descricao.trim()} (${p.numero}): ${d.formatar(p.saldo)}, venceu em ${diaBR(p.vencimento)}${p.linkBoleto ? `\n  Boleto: ${p.linkBoleto}` : ""}`),
  ];
  if (!um) linhas.push("", `Total em aberto: ${d.formatar(total)}`);
  const pix = d.pix?.trim();
  // Com boleto em aberto, um Pix na chave da empresa não daria baixa nele: a chave só quando alguma conta não tem boleto
  if (pix && d.parcelas.some((p) => !p.linkBoleto)) linhas.push("", `Chave PIX${d.parcelas.some((p) => p.linkBoleto) ? " (contas sem boleto)" : ""}: ${pix}`);
  linhas.push("", "Se o pagamento já foi feito, desconsidere esta mensagem.");
  const empresa = d.empresa?.trim();
  if (empresa) linhas.push("", empresa);
  return linhas.join("\n");
}

/** O histórico de cobranças do cliente: o que entra (o resto do histórico da conta fica no detalhe dela) */
export const TIPOS_HISTORICO_COBRANCA = [
  "COBRANCA_ENVIADA", "COBRANCA_DEVOLVIDA", "BOLETO_EMITIDO", "RECEBIDA", "RECEBIMENTO_PARCIAL", "RENEGOCIADA", "PERDA", "PERDA_REVERTIDA", "ESTORNADA",
] as const;

export interface EventoCobranca { id: string; em: string; tipo: string; rotulo: string; contaId: string; numero: string; detalhe: string | null; quem: string }

/** As rotas do C4 */
export const API_INADIMPLENTES = "/api/financeiro/inadimplentes";
export const hrefInformarRecebimento = (contaId: string) => `/financeiro/contas-receber?conta=${encodeURIComponent(contaId)}&painel=receber`;

export const MSG_INADIMPLENTES = {
  /** O alto da lista, como no Conta Azul ("Recupere seus lançamentos atrasados"), no tom do Frivo */
  chamada: "Recuperar lançamentos atrasados",
  semContato: "O cliente não tem WhatsApp nem e-mail de cobrança no cadastro.",
  semWhatsapp: "Sem WhatsApp de cobrança no cadastro do cliente.",
  semEmail: "Sem e-mail de cobrança no cadastro do cliente.",
  nadaEscolhido: "Escolha ao menos uma conta.",
  lembreteRegistrado: (n: number) => (n === 1 ? "Lembrete registrado no histórico da conta." : `Lembrete registrado no histórico das ${n} contas.`),
  lembreteEnviado: (para: string) => `Lembrete enviado para ${para}.`,
  semHistorico: "Nenhuma cobrança registrada para este cliente.",
  vazioAndamento: "Nenhuma cobrança em andamento.",
  vazioResolvidas: `Nada resolvido nos últimos ${JANELA_RESOLVIDAS_DIAS} dias.`,
} as const;
