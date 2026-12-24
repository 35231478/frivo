/**
 * Previsão do CONTRATO — regras puras (sem banco), usadas pela geração das previsões, pela
 * sincronização ao editar o contrato, pelo encerramento e pelo "Gerar medições do mês".
 *
 * D1 (PR3-A): a cobrança sai a cada N meses pela PERIODICIDADE do contrato (mensal, bimestral,
 * trimestral, semestral, anual), pelo valor cadastrado (o de CADA cobrança, sem multiplicar). Uma
 * previsão por competência = o 1º mês do período. A vigência conta pela regra do aniversário (CO4).
 */
import { formatarData, formatarMoeda, LABELS_PERIODICIDADE } from "@/lib/utils";
import { hojeDiaCivil } from "@/lib/fuso";
import { ehDiaUtil } from "@/lib/dias-uteis";

/*
 * As datas do contrato são DIAS CIVIS (meia-noite UTC): a conta é toda em UTC. Com getMonth/getDate do relógio local, o
 * contrato que começa em 01/01 era lido como 31/12 em qualquer máquina no fuso do Brasil.
 */
export function addMonths(d: Date, n: number): Date { const x = new Date(d); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); return x; }
export function addDays(d: Date, n: number): Date { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; }
export function diaDoMes(ano: number, mes0: number, dia: number): Date {
  const ultimo = new Date(Date.UTC(ano, mes0 + 1, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes0, Math.min(dia, ultimo)));
}
/** Ajusta uma data que cai no fim de semana conforme o tratamento escolhido. */
export function ajustarFimDeSemana(d: Date, modo: string | null | undefined): Date {
  const wd = d.getUTCDay(); // 0=dom, 6=sáb
  if (modo === "ADIANTAR") { if (wd === 6) return addDays(d, -1); if (wd === 0) return addDays(d, -2); }
  else if (modo === "POSTERGAR") { if (wd === 6) return addDays(d, 2); if (wd === 0) return addDays(d, 1); }
  return d;
}

/**
 * FX-25: o vencimento do contrato que cai em dia não útil (sábado, domingo ou feriado nacional, como diz o campo da tela).
 * A despesa e a receita recorrentes seguem só o fim de semana, que é o que a tela delas oferece.
 */
export function ajustarDiaNaoUtil(d: Date, modo: string | null | undefined): Date {
  const passo = modo === "ADIANTAR" ? -1 : modo === "POSTERGAR" ? 1 : 0;
  if (!passo) return d;
  const util = (x: Date) => ehDiaUtil(x.toISOString().slice(0, 10));
  let dia = d;
  while (!util(dia)) dia = addDays(dia, passo);
  return dia;
}

/** D1: de quantos em quantos meses o contrato cobra. Semanal/quinzenal (da recorrência de OS) valem como mensal. */
export const MESES_POR_PERIODICIDADE: Record<string, number> = { MENSAL: 1, BIMESTRAL: 2, TRIMESTRAL: 3, SEMESTRAL: 6, ANUAL: 12 };
/** As periodicidades de nome próprio (o filtro da lista e a planilha) */
export const PERIODICIDADES_COBRANCA = ["MENSAL", "BIMESTRAL", "TRIMESTRAL", "SEMESTRAL", "ANUAL"] as const;

/** O filtro Frequência da lista: os intervalos sem nome próprio */
export const FREQUENCIA_OUTRA = "OUTRA";

/**
 * "Repetir a cada N meses ou anos" (como no Conta Azul). O intervalo de nome próprio continua só na periodicidade, com
 * `intervaloMeses` vazio (todo contrato de antes); os outros (4, 18, 24…) guardam os meses em `intervaloMeses`, que vence.
 */
