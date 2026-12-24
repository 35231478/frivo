/**
 * DESPESAS DE CAMPO — regras PURAS (aparelho, servidor e testes).
 *
 * O colaborador lança pelo app a despesa que teve em campo, com a FOTO DO CUPOM (obrigatória), com ou sem sinal (o
 * `clientId` gerado no aparelho faz a reenviada não duplicar). O escritório decide em Financeiro › Despesas de campo:
 *  - APROVAR "do próprio bolso": gera a conta a pagar de REEMBOLSO ao colaborador (favorecido = o colaborador), na
 *    categoria financeira ligada à categoria da despesa;
 *  - APROVAR "pela empresa" (cartão ou dinheiro da empresa): nasce a conta a pagar JÁ PAGA na conta ou no cartão que
 *    pagou, ligada à despesa (o custo da OS e a conta são o mesmo registro; lib/financeiro/despesa-campo-conta);
 *  - RECUSAR: com o motivo, obrigatório (o colaborador vê no app). P-23: o colaborador corrige e reenvia pelo app; a
 *    despesa volta a "a decidir" e a recusa anterior fica no histórico.
 * O técnico vê só as despesas DELE (nunca custo da OS).
 */
import { z } from "zod";
import { arred } from "@/lib/estoque/regras";
import { numeroDigitado } from "@/lib/forms/erros";
import { camposVeiculoDespesa, textoLitros } from "@/lib/execucao/veiculo-despesa";

export const CATEGORIAS_DESPESA = [
  { id: "COMBUSTIVEL", nome: "Combustível" },
  { id: "PEDAGIO", nome: "Pedágio" },
  { id: "ESTACIONAMENTO", nome: "Estacionamento" },
  { id: "ALIMENTACAO", nome: "Alimentação" },
  { id: "HOSPEDAGEM", nome: "Hospedagem" },
  { id: "MATERIAL", nome: "Material comprado em campo" },
  { id: "OUTROS", nome: "Outros" },
] as const;
export type CategoriaDespesa = (typeof CATEGORIAS_DESPESA)[number]["id"];
export const NOME_CATEGORIA = Object.fromEntries(CATEGORIAS_DESPESA.map((c) => [c.id, c.nome])) as Record<CategoriaDespesa, string>;
const IDS = CATEGORIAS_DESPESA.map((c) => c.id) as [CategoriaDespesa, ...CategoriaDespesa[]];

export const PAGAMENTOS = { PROPRIO: "Do meu bolso", EMPRESA: "Cartão ou dinheiro da empresa" } as const;
export type Pagamento = keyof typeof PAGAMENTOS;
/** O mesmo, como o escritório lê */
export const PAGAMENTO_ESCRITORIO: Record<Pagamento, string> = { PROPRIO: "Do bolso do colaborador", EMPRESA: "Pago pela empresa" };

/** Paga pela empresa: com o dinheiro (caixa) ou com o cartão dela — o que o técnico marca no app */
export const MEIOS_DESPESA = ["DINHEIRO", "CARTAO"] as const;
export type MeioDespesa = (typeof MEIOS_DESPESA)[number];

/**
 * As três escolhas do app (decisão do dono do produto): "Paguei com dinheiro da empresa / cartão da empresa / meu
 * dinheiro". O app continua simples: a conta ou o cartão exato o escritório confirma na aprovação.
 */
export const FORMAS_PAGAMENTO_APP = [
  { id: "EMPRESA_DINHEIRO", pagamento: "EMPRESA", meio: "DINHEIRO", nome: "Paguei com dinheiro da empresa", dica: "O dinheiro do caixa." },
  { id: "EMPRESA_CARTAO", pagamento: "EMPRESA", meio: "CARTAO", nome: "Paguei com cartão da empresa", dica: "Entra na fatura do cartão." },
  { id: "PROPRIO", pagamento: "PROPRIO", meio: null, nome: "Paguei com meu dinheiro", dica: "Reembolso pela empresa." },
] as const satisfies readonly { id: string; pagamento: Pagamento; meio: MeioDespesa | null; nome: string; dica: string }[];
export type FormaPagamentoApp = (typeof FORMAS_PAGAMENTO_APP)[number]["id"];

