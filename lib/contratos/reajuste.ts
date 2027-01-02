/**
 * Reajuste anual do contrato (PR4, D8: SUGERIDO e CONFIRMADO). Regras puras:
 * - aniversário: o mês de aniversário do contrato (sem ele, o mês do início). O 1º reajuste vem no 1º
 *   aniversário com pelo menos 12 meses de contrato; depois, um por ano;
 * - o percentual: o fixo do contrato ou, no IPCA, no IGP-M e no INPC, o informado para o aniversário (`preparos`). Sem
 *   ele, o contrato aparece na lista com "Falta o percentual" (antes, só o percentual fixo aparecia);
 * - contrato "Sem reajuste" não entra (24/12: a pessoa já decidiu isso no cadastro). Só o que alguém já preparou, com o
 *   percentual informado, segue até a decisão (`semRegra`);
 * - o mês seguinte já pode ser aplicado: a parcela de janeiro sai no dia 1º, antes de alguém abrir a tela. O valor novo
 *   vale só da cobrança do aniversário em diante (`valeDesde`); a do mês corrente fica como está;
 * - junto da renovação (01/01, como no Conta Azul), o valor novo começa na primeira cobrança da vigência nova: os meses
 *   que faltam da atual ficam no valor antigo;
 * - contrato com "Pede o aceite do cliente" só é aplicado com o aceite registrado para aquele valor;
 * - no mês do aniversário (ou depois, enquanto ninguém decidir), a sugestão fica pendente: aplicar,
 *   adiar ou dispensar. Uma decisão por contrato × ano; o ano que passou sem decisão não acumula;
 * - "Avisar antes" mostra o aniversário que vem chegando (só na lista, sem o botão de aplicar).
 * Nada aqui grava: o servidor aplica, com trava, e a sincronização das previsões (PR1) leva o valor
 * novo só ao que ainda é previsão, da competência corrente em diante.
 */
import { chaveDiaCivil, partesBR } from "@/lib/fuso";
import { round2 } from "@/lib/orcamentos/calculo";
import { formatarMoeda, LABELS_INDICE_REAJUSTE } from "@/lib/utils";
import { contratoCobraNaCompetencia, passoCobranca, somarMeses } from "@/lib/financeiro/contrato-previsao";
import { reajustarItens, type DescontoContrato, type ItemContrato } from "@/lib/contratos/itens";

export type Competencia = { ano: number; mes: number };
export type HojeReajuste = Competencia & { dia: number };

export type ContratoReajuste = {
  numero?: string;
  status: string;
  dataInicio: Date | string;
  valorMensal: unknown;
  reajusteAtivo: boolean | null;
  reajusteIndice: string | null;
  reajustePercentual: unknown;
  reajusteMesAniversario: number | null;
  /** Contrato público: a data da proposta ou do orçamento. Com ela, os 12 meses contam dela, não do início */
  reajusteDataBase?: Date | string | null;
  reajusteNotificar?: boolean | null;
  reajusteNotificarDias?: number | null;
  reajusteAdiadoAte?: Date | string | null;
  reajusteExigeAceite?: boolean | null;
  dataFim?: Date | string | null;
  periodicidade?: string | null;
  intervaloMeses?: number | null;
  nfseReferencia?: string | null;
  /** O que já foi preparado, por aniversário (percentual do índice, carta e aceite) */
  preparos?: readonly PreparoReajuste[];
  /** Os itens e o desconto: o valor novo é o que os itens somam (sem eles, valor × percentual) */
  itens?: readonly ItemContrato[];
  desconto?: DescontoContrato;
  /** As competências já cobradas (medição, conta lançada, boleto), que o reajuste não alcança */
  cobradas?: readonly Competencia[];
};

export type PreparoReajuste = {
  ano: number;
  indice: string | null;
  percentual: number | null;
  cartaEm: string | null;
  cartaEmail: string | null;
  cartaValorNovo: number | null;
  aceiteEm: string | null;
  aceiteNome: string | null;
  aceiteValorNovo: number | null;
};

