/**
 * Conciliação bancária (docs/fluxo-extrato/proposta.md, Parte 7): as regras puras, sem banco. O servidor
 * (conciliacao-server), as telas e os testes usam as mesmas funções e as mesmas mensagens.
 *
 * Lançamento encontrado (o jeito 1 do Conta Azul): para cada linha do banco ainda pendente, o Frivo procura sozinho
 * um movimento com o mesmo valor, na mesma conta e ainda sem conciliação: um recebimento, um pagamento, um lado de
 * uma transferência, ou uma conta ainda em aberto (aí Conciliar dá a baixa na data e na conta do banco). A data
 * vale pela preferência da empresa: igual (correspondência exata) ou até 5 dias antes ou depois (aproximada). Na
 * conta em aberto, a data é o vencimento. Com mais de um, vem o de data mais perto; um movimento serve a uma linha só.
 */
import { chaveDiaCivil } from "@/lib/fuso";
import { condicaoVale, type CondicaoAutomacao } from "@/lib/financeiro/conciliacao-regras";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

export const SITUACOES_ITEM = ["PENDENTE", "CONCILIADO", "ARQUIVADO"] as const;
export type SituacaoItem = (typeof SITUACOES_ITEM)[number];

/** Até quantos dias antes ou depois a correspondência aproximada aceita */
export const DIAS_APROXIMADA = 5;

export interface PreferenciasConciliacao {
  /** Mesmo valor e mesma data */
  exata: boolean;
  /** Mesmo valor e até 5 dias antes ou depois */
  aproximada: boolean;
}
/** Sem preferência gravada, as duas valem ligadas: o Frivo só mostra o par, e quem concilia confere */
export const PREFERENCIAS_PADRAO: PreferenciasConciliacao = { exata: true, aproximada: true };

/** Conciliar sozinho ao importar (lib/financeiro/conciliacao-automatica): as chaves nascem desligadas */
export interface PreferenciasComAutomatica extends PreferenciasConciliacao {
  conciliarExata: boolean;
  conciliarAproximada: boolean;
}
export const PREFERENCIAS_AUTOMATICA_PADRAO: PreferenciasComAutomatica = { ...PREFERENCIAS_PADRAO, conciliarExata: false, conciliarAproximada: false };

/** Uma linha do extrato do banco, para a tela */
export interface LinhaBanco {
  id: string;
  /** "AAAA-MM-DD" */
  dia: string;
  /** Com sinal: entrada positiva */
  valor: number;
  descricao: string;
  documento: string | null;
}

export type OrigemCandidato = "RECEBIMENTO" | "PAGAMENTO" | "TRANSFERENCIA" | "RECEBER_ABERTA" | "PAGAR_ABERTA";

/**
 * Um lançamento do Frivo que pode ser o par de uma linha do banco. A chave diz o que ligar:
 * "r:<recebimento>", "p:<pagamento>", "t:<transferência>", "cr:<conta a receber em aberto>", "cp:<conta a pagar em aberto>".
 */
export interface CandidatoFrivo {
  chave: string;
  origem: OrigemCandidato;
  tipo: "ENTRADA" | "SAIDA";
  /** O dia do movimento ou, na conta em aberto, o vencimento ("AAAA-MM-DD") */
  dia: string;
  /** Sempre positivo */
  valor: number;
  descricao: string;
  /** Cliente, fornecedor ou, na transferência, a outra conta */
  nome: string;
  /** A razão social, quando o nome mostrado é o fantasia: o banco costuma escrever ela */
  razaoSocial?: string | null;
  numero: string;
  href: string;
  /** A conta bancária gravada (null = "(Em branco)", só na conta em aberto) */
  contaBancariaId: string | null;
  /** Lançamento de folha para quem não tem a permissão Folha: sem nome, número nem link */
  folha?: boolean;
  /**
   * A conta a receber deste par ainda tem boleto valendo no banco (boletoStatus EMITIDO): o id dela, para conferir ou
   * cancelar o boleto pelas rotas que já existem. Só em "r:" e "cr:"; ausente nos outros.
   */
  boletoEmitidoContaId?: string | null;
  /** O nome da conta bancária gravada (null = "(Em branco)") */
  contaNome?: string | null;
  /** O vencimento da conta e o dia da baixa ("AAAA-MM-DD"): as duas colunas do Buscar lançamento */
  vencimento?: string | null;
  baixadoEm?: string | null;
  categoria?: string | null;
  /** Só em "cr:": a mensalidade de contrato que ainda é previsão (sem fatura). No empate, perde da que já foi faturada */
  previsao?: boolean;
  jurosMulta?: number;
  desconto?: number;
  /** A tarifa já lançada no recebimento (com ela, o Revisar valores não põe outra) */
  tarifa?: number;
  /** O id da conta a receber ou a pagar (o Editar do cartão encontrado abre o painel dela); null = sem painel */
  lancamentoId?: string | null;
  /**
   * Só no cartão: o dia da compra e o ciclo da fatura dela. O extrato traz a compra no dia em que ela foi feita (e a
   * parcela, em qualquer dia do ciclo), não no vencimento da fatura nem no dia em que a fatura foi paga.
   */
  compra?: string;
  ciclo?: { de: string; ate: string };
}