/** A escolha do app que a despesa gravada representa (paga pela empresa sem o meio, de antes: nenhuma — o técnico escolhe de novo) */
export function formaDaDespesa(pagamento: Pagamento | null | undefined, meio: MeioDespesa | null | undefined): FormaPagamentoApp | null {
  if (pagamento === "PROPRIO") return "PROPRIO";
  if (pagamento === "EMPRESA" && meio) return meio === "CARTAO" ? "EMPRESA_CARTAO" : "EMPRESA_DINHEIRO";
  return null;
}

/** O meio só vale para a paga pela empresa (do bolso, nunca grava meio) */
export const meioGravado = (pagamento: Pagamento, meio: MeioDespesa | null | undefined): MeioDespesa | null => (pagamento === "EMPRESA" ? meio ?? null : null);

/** Como o pagamento se lê na trilha e no app: "Do meu bolso", "Dinheiro da empresa", "Cartão da empresa" (sem o meio: o texto de antes) */
export function rotuloPagamento(pagamento: Pagamento, meio?: MeioDespesa | null): string {
  if (pagamento === "PROPRIO") return PAGAMENTOS.PROPRIO;
  return meio === "CARTAO" ? "Cartão da empresa" : meio === "DINHEIRO" ? "Dinheiro da empresa" : PAGAMENTOS.EMPRESA;
}

export type StatusDespesa = "PENDENTE" | "APROVADA" | "RECUSADA";
/** O que o colaborador lê no app (aprovada do bolso e já paga = reembolsada) */
export type SituacaoDespesa = StatusDespesa | "REEMBOLSADA";
export const ROTULO_SITUACAO: Record<SituacaoDespesa, string> = {
  PENDENTE: "Aguardando aprovação", APROVADA: "Aprovada", RECUSADA: "Recusada", REEMBOLSADA: "Reembolsada",
};
export function situacaoDespesa(d: { status: string; pagamento: string; contaPaga?: boolean }): SituacaoDespesa {
  // contaPaga: a conta do reembolso (a antiga, 1-1, ou a do grupo/antecipada) está PAGO_TOTAL
  if (d.status === "APROVADA" && d.pagamento === "PROPRIO" && d.contaPaga) return "REEMBOLSADA";
  return (["PENDENTE", "APROVADA", "RECUSADA"].includes(d.status) ? d.status : "PENDENTE") as StatusDespesa;
}

export const VALOR_MAX = 100_000;
/** Despesa mais antiga que isto não entra pelo app (o escritório lança à mão) */
export const DIAS_MAX_ATRAS = 60;
export const DESCRICAO_MAX = 200;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const temAteDuasCasas = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

const camposDespesa = {
  clientId: z.string().min(1).max(64),
  categoria: z.enum(IDS, { errorMap: () => ({ message: "Escolha a categoria." }) }),
  valor: z.number({ invalid_type_error: "Informe o valor." })
    .refine((n) => Number.isFinite(n) && n > 0, "O valor precisa ser maior que zero.")
    .refine((n) => n <= VALOR_MAX, `No máximo R$ ${VALOR_MAX.toLocaleString("pt-BR")}.`)
    .refine(temAteDuasCasas, "Use no máximo 2 casas decimais."),
  /** O dia da despesa (Brasília), "AAAA-MM-DD" */
  data: z.string().regex(DIA, "Data inválida. Confira o dia, o mês e o ano."),
  pagamento: z.enum(["PROPRIO", "EMPRESA"], { errorMap: () => ({ message: "Diga como foi paga." }) }),
  /** Paga pela empresa: dinheiro ou cartão (o app de antes não manda: o escritório escolhe a conta na aprovação) */
  meio: z.enum(MEIOS_DESPESA).optional(),
  descricao: z.string().trim().max(DESCRICAO_MAX).optional(),
  /** Os litros (só no combustível) e o veículo da despesa: lib/execucao/veiculo-despesa */
  ...camposVeiculoDespesa,
  foto: z.string().min(30, "Tire a foto do cupom.").startsWith("data:image/", "Tire a foto do cupom."),
};
/** REEMBOLSO: a foto é obrigatória por padrão; a empresa pode liberar (política "exige foto"). O servidor confere. */
const fotoOpcional = camposDespesa.foto.optional();
const outrosDescrita = (d: { categoria: CategoriaDespesa; descricao?: string }) => d.categoria !== "OUTROS" || (d.descricao ?? "").trim().length >= 3;
const MSG_OUTROS = { message: "Em Outros, descreva a despesa.", path: ["descricao"] };
/** O que a fila manda ao lançar. A foto vai junto (data URL já comprimida no aparelho). */
export const despesaSchema = z.object({ ...camposDespesa, foto: fotoOpcional }).strict().refine(outrosDescrita, MSG_OUTROS);
export type DadosDespesa = z.infer<typeof despesaSchema>;
/**
 * D7 — CORRIGIR a despesa enquanto o escritório não decidiu: os mesmos campos (pelo clientId do aparelho), a foto só
 * quando trocou. Vazia a descrição = sem descrição.
 */