export type SugestaoReajuste = {
  /** PENDENTE: o aniversário chegou e ninguém decidiu. ADIADO: alguém adiou até `adiadoAte`. EM_BREVE: vem chegando (o mês seguinte ou "Avisar antes") */
  situacao: "PENDENTE" | "ADIADO" | "EM_BREVE";
  aniversario: Competencia;
  /** 0 enquanto falta o percentual (`falta`) */
  percentual: number;
  valorAtual: number;
  valorNovo: number;
  adiadoAte: string | null;
  indice: string | null;
  /** O contrato está sem reajuste anual ligado, mas alguém já informou o percentual deste aniversário: não toca o sino */
  semRegra: boolean;
  /** O que impede de aplicar (RENOVACAO: nenhuma cobrança do aniversário em diante cabe na vigência) */
  falta: "PERCENTUAL" | "RENOVACAO" | "ACEITE" | null;
  aplicavel: boolean;
  /** A 1ª cobrança que sai com o valor novo; null = nenhuma dentro da vigência (o contrato termina antes) */
  valeDesde: Competencia | null;
  /** As competências do aniversário em diante já cobradas no valor antigo (a diferença não é cobrada sozinha) */
  jaCobradas: Competencia[];
  carta: { em: string; email: string | null } | null;
  aceite: { em: string; nome: string | null } | null;
  exigeAceite: boolean;
};

const indice = (c: Competencia) => c.ano * 12 + (c.mes - 1);

type ContaDoAniversario = Pick<ContratoReajuste, "reajusteMesAniversario" | "dataInicio" | "reajusteDataBase">;

/** De onde contam os 12 meses: a data-base; sem ela, o início */
function inicioDe(c: Pick<ContratoReajuste, "dataInicio" | "reajusteDataBase">): Competencia {
  const k = chaveDiaCivil(c.reajusteDataBase || c.dataInicio);
  return { ano: Number(k.slice(0, 4)), mes: Number(k.slice(5, 7)) };
}

/** O mês de aniversário: o da data-base; sem ela, o do contrato; sem ele, o mês do início */
export function mesAniversarioDe(c: ContaDoAniversario): number {
  const m = c.reajusteDataBase ? null : c.reajusteMesAniversario;
  return m && m >= 1 && m <= 12 ? m : inicioDe(c).mes;
}

/** O 1º aniversário com pelo menos 12 meses de contrato (ou da data-base) */
export function primeiroAniversario(c: ContaDoAniversario): Competencia {
  const ini = inicioDe(c);
  const mes = mesAniversarioDe(c);
  let ano = ini.ano;
  while (indice({ ano, mes }) - indice(ini) < 12) ano++;
  return { ano, mes };
}

/** O aniversário mais recente que já chegou (mês de hoje incluído), ou null se o 1º ainda não chegou */
export function aniversarioDevido(c: ContaDoAniversario, hoje: Competencia): Competencia | null {
  const primeiro = primeiroAniversario(c);
  if (indice(hoje) < indice(primeiro)) return null;
  const mes = primeiro.mes;
  return { ano: hoje.mes >= mes ? hoje.ano : hoje.ano - 1, mes };
}

/** O próximo aniversário depois do mês de hoje */
export function proximoAniversario(c: ContaDoAniversario, hoje: Competencia): Competencia {
  const primeiro = primeiroAniversario(c);
  if (indice(primeiro) > indice(hoje)) return primeiro;
  const mes = primeiro.mes;
  return { ano: hoje.mes < mes ? hoje.ano : hoje.ano + 1, mes };
}

/** O percentual que a sugestão usa: só o percentual fixo, maior que zero */
export function percentualDe(c: Pick<ContratoReajuste, "reajusteIndice" | "reajustePercentual">): number | null {
  if (c.reajusteIndice !== "PERCENTUAL_FIXO") return null;
  const p = Number(c.reajustePercentual);
  return Number.isFinite(p) && p > 0 ? p : null;
}

/** Valor reajustado, em centavos inteiros (sem erro de ponto flutuante) */
export const valorReajustado = (valor: number, percentual: number) => round2((Math.round(valor * 100) * (100 + percentual)) / 10_000);

/** O limite do percentual (o mesmo do CA) */
export const PERCENTUAL_MAXIMO = 99.99;
/** O percentual digitado vale? O índice de 12 meses pode ser negativo (IGP-M): o valor do contrato diminui */
export const percentualVale = (p: number) => Number.isFinite(p) && p !== 0 && Math.abs(p) <= PERCENTUAL_MAXIMO;
export const MSG_PERCENTUAL = "Informe um percentual entre -99,99 e 99,99, diferente de zero.";