export const ehAberto = (c: Pick<CandidatoFrivo, "origem">) => c.origem === "RECEBER_ABERTA" || c.origem === "PAGAR_ABERTA";
export const tipoDaLinha = (l: Pick<LinhaBanco, "valor">): "ENTRADA" | "SAIDA" => (cent(l.valor) > 0 ? "ENTRADA" : "SAIDA");

/** Distância em dias entre dois dias "AAAA-MM-DD" */
export function distanciaDias(a: string, b: string): number {
  const d = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round(Math.abs(d(a) - d(b)) / 86_400_000);
}

/** Soma dias a um dia "AAAA-MM-DD" */
export function somarDias(dia: string, n: number): string {
  const d = new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)) + n));
  return d.toISOString().slice(0, 10);
}

/**
 * Quantos dias separam a linha do banco do lançamento. No cartão, vale também o dia da compra, e a linha dentro do ciclo
 * da fatura dela nunca passa do limite da aproximada.
 */
export function diasDoPar(linha: Pick<LinhaBanco, "dia">, c: Pick<CandidatoFrivo, "dia" | "compra" | "ciclo">): number {
  const d = Math.min(distanciaDias(linha.dia, c.dia), c.compra ? distanciaDias(linha.dia, c.compra) : Infinity);
  return c.ciclo && linha.dia >= c.ciclo.de && linha.dia <= c.ciclo.ate ? Math.min(d, DIAS_APROXIMADA) : d;
}

/** O candidato serve para a linha? Mesmo sentido, mesmo valor e a data pela preferência */
export function combina(linha: Pick<LinhaBanco, "dia" | "valor">, c: Pick<CandidatoFrivo, "tipo" | "valor" | "dia" | "compra" | "ciclo">, prefs: PreferenciasConciliacao): boolean {
  if (c.tipo !== tipoDaLinha(linha) || cent(c.valor) !== Math.abs(cent(linha.valor))) return false;
  const dist = diasDoPar(linha, c);
  return (prefs.exata && dist === 0) || (prefs.aproximada && dist <= DIAS_APROXIMADA);
}

/** O que o banco escreve em qualquer linha: não diz de quem é o dinheiro */
const PALAVRAS_DO_BANCO = new Set(["PIX", "TED", "DOC", "TEF", "TRANSF", "TRANSFERENCIA", "PAGAMENTO", "PAGTO", "PAG", "PGTO", "BOLETO", "COBRANCA", "TITULO",
  "ENVIADO", "ENVIADA", "RECEBIDO", "RECEBIDA", "RECEBIMENTO", "DEBITO", "CREDITO", "CONTA", "BANCO", "LTDA", "EIRELI", "PARA", "DAS", "DOS", "COM",
  "DEPOSITO", "DEP", "LIQ", "LIQUIDACAO", "CRED", "DEB", "DINHEIRO", "AUTOMATICO", "AUTOMATICA", "INTERNET", "ELETRONICO", "ELETRONICA", "AGENCIA", "CORRENTE",
  "SISPAG", "FORNECEDOR", "FORNECEDORES", "CLIENTE", "BOLETOS", "TITULOS", "VALOR", "REF", "SERVICO", "SERVICOS", "COMERCIO"]);
const palavrasDoTexto = (s: string) => [...new Set(chaveDaDescricao(s).split(" "))].filter((t) => t.length >= 3 && !PALAVRAS_DO_BANCO.has(t));

/** Quantas palavras do banco estão entre as do Frivo (o banco corta nomes longos) */
const quantasBatem = (doBanco: readonly string[], doFrivo: readonly string[]) => doBanco.filter((t) => doFrivo.some((f) => f === t || (t.length >= 4 && f.startsWith(t)))).length;