export const despesaEdicaoSchema = z.object({ ...camposDespesa, foto: camposDespesa.foto.optional() }).strict().refine(outrosDescrita, MSG_OUTROS);
export type EdicaoDespesa = z.infer<typeof despesaEdicaoSchema>;
/** D7 — EXCLUIR a despesa enquanto o escritório não decidiu (pelo clientId do aparelho) */
export const despesaExclusaoSchema = z.object({ clientId: camposDespesa.clientId }).strict();

/* ───────── O escritório lança a despesa pela OS (aba Despesas, "Adicionar despesa", como no Field) ───────── */

/**
 * Os campos do Field (Atividade, Tipo, Colaborador, Valor, Observação e Comprovante) mais o dia e quem pagou, que o
 * financeiro precisa. A despesa entra "a aprovar" e segue o MESMO caminho da despesa do app: é a aprovação em
 * Despesas de campo que gera o reembolso (do bolso) ou a conta a pagar já paga (paga pela empresa).
 */
export const despesaEscritorioSchema = z.object({
  atividadeId: z.string({ required_error: "Escolha a atividade." }).min(1, "Escolha a atividade."),
  tecnicoId: z.string({ required_error: "Escolha o colaborador." }).min(1, "Escolha o colaborador."),
  categoria: camposDespesa.categoria, valor: camposDespesa.valor, data: camposDespesa.data, pagamento: camposDespesa.pagamento,
  /** "Quem pagou: Empresa" — a conta ou o cartão que pagou (vira a sugerida na aprovação) */
  contaBancariaId: z.string().min(1).max(64).optional(),
  descricao: camposDespesa.descricao, foto: fotoOpcional, ...camposVeiculoDespesa,
}).strict().refine(outrosDescrita, MSG_OUTROS);
export type DadosDespesaEscritorio = z.infer<typeof despesaEscritorioSchema>;