/**
 * O valor novo do contrato: o que os itens somam depois do percentual em cada um (é o que fica gravado). Com quantidade
 * maior que 1 o centavo do valor unitário muda a soma: a prévia, a carta e a cobrança usam a mesma conta.
 */
export function valorNovoDe(c: Pick<ContratoReajuste, "valorMensal" | "itens" | "desconto">, percentual: number): number {
  const alvo = valorReajustado(Number(c.valorMensal), percentual);
  return c.itens?.length ? reajustarItens(c.itens, c.desconto ?? { tipo: null, valor: null }, alvo).liquido : alvo;
}

/** O contrato entra na conta do reajuste? (ativo, chave ligada e com valor; qualquer índice) */
export function reajusteSugerivel(c: ContratoReajuste): boolean {
  return c.status === "ATIVO" && !!c.reajusteAtivo && Number(c.valorMensal) > 0;
}

/**
 * A 1ª competência de cobrança que o reajuste do aniversário alcança. Na cobrança vencida (referência ANTERIOR), a
 * parcela descreve o período de antes: a de janeiro cobra dezembro e ainda sai no valor antigo.
 */
export function inicioDoReajuste(c: Pick<ContratoReajuste, "periodicidade" | "intervaloMeses" | "nfseReferencia">, aniversario: Competencia): Competencia {
  return c.nfseReferencia === "ANTERIOR" ? somarMeses(aniversario.ano, aniversario.mes, passoCobranca(c)) : aniversario;
}
const maior = (a: Competencia, b: Competencia) => (indice(a) >= indice(b) ? a : b);
/** De que competência em diante as previsões levam o valor novo: a do aniversário, nunca um mês que já passou */
export const desdeDoReajuste = (c: Pick<ContratoReajuste, "periodicidade" | "intervaloMeses" | "nfseReferencia">, aniversario: Competencia, aplicadoEm: Competencia) =>
  maior(inicioDoReajuste(c, aniversario), aplicadoEm);

/** Onde o reajuste aplicado começa, guardado com ele quando veio junto da renovação (`itensAntes.desde`) */
export type ReajusteGravado = { data: Date; anoReferencia: number | null; mesReferencia: number | null; itensAntes?: unknown };
const desdeGravado = (r: { itensAntes?: unknown }): Competencia | null => {
  const d = (r.itensAntes as { desde?: Competencia } | null | undefined)?.desde;
  return d && Number.isInteger(d.ano) && d.mes >= 1 && d.mes <= 12 ? { ano: d.ano, mes: d.mes } : null;
};
/**
 * Os anos de aniversário já decididos. O reajuste que começou com a vigência nova decide todos até ela: o de maio de 2026
 * aplicado na renovação de maio de 2027 não deixa o de 2027 pedir outro aumento no mesmo mês.
 */
export function anosDecididos(reajustes: readonly { anoReferencia?: number | null; mesReferencia?: number | null; itensAntes?: unknown }[]): number[] {
  return reajustes.flatMap((r) => {
    if (typeof r.anoReferencia !== "number") return [];
    const desde = desdeGravado(r), ultimo = desde && r.mesReferencia ? (r.mesReferencia <= desde.mes ? desde.ano : desde.ano - 1) : r.anoReferencia;
    return Array.from({ length: Math.max(1, ultimo - r.anoReferencia + 1) }, (_, i) => r.anoReferencia! + i);
  });
}
/** De que competência em diante as cobranças levam o valor deste reajuste; null = avulso, do mês em que foi aplicado em diante */
export function desdeDoAplicado(r: ReajusteGravado, c: Pick<ContratoReajuste, "periodicidade" | "intervaloMeses" | "nfseReferencia">): Competencia | null {
  const gravado = desdeGravado(r);
  if (gravado || !r.anoReferencia || !r.mesReferencia) return gravado;
  const p = partesBR(r.data);
  return desdeDoReajuste(c, { ano: r.anoReferencia, mes: r.mesReferencia }, { ano: p.ano, mes: p.mes + 1 });
}

/**
 * A 1ª cobrança da vigência nova: a que a vigência de agora (até `fimAtual`) não alcança. Na cobrança vencida, a seguinte:
 * a primeira ainda descreve o período de antes.
 */