/** Quantas palavras da descrição do banco aparecem no nome ou na descrição do lançamento */
export function palavrasEmComum(linha: Pick<LinhaBanco, "descricao">, c: Pick<CandidatoFrivo, "descricao" | "nome">): number {
  return quantasBatem(palavrasDoTexto(linha.descricao), palavrasDoTexto(`${c.nome} ${c.descricao}`));
}

/** Um cliente (ENTRADA) ou fornecedor (SAIDA) da empresa: o nome da tela e os que o banco pode escrever */
export interface PessoaDoBanco { tipo: CandidatoFrivo["tipo"]; nome: string; nomes: readonly (string | null | undefined)[] }
/** Com duas palavras do nome na linha, o banco disse de quem é o dinheiro */
const PALAVRAS_QUE_NOMEIAM = 2;

export type NomeNaLinha = "CONFERE" | "SEM_NOME" | "OUTRO" | "DE_OUTRO_CADASTRO";
/**
 * O nome que o banco escreveu na linha é o do lançamento? A ÚNICA regra do nome na conciliação: a sugestão, a automática,
 * a seleção e o débito com juros perguntam aqui.
 *  - DE_OUTRO_CADASTRO: a linha traz, com mais palavras, o nome de outro cliente ou fornecedor da empresa (`pessoas`). O
 *    lançamento nem é sugerido: a mensalidade de um cliente com o mesmo valor da de outro entrava no lugar. O lançamento
 *    sem nome e a transferência não entram nesta conta.
 *  - CONFERE: a maior parte das palavras do banco está no lançamento, ou o nome (ou a razão social) inteiro está na linha.
 *  - SEM_NOME: o banco não disse de quem é ("DEPOSITO", "PIX RECEBIDO").
 *  - OUTRO: o banco escreveu um nome que não é o do lançamento nem de outro cadastro. Sugere, e uma pessoa confere.
 */
export function nomeConfere(linha: Pick<LinhaBanco, "descricao" | "valor">, pessoas: readonly PessoaDoBanco[] = []): (c: Pick<CandidatoFrivo, "descricao" | "nome" | "razaoSocial" | "origem">) => NomeNaLinha {
  const doBanco = palavrasDoTexto(linha.descricao), tipo = tipoDaLinha(linha);
  const bate = (nome: string | null | undefined) => (nome ? quantasBatem(doBanco, palavrasDoTexto(nome)) : 0);
  const pontos = new Map<string, number>();
  let maior = 0;
  for (const p of doBanco.length >= PALAVRAS_QUE_NOMEIAM ? pessoas : []) {
    if (p.tipo !== tipo) continue;
    const n = Math.max(0, ...p.nomes.map(bate));
    if (n > (pontos.get(p.nome) ?? 0)) pontos.set(p.nome, n);
    maior = Math.max(maior, n);
  }
  const inteiro = (nome: string) => { const ps = palavrasDoTexto(nome); return ps.length > 0 && ps.every((f) => doBanco.some((t) => f === t || (t.length >= 4 && f.startsWith(t)))); };
  return (c) => {
    if (!doBanco.length) return "SEM_NOME";
    if (maior >= PALAVRAS_QUE_NOMEIAM && c.nome && c.origem !== "TRANSFERENCIA" && Math.max(pontos.get(c.nome) ?? 0, bate(c.nome), bate(c.razaoSocial)) < maior) return "DE_OUTRO_CADASTRO";
    if (palavrasEmComum(linha, { nome: `${c.nome} ${c.razaoSocial ?? ""}`, descricao: c.descricao }) * 2 > doBanco.length) return "CONFERE";
    return inteiro(c.nome) || inteiro(c.razaoSocial ?? "") ? "CONFERE" : "OUTRO";
  };
}

/**
 * O par sugerido de cada linha: o candidato que combina, com a data mais perto. No empate, o que já se mexeu ganha da
 * conta em aberto; entre iguais, ganha o que tem o nome escrito na linha do banco e, por fim, o já faturado ganha da previsão do
 * contrato (a mensalidade de janeiro faturada e a de fevereiro prevista vencem no mesmo dia, no mesmo valor). Linhas na ordem do dia; um candidato
 * serve a uma linha só. Com as `pessoas` da empresa, a linha que traz o nome de uma não recebe o lançamento de outra.
 */