/** O escritório lança o atrasado (o app para em DIAS_MAX_ATRAS), mas não o futuro nem um dia de mais de um ano atrás (erro de digitação). */
export const DIAS_MAX_ATRAS_ESCRITORIO = 366;
export function dataDespesaEscritorioValida(dia: string, hoje: string): string | null {
  if (!DIA.test(dia) || Number.isNaN(Date.parse(`${dia}T12:00:00Z`))) return "Data inválida. Confira o dia, o mês e o ano.";
  if (dia > hoje) return "A data não pode ser no futuro. Informe hoje ou um dia anterior.";
  const dias = Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${dia}T12:00:00Z`)) / 86_400_000);
  if (dias > DIAS_MAX_ATRAS_ESCRITORIO) return "A data passa de um ano atrás: confira o dia.";
  return null;
}

/** A despesa lançada pelo escritório leva este começo no identificador (o do app é gerado no aparelho). */
export const PREFIXO_DESPESA_ESCRITORIO = "escritorio:";
export const lancadaPeloEscritorio = (clientId: string) => clientId.startsWith(PREFIXO_DESPESA_ESCRITORIO);
/** O colaborador vê no app a despesa que o escritório lançou por ele, mas quem corrige é o escritório. */
export const MSG_DESPESA_DO_ESCRITORIO = "Esta despesa foi lançada pelo escritório: quem corrige é o escritório.";

export const MSG_DESPESA_DECIDIDA_CORRIGIR = "O escritório já decidiu esta despesa: não dá mais para corrigir nem excluir.";
export const MSG_DESPESA_EXCLUIDA = "Esta despesa foi excluída.";
export const MSG_DESPESA_DE_OUTRO = "Só quem lançou corrige ou exclui a despesa.";
/** VO-26: o aviso do Excluir no app — sem sinal a exclusão fica no aparelho ("guardada", como a correção e o reenvio) */
export const avisoDaExclusao = (semSinal: boolean) => (semSinal ? "Exclusão guardada." : "Despesa excluída.");

const moeda = (v: number) => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const diaBR = (dia: string) => dia.split("-").reverse().join("/");
type CamposComparados = { categoria: CategoriaDespesa; valor: number; data: string; pagamento: Pagamento; meio?: MeioDespesa | null; descricao: string | null;
  litros?: number | null; /** A placa */ veiculo?: string | null };
/** D7 — a trilha da correção: o que mudou, "campo: antes → depois" (a foto, só "trocada"). Nada mudou = []. */
export function mudancasDaDespesa(antes: CamposComparados, depois: CamposComparados, fotoTrocada = false): string[] {
  const m: string[] = [];
  if (antes.categoria !== depois.categoria) m.push(`Tipo: ${NOME_CATEGORIA[antes.categoria] ?? antes.categoria} → ${NOME_CATEGORIA[depois.categoria] ?? depois.categoria}`);
  if (Math.round(antes.valor * 100) !== Math.round(depois.valor * 100)) m.push(`Valor: ${moeda(antes.valor)} → ${moeda(depois.valor)}`);
  if (antes.data !== depois.data) m.push(`Dia: ${diaBR(antes.data)} → ${diaBR(depois.data)}`);
  const pa = rotuloPagamento(antes.pagamento, antes.meio), pd = rotuloPagamento(depois.pagamento, depois.meio);
  if (pa !== pd) m.push(`Pagamento: ${pa} → ${pd}`);
  const da = (antes.descricao ?? "").trim(), dd = (depois.descricao ?? "").trim();
  if (da !== dd) m.push(`Descrição: ${da ? `“${da}”` : "(sem)"} → ${dd ? `“${dd}”` : "(sem)"}`);
  if ((antes.litros ?? null) !== (depois.litros ?? null)) m.push(`Litros: ${antes.litros ? textoLitros(antes.litros) : "(sem)"} → ${depois.litros ? textoLitros(depois.litros) : "(sem)"}`);
  if ((antes.veiculo ?? null) !== (depois.veiculo ?? null)) m.push(`Veículo: ${antes.veiculo ?? "(sem)"} → ${depois.veiculo ?? "(sem)"}`);
  if (fotoTrocada) m.push("Foto do cupom trocada");
  return m;
}
/** D7 — o que a despesa excluída era (fica na trilha) */
export function resumoDaDespesa(d: CamposComparados): string {
  return [NOME_CATEGORIA[d.categoria] ?? d.categoria, moeda(d.valor), diaBR(d.data), rotuloPagamento(d.pagamento, d.meio), d.litros ? textoLitros(d.litros) : null, d.veiculo ?? null, (d.descricao ?? "").trim() || null].filter(Boolean).join(" · ");
}
/**
 * D7 — o técnico ainda pode corrigir/excluir? Só a dele que o escritório não decidiu (e que não deu erro ao enviar).
 * N2 (decisão do Edione): com "lançar despesas" desligado na empresa, a lista fica só para leitura — nem corrigir nem
 * excluir (`lancamentoLigado` = config.lancarDespesas; o servidor recusa igual, MSG_DESPESAS_DESLIGADAS_CORRIGIR).
 */
export const podeCorrigirDespesa = (d: Pick<DespesaTela, "situacao" | "erroEnvio" | "doEscritorio">, lancamentoLigado = true) =>
  lancamentoLigado && d.situacao === "PENDENTE" && !d.erroEnvio && !d.doEscritorio;

/* ───────── P-23 (varredura g4-23): corrigir e reenviar a despesa RECUSADA ───────── */

export const MSG_REENVIO_SO_RECUSADA = "Só a despesa recusada pode ser reenviada. Atualize a tela.";
export const MSG_REENVIO_APROVADA = "Despesa já aprovada: não precisa enviar de novo.";
export const MSG_REENVIO_SEM_MUDANCA = "Corrija a despesa antes de reenviar.";
/**
 * P-23 — o técnico pode corrigir e reenviar? Só a dele que o escritório RECUSOU (e que não ficou com um envio ou uma
 * correção parada na fila). Com "lançar despesas" desligado, não (a lista fica só para leitura, como na correção).
 */
export const podeReenviarDespesa = (d: Pick<DespesaTela, "situacao" | "erroEnvio" | "erroCorrecao" | "doEscritorio">, lancamentoLigado = true) =>
  lancamentoLigado && d.situacao === "RECUSADA" && !d.erroEnvio && !d.erroCorrecao && !d.doEscritorio;
/**
 * P-23 — a trilha do reenvio (vai para o histórico da despesa, a mesma "correção" que o escritório já lê): a recusa
 * anterior (quem, quando e o motivo, que assim não se perde) e o que mudou.
 */
export function detalhesDoReenvio(recusa: { motivo: string | null; por: string | null; em: string | null }, mudancas: readonly string[]): string {
  const quem = [recusa.por, recusa.em].filter(Boolean).join(", ");
  const motivo = (recusa.motivo ?? "").trim();
  return [`Reenviada depois da recusa${quem ? ` (${quem})` : ""}${motivo ? `: “${motivo}”` : ""}`, ...mudancas].join(" · ");
}

/** O dia da despesa vale? Não pode ser no futuro nem mais antiga que DIAS_MAX_ATRAS (dias civis em Brasília). */
export function dataDespesaValida(dia: string, hoje: string): string | null {
  if (!DIA.test(dia) || Number.isNaN(Date.parse(`${dia}T12:00:00Z`))) return "Data inválida. Confira o dia, o mês e o ano.";
  if (dia > hoje) return "A data não pode ser no futuro. Informe hoje ou um dia anterior.";
  const dias = Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${dia}T12:00:00Z`)) / 86_400_000);
  if (dias > DIAS_MAX_ATRAS) return `Despesa com mais de ${DIAS_MAX_ATRAS} dias: fale com o escritório.`;
  return null;
}