function inicioDaVigenciaNova(c: ContratoReajuste, fimAtual: string): Competencia {
  const inicio = new Date(c.dataInicio), fim = new Date(`${fimAtual.slice(0, 10)}T00:00:00.000Z`), passo = passoCobranca(c);
  const mesDoFim = { ano: Number(fimAtual.slice(0, 4)), mes: Number(fimAtual.slice(5, 7)) };
  for (let n = 0; n <= passo; n++) {
    const m = somarMeses(mesDoFim.ano, mesDoFim.mes, n);
    if (contratoCobraNaCompetencia(inicio, null, m.ano, m.mes, passo) && !contratoCobraNaCompetencia(inicio, fim, m.ano, m.mes, passo)) return inicioDoReajuste(c, m);
  }
  return somarMeses(mesDoFim.ano, mesDoFim.mes, 1);
}

/** A 1ª cobrança com o valor novo: dentro da vigência, na periodicidade do contrato e ainda não cobrada */
export function primeiraComValorNovo(c: ContratoReajuste, desde: Competencia): Competencia | null {
  const cobradas = new Set((c.cobradas ?? []).map(indice));
  const inicio = new Date(c.dataInicio), fim = c.dataFim ? new Date(c.dataFim) : null;
  // Dois anos à frente ou, de mais de um ano em mais de um ano, um período inteiro
  for (let n = 0; n <= Math.max(24, passoCobranca(c)); n++) {
    const m = somarMeses(desde.ano, desde.mes, n);
    if (!cobradas.has(indice(m)) && contratoCobraNaCompetencia(inicio, fim, m.ano, m.mes, passoCobranca(c))) return m;
  }
  return null;
}

const chaveHoje = (h: HojeReajuste) => `${h.ano}-${String(h.mes).padStart(2, "0")}-${String(h.dia).padStart(2, "0")}`;
const diasAte = (de: HojeReajuste, ate: Competencia) => Math.round((Date.UTC(ate.ano, ate.mes - 1, 1) - Date.UTC(de.ano, de.mes - 1, de.dia)) / 86_400_000);

/** Quantos meses antes do aniversário o reajuste já pode ser aplicado (valendo do aniversário em diante) */
export const MESES_DE_ANTECEDENCIA = 1;

/**
 * A sugestão de reajuste do contrato hoje (null = nada a mostrar).
 * `decididos`: os anos de aniversário que já têm decisão (aplicado ou dispensado).
 * O contrato "Sem reajuste" não aparece, a menos que alguém já tenha informado o percentual deste aniversário.
 */
export function sugestaoReajuste(c: ContratoReajuste, decididos: Iterable<number>, hoje: HojeReajuste): SugestaoReajuste | null {
  if (c.status !== "ATIVO" || !(Number(c.valorMensal) > 0)) return null;
  const semRegra = !c.reajusteAtivo;
  const anos = new Set(decididos);
  const preparo = (a: Competencia) => c.preparos?.find((p) => p.ano === a.ano) ?? null;
  const devido = aniversarioDevido(c, hoje);
  if (devido && !anos.has(devido.ano) && (!semRegra || preparo(devido)?.percentual)) {
    const adiado = c.reajusteAdiadoAte ? chaveDiaCivil(c.reajusteAdiadoAte) : null;
    if (adiado && adiado > chaveHoje(hoje)) return montar("ADIADO", devido, adiado);
    return montar("PENDENTE", devido, null);
  }
  const proximo = proximoAniversario(c, hoje);
  if (anos.has(proximo.ano) || (semRegra && !preparo(proximo)?.percentual)) return null;
  const dias = c.reajusteNotificarDias ?? 0;
  const avisado = !semRegra && c.reajusteNotificar && dias > 0 && diasAte(hoje, proximo) <= dias;
  return indice(proximo) - indice(hoje) <= MESES_DE_ANTECEDENCIA || avisado ? montar("EM_BREVE", proximo, null) : null;

  function montar(situacao: SugestaoReajuste["situacao"], aniversario: Competencia, adiadoAte: string | null): SugestaoReajuste {
    const p = preparo(aniversario);
    const valorAtual = Number(c.valorMensal);
    const percentual = p?.percentual || (semRegra ? 0 : percentualDe(c) ?? 0);
    const valorNovo = percentual ? valorNovoDe(c, percentual) : valorAtual;
    const mesmo = (v: number | null | undefined) => v != null && Math.round(v * 100) === Math.round(valorNovo * 100);
    // Carta e aceite valem para o valor que mostravam: mudou o percentual ou o contrato, é preciso outra carta e outro aceite
    const carta = p?.cartaEm && mesmo(p.cartaValorNovo) ? { em: p.cartaEm, email: p.cartaEmail } : null;
    const aceite = p?.aceiteEm && mesmo(p.aceiteValorNovo) ? { em: p.aceiteEm, nome: p.aceiteNome } : null;
    const exigeAceite = !!c.reajusteExigeAceite;
    const inicio = inicioDoReajuste(c, aniversario);
    const valeDesde = primeiraComValorNovo(c, desdeDoReajuste(c, aniversario, hoje));
    const falta = !percentual ? "PERCENTUAL" : !valeDesde ? "RENOVACAO" : exigeAceite && !aceite ? "ACEITE" : null;
    return {
      situacao, aniversario, percentual, valorAtual, valorNovo, adiadoAte,
      indice: p?.indice ?? (semRegra ? null : c.reajusteIndice), semRegra, falta,
      aplicavel: !falta && indice(aniversario) - indice(hoje) <= MESES_DE_ANTECEDENCIA,
      valeDesde,
      jaCobradas: (c.cobradas ?? []).filter((m) => indice(m) >= indice(inicio)).sort((a, b) => indice(a) - indice(b)),
      carta, aceite, exigeAceite,
    };
  }
}