export function paresSugeridos(linhas: LinhaBanco[], candidatos: CandidatoFrivo[], prefs: PreferenciasConciliacao, pessoas: readonly PessoaDoBanco[] = []): Map<string, CandidatoFrivo> {
  const pares = new Map<string, CandidatoFrivo>();
  if (!prefs.exata && !prefs.aproximada) return pares;
  const usados = new Set<string>();
  const ordem = [...linhas].sort((a, b) => a.dia.localeCompare(b.dia) || a.id.localeCompare(b.id));
  for (const l of ordem) {
    let melhor: CandidatoFrivo | null = null;
    let dMelhor = Infinity, nMelhor = 0;
    const servem = candidatos.filter((c) => !usados.has(c.chave) && combina(l, c, prefs));
    const nome = servem.length ? nomeConfere(l, pessoas) : null;
    for (const c of servem) {
      if (nome?.(c) === "DE_OUTRO_CADASTRO") continue;
      const d = diasDoPar(l, c), n = palavrasEmComum(l, { nome: `${c.nome} ${c.razaoSocial ?? ""}`, descricao: c.descricao });
      const mesmoLado = melhor && ehAberto(melhor) === ehAberto(c);
      const ganha = d < dMelhor || (d === dMelhor && melhor && (mesmoLado ? n > nMelhor || (n === nMelhor && !!melhor.previsao && !c.previsao) : ehAberto(melhor)));
      if (ganha) { melhor = c; dMelhor = d; nMelhor = n; }
    }
    if (melhor) { pares.set(l.id, melhor); usados.add(melhor.chave); }
  }
  return pares;
}

/** Os contadores do Conta Azul (Todos, Recebimentos, Pagamentos) e o Valor pendente de conciliação (soma com sinal) */
export function resumoDasPendentes(linhas: Pick<LinhaBanco, "valor">[]) {
  let recebimentos = 0, pagamentos = 0, soma = 0;
  for (const l of linhas) {
    soma += cent(l.valor);
    if (cent(l.valor) > 0) recebimentos++; else pagamentos++;
  }
  return { todos: linhas.length, recebimentos, pagamentos, valorPendente: reais(soma) };
}

export type FiltroTipoPendente = "TODOS" | "RECEBIMENTOS" | "PAGAMENTOS";