/** "R$ 1.234,50" → 1234.5; "1.500" → 1500; inválido → NaN */
export function lerValor(t: string): number {
  const n = numeroDigitado(t);
  return n != null && n >= 0 ? arred(n) : Number.NaN;
}

/* ───────── escritório ───────── */

export const recusaSchema = z.object({ motivo: z.string().trim().min(3, "Diga o motivo da recusa.").max(300) }).strict();
/**
 * REEMBOLSO: o dia do reembolso vem da regra da empresa ("Quando reembolsar"); na aprovação, só a categoria (para a
 * conta própria) e, com a permissão "Antecipar reembolso", ANTECIPAR (data + motivo obrigatório).
 */
export const antecipacaoSchema = z.object({
  dia: z.string().regex(DIA, "Escolha a data do reembolso antecipado."),
  motivo: z.string().trim().min(3, "Diga o motivo da antecipação.").max(300),
}).strict();
export const aprovacaoSchema = z.object({
  /** Troca a categoria financeira só nesta aprovação (vale para a conta própria; o grupo usa a de todas) */
  categoriaId: z.string().min(1).max(64).optional(),
  antecipar: antecipacaoSchema.optional(),
  /** Paga pela empresa: a conta ou o cartão que pagou (sem: a sugerida — a gravada, a única do meio ou a única da empresa) */
  contaBancariaId: z.string().min(1).max(64).optional(),
  /** Paga pela empresa: o centro de custo da conta já paga (sem: o da política; null: nenhum) */
  centroCustoId: z.string().min(1).max(64).nullable().optional(),
}).strict();

/** A categoria financeira ligada a cada categoria da despesa (o que a empresa configurou). */
export type MapaCategorias = Partial<Record<CategoriaDespesa, string>>;
export const mapaSchema = z.record(z.enum(IDS), z.string().min(1).max(64));