/**
 * O aniversário que o percentual digitado decide quando o contrato não tem reajuste previsto: o do mês que vem e, com menos
 * de 12 meses, o primeiro, se a vigência chega nele. null = vale da cobrança deste mês em diante.
 */
function aniversarioSemPrevisao(c: ContratoReajuste, decididos: Iterable<number>, hoje: Competencia): Competencia | null {
  const proximo = proximoAniversario(c, hoje);
  if (new Set(decididos).has(proximo.ano)) return null;
  if (indice(proximo) - indice(hoje) <= MESES_DE_ANTECEDENCIA) return proximo;
  return !aniversarioDevido(c, hoje) && primeiraComValorNovo(c, desdeDoReajuste(c, proximo, hoje)) ? proximo : null;
}

/**
 * O que o percentual digitado alcança: o aniversário que ele decide (ou nenhum) e a 1ª cobrança com o valor novo.
 * `fimAtual` ("AAAA-MM-DD"): renovando junto, o fim da vigência de agora. O valor novo começa na vigência nova, e o
 * aniversário que chega até ela já fica decidido. Com menos de 12 meses, continua esperando o primeiro aniversário.
 */
export function alcanceDoPercentual(c: ContratoReajuste, decididos: readonly number[], hoje: HojeReajuste, fimAtual?: string | null) {
  const s = sugestaoReajuste(c, decididos, hoje), nova = fimAtual ? inicioDaVigenciaNova(c, fimAtual) : null;
  let aniversario = s && indice(s.aniversario) - indice(hoje) <= MESES_DE_ANTECEDENCIA ? s.aniversario : aniversarioSemPrevisao(c, decididos, hoje);
  if (nova && !aniversario) {
    const proximo = proximoAniversario(c, hoje);
    if (!decididos.includes(proximo.ano) && indice(proximo) <= indice(nova)) aniversario = proximo;
  }
  const doAniversario = aniversario ? desdeDoReajuste(c, aniversario, hoje) : { ano: hoje.ano, mes: hoje.mes };
  const desde = nova ? maior(nova, doAniversario) : doAniversario;
  return { aniversario, desde, valeDesde: primeiraComValorNovo(c, desde) };
}

/** O alcance nas palavras da janela: a cobrança que estreia o valor novo (null = a deste mês) e o aniversário decidido */
export type AlcanceNaJanela = { cobranca: string | null; aniversario: string | null };
export function alcanceNaJanela(c: ContratoReajuste, decididos: readonly number[], hoje: HojeReajuste, fimAtual?: string | null): AlcanceNaJanela {
  const { aniversario, valeDesde } = alcanceDoPercentual(c, decididos, hoje, fimAtual);
  return {
    cobranca: valeDesde && indice(valeDesde) > indice(hoje) ? textoCompetencia(valeDesde) : null,
    aniversario: aniversario && textoCompetencia(aniversario),
  };
}

