/**
 * Lançar a folha no financeiro (docs/folha-no-financeiro.md): regras puras, sem Prisma (o servidor é financeiro-server.ts).
 *
 * O fechamento da folha guarda a foto do mês; daqui saem as contas a pagar dela:
 *  - por colaborador, uma conta com a remuneração menos os descontos. Horas extras e bônus vão na mesma conta, cada um na
 *    categoria dele (rateio);
 *  - por guia, uma conta da empresa: FGTS e INSS (patronal, RAT e terceiros saem na mesma guia);
 *  - por benefício, uma conta da empresa (vale-transporte, vale-alimentação, plano de saúde e outros), pago no cartão; pago
 *    direto ao colaborador, uma conta para cada um;
 *  - o vale do colaborador (lib/folha/vales) sai do valor a pagar do salário, e não do valor da folha;
 *  - com o contracheque do contador, o valor da pessoa é o líquido dele mais os itens que ele não conhece; a guia do FGTS
 *    usa o FGTS do mês do arquivo, e o INSS descontado do colaborador soma na guia do INSS;
 *  - as provisões de 13º e de férias são só informação: a conta nasce quando o 13º e as férias são pagos.
 *
 * A soma fecha: contas + só informação = custo da folha.
 */
import { ehDiaUtil, feriadosNacionais } from "@/lib/dias-uteis";
import { chaveCategoria } from "@/lib/financeiro/plano-categorias";
import { diasDoMes, rotuloMes } from "@/lib/financeiro/relacao-contas";
import type { Regime } from "@/lib/folha/calculo";
import { proporcionalDaAdmissao } from "@/lib/folha/quem-entra";
import { normalizarRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { ehProLabore } from "@/lib/folha/itens-fixos";
import { jaNoContracheque, resumoDasRubricas, type Rubrica } from "@/lib/folha/contracheque/rubricas";
import { descontarVales, somaDosVales, valesGerados, type ValeNoMes, type ValeVivo } from "@/lib/folha/vales";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;
const soma = (xs: readonly number[]) => reais(xs.reduce((s, x) => s + cent(x), 0));

/* ───────── Os itens ───────── */

export const ITENS_FOLHA = ["SALARIO", "AUTONOMO", "PJ", "FGTS", "INSS", "OUTROS_ENCARGOS", "VT", "VA", "PLANO", "OUTROS_BENEFICIOS"] as const;
export type ItemFolha = (typeof ITENS_FOLHA)[number];
export type GrupoFolha = "PESSOAS" | "ENCARGOS" | "BENEFICIOS";
/** Para onde vai cada encargo do modelo; PROVISAO = só informação */
export const DESTINOS_ENCARGO = ["INSS", "FGTS", "OUTROS_ENCARGOS", "PROVISAO"] as const;
export type DestinoEncargo = (typeof DESTINOS_ENCARGO)[number];

export interface DefinicaoItem {
  rotulo: string;
  grupo: GrupoFolha;
  /** A categoria do plano padrão */
  categoria: string;
  /** O favorecido quando nenhum fornecedor foi escolhido */
  favorecido: string;
  vencimento: Vencimento;
}
export interface Vencimento { mes: "MESMO" | "SEGUINTE"; tipo: "DIA" | "UTIL"; dia: number }

const QUINTO_UTIL: Vencimento = { mes: "SEGUINTE", tipo: "UTIL", dia: 5 };
const DIA_20: Vencimento = { mes: "SEGUINTE", tipo: "DIA", dia: 20 };

export const DEFINICAO: Record<ItemFolha, DefinicaoItem> = {
  SALARIO: { rotulo: "Salário", grupo: "PESSOAS", categoria: "Salários", favorecido: "", vencimento: QUINTO_UTIL },
  AUTONOMO: { rotulo: "Autônomo e diarista", grupo: "PESSOAS", categoria: "Remuneração de Autônomos", favorecido: "", vencimento: QUINTO_UTIL },
  PJ: { rotulo: "Prestador PJ", grupo: "PESSOAS", categoria: "Remuneração de Autônomos", favorecido: "", vencimento: QUINTO_UTIL },
  FGTS: { rotulo: "FGTS", grupo: "ENCARGOS", categoria: "FGTS e Multa de FGTS", favorecido: "FGTS", vencimento: DIA_20 },
  INSS: { rotulo: "INSS", grupo: "ENCARGOS", categoria: "INSS sobre Salários - GPS", favorecido: "Receita Federal", vencimento: DIA_20 },
  OUTROS_ENCARGOS: { rotulo: "Outros encargos", grupo: "ENCARGOS", categoria: "INSS sobre Salários - GPS", favorecido: "", vencimento: DIA_20 },
  VT: { rotulo: "Vale-transporte", grupo: "BENEFICIOS", categoria: "Vale-Transporte", favorecido: "", vencimento: QUINTO_UTIL },
  VA: { rotulo: "Vale-alimentação", grupo: "BENEFICIOS", categoria: "Vale-Alimentação", favorecido: "", vencimento: QUINTO_UTIL },
  PLANO: { rotulo: "Plano de saúde", grupo: "BENEFICIOS", categoria: "Plano de Saúde Colaboradores", favorecido: "", vencimento: { mes: "SEGUINTE", tipo: "DIA", dia: 10 } },
  OUTROS_BENEFICIOS: { rotulo: "Outros benefícios", grupo: "BENEFICIOS", categoria: "Gratificações e Benefícios", favorecido: "", vencimento: QUINTO_UTIL },
};
export const CATEGORIA_HORA_EXTRA = "Hora Extra";
export const CATEGORIA_BONUS = "Gratificações e Benefícios";
export const ROTULO_DESTINO: Record<DestinoEncargo, string> = {
  INSS: "Guia do INSS", FGTS: "Guia do FGTS", OUTROS_ENCARGOS: "Outros encargos", PROVISAO: "Só informação",
};

export const itemDoRegime = (r: Regime): ItemFolha => (r === "PJ" ? "PJ" : r === "CLT" ? "SALARIO" : "AUTONOMO");
/** O valor individual e as guias seguem o sigilo da folha; o benefício do conjunto, não */
export const linhaSigilosa = (l: { item: ItemFolha; colaboradorId: string | null }) => DEFINICAO[l.item].grupo !== "BENEFICIOS" || !!l.colaboradorId;

/** A conta do salário (ou da remuneração) de alguém */
export const linhaDePessoa = (l: { item: ItemFolha; colaboradorId: string | null }) => DEFINICAO[l.item].grupo === "PESSOAS" && !!l.colaboradorId;

/* ───────── Benefício: cartão ou direto ───────── */

export const BENEFICIOS = ["VT", "VA", "PLANO", "OUTROS_BENEFICIOS"] as const;
export type Beneficio = (typeof BENEFICIOS)[number];
export const CAMPO_BENEFICIO = { VT: "vt", VA: "va", PLANO: "plano", OUTROS_BENEFICIOS: "outros" } as const;
export const PAGO_EM = ["CARTAO", "DIRETO"] as const;
export type PagoEm = (typeof PAGO_EM)[number];
export const ROTULO_PAGO_EM: Record<PagoEm, string> = { CARTAO: "Cartão", DIRETO: "Direto ao colaborador" };
export type PagoEmPorBeneficio = Partial<Record<Beneficio, PagoEm>>;
export const ehBeneficio = (i: string): i is Beneficio => (BENEFICIOS as readonly string[]).includes(i);

/** Lê a exceção gravada (Json): só benefício conhecido com valor conhecido */
export function lerPagoEm(json: unknown): PagoEmPorBeneficio {
  if (!json || typeof json !== "object") return {};
  return Object.fromEntries(Object.entries(json).filter(([k, v]) => ehBeneficio(k) && (PAGO_EM as readonly unknown[]).includes(v)));
}
/** Os benefícios pagos direto à pessoa: a exceção do mês, depois a da ficha, depois o padrão da empresa (cartão) */
export const beneficiosDiretos = (empresa: PagoEmPorBeneficio, ficha: PagoEmPorBeneficio, mes: PagoEmPorBeneficio): Beneficio[] =>
  BENEFICIOS.filter((b) => (mes[b] ?? ficha[b] ?? empresa[b]) === "DIRETO");

/** O destino sugerido pelo nome do encargo no modelo */
export function destinoSugerido(nome: string): DestinoEncargo {
  const n = chaveCategoria(nome);
  if (/provis|13|decimo|ferias|rescis/.test(n)) return "PROVISAO";
  if (/fgts/.test(n)) return "FGTS";
  if (/inss|gps|\brat\b|\bsat\b|\bfap\b|terceiros|sistema s|salario.educacao|patronal|previd/.test(n)) return "INSS";
  return "OUTROS_ENCARGOS";
}

/* ───────── A configuração da empresa ───────── */

export interface ConfigItem {
  /** Vira conta a pagar; desligado = só informação */
  conta: boolean;
  categoriaId: string | null;
  centroCustoId: string | null;
  fornecedorId: string | null;
  vencimento: Vencimento;
  /** Só nos benefícios; vazio = no cartão */
  pagoEm?: PagoEm;
}
export interface ConfigFolha {
  itens: Record<ItemFolha, ConfigItem>;
  categoriaHoraExtraId: string | null;
  categoriaBonusId: string | null;
  /** Pelo nome do encargo sem acento e sem caixa; sem registro, o sugerido */
  encargos: Record<string, DestinoEncargo>;
  /** Quantos dias antes do vencimento do salário o sino avisa que falta gerar a folha; 0 = não avisa */
  diasAviso: number;
}
export const DIAS_AVISO_PADRAO = 3;
export const MAX_DIAS_AVISO = 15;
export interface CategoriaBasica { id: string; nome: string; tipo?: string | null; grupo?: boolean; ativo?: boolean }

/** No Simples (Anexo III, o da instalação e manutenção) o INSS patronal já está no DAS */
export const semInssPatronal = (regimeTributario: string | null | undefined) => regimeTributario === "SIMPLES_NACIONAL" || regimeTributario === "MEI";

export function configPadrao(categorias: readonly CategoriaBasica[], regimeTributario?: string | null): ConfigFolha {
  const porNome = new Map(categorias.filter((c) => !c.grupo && c.ativo !== false && c.tipo !== "RECEITA").map((c) => [chaveCategoria(c.nome), c.id]));
  const id = (nome: string) => porNome.get(chaveCategoria(nome)) ?? null;
  const itens = Object.fromEntries(ITENS_FOLHA.map((i) => [i, {
    conta: !(i === "INSS" && semInssPatronal(regimeTributario)),
    categoriaId: id(DEFINICAO[i].categoria), centroCustoId: null, fornecedorId: null, vencimento: DEFINICAO[i].vencimento, ...(ehBeneficio(i) && { pagoEm: "CARTAO" as const }),
  }])) as Record<ItemFolha, ConfigItem>;
  return { itens, categoriaHoraExtraId: id(CATEGORIA_HORA_EXTRA), categoriaBonusId: id(CATEGORIA_BONUS), encargos: {}, diasAviso: DIAS_AVISO_PADRAO };
}

/** A configuração gravada por cima do padrão: o item que nasceu depois entra com o padrão dele */
export function lerConfig(gravada: unknown, padrao: ConfigFolha): ConfigFolha {
  if (!gravada || typeof gravada !== "object") return padrao;
  const g = gravada as Partial<ConfigFolha>;
  return {
    itens: Object.fromEntries(ITENS_FOLHA.map((i) => [i, { ...padrao.itens[i], ...(g.itens?.[i] ?? {}) }])) as Record<ItemFolha, ConfigItem>,
    categoriaHoraExtraId: g.categoriaHoraExtraId === undefined ? padrao.categoriaHoraExtraId : g.categoriaHoraExtraId,
    categoriaBonusId: g.categoriaBonusId === undefined ? padrao.categoriaBonusId : g.categoriaBonusId,
    encargos: g.encargos ?? {},
    diasAviso: g.diasAviso ?? padrao.diasAviso,
  };
}
/** O "Pago em" da empresa, por benefício */
export const pagoEmDaEmpresa = (gravada: unknown): PagoEmPorBeneficio => {
  const itens = (gravada as Partial<ConfigFolha> | null)?.itens;
  return lerPagoEm(Object.fromEntries(BENEFICIOS.map((b) => [b, itens?.[b]?.pagoEm])));
};
export const destinoDoEncargo = (nome: string, c: ConfigFolha): DestinoEncargo => c.encargos[chaveCategoria(nome)] ?? destinoSugerido(nome);

/* ───────── O vencimento ───────── */

const iso = (d: Date) => d.toISOString().slice(0, 10);
const somarDias = (dia: string, n: number) => { const d = new Date(`${dia}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const ehDomingo = (dia: string) => new Date(`${dia}T00:00:00Z`).getUTCDay() === 0;
/** No prazo do salário o sábado conta como dia útil (IN SRT 1/1989): só saem domingo e feriado */
const contaNoPrazo = (dia: string) => !ehDomingo(dia) && !feriadosNacionais(Number(dia.slice(0, 4))).has(dia);

/** O vencimento do item no mês trabalhado. Sem expediente bancário no dia, antecipa para o dia útil anterior */
export function vencimentoDoItem(competencia: string, v: Vencimento): string {
  const [a, m] = competencia.split("-").map(Number);
  const mes = v.mes === "MESMO" ? competencia : iso(new Date(Date.UTC(a, m, 1))).slice(0, 7);
  const { de, ate } = diasDoMes(mes);
  let dia = de;
  if (v.tipo === "UTIL") {
    for (let faltam = v.dia; ; dia = somarDias(dia, 1)) if (contaNoPrazo(dia) && --faltam === 0) break;
  } else {
    dia = `${mes}-${String(Math.min(v.dia, Number(ate.slice(8)))).padStart(2, "0")}`;
  }
  while (!ehDiaUtil(dia)) dia = somarDias(dia, -1);
  return dia;
}
export const rotuloVencimento = (v: Vencimento) =>
  `${v.tipo === "UTIL" ? `${v.dia}º dia útil` : `Dia ${v.dia}`} ${v.mes === "MESMO" ? "do mês trabalhado" : "do mês seguinte"}`;

/* ───────── A foto da folha ───────── */

export interface FotoDoColaborador {
  colaboradorId: string;
  nome: string;
  regime: Regime;
  base: number;
  adicional: number;
  horasExtras: number;
  bonus: number;
  descontos: number;
  encargos: { nome: string; valor: number }[];
  beneficios: { vt: number; va: number; plano: number; outros: number };
  custoTotal: number;
  /** Demitido no mês da folha: o acerto é pago na rescisão (D-42) */
  demitido?: boolean;
  /** Admitido no meio do mês da folha: o dia ("AAAA-MM-DD") */
  admitidoEm?: string;
  /** Os itens fixos do mês (assiduidade, gratificação, comissão, pró-labore), cada um na categoria dele */
  fixos?: ItemFixoDaFoto[];
  /** Os benefícios pagos direto à pessoa; os outros vão no cartão */
  diretos?: Beneficio[];
  /** O contracheque do contador: com ele, o líquido e as guias da pessoa são os dele */
  contracheque?: ContrachequeDaFoto;
}
/** O que o contador calculou para a pessoa no mês (lib/folha/contracheques-server.ts) */
export interface ContrachequeDaFoto { id: string; vencimentos: number; descontos: number; liquido: number; fgts: number | null; rubricas: Rubrica[] }
export interface ItemFixoDaFoto { nome: string; valor: number; categoriaId: string | null }

/* ───────── A prévia ───────── */

export interface ContaDaFolha { id: string; numero: string; /** O favorecido ou, sem ele, a descrição */ nome?: string; valor: number; status: string; paga: boolean }
export interface LinhaDaFolha {
  /** "SALARIO:<colaborador>" ou o item: uma conta por chave no mês */
  chave: string;
  item: ItemFolha;
  grupo: GrupoFolha;
  colaboradorId: string | null;
  favorecido: string;
  fornecedorId: string | null;
  descricao: string;
  categoriaId: string | null;
  centroCustoId: string | null;
  competencia: string;
  vencimento: string;
  /** O que a folha diz */
  valorFolha: number;
  /** O que vai nascer: a folha menos o vale e menos o que já está lançado à mão */
  valor: number;
  /** O vale descontado no mês, e cada um deles */
  vale: number;
  vales: ValeNoMes[];
  horasExtras: number;
  bonus: number;
  fixos: ItemFixoDaFoto[];
  /** Quantos colaboradores somam na conta da empresa */
  pessoas: number;
  /** Quantos deles foram demitidos no mês */
  demitidos: number;
  /** Salário de quem foi admitido no meio do mês: o proporcional, para conferir (a folha traz o mês inteiro) */
  admissao?: { em: string; dias: number; valor: number };
  /** A conta que esta linha já gerou */
  lancada: ContaDaFolha | null;
  /** Valor da folha quando foi lançada, se hoje é outro */
  valorAntes: number | null;
  /** Contas lançadas à mão no mesmo mês, para a mesma pessoa ou categoria */
  manuais: ContaDaFolha[];
  /** Contas de férias da pessoa no mesmo mês: a folha traz o mês inteiro, e os dias de férias já estão nelas */
  ferias?: ContaDaFolha[];
  /** Com contracheque: o líquido do contador e o adiantamento que ele já descontou (o `vale` não sai de novo do valor) */
  contracheque?: { liquido: number; adiantamento: number };
}
export interface InformacaoDaFolha { nome: string; valor: number; motivo: string }
export interface TotaisDaFolha { custo: number; contas: number; informacao: number; diferenca: number }
export interface PreviaDaFolha { competencia: string; linhas: LinhaDaFolha[]; informacoes: InformacaoDaFolha[]; totais: TotaisDaFolha }

export interface JaLancada { chave: string; valorFolha: number; conta: ContaDaFolha }
/** Conta a pagar do mês que não veio da folha */
export interface ContaManual extends ContaDaFolha { tecnicoId: string | null; categoriaId: string | null; /** O nome da categoria: férias e adiantamento salarial se reconhecem por ele */ categoria?: string | null }

/** O adiantamento é parte do salário do mês: sai do que falta pagar, como o salário lançado à mão */
const ehAdiantamento = (m: ContaManual) => /^adiantamentos? (salaria(l|is)|de salarios?)$/.test(chaveCategoria(m.categoria ?? ""));
/** As férias trazem o terço e pagam só os dias parados: não se descontam do salário, a pessoa confere */
const ehFerias = (m: ContaManual) => /^ferias\b/.test(chaveCategoria(m.categoria ?? ""));

export const MOTIVO_PROVISAO = "Provisão: a conta é criada no pagamento.";
export const MOTIVO_DESLIGADO = "Não vira conta, pela configuração.";
export const MOTIVO_RETIDO = "Descontado no contracheque: a conta é paga à parte.";
export const MOTIVO_DESCONTO = "Descontos acima da remuneração: sem valor a pagar.";

/* ───────── O contracheque do contador ───────── */

/** Os itens do Frivo que o contracheque não traz: somam ao líquido. Sem contracheque, todos */
export const itensForaDoContracheque = <T extends { nome: string }>(itens: readonly T[], c: ContrachequeDaFoto | undefined): T[] => (c ? itens.filter((i) => !jaNoContracheque(i.nome, c.rubricas)) : [...itens]);
const NOMES_DO_BONUS = ["Bônus", "Bonificação", "Gratificação"];
export const bonusDaFoto = (f: FotoDoColaborador) => (f.contracheque && NOMES_DO_BONUS.some((n) => jaNoContracheque(n, f.contracheque!.rubricas)) ? 0 : f.bonus);

export function montarPrevia(p: {
  competencia: string; fotos: readonly FotoDoColaborador[]; config: ConfigFolha;
  fornecedores?: ReadonlyMap<string, string>; lancadas?: readonly JaLancada[]; manuais?: readonly ContaManual[]; vales?: readonly ValeVivo[];
}): PreviaDaFolha {
  const { competencia, config } = p;
  const mes = rotuloMes(competencia).toLowerCase();
  const ultimoDia = diasDoMes(competencia).ate;
  const lancadas = new Map((p.lancadas ?? []).map((l) => [l.chave, l]));
  // Uma conta por pessoa: o regime corrigido depois de lançar troca o item da chave, e a conta continua sendo a dela
  const pessoaDaChave = (chave: string) => chave.split(":")[1] ?? null;
  const itemDaChave = (chave: string) => ITENS_FOLHA.find((i) => i === chave.split(":")[0]);
  const dePessoa = (chave: string) => { const i = itemDaChave(chave); return !!i && DEFINICAO[i].grupo === "PESSOAS"; };
  const daPessoa = new Map((p.lancadas ?? []).flatMap((l) => { const pessoa = pessoaDaChave(l.chave); return pessoa && dePessoa(l.chave) ? [[pessoa, l] as const] : []; }));
  const manuais = p.manuais ?? [];
  const linhas: LinhaDaFolha[] = [];
  const informacoes = new Map<string, InformacaoDaFolha>();
  const informar = (nome: string, valor: number, motivo: string) => {
    if (!cent(valor)) return;
    const k = `${nome}|${motivo}`, atual = informacoes.get(k);
    informacoes.set(k, { nome, motivo, valor: soma([atual?.valor ?? 0, valor]) });
  };

  const soConta = ({ tecnicoId: _t, categoriaId: _c, categoria: _n, ...m }: ContaManual): ContaDaFolha => m;
  const incluir = (item: ItemFolha, x: { chave: string; valor: number; colaborador?: FotoDoColaborador; pessoas: number; demitidos: number; horasExtras?: number; bonus?: number; fixos?: ItemFixoDaFoto[]; categoriaId?: string | null; /** No lugar de "Salário" */ nome?: string; vales?: ValeVivo[]; manuais: ContaManual[]; ferias?: ContaManual[]; contracheque?: LinhaDaFolha["contracheque"]; /** Vira conta mesmo com o item desligado */ sempre?: boolean }) => {
    const d = DEFINICAO[item], c = config.itens[item], ja = lancadas.get(x.chave) ?? (x.colaborador && d.grupo === "PESSOAS" ? daPessoa.get(x.colaborador.colaboradorId) : undefined);
    // O item desligado depois de lançado continua à vista com a conta dele
    if (!c.conta && !ja && !x.sempre) { informar(d.rotulo, x.valor, MOTIVO_DESLIGADO); return; }
    if (!cent(x.valor) && !ja) return;
    const admissao = item === "SALARIO" && !x.contracheque && x.colaborador?.admitidoEm ? proporcionalDaAdmissao(x.colaborador.base, x.colaborador.admitidoEm) : null;
    const jaPorFora = ja ? 0 : x.manuais.reduce((s, m) => s + cent(m.valor), 0);
    // Já gerada: o vale é o que foi descontado nela. A gerar: o que está previsto e cabe no valor a pagar
    const falta = Math.max(0, cent(x.valor) - jaPorFora);
    // O contador já descontou: o adiantamento do Frivo é dado como descontado até o valor dele, sem sair de novo do líquido
    const doContador = cent(x.contracheque?.adiantamento);
    const vales = ja ? valesGerados(x.vales ?? [], competencia) : descontarVales(x.vales ?? [], competencia, reais(doContador || falta));
    const vale = somaDosVales(vales);
    linhas.push({
      chave: x.chave, item, grupo: d.grupo, colaboradorId: x.colaborador?.colaboradorId ?? null,
      favorecido: x.colaborador?.nome ?? ((c.fornecedorId && p.fornecedores?.get(c.fornecedorId)) || d.favorecido),
      fornecedorId: x.colaborador ? null : c.fornecedorId,
      descricao: `${x.nome ?? (d.grupo === "PESSOAS" && item !== "SALARIO" ? "Remuneração" : d.rotulo)} de ${mes}`,
      categoriaId: x.categoriaId ?? c.categoriaId, centroCustoId: c.centroCustoId,
      competencia: ultimoDia, vencimento: vencimentoDoItem(competencia, c.vencimento),
      valorFolha: x.valor, valor: reais(Math.max(0, falta - (doContador ? 0 : cent(vale)))), vale, vales,
      horasExtras: x.horasExtras ?? 0, bonus: x.bonus ?? 0, fixos: x.fixos ?? [], pessoas: x.pessoas, demitidos: x.demitidos, ...(admissao && x.colaborador && { admissao: { em: x.colaborador.admitidoEm!, ...admissao } }),
      lancada: ja?.conta ?? null, valorAntes: ja && cent(ja.valorFolha) !== cent(x.valor) ? ja.valorFolha : null,
      manuais: ja ? [] : x.manuais.map(soConta),
      ...(!ja && x.ferias?.length && { ferias: x.ferias.map(soConta) }), ...(x.contracheque && { contracheque: x.contracheque }),
    });
  };

  /* Uma conta por colaborador: remuneração menos descontos */
  const deFolha = new Set([config.categoriaHoraExtraId, config.categoriaBonusId, ...(["SALARIO", "AUTONOMO", "PJ"] as const).map((i) => config.itens[i].categoriaId)]);
  const remuneracao = new Map<string, number>();
  for (const f of [...p.fotos].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))) {
    const item = itemDoRegime(f.regime);
    const cc = f.contracheque, resumo = cc && resumoDasRubricas(cc.rubricas);
    const todos = (f.fixos ?? []).filter((x) => cent(x.valor) > 0), fixos = itensForaDoContracheque(todos, cc);
    const horasExtras = resumo ? resumo.extras : f.horasExtras, bonus = bonusDaFoto(f);
    // Com contracheque, o líquido do contador no lugar da conta do Frivo; os itens que ele não conhece somam
    const doSalario = cc ? cent(cc.liquido) + cent(bonus) : cent(f.base) + cent(f.adicional) + cent(f.horasExtras) + cent(f.bonus);
    const bruto = doSalario + fixos.reduce((s, x) => s + cent(x.valor), 0) - (cc ? 0 : cent(f.descontos));
    // Só itens fixos de uma categoria (o pró-labore do sócio): a conta inteira é dela
    const proLabore = resumo?.soProLabore && !fixos.length ? todos.find((x) => ehProLabore(x.nome)) : undefined;
    const soDeles = proLabore ? proLabore.categoriaId : !doSalario && fixos.length && fixos.every((x) => x.categoriaId === fixos[0].categoriaId) ? fixos[0].categoriaId : null;
    remuneracao.set(f.colaboradorId, Math.max(0, bruto));
    if (bruto < 0) informar("Descontos", reais(bruto), MOTIVO_DESCONTO);
    incluir(item, {
      chave: `${item}:${f.colaboradorId}`, valor: reais(Math.max(0, bruto)), colaborador: f, pessoas: 1, demitidos: f.demitido ? 1 : 0, horasExtras, bonus, fixos, categoriaId: soDeles, nome: proLabore?.nome ?? (!doSalario && fixos.length === 1 ? fixos[0].nome : undefined),
      ...(cc && { contracheque: { liquido: cc.liquido, adiantamento: resumo!.adiantamento } }),
      vales: (p.vales ?? []).filter((v) => v.colaboradorId === f.colaboradorId),
      manuais: manuais.filter((m) => m.tecnicoId === f.colaboradorId && (resumo?.adiantamento && ehAdiantamento(m) ? false : !m.categoriaId || deFolha.has(m.categoriaId) || ehAdiantamento(m))),
      ferias: manuais.filter((m) => m.tecnicoId === f.colaboradorId && !!m.categoriaId && !deFolha.has(m.categoriaId) && ehFerias(m)),
    });
  }

  /* Quem saiu da folha depois de lançada: a conta continua à vista, para a pessoa conferir */
  const naFolha = new Set(p.fotos.map((f) => f.colaboradorId));
  for (const ja of p.lancadas ?? []) {
    const item = itemDaChave(ja.chave), pessoa = pessoaDaChave(ja.chave);
    if (!item || !pessoa || naFolha.has(pessoa)) continue;
    const vales = dePessoa(ja.chave) ? valesGerados((p.vales ?? []).filter((v) => v.colaboradorId === pessoa), competencia) : [];
    const c = config.itens[item];
    linhas.push({
      chave: ja.chave, item, grupo: DEFINICAO[item].grupo, colaboradorId: pessoa, favorecido: ja.conta.nome ?? "", fornecedorId: null,
      descricao: `${DEFINICAO[item].grupo === "PESSOAS" && item !== "SALARIO" ? "Remuneração" : DEFINICAO[item].rotulo} de ${mes}`, categoriaId: c.categoriaId, centroCustoId: c.centroCustoId,
      competencia: ultimoDia, vencimento: vencimentoDoItem(competencia, c.vencimento), valorFolha: 0, valor: 0, vale: somaDosVales(vales), vales, horasExtras: 0, bonus: 0, fixos: [], pessoas: 1, demitidos: 0,
      lancada: ja.conta, valorAntes: ja.valorFolha, manuais: [],
    });
  }

  /* As guias e os benefícios: uma conta da empresa por item */
  const demitidos = new Set(p.fotos.filter((f) => f.demitido).map((f) => f.colaboradorId));
  const conjunto = (item: ItemFolha, partes: { pessoa: string; valor: number }[], sempre = false) => {
    const com = partes.filter((x) => cent(x.valor) > 0);
    const cat = config.itens[item].categoriaId;
    // Dois itens na mesma categoria: a conta à mão entra só no primeiro, para não descontar duas vezes
    const dona = ITENS_FOLHA.find((i) => DEFINICAO[i].grupo !== "PESSOAS" && (config.itens[i].conta || (sempre && i === item)) && config.itens[i].categoriaId === cat);
    incluir(item, {
      sempre,
      chave: item, valor: soma(com.map((x) => x.valor)), pessoas: new Set(com.map((x) => x.pessoa)).size,
      demitidos: new Set(com.map((x) => x.pessoa).filter((id) => demitidos.has(id))).size,
      manuais: cat && dona === item ? manuais.filter((m) => !m.tecnicoId && m.categoriaId === cat) : [],
    });
  };
  const encargos = p.fotos.flatMap((f) => {
    const doFrivo = f.encargos.map((e) => ({ pessoa: f.colaboradorId, nome: e.nome, valor: e.valor, destino: destinoDoEncargo(e.nome, config) }));
    // Com contracheque, o FGTS do mês é o do contador
    return f.contracheque?.fgts == null ? doFrivo : [...doFrivo.filter((e) => e.destino !== "FGTS"), { pessoa: f.colaboradorId, nome: "FGTS", valor: f.contracheque.fgts, destino: "FGTS" as const }];
  });
  // O INSS descontado do colaborador é pago na guia, junto do patronal. No Simples o patronal não vira conta, e ele vira
  const comContracheque = p.fotos.flatMap((f) => (f.contracheque ? [{ pessoa: f.colaboradorId, ...resumoDasRubricas(f.contracheque.rubricas) }] : []));
  const descontado = comContracheque.filter((c) => cent(c.inss) > 0).map((c) => ({ pessoa: c.pessoa, nome: "INSS descontado", valor: c.inss }));
  for (const item of ["FGTS", "INSS", "OUTROS_ENCARGOS"] as const) {
    const dele = encargos.filter((e) => e.destino === item);
    if (item !== "INSS" || !descontado.length) conjunto(item, dele);
    else if (config.itens.INSS.conta) conjunto(item, [...dele, ...descontado]);
    else { informar(DEFINICAO.INSS.rotulo, soma(dele.map((e) => e.valor)), MOTIVO_DESLIGADO); conjunto(item, descontado, true); }
  }
  for (const c of comContracheque) for (const r of c.retidos) informar(r.nome, r.valor, MOTIVO_RETIDO);
  for (const e of encargos) if (e.destino === "PROVISAO") informar(e.nome, e.valor, MOTIVO_PROVISAO);
  for (const item of BENEFICIOS) {
    const campo = CAMPO_BENEFICIO[item], cat = config.itens[item].categoriaId;
    // Pago direto: uma conta por pessoa. A que já nasceu direta continua dela, mesmo se a escolha mudou depois
    const direto = (f: FotoDoColaborador) => lancadas.has(`${item}:${f.colaboradorId}`) || !!f.diretos?.includes(item);
    conjunto(item, p.fotos.filter((f) => !direto(f)).map((f) => ({ pessoa: f.colaboradorId, valor: f.beneficios[campo] })));
    for (const f of p.fotos.filter(direto)) {
      incluir(item, {
        chave: `${item}:${f.colaboradorId}`, valor: f.beneficios[campo], colaborador: f, pessoas: 1, demitidos: f.demitido ? 1 : 0,
        manuais: cat && !deFolha.has(cat) ? manuais.filter((m) => m.tecnicoId === f.colaboradorId && m.categoriaId === cat) : [],
      });
    }
  }

  const lista = [...informacoes.values()];
  // Com contracheque, o custo é o que se paga: o líquido e os extras, o que foi descontado para as guias, os encargos e os benefícios
  const doContador = new Map(comContracheque.map((c) => [c.pessoa, soma([c.inss, ...c.retidos.map((r) => r.valor)])]));
  const custoDe = (f: FotoDoColaborador) => (!f.contracheque ? f.custoTotal : soma([
    reais(remuneracao.get(f.colaboradorId) ?? 0), doContador.get(f.colaboradorId) ?? 0, ...encargos.filter((e) => e.pessoa === f.colaboradorId).map((e) => e.valor), ...BENEFICIOS.map((b) => f.beneficios[CAMPO_BENEFICIO[b]]),
  ]));
  const custo = soma(p.fotos.map(custoDe)), contas = soma(linhas.map((l) => l.valorFolha)), informacao = soma(lista.map((i) => i.valor));
  return { competencia, linhas, informacoes: lista, totais: { custo, contas, informacao, diferenca: soma([custo, -contas, -informacao]) } };
}

/** Pode nascer: a que já foi lançada, não */
export const podeLancar = (l: LinhaDaFolha) => !l.lancada;
/** Os salários de CLT sem contracheque na prévia: o INSS e o IRRF deles não são calculados, e a tela avisa. Só pró-labore não é CLT. */
export const cltSemContracheque = (linhas: readonly LinhaDaFolha[]) => linhas.filter((l) => l.item === "SALARIO" && !l.contracheque
  && cent(l.valorFolha) > l.fixos.filter((x) => ehProLabore(x.nome)).reduce((s, x) => s + cent(x.valor), 0));
/**
 * Vem marcada: a que tem valor e nenhuma conta à mão. Com conta à mão, a pessoa decide se lança a diferença. O salário de
 * quem foi demitido no mês vem desmarcado: o acerto é pago na rescisão (D-42). O de quem foi admitido no meio do mês
 * também: a folha traz o mês inteiro, e o proporcional é conferido antes. E o de quem tem férias lançadas no mês: os dias
 * de férias já foram pagos. Com vale, vem marcada e já com o desconto dele. O benefício pago direto segue o do conjunto.
 */
export const vemMarcada = (l: LinhaDaFolha) => podeLancar(l) && cent(l.valor) > 0 && !l.manuais.length && !(l.grupo === "PESSOAS" && l.demitidos) && !l.admissao && !l.ferias?.length;

/**
 * O rateio da conta do colaborador: horas extras, bônus e itens fixos nas categorias deles e o resto na da conta. Sem
 * categoria, sem valor ou sem resto positivo: sem rateio, tudo na categoria da conta.
 */
export function rateioDaConta(
  l: { valor: number; categoriaId: string | null; centroCustoId: string | null; horasExtras: number; bonus: number; fixos?: readonly ItemFixoDaFoto[] }, config: Pick<ConfigFolha, "categoriaHoraExtraId" | "categoriaBonusId">,
): LinhaRateio[] {
  if (!l.categoriaId) return [];
  const partes = new Map<string, number>();
  const somar = (id: string, c: number) => partes.set(id, (partes.get(id) ?? 0) + c);
  const he = config.categoriaHoraExtraId ? cent(l.horasExtras) : 0, bonus = config.categoriaBonusId ? cent(l.bonus) : 0;
  // O item fixo sem categoria, ou na da própria conta, já está no resto
  const fixos = (l.fixos ?? []).filter((f) => f.categoriaId && f.categoriaId !== l.categoriaId && cent(f.valor) > 0);
  const resto = cent(l.valor) - he - bonus - fixos.reduce((s, f) => s + cent(f.valor), 0);
  if (resto < 0 || (!resto && !fixos.length)) return [];
  if (resto) somar(l.categoriaId, resto);
  if (he) somar(config.categoriaHoraExtraId!, he);
  if (bonus) somar(config.categoriaBonusId!, bonus);
  for (const f of fixos) somar(f.categoriaId!, cent(f.valor));
  if (partes.size < 2) return [];
  return normalizarRateio([...partes].map(([categoriaId, c]) => ({
    categoriaId, valor: reais(c), percentual: 0, centros: l.centroCustoId ? [{ centroCustoId: l.centroCustoId, valor: reais(c), percentual: 0 }] : [],
  })), l.valor);
}

/* ───────── Os textos ───────── */

export const MSG_FOLHA_MUDOU = "A folha mudou depois da prévia. Atualize a tela.";
export const MSG_NADA_MARCADO = "Marque ao menos uma conta para gerar.";
export const msgJaLancada = (quem: string, numero: string) => `${quem}: já gerada na conta ${numero}. Atualize a tela.`;
export const MSG_LANCAR_SEM_PERMISSAO = "Gerar as contas pede também a permissão de lançar despesas (Financeiro › Fluxo de caixa).";

/** Reabrir a folha: o que já foi lançado, em aberto e pago */
export interface LancadoDaFolha { abertas: ContaDaFolha[]; pagas: ContaDaFolha[] }