/** Lê o JSON gravado (lixo vira vazio; chaves desconhecidas saem). */
export function lerMapa(json: unknown): MapaCategorias {
  if (!json || typeof json !== "object" || Array.isArray(json)) return {};
  const m: MapaCategorias = {};
  for (const c of IDS) { const v = (json as Record<string, unknown>)[c]; if (typeof v === "string" && v) m[c] = v; }
  return m;
}

/**
 * A categoria financeira do reembolso: a escolhida na aprovação; senão a do mapa; senão a categoria padrão "Despesa de
 * campo" (P2 do contas a pagar); senão a de MESMO NOME (sem diferença de maiúsculas/acentos) entre as ativas; senão
 * null (o servidor cria a de mesmo nome).
 */
export function categoriaFinanceiraDe(
  categoria: CategoriaDespesa, op: { escolhida?: string | null; mapa: MapaCategorias; ativas: { id: string; nome: string }[]; padrao?: string | null },
): string | null {
  const existe = (id?: string | null) => !!id && op.ativas.some((c) => c.id === id);
  if (existe(op.escolhida)) return op.escolhida!;
  if (existe(op.mapa[categoria])) return op.mapa[categoria]!;
  // P2 do contas a pagar: depois do mapa de Configurações, a categoria padrão "Despesa de campo"
  if (existe(op.padrao)) return op.padrao!;
  const alvo = normal(NOME_CATEGORIA[categoria]);
  return op.ativas.find((c) => normal(c.nome) === alvo)?.id ?? null;
}
const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();

/** "OS-1261" → "1261" (o "OS nº" já vem na frase) */
export const numeroDaOs = (n: string) => n.trim().replace(/^OS\s*(?:n[º°]\s*)?[-–]?\s*/i, "") || n.trim();

/**
 * A descrição da conta a pagar de reembolso (decisão do dono do produto): "Reembolso – OS nº 1261", e depois o que é, o dia
 * e o detalhe. Sem OS: "Reembolso – despesa de campo".
 */
export function descricaoReembolso(d: { categoria: CategoriaDespesa; data: string; osNumero?: string | null; descricao?: string | null }): string {
  const [a, m, dd] = d.data.split("-");
  const titulo = d.osNumero?.trim() ? `Reembolso – OS nº ${numeroDaOs(d.osNumero)}` : "Reembolso – despesa de campo";
  return [titulo, NOME_CATEGORIA[d.categoria], `${dd}/${m}/${a}`, (d.descricao ?? "").trim() || null].filter(Boolean).join(" · ").slice(0, 300);
}

/**
 * A descrição da conta que junta vários reembolsos do colaborador: "Reembolso – OS nº 1261, 1270 — Ana Lima (2 despesas)".
 * As OS aparecem uma vez cada, na ordem; passando de 5, "e mais N". Sem nenhuma OS: "Reembolso – despesas de campo — …".
 */
export function descricaoReembolsoGrupo(nome: string, osNumeros: (string | null | undefined)[], quantas: number): string {
  const os = [...new Set(osNumeros.filter((n): n is string => !!n?.trim()).map(numeroDaOs))];
  const lista = os.length > 5 ? `${os.slice(0, 5).join(", ")} e mais ${os.length - 5}` : os.join(", ");
  const titulo = os.length ? `Reembolso – OS nº ${lista}` : "Reembolso – despesas de campo";
  return `${titulo} — ${nome} (${quantas} ${quantas === 1 ? "despesa" : "despesas"})`.slice(0, 300);
}