export type Repeticao = { periodicidade?: string | null; intervaloMeses?: number | null };
/** Até 60 meses ou 5 anos, o mesmo limite da Nova receita (lib/financeiro/recorrencia › PASSO_MAX) */
export const PASSO_COBRANCA_MAX = 60;
/** De quantos em quantos meses o contrato cobra. É a ÚNICA leitura: ninguém deve olhar só a periodicidade */
export function passoCobranca(r: Repeticao | string | null | undefined): number {
  const c: Repeticao = typeof r === "string" ? { periodicidade: r } : r ?? {};
  return c.intervaloMeses && c.intervaloMeses >= 1 ? Math.trunc(c.intervaloMeses) : MESES_POR_PERIODICIDADE[c.periodicidade ?? ""] ?? 1;
}
type PeriodicidadeCobranca = (typeof PERIODICIDADES_COBRANCA)[number];
/** Os meses → o que se grava. No intervalo sem nome, a periodicidade guarda a de nome próprio logo abaixo (4 = trimestral) */
export function repeticaoDoPasso(meses: number): { periodicidade: PeriodicidadeCobranca; intervaloMeses: number | null } {
  const passo = Math.min(PASSO_COBRANCA_MAX, Math.max(1, Math.trunc(meses) || 1));
  const periodicidade = [...PERIODICIDADES_COBRANCA].reverse().find((p) => MESES_POR_PERIODICIDADE[p] <= passo)!;
  return { periodicidade, intervaloMeses: MESES_POR_PERIODICIDADE[periodicidade] === passo ? null : passo };
}
/**
 * O que a rota grava. A tela manda os dois campos; quem manda só a periodicidade (tela aberta antes, integração) não
 * desfaz o intervalo do contrato que continua na mesma periodicidade.
 */