/** A busca da tela: na descrição, no documento ou no valor ("1.250,00", "1250", "-6,50") */
export function linhaNaBusca(l: Pick<LinhaBanco, "descricao" | "documento" | "valor">, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (sem(l.descricao).includes(sem(t)) || (l.documento ?? "").toLowerCase().includes(t)) return true;
  const digitos = t.replace(/[^\d,.-]/g, "");
  if (!/\d/.test(digitos)) return false;
  const numero = Number(digitos.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(numero) && cent(Math.abs(numero)) === Math.abs(cent(l.valor));
}

export function filtrarPendentes<T extends Pick<LinhaBanco, "descricao" | "documento" | "valor">>(linhas: T[], tipo: FiltroTipoPendente, q: string): T[] {
  return linhas.filter((l) => (tipo === "TODOS" || (tipo === "RECEBIMENTOS") === cent(l.valor) > 0) && linhaNaBusca(l, q));
}

export type OrdemPendentes = "DATA_ASC" | "DATA_DESC" | "VALOR_ASC" | "VALOR_DESC";
export const ROTULO_ORDEM: Record<OrdemPendentes, string> = {
  DATA_ASC: "Data (mais antiga primeiro)", DATA_DESC: "Data (mais recente primeiro)", VALOR_ASC: "Valor (menor primeiro)", VALOR_DESC: "Valor (maior primeiro)",
};
export function ordenarPendentes<T extends Pick<LinhaBanco, "dia" | "valor" | "id">>(linhas: T[], ordem: OrdemPendentes): T[] {
  const v = (l: T) => Math.abs(cent(l.valor));
  return [...linhas].sort((a, b) => {
    const r = ordem === "DATA_ASC" ? a.dia.localeCompare(b.dia) : ordem === "DATA_DESC" ? b.dia.localeCompare(a.dia)
      : ordem === "VALOR_ASC" ? v(a) - v(b) : v(b) - v(a);
    return r || a.dia.localeCompare(b.dia) || a.id.localeCompare(b.id);
  });
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "2026-11" → "novembro de 2026" */
export const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;

/**
 * O aviso do Conta Azul quando sobrou linha pendente em mês anterior: o mês mais antigo com pendência antes do mês
 * da tela, e quantas linhas ele tem. null = nada para avisar.
 */
export function avisoMesesAnteriores(pendentesPorMes: { mes: string; quantidade: number }[], mesDaTela: string): { mes: string; quantidade: number; texto: string } | null {
  const antes = pendentesPorMes.filter((p) => p.mes < mesDaTela && p.quantidade > 0).sort((a, b) => a.mes.localeCompare(b.mes));
  if (!antes.length) return null;
  const { mes, quantidade } = antes[0];
  const texto = quantidade === 1
    ? `Existe 1 lançamento do banco não conciliado em ${nomeDoMes(mes)}.`
    : `Existem ${quantidade} lançamentos do banco não conciliados em ${nomeDoMes(mes)}.`;
  return { mes, quantidade, texto };
}

/** "Ao conciliar: recebido em 07/12/2026" (só na conta em aberto: a baixa sai na data do banco) */
export function avisoAoConciliar(linha: Pick<LinhaBanco, "dia" | "valor">, c: Pick<CandidatoFrivo, "origem">): string | null {
  if (!ehAberto(c)) return null;
  const [a, m, d] = linha.dia.split("-");
  return `Ao conciliar: ${cent(linha.valor) > 0 ? "recebido" : "pago"} em ${d}/${m}/${a}`;
}

/**
 * O aviso do boleto ao conciliar: a conta a receber do par tem boleto valendo no banco. Se este crédito é o pagamento do
 * boleto, "Conferir no banco" dá a baixa pelo boleto; se o cliente pagou por outro meio (Pix, transferência), o boleto
 * precisa ser cancelado, ou o cliente ainda consegue pagá-lo de novo. Nada aqui cancela sozinho.
 */
export const MSG_BOLETO_AO_CONCILIAR = {
  aviso: "Esta conta tem boleto emitido no banco.",
  explicacao: "Se este crédito é o pagamento do boleto, confira no banco. Se o cliente pagou por outro meio, cancele o boleto para ele não pagar duas vezes.",
  depois: "A conta ainda tem boleto emitido: se o cliente pagou por outro meio, cancele o boleto na conta.",
  semPermissao: "Sem permissão para alterar o boleto em Contas a receber. Fale com o administrador.",
  /** A confirmação antes de cancelar (respostas do Edione: o Cancelar boleto fica na conciliação, sempre confirmado) */
  confirmarTitulo: "Cancelar o boleto no banco?",
  confirmarMensagem: "O cliente não consegue mais pagar este boleto. A conta a receber continua em aberto até a baixa.",
} as const;

export const temBoletoEmitido = (c: Pick<CandidatoFrivo, "origem" | "boletoEmitidoContaId">) =>
  (c.origem === "RECEBIMENTO" || c.origem === "RECEBER_ABERTA") && !!c.boletoEmitidoContaId;

/** O que a etiqueta do par diz (a situação do lançamento do Frivo) */
export function situacaoDoCandidato(c: Pick<CandidatoFrivo, "origem" | "dia">, hoje: string): { texto: string; tom: "ok" | "atrasado" | "aberto" | "neutro" } {
  if (c.origem === "TRANSFERENCIA") return { texto: "Transferido", tom: "neutro" };
  if (c.origem === "RECEBIMENTO") return { texto: "Recebido", tom: "ok" };
  if (c.origem === "PAGAMENTO") return { texto: "Pago", tom: "ok" };
  if (c.dia < hoje) return { texto: "Vencido", tom: "atrasado" };
  return { texto: c.origem === "RECEBER_ABERTA" ? "A receber" : "A pagar", tom: "aberto" };
}

/** A chave do candidato separada: o que ligar */
export function lerChave(chave: string): { origem: OrigemCandidato; id: string } | null {
  const m = /^(r|p|t|cr|cp):(.+)$/.exec(chave);
  if (!m) return null;
  const origem = ({ r: "RECEBIMENTO", p: "PAGAMENTO", t: "TRANSFERENCIA", cr: "RECEBER_ABERTA", cp: "PAGAR_ABERTA" } as const)[m[1] as "r"];
  return { origem, id: m[2] };
}

export const MSG_CONCILIACAO = {
  itemNaoEncontrado: "Lançamento do banco não encontrado. Atualize a página.",
  jaConciliado: "Este lançamento do banco já foi conciliado. Atualize a página.",
  arquivado: "Este lançamento do banco está arquivado. Restaure antes de conciliar.",
  parNaoEncontrado: "Lançamento do Frivo não encontrado. Atualize a página.",
  parJaConciliado: "Este lançamento já está conciliado com outro do banco. Desfaça a conciliação para trocar.",
  valorDiferente: "O valor do lançamento do Frivo é diferente do valor do banco.",
  sentidoDiferente: "O lançamento do banco é um recebimento e o do Frivo um pagamento (ou o contrário).",
  outraConta: "O lançamento do Frivo é de outra conta.",
  contaInativa: "Conta inativa: reative a conta para conciliar.",
  outraContaTransferencia: "Escolha a outra conta da transferência.",
  mesmaConta: "A transferência precisa de duas contas diferentes.",
  descricao: "Informe a descrição.",
  categoria: "Escolha a categoria.",
  cliente: "Escolha o cliente.",
} as const;

/** Uma linha gravada (data como dia civil, valor Decimal) → a linha da tela */
export function linhaDaTela(i: { id: string; data: Date | string; valor: unknown; descricao: string; documento: string | null }): LinhaBanco {
  return { id: i.id, dia: chaveDiaCivil(i.data), valor: reais(cent(i.valor)), descricao: i.descricao, documento: i.documento };
}

// ── F11: Buscar lançamento, sugestão e automações ───────────────────────────────────────────────

/** Buscar lançamento: o período vem com 3 dias antes e depois da data do banco (o Conta Azul) */
export const DIAS_BUSCA = 3;

/** Valor do lançamento bancário, Valor selecionado e Diferença (em reais; a diferença zerada libera o Conciliar) */
export function contaDaBusca(linha: Pick<LinhaBanco, "valor">, escolhidos: Pick<CandidatoFrivo, "valor">[]) {
  const banco = Math.abs(cent(linha.valor));
  const selecionado = escolhidos.reduce((s, c) => s + cent(c.valor), 0);
  return { banco: reais(banco), selecionado: reais(selecionado), diferenca: reais(banco - selecionado), fecha: escolhidos.length > 0 && banco === selecionado };
}

/** A descrição do banco para comparar: sem acento, em maiúsculas, sem números (data, id do Pix) e sem espaço sobrando */
export function chaveDaDescricao(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[0-9]+/g, " ").replace(/[^A-Z ]+/g, " ").replace(/\s+/g, " ").trim();
}

export const TIPOS_AUTOMACAO = ["RECEITA", "DESPESA"] as const;
export type TipoAutomacao = (typeof TIPOS_AUTOMACAO)[number];
export const ROTULO_TIPO_AUTOMACAO: Record<TipoAutomacao, string> = { RECEITA: "Receita", DESPESA: "Despesa" };

/** Uma regra de Configurar conciliação › Automações */
export interface Automacao {
  id: string;
  tipo: TipoAutomacao;
  nome: string | null;
  /** O texto da regra antiga ("quando a descrição do banco contiver"); com condições, o primeiro texto delas */
  texto: string;
  /** Até 10, todas precisam valer (lib/financeiro/conciliacao-regras); vazia = a regra antiga, pelo texto */
  condicoes: CondicaoAutomacao[];
  /** A menor vale primeiro (Ordenar automações) */
  ordem: number;
  /** Ao importar, cria o lançamento e concilia sozinha */
  conciliar: boolean;
  descricao: string | null;
  categoriaId: string | null;
  /** Cliente (receita) ou fornecedor (despesa) */
  contraparteId: string | null;
  centroCustoId: string | null;
  ativo: boolean;
}

/** A regra vale para a linha? Mesmo lado (receita/entrada, despesa/saída) e todas as condições dela */
export function automacaoCasa(
  a: Pick<Automacao, "tipo" | "texto" | "ativo"> & { condicoes?: CondicaoAutomacao[] }, linha: Pick<LinhaBanco, "valor" | "descricao"> & { documento?: string | null },
): boolean {
  if (!a.ativo) return false;
  if ((a.tipo === "RECEITA") !== (cent(linha.valor) > 0)) return false;
  if (a.condicoes?.length) return a.condicoes.every((c) => condicaoVale(c, linha));
  const texto = chaveDaDescricao(a.texto);
  return !!texto && chaveDaDescricao(linha.descricao).includes(texto);
}

/** Qual regra vale primeiro: a ordem da pessoa e, no empate (ninguém ordenou), a de texto mais comprido (a mais específica) */
export const automacoesEmOrdem = <T extends Pick<Automacao, "ordem" | "texto">>(automacoes: readonly T[]): T[] =>
  [...automacoes].sort((a, b) => a.ordem - b.ordem || chaveDaDescricao(b.texto).length - chaveDaDescricao(a.texto).length || a.texto.localeCompare(b.texto, "pt-BR"));

/** A regra que vale para a linha: a primeira que casa, na ordem */
export const automacaoDaLinha = (automacoes: readonly Automacao[], linha: Parameters<typeof automacaoCasa>[1]): Automacao | null =>
  automacoesEmOrdem(automacoes).find((a) => automacaoCasa(a, linha)) ?? null;

/** O que o Novo lançamento já traz preenchido, e de onde veio */
export interface SugestaoLancamento {
  origem: "AUTOMACAO" | "HISTORICO";
  descricao: string | null;
  categoriaId: string | null;
  contraparteId: string | null;
  centroCustoId: string | null;
}

/**
 * A sugestão da linha: a automação que casa (a primeira, na ordem de Ordenar automações) e, sem automação, a
 * categoria da última conciliação da mesma descrição do banco (`historico`: chaveDaDescricao → categoria, a mais
 * recente). null = nada a sugerir.
 */
export function sugestaoDaLinha(linha: Pick<LinhaBanco, "valor" | "descricao">, automacoes: Automacao[], historico: Map<string, { categoriaId: string; entrada: boolean }>): SugestaoLancamento | null {
  const casa = automacaoDaLinha(automacoes, linha);
  if (casa) return { origem: "AUTOMACAO", descricao: casa.descricao, categoriaId: casa.categoriaId, contraparteId: casa.contraparteId, centroCustoId: casa.centroCustoId };
  const h = historico.get(chaveDaDescricao(linha.descricao));
  if (h && h.entrada === cent(linha.valor) > 0) return { origem: "HISTORICO", descricao: null, categoriaId: h.categoriaId, contraparteId: null, centroCustoId: null };
  return null;
}

/** As mensagens novas do F11 */
export const MSG_CONCILIACAO_F11 = {
  diferenca: "A soma dos lançamentos escolhidos precisa ser igual ao valor do banco.",
  nenhum: "Escolha ao menos um lançamento do Frivo.",
  repetido: "O mesmo lançamento do Frivo foi escolhido duas vezes.",
  naoConciliado: "Este lançamento não está conciliado.",
  texto: "Informe o texto que a descrição do banco deve conter.",
  automacaoNaoEncontrada: "Automação não encontrada. Atualize a página.",
} as const;

/**
 * O movimento do extrato ("r-", "p-", "ts-", "te-" e o id) que pode ser conciliado; a linha em aberto, o saldo
 * inicial e a baixa antiga sem registro não
 */
export function movimentoDoExtrato(id: string): { recebimentoId?: string; pagamentoId?: string; transferenciaId?: string; lado?: "SAIDA" | "ENTRADA" } | null {
  const m = /^(r|p|ts|te)-(.+)$/.exec(id);
  if (!m) return null;
  if (m[1] === "r") return { recebimentoId: m[2] };
  if (m[1] === "p") return { pagamentoId: m[2] };
  return { transferenciaId: m[2], lado: m[1] === "ts" ? "SAIDA" : "ENTRADA" };
}

/** O filtro "Situação da conciliação" do extrato */
export const SITUACOES_CONCILIACAO = [{ v: "CONCILIADO", l: "Conciliados" }, { v: "NAO_CONCILIADO", l: "Não conciliados" }] as const;

// ── PR3: Revisar valores (juros e multa, desconto, tarifa ou baixa parcial) e N:1 ───────────────

/**
 * Revisar valores (o Conta Azul): o banco veio diferente do que falta na conta em aberto. A diferença fecha com
 *  - JUROS: o banco veio a mais; a diferença entra como juros e multa e a conta fica quitada;
 *  - DESCONTO: o banco veio a menos; a diferença é desconto e a conta fica quitada;
 *  - TARIFA: só no recebimento; o banco descontou a tarifa dele; a conta fica quitada;
 *  - PARCIAL: o banco veio a menos; a baixa é só do que entrou ou saiu e o resto fica em aberto. Outra linha do banco
 *    quita o resto depois (N:1: várias linhas do banco para a mesma conta).
 * O pagamento não tem campo de tarifa: no pagamento, a tarifa do banco é outra despesa (Novo lançamento).
 */
export const AJUSTES_CONCILIACAO = ["JUROS", "DESCONTO", "TARIFA", "PARCIAL"] as const;
export type AjusteConciliacao = (typeof AJUSTES_CONCILIACAO)[number];

/** Os ajustes que fecham a diferença (centavos, positivos): nenhum quando o banco é igual ao que falta */
export function ajustesPossiveis(entrada: boolean, bancoCent: number, faltaCent: number): AjusteConciliacao[] {
  if (bancoCent <= 0 || faltaCent <= 0 || bancoCent === faltaCent) return [];
  if (bancoCent > faltaCent) return ["JUROS"];
  return entrada ? ["DESCONTO", "TARIFA", "PARCIAL"] : ["DESCONTO", "PARCIAL"];
}

/** As partes da baixa (centavos) para o banco fechar com a conta em aberto; null = o ajuste não serve a esta diferença */
export interface PartesDaBaixa { valor: number; jurosMulta: number; desconto: number; tarifa: number }
export function partesDaBaixa(entrada: boolean, bancoCent: number, faltaCent: number, ajuste?: AjusteConciliacao | null): PartesDaBaixa | null {
  const zero = { jurosMulta: 0, desconto: 0, tarifa: 0 };
  if (bancoCent === faltaCent) return { valor: faltaCent, ...zero };
  if (!ajuste || !ajustesPossiveis(entrada, bancoCent, faltaCent).includes(ajuste)) return null;
  const dif = Math.abs(bancoCent - faltaCent);
  if (ajuste === "PARCIAL") return { valor: bancoCent, ...zero };
  // Recebimento: o valor abate a conta (quita) e o dinheiro é valor + juros − desconto − tarifa.
  // Pagamento: o valor é o dinheiro que saiu; juros somam ao total e o desconto sai dele (lib/financeiro/pagamento-pagar).
  const valor = entrada ? faltaCent : bancoCent;
  if (ajuste === "JUROS") return { valor, ...zero, jurosMulta: dif };
  if (ajuste === "DESCONTO") return { valor, ...zero, desconto: dif };
  return { valor, ...zero, tarifa: dif };
}

/** Os textos de cada ajuste na janela (a diferença em reais, já formatada) */
export function textoDoAjuste(a: AjusteConciliacao, entrada: boolean, diferenca: string, resta: string): { titulo: string; texto: string } {
  const veio = entrada ? "entrou" : "saiu";
  switch (a) {
    case "JUROS": return { titulo: "Juros e multa", texto: `${diferenca} a mais entram como juros e multa; a conta fica quitada.` };
    case "DESCONTO": return { titulo: "Desconto", texto: `${diferenca} a menos como desconto; a conta fica quitada.` };
    case "TARIFA": return { titulo: "Tarifa do banco", texto: `O banco descontou ${diferenca} de tarifa; a conta fica quitada.` };
    case "PARCIAL": return { titulo: "Baixa parcial", texto: `A baixa é do que ${veio}; ${resta} ficam em aberto na conta.` };
  }
}

/**
 * Buscar lançamento com diferença: a revisão vale quando há exatamente uma conta em aberto entre os escolhidos. A parte
 * do banco que vai para ela é o banco menos os outros escolhidos (centavos).
 */
export function revisaoDaBusca(linha: Pick<LinhaBanco, "valor">, escolhidos: Pick<CandidatoFrivo, "chave" | "origem" | "valor">[]):
  { chave: string; banco: number; falta: number; ajustes: AjusteConciliacao[] } | null {
  const abertas = escolhidos.filter(ehAberto);
  if (abertas.length !== 1) return null;
  const aberta = abertas[0];
  const outros = escolhidos.filter((c) => c !== aberta).reduce((s, c) => s + cent(c.valor), 0);
  const banco = Math.abs(cent(linha.valor)) - outros;
  const falta = cent(aberta.valor);
  const ajustes = ajustesPossiveis(cent(linha.valor) > 0, banco, falta);
  return ajustes.length ? { chave: aberta.chave, banco, falta, ajustes } : null;
}

export const MSG_REVISAR = {
  umaAberta: "Para revisar valores, escolha uma conta em aberto (a diferença vai para ela).",
  ajusteInvalido: "Este ajuste não fecha a diferença entre o banco e a conta.",
  soAberta: "Só a conta em aberto se revisa; o recebimento já lançado aceita só a tarifa do banco.",
  semDiferenca: "Os outros lançamentos escolhidos já passam do valor do banco.",
  dica: "Para fechar a diferença com juros, desconto, tarifa ou baixa parcial, escolha uma conta em aberto.",
} as const;