/** Os contratos com reajuste ligado e, entre eles, o próximo aniversário (para a tela vazia não mandar ligar o que já está ligado) */
export type ResumoReajustesLigados = { ligados: number; proximo: { numero: string; aniversario: Competencia } | null };

export function resumoReajustesLigados(contratos: readonly (ContratoReajuste & { numero: string })[], hoje: Competencia): ResumoReajustesLigados {
  const ligados = contratos.filter(reajusteSugerivel);
  const proximo = ligados
    .map((c) => ({ numero: c.numero, aniversario: proximoAniversario(c, hoje) }))
    .sort((a, b) => indice(a.aniversario) - indice(b.aniversario) || a.numero.localeCompare(b.numero))[0] ?? null;
  return { ligados: ligados.length, proximo };
}

/** A segunda linha da tela vazia de "Reajustes a aplicar" */
export function textoSemReajusteParaDecidir(r: ResumoReajustesLigados): string {
  if (!r.ligados || !r.proximo) return "Ligue “Reajuste anual” no contrato (aba Gestão), com o índice.";
  const quantos = r.ligados === 1 ? "1 contrato tem reajuste anual ligado" : `${r.ligados} contratos têm reajuste anual ligado`;
  return `${quantos}. O próximo aniversário é o do ${r.proximo.numero}, em ${textoCompetencia(r.proximo.aniversario)}: ele aparece aqui quando chegar.`;
}

/** "5%" / "4,5%" / "4,125%" */
export const textoPercentual = (p: number) => `${p.toLocaleString("pt-BR", { maximumFractionDigits: 3 })}%`;
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "mar/2027" */
export const textoCompetencia = (c: Competencia) => `${MESES_CURTOS[c.mes - 1]}/${c.ano}`;

/** "IPCA" / "IGP-M" / "Percentual fixo"; null = o contrato não tem índice */
export const textoIndice = (i: string | null | undefined) => (i ? LABELS_INDICE_REAJUSTE[i] ?? i : null);

/** "jan/2027" · "jan e fev/2027" · "dez/2026, jan/2027 e fev/2027" */
export function textoCompetencias(cs: readonly Competencia[]): string {
  if (cs.length === 2 && cs[0].ano === cs[1].ano) return `${MESES_CURTOS[cs[0].mes - 1]} e ${textoCompetencia(cs[1])}`;
  const t = cs.map(textoCompetencia);
  return t.length > 1 ? `${t.slice(0, -1).join(", ")} e ${t[t.length - 1]}` : t[0] ?? "";
}

/** A diferença dos meses já cobrados no valor antigo, em reais: só informação, nunca vira cobrança sozinha */
export const diferencaJaCobrada = (s: Pick<SugestaoReajuste, "jaCobradas" | "valorAtual" | "valorNovo">) =>
  s.jaCobradas.length * (Math.round(s.valorNovo * 100) - Math.round(s.valorAtual * 100)) / 100;

/** "jan/2027 já cobrada no valor antigo: diferença de R$ 50,00, não cobrada." ("" = nenhum mês). Índice negativo: cobrada a mais */
export function textoJaCobradas(s: Pick<SugestaoReajuste, "jaCobradas" | "valorAtual" | "valorNovo">): string {
  if (!s.jaCobradas.length) return "";
  const dif = diferencaJaCobrada(s), n = s.jaCobradas.length;
  const quais = n > 3 ? `${n} cobranças (${textoCompetencia(s.jaCobradas[0])} a ${textoCompetencia(s.jaCobradas[n - 1])})` : textoCompetencias(s.jaCobradas);
  return `${quais} já ${n === 1 ? "cobrada" : "cobradas"} no valor antigo${dif ? `: diferença de ${formatarMoeda(Math.abs(dif))}, ${dif > 0 ? "não cobrada" : "cobrada a mais"}` : ""}.`;
}

/** A pergunta da sugestão: "Contrato CT-1 faz aniversário em mar/2027 — aplicar reajuste de 5% (R$ 1.200,00 → R$ 1.260,00)?" */
export function textoSugestao(numero: string, s: Pick<SugestaoReajuste, "aniversario" | "percentual" | "valorAtual" | "valorNovo">): string {
  return `Contrato ${numero} faz aniversário em ${textoCompetencia(s.aniversario)} — aplicar reajuste de ${textoPercentual(s.percentual)} (${formatarMoeda(s.valorAtual)} → ${formatarMoeda(s.valorNovo)})?`;
}