/** Uma despesa como o app mostra (só as do próprio colaborador) */
export interface DespesaTela {
  id: string | null; clientId: string; categoria: CategoriaDespesa; valor: number; data: string; pagamento: Pagamento;
  /** Paga pela empresa: dinheiro ou cartão (null: do bolso, ou de antes da escolha) */
  meio?: MeioDespesa | null;
  descricao: string | null; osNumero: string | null; situacao: SituacaoDespesa; motivoRecusa: string | null;
  /** Os litros do combustível e o veículo da despesa (`veiculo` = a placa). Ausentes: a cópia guardada é de antes */
  litros?: number | null; veiculoId?: string | null; veiculo?: string | null;
  /** Gravada no aparelho, ainda não enviada (a foto é a local) */
  pendente?: boolean; fotoLocal?: string;
  /** O servidor recusou o envio (fica no aparelho, com o motivo, até o técnico ver na fila) */
  erroEnvio?: string | null;
  /** D7 — a atividade da fila em que a despesa entrou (a correção vai atrás dela, na mesma ordem) */
  atividadeFila?: string;
  /** D7 — correção/exclusão ainda no aparelho */
  corrigidaNoAparelho?: boolean;
  /** P-23 — a recusada corrigida e reenviada, ainda no aparelho (vale como "a decidir" na tela) */
  reenviadaNoAparelho?: boolean;
  /** D7 — a correção ou exclusão que o servidor recusou (ex.: o escritório já tinha decidido) */
  erroCorrecao?: string | null;
  /** REEMBOLSO — "Reembolso previsto para 05/04 (com o salário)" / "… antecipado para …" / "Reembolsado em …" */
  previsao?: string | null;
  /** Lançada pelo escritório (aba Despesas da OS): o colaborador vê, mas não corrige nem exclui */
  doEscritorio?: boolean;
}

/** Resumo do topo da tela do escritório: o que espera decisão e quanto disso é reembolso */
export function resumoDespesas(l: { status: string; pagamento: string; valor: number }[]) {
  const pend = l.filter((d) => d.status === "PENDENTE");
  const soma = (x: { valor: number }[]) => Math.round(x.reduce((t, d) => t + d.valor, 0) * 100) / 100;
  return { pendentes: pend.length, totalPendente: soma(pend), aReembolsar: soma(pend.filter((d) => d.pagamento === "PROPRIO")) };
}

export const MSG_DESPESAS_DESLIGADAS = "Lançar despesas pelo app está desligado na empresa.";
/** N2: o lançamento desligado vale também para corrigir e excluir (a lista do app fica só para leitura) */
export const MSG_DESPESAS_DESLIGADAS_CORRIGIR = "Despesas pelo app desligadas na empresa. Para corrigir ou excluir, fale com o escritório.";
/** N2: o rótulo discreto de "Minhas despesas" com o lançamento desligado */
export const ROTULO_DESPESAS_SO_LEITURA = "Lançamento desligado pela empresa: só leitura";
export const MSG_SEM_COLABORADOR = "Seu usuário não está ligado a um colaborador. Fale com o escritório.";
export const MSG_JA_DECIDIDA = "Esta despesa já foi decidida. Atualize a página.";
/** Despesa lançada fora de uma OS: a fila agrupa por este id no lugar da atividade */
export const SEM_OS = "sem-os";

/**
 * O que falta para lançar a despesa, na ordem da tela. Com o "Lançar" cinza, o técnico lê o que falta embaixo
 * (antes, o botão só ficava apagado, sem dizer por quê — ex.: faltava escolher a forma de pagamento).
 */
export function faltaNaDespesa(d: { categoria: boolean; valorOk: boolean; dataOk: boolean; pagamento: boolean; descricaoOk: boolean; foto: boolean; exigeFoto?: boolean }): string[] {
  // g4-19: os nomes dos campos, sem artigo ("Falta: tipo, valor, pagamento e foto do cupom.")
  const falta: string[] = [];
  if (!d.categoria) falta.push("tipo");
  if (!d.valorOk) falta.push("valor");
  if (!d.dataOk) falta.push("dia válido");
  if (!d.pagamento) falta.push("pagamento");
  if (!d.descricaoOk) falta.push("descrição");
  if (!d.foto && d.exigeFoto !== false) falta.push("foto do cupom");
  return falta;
}

/** "Falta: o valor e a foto do cupom." (null = pronta) */
export function textoFaltaDespesa(falta: readonly string[]): string | null {
  if (!falta.length) return null;
  const lista = falta.length === 1 ? falta[0] : `${falta.slice(0, -1).join(", ")} e ${falta[falta.length - 1]}`;
  return `Falta: ${lista}.`;
}