export function repeticaoParaGravar<P extends string>(nova: { periodicidade: P; intervaloMeses?: number | null }, antes?: Repeticao): { periodicidade: P; intervaloMeses: number | null } {
  if (nova.intervaloMeses) return repeticaoDoPasso(nova.intervaloMeses) as { periodicidade: PeriodicidadeCobranca & P; intervaloMeses: number | null };
  const manter = nova.intervaloMeses === undefined && antes?.periodicidade === nova.periodicidade;
  return { periodicidade: nova.periodicidade, intervaloMeses: manter ? antes?.intervaloMeses ?? null : null };
}
/** "Mensal", "Anual"… ou "A cada 4 meses", "A cada 2 anos" */
export function rotuloPeriodicidade(r: Repeticao): string {
  if (!r.intervaloMeses) return LABELS_PERIODICIDADE[r.periodicidade ?? ""] ?? r.periodicidade ?? "";
  const texto = textoFrequencia(passoCobranca(r));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/**
 * D1: o valor é o de cada cobrança; no total, o equivalente em `meses` meses (trimestral de R$ 900: 300 por mês, 3.600 por
 * ano). O ano sai dos valores cheios, e não do mês já arredondado (1.000 por trimestre são 4.000 no ano, não 3.999,96).
 */
export const equivalenteEmMeses = (grupos: readonly (Repeticao & { _sum: { valorMensal: unknown } })[], meses: number) =>
  Math.round(grupos.reduce((s, g) => s + (Number(g._sum.valorMensal ?? 0) * meses) / passoCobranca(g), 0) * 100) / 100;

/** "por mês" · "a cada 3 meses" · "por ano" · "a cada 2 anos" */
export function textoFrequencia(passo: number): string {
  if (passo <= 1) return "por mês";
  if (passo === 12) return "por ano";
  if (passo % 12 === 0) return `a cada ${passo / 12} anos`;
  return `a cada ${passo} meses`;
}

export const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Soma meses a uma competência (mes 1–12) */
export function somarMeses(ano: number, mes: number, n: number): { ano: number; mes: number } {
  const t = ano * 12 + (mes - 1) + n;
  return { ano: Math.floor(t / 12), mes: (t % 12) + 1 }; // t ≥ 0 para qualquer ano real
}
/**
 * O período que a cobrança cobre: mensal "11/2026"; a cada N meses "jan–mar/2026" (ou
 * "nov/2026–jan/2027" quando vira o ano). D5: a referência ANTERIOR descreve o período de antes.
 */
export function rotuloReferencia(ano: number, mes: number, passo = 1, referencia: string | null | undefined = "CORRENTE"): string {
  const ini = referencia === "ANTERIOR" ? somarMeses(ano, mes, -Math.max(1, passo)) : { ano, mes };
  if (passo <= 1) return `${String(ini.mes).padStart(2, "0")}/${ini.ano}`;
  const fim = somarMeses(ini.ano, ini.mes, passo - 1);
  return ini.ano === fim.ano
    ? `${MESES_CURTOS[ini.mes - 1]}–${MESES_CURTOS[fim.mes - 1]}/${fim.ano}`
    : `${MESES_CURTOS[ini.mes - 1]}/${ini.ano}–${MESES_CURTOS[fim.mes - 1]}/${fim.ano}`;
}

/**
 * CO4: competências (mês/ano) cobradas pela vigência. A regra é a do aniversário:
 * um mês de referência conta enquanto o aniversário do início naquele mês for ANTERIOR
 * ao fim — assim "01/01 a 01/01 do ano seguinte" e "01/01 a 31/12" são ambos 12 meses.
 * Vigência indeterminada: 12 meses a partir de hoje.
 */
export function competenciasDoContrato(dataInicio: Date, dataFim: Date | null, hoje: Date = hojeDiaCivil(), passo = 1): { ano: number; mes: number }[] {
  const inicio = new Date(dataInicio);
  // sem fim: ~12 meses à frente (13 > 12: o anual sempre tem a próxima cobrança); de mais de um ano em mais de um ano, a
  // janela alcança um período inteiro, pelo mesmo motivo
  const fim = dataFim ? new Date(dataFim) : addMonths(hoje, Math.max(12, passo) + 1);
  const out: { ano: number; mes: number }[] = [];
  // PR4: até o fim (ou a janela de ~12 meses), por mais antigo que seja o contrato (antes: no máximo 120
  // meses a partir do início — contrato indeterminado com mais de 10 anos parava de gerar previsão)
  const limite = (fim.getUTCFullYear() - inicio.getUTCFullYear()) * 12 + (fim.getUTCMonth() - inicio.getUTCMonth()) + 1;
  for (let k = 0; k <= limite; k += Math.max(1, passo)) {
    const ref = addMonths(inicio, k); // dia 1 do mês de referência
    const aniversario = diaDoMes(ref.getUTCFullYear(), ref.getUTCMonth(), inicio.getUTCDate());
    if (aniversario >= fim) break;
    out.push({ ano: ref.getUTCFullYear(), mes: ref.getUTCMonth() + 1 });
  }
  return out;
}

/**
 * CO4 para UMA competência (mes 1–12), sem limite de anos: a mesma regra do aniversário de
 * `competenciasDoContrato`. Não cobra o mês antes do início nem o mês cujo aniversário já
 * está no fim (ou depois dele). Sem fim: cobra todo mês a partir do início.
 */
export function contratoCobraNaCompetencia(dataInicio: Date, dataFim: Date | null, ano: number, mes: number, passo = 1): boolean {
  const inicio = new Date(dataInicio);
  const k = (ano - inicio.getUTCFullYear()) * 12 + (mes - 1 - inicio.getUTCMonth());
  if (k < 0) return false;
  if (k % Math.max(1, passo) !== 0) return false; // D1: só o 1º mês de cada período cobra
  if (!dataFim) return true;
  return diaDoMes(ano, mes - 1, inicio.getUTCDate()) < new Date(dataFim);
}

/** Os campos do contrato que formam a cobrança */
export type CobrancaContrato = {
  numero: string;
  periodicidade?: string | null;
  intervaloMeses?: number | null;
  nfseReferencia?: string | null;
  dataInicio: Date;
  dataFim: Date | null;
  valorMensal: unknown;
  diaFaturamento: number | null;
  diaFixoMes: number | null;
  diaVencimento: number | null;
  tipoVencimento: string | null;
  diasAposVencimento: number | null;
  ajusteFinsDeSemana: string | null;
  /** PR2: a data da 1ª cobrança (a da competência do início); vazio = pela regra */
  primeiroVencimento?: Date | null;
} & ClassificacaoCobranca;

/** PR2 (faturamento como no CA): o que o contrato define para as contas a receber das cobranças dele */
export type ClassificacaoCobranca = {
  categoriaId?: string | null;
  centroCustoId?: string | null;
  contaBancariaId?: string | null;
  formaPagamento?: string | null;
  observacoesPagamento?: string | null;
};

/**
 * Os campos da conta a receber que vêm do contrato (previsão nova, revivida ou sincronizada). A categoria do contrato
 * vence a padrão ("Mensalidade de contrato"); o resto vazio fica vazio, como sempre foi.
 */
export function camposDaCobranca(c: ClassificacaoCobranca, categoriaPadrao: string | null) {
  return {
    categoriaId: c.categoriaId ?? categoriaPadrao,
    centroCustoId: c.centroCustoId ?? null,
    contaBancariaId: c.contaBancariaId ?? null,
    formaPagamento: (c.formaPagamento ?? null) as "BOLETO" | "PIX" | "TRANSFERENCIA" | "DINHEIRO" | "CARTAO" | "CHEQUE" | null,
    observacao: c.observacoesPagamento?.trim() || null,
  };
}

/** Mudou a classificação ou o pagamento das cobranças (as previsões abertas acompanham) */
export function mudouClassificacao(antes: ClassificacaoCobranca, depois: ClassificacaoCobranca): boolean {
  return (["categoriaId", "centroCustoId", "contaBancariaId", "formaPagamento", "observacoesPagamento"] as const)
    .some((k) => k in antes && (antes[k] ?? null) !== (depois[k] ?? null));
}

export const valorMensalDe = (c: Pick<CobrancaContrato, "valorMensal">) => (c.valorMensal == null ? 0 : Number(c.valorMensal));

/** D2: o dia de faturamento é o do contrato; sem ele, o do cliente; sem nenhum, dia 1 */
export const diaFaturamentoDe = (c: Pick<CobrancaContrato, "diaFaturamento" | "diaFixoMes" | "diaVencimento">, diaCliente?: number | null) =>
  c.diaFaturamento ?? c.diaFixoMes ?? c.diaVencimento ?? diaCliente ?? 1;

/**
 * Os dias depois do dia de faturamento. Os dias informados valem (até 0). Sem dias, vence no próprio dia, como sempre:
 * o de faturamento do contrato, o dia fixo ou de vencimento dele, ou o do cliente. Só o dia de faturamento 1 (o de
 * fábrica no cliente) não é prazo: 30 dias depois, e não o 1º dia da competência (padrão Conta Azul).
 */
export const PRAZO_PADRAO_DIAS = 30;
export function diasDoPrazo(c: Pick<CobrancaContrato, "diasAposVencimento" | "diaFaturamento" | "diaFixoMes" | "diaVencimento">, diaCliente?: number | null): number {
  if (c.diasAposVencimento != null) return c.diasAposVencimento;
  if (c.diaFaturamento == null && (c.diaFixoMes ?? c.diaVencimento) != null) return 0;
  return (c.diaFaturamento ?? diaCliente ?? 1) > 1 ? 0 : PRAZO_PADRAO_DIAS;
}

/** Vencimento da previsão de uma competência (mes 1–12): dia de faturamento + regra de vencimento + dia não útil */
export function vencimentoDaCompetencia(
  c: Omit<CobrancaContrato, "numero" | "dataInicio" | "dataFim" | "valorMensal" | "periodicidade" | "intervaloMeses"> & { dataInicio?: Date | null },
  ano: number, mes: number, diaCliente?: number | null,
): Date {
  const mes0 = mes - 1;
  // PR2: a 1ª cobrança (a competência do início) vence na data escolhida no contrato, sem ajuste de dia não útil
  if (c.primeiroVencimento && c.dataInicio) {
    const ini = new Date(c.dataInicio);
    if (ini.getUTCFullYear() === ano && ini.getUTCMonth() === mes0) return new Date(c.primeiroVencimento);
  }
  const diaFat = diaFaturamentoDe(c, diaCliente);
  const venc = c.tipoVencimento === "DIA_FIXO_MES" && c.diaFixoMes
    ? diaDoMes(ano, mes0, c.diaFixoMes)
    : addDays(diaDoMes(ano, mes0, diaFat), diasDoPrazo(c, diaCliente));
  return ajustarDiaNaoUtil(venc, c.ajusteFinsDeSemana);
}

/** Três anos: todo dia do mês cai em fim de semana ao menos uma vez */
const MESES_COMPARADOS = 36;
/**
 * A regra de vencimento dá outra data em algum mês? Compara as datas, não os campos: gravar o que já valia (os 30 dias
 * de quem fatura no dia 1, "Manter data original") não é mudança e não refaz o vencimento acertado à mão numa cobrança.
 */
function mudouRegraDeVencimento(antes: CobrancaContrato, depois: CobrancaContrato, diaCliente?: number | null): boolean {
  const ano = new Date(depois.dataInicio).getUTCFullYear();
  const data = (c: CobrancaContrato, i: number) => vencimentoDaCompetencia({ ...c, primeiroVencimento: null }, ano + Math.floor(i / 12), (i % 12) + 1, diaCliente).getTime();
  return Array.from({ length: MESES_COMPARADOS }, (_, i) => i).some((i) => data(antes, i) !== data(depois, i));
}

/** O que mudou na cobrança do contrato entre duas versões */
export function mudancasDaCobranca(antes: CobrancaContrato, depois: CobrancaContrato, diaCliente?: number | null) {
  const dia = (d: Date | null) => (d ? new Date(d).getTime() : null);
  return {
    valor: valorMensalDe(antes) !== valorMensalDe(depois),
    vencimento: mudouRegraDeVencimento(antes, depois, diaCliente)
      || dia(antes.primeiroVencimento ?? null) !== dia(depois.primeiroVencimento ?? null),
    vigencia: dia(antes.dataInicio) !== dia(depois.dataInicio) || dia(antes.dataFim) !== dia(depois.dataFim)
      || passoCobranca(antes) !== passoCobranca(depois),
  };
}

/**
 * Marca dos eventos que o CONTRATO escreve nas previsões. É por ela (e não pelo motivo, que a
 * pessoa digita no cancelamento manual) que a reativação sabe que a previsão cancelada é do
 * contrato e pode voltar — a cancelada à mão continua cancelada.
 */
export const PREFIXO_EVENTO_CONTRATO = "Pelo contrato: ";
export const eventoDoContrato = (detalhe: string | null | undefined) => !!detalhe?.startsWith(PREFIXO_EVENTO_CONTRATO);

export const motivoForaDaVigencia = (c: Pick<CobrancaContrato, "numero" | "dataInicio" | "dataFim">) =>
  `Fora da vigência do contrato ${c.numero} (${formatarData(c.dataInicio)} a ${c.dataFim ? formatarData(c.dataFim) : "sem fim"})`;
export const motivoSemValor = (numero: string) => `Contrato ${numero} sem valor mensal`;
/** A descrição da previsão/conta do contrato: "<descrição da NFS-e ou Contrato N> — Ref. <período>" */
export const descricaoDaCobranca = (c: Repeticao & { numero: string; descricaoNFSe?: string | null; nfseReferencia?: string | null }, ano: number, mes: number) =>
  `${c.descricaoNFSe?.trim() || `Contrato ${c.numero}`} — Ref. ${rotuloReferencia(ano, mes, passoCobranca(c), c.nfseReferencia)}`;
/**
 * O item do contrato na medição (e na discriminação da NFS-e). Mensal com a referência corrente:
 * "Contrato N — mensalidade" (como sempre foi). A cada N meses: "Contrato N — cobrança Ref. jan–mar/2026".
 * D5 (referência anterior): o período de antes, também no mensal ("mensalidade Ref. 10/2026").
 */
export function descricaoItemContrato(c: Repeticao & { numero: string; nfseReferencia?: string | null }, ano: number, mes: number): string {
  const passo = passoCobranca(c);
  if (passo <= 1 && c.nfseReferencia !== "ANTERIOR") return `Contrato ${c.numero} — mensalidade`;
  return `Contrato ${c.numero} — ${passo <= 1 ? "mensalidade" : "cobrança"} Ref. ${rotuloReferencia(ano, mes, passo, c.nfseReferencia)}`;
}
export const motivoForaDoPeriodo = (numero: string, passo: number) => `Contrato ${numero} cobra ${textoFrequencia(passo)}: esta competência não tem cobrança`;
export const motivoJaCoberto = (numero: string) => `Contrato ${numero}: este mês já está numa cobrança feita`;
export const detalheCancelamento = (motivo: string) => `${PREFIXO_EVENTO_CONTRATO}${motivo}. A previsão sai do Contas a Receber.`;
export const detalheReaberta = (numero: string) => `${PREFIXO_EVENTO_CONTRATO}contrato ${numero} vale de novo nesta competência. A previsão volta.`;

const chaveDia = (d: Date | string | null | undefined) => (d ? formatarData(d, "yyyy-MM-dd") : "");
const centavos = (v: unknown) => Math.round(Number(v ?? 0) * 100);

export type PrevisaoAberta = { id: string; refAno: number | null; refMes: number | null; valor: unknown; dataVencimento: Date | string | null };
export type PlanoSincronizacao = {
  atualizar: { id: string; valor?: number; dataVencimento?: Date; detalhe: string }[];
  cancelar: { id: string; motivo: string }[];
  /** Reajuste: as parcelas com valor combinado só para elas, que ficaram como estavam */
  preservadas: number;
};

/**
 * Ao editar o contrato: o que fazer com as previsões AINDA ABERTAS (PREVISTO, sem medição, sem
 * boleto — o servidor só entrega estas). Fora da vigência (ou contrato sem valor) → cancela.
 * Da competência corrente em diante → acompanha o valor e/ou o vencimento novos, só no que
 * mudou no contrato (o ajuste feito à mão numa previsão não é desfeito por outra edição).
 * Competências passadas ainda abertas ficam como estão (o mês antigo não é reprecificado).
 * `reajuste`: o valor novo só alcança as competências de `desde` em diante, e a parcela que não estava no valor anterior
 * do contrato (combinado só para ela) fica como está.
 */
export function planoSincronizacao(
  previsoes: PrevisaoAberta[],
  contrato: CobrancaContrato,
  mudou: { valor: boolean; vencimento: boolean },
  hoje: { ano: number; mes: number },
  diaCliente?: number | null,
  reajuste?: { desde: { ano: number; mes: number }; valorAnterior: number },
  /** Trocou a repetição (lib/contratos/troca-repeticao): os meses já cobertos por uma cobrança feita e as avulsas que ficam */
  troca?: { cobertos: ReadonlySet<number>; avulsos: ReadonlySet<number> },
): PlanoSincronizacao {
  const plano: PlanoSincronizacao = { atualizar: [], cancelar: [], preservadas: 0 };
  const valor = valorMensalDe(contrato);
  for (const p of previsoes) {
    if (p.refAno == null || p.refMes == null) continue; // conta antiga sem competência: não é nossa
    if (valor <= 0) { plano.cancelar.push({ id: p.id, motivo: motivoSemValor(contrato.numero) }); continue; }
    if (!contratoCobraNaCompetencia(contrato.dataInicio, contrato.dataFim, p.refAno, p.refMes)) {
      plano.cancelar.push({ id: p.id, motivo: motivoForaDaVigencia(contrato) });
      continue;
    }
    const passo = passoCobranca(contrato);
    const indice = p.refAno * 12 + p.refMes - 1;
    // A avulsa fica com o valor e o vencimento de antes: é a cobrança do ritmo antigo
    if (troca?.avulsos.has(indice)) continue;
    if (troca?.cobertos.has(indice)) { plano.cancelar.push({ id: p.id, motivo: motivoJaCoberto(contrato.numero) }); continue; }
    if (!contratoCobraNaCompetencia(contrato.dataInicio, contrato.dataFim, p.refAno, p.refMes, passo)) {
      plano.cancelar.push({ id: p.id, motivo: motivoForaDoPeriodo(contrato.numero, passo) });
      continue;
    }
    if (p.refAno * 12 + p.refMes < hoje.ano * 12 + hoje.mes) continue;
    const partes: string[] = [];
    const item: PlanoSincronizacao["atualizar"][number] = { id: p.id, detalhe: "" };
    const alcanca = !reajuste || p.refAno * 12 + p.refMes >= reajuste.desde.ano * 12 + reajuste.desde.mes;
    const combinado = !!reajuste && centavos(p.valor) !== centavos(reajuste.valorAnterior);
    if (mudou.valor && alcanca && centavos(p.valor) !== centavos(valor)) {
      if (combinado) { plano.preservadas++; continue; }
      item.valor = valor;
      partes.push(`valor ${formatarMoeda(Number(p.valor))} → ${formatarMoeda(valor)}`);
    }
    if (mudou.vencimento) {
      const venc = vencimentoDaCompetencia(contrato, p.refAno, p.refMes, diaCliente);
      if (chaveDia(p.dataVencimento) !== chaveDia(venc)) {
        item.dataVencimento = venc;
        partes.push(`vencimento ${formatarData(p.dataVencimento)} → ${formatarData(venc)}`);
      }
    }
    if (!partes.length) continue;
    item.detalhe = `${PREFIXO_EVENTO_CONTRATO}contrato ${contrato.numero} alterado — ${partes.join(" · ")}.`;
    plano.atualizar.push(item);
  }
  return plano;
}
