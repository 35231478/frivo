/**
 * A MEDIÇÃO dita na fala do técnico (puro: a leitura sem IA e o filtro da resposta da IA usam o mesmo).
 *
 * Um número só vira medição com a grandeza ("corrente", "pressão") ou a unidade ("amperes", "psi") dita junto. Hora,
 * data, quantidade, número de sala, telefone, dinheiro, modelo, dado da peça, faixa e valor ideal nunca viram medição.
 * Na dúvida (dois valores, dois itens possíveis), não há valor: o item fica em branco.
 * O texto chega normalizado (contar › normalizarFala): sem acento, minúsculo, números em algarismos.
 */

/* ───────── Unidades ───────── */

const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const UNIDADE_FALADA: [RegExp, string][] = [
  [/^(?:psi|libras?|pe ?esse ?i)\b/, "psi"], [/^(?:bar|bares)\b/, "bar"], [/^(?:kpa|quilopascal)\b/, "kPa"], [/^(?:mpa)\b/, "MPa"],
  [/^(?:kgf|quilos? por centimetro)\b/, "kgf/cm²"], [/^(?:graus? celsius|graus?|°c|c)\b/, "°C"], [/^(?:fahrenheit|°f|f)\b/, "°F"],
  [/^(?:kelvin|k)\b/, "K"], [/^(?:amperes?|amper|amperagem|amps?|a)\b/, "A"], [/^(?:volts?|v)\b/, "V"], [/^(?:hertz|hz)\b/, "Hz"],
  [/^(?:por cento|%)/, "%"], [/^(?:milimetros?|mm)\b/, "mm"], [/^(?:pascal|pa)\b/, "Pa"], [/^(?:quilowatts?|kw)\b/, "kW"],
  [/^(?:quilos?|kg)\b/, "kg"], [/^(?:gramas?|g)\b/, "g"], [/^(?:microns?|micra|mic(?:ro)?metros? de mercurio|[µμu]mhg)\b/, "µmHg"],
  [/^(?:metros? cubicos?(?: por hora)?|m[3³]\/h)/, "m³/h"], [/^(?:metros?|m)\b/, "m"], [/^(?:microfarads?|[µμu]f)\b/, "µF"],
];
/** A letra sozinha ("6 a", "12 c") só é unidade no fim do trecho ou antes de "no compressor": "13 a corrente" não é 13 A */
const LETRA_SOZINHA = /^(?:a|c|f|k|v|m|g)(?:$|[,;)]|\s+(?:no|na|nos|nas|do|da|e|ok|com)\b)/;

/** A unidade dita logo depois do número ("120 psi", "12 graus") */
export function unidadeFalada(depois: string): string | null {
  const t = depois.trimStart();
  if (/^[a-z](?![a-z0-9])/.test(t) && !LETRA_SOZINHA.test(t)) return null;
  for (const [re, u] of UNIDADE_FALADA) if (re.test(t)) return u;
  return null;
}
export const mesmaUnidade = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && sem(a).replace(/[^a-z0-9%]/g, "") === sem(b).replace(/[^a-z0-9%]/g, "");

/* ───────── Grandezas ───────── */

type Familia = "corrente" | "tensao" | "pressao" | "temperatura" | "diferenca" | "massa" | "outra";
const DA_UNIDADE: Record<string, Familia> = {
  A: "corrente", V: "tensao", psi: "pressao", bar: "pressao", kPa: "pressao", MPa: "pressao", Pa: "pressao", "kgf/cm²": "pressao",
  "°C": "temperatura", "°F": "temperatura", K: "diferenca", kg: "massa", g: "massa",
};
/** A palavra que diz a grandeza. "Corretiva", "voltar" e "pressostato" não dizem */
const PALAVRA: [RegExp, Familia][] = [
  [/\b(?:correntes?|ampera\w*|amper)\b/g, "corrente"], [/\b(?:tensao|tensoes|voltagem|voltagens)\b/g, "tensao"],
  [/\b(?:pressao|pressoes|succao|descarga)\b/g, "pressao"],
  [/\b(?:super ?-?aquecimento|sub ?-?resfriamento|delta ?t|diferenca de temperatura)\b/g, "diferenca"],
  [/\b(?:temperaturas?|insuflamento|insuflando)\b/g, "temperatura"],
  [/\b(?:vazao|vacuo|comprimento|umidade|rotacao|potencia|frequencia|capacitancia|resistencia|horimetro|velocidade|espessura)\b/g, "outra"],
];
/** De qual parte é a medição: o trecho que fala da descarga não responde a sucção */
const PARTES: Partial<Record<Familia, [string, RegExp][]>> = {
  pressao: [["succao", /\bsuccao\b/], ["descarga", /\bdescarga\b/], ["teste", /\b(?:estanqueidade|nitrogenio|teste de pressao)\b/], ["agua", /\bagua\b/]],
  temperatura: [
    ["saida", /\b(?:insufla\w+|saida|saindo)\b/], ["entrada", /\b(?:retorno|entrada|entrando)\b/], ["agua", /\bagua\b/], ["camara", /\bcamaras?\b/],
    ["ambiente", /\b(?:ambiente|rua|la fora|extern[oa])\b/], ["setpoint", /\bset ?-?point\b/],
  ],
  corrente: [["compressor", /\bcompressor(?:es)?\b/], ["ventilador", /\b(?:ventilador(?:es)?|ventoinha|helice)\b/], ["bomba", /\bbombas?\b/]],
  diferenca: [["super", /\bsuper ?-?aquecimento\b/], ["sub", /\bsub ?-?resfriamento\b/], ["agua", /\bagua\b/]],
};
/** "Baixa" e "alta" só dizem a parte quando sucção e descarga não foram ditas */
const PARTE_POPULAR: [string, RegExp][] = [["succao", /\bbaixa\b/], ["descarga", /\balta\b/]];

export interface ItemMedido { texto: string; unidade: string | null; grandeza?: string | null }
const PARTES_DA_GRANDEZA: Record<string, string[]> = { SUCCAO: ["succao"], DESCARGA: ["descarga"], INSUFLAMENTO: ["saida"], RETORNO: ["entrada"], CORRENTE_COMPRESSOR: ["compressor"], CORRENTE_VENTILADORES: ["ventilador"] };

const palavrasDaGrandeza = (t: string) => PALAVRA.flatMap(([re, familia]) => [...t.matchAll(re)].map((m) => ({ pos: m.index, familia }))).sort((a, b) => a.pos - b.pos);
function familiaDoItem(item: ItemMedido): Familia {
  const t = sem(item.texto);
  if (palavrasDaGrandeza(t).some((p) => p.familia === "diferenca")) return "diferenca";
  const u = item.unidade?.trim();
  const daUnidade = u ? Object.entries(DA_UNIDADE).find(([k]) => mesmaUnidade(k, u))?.[1] : undefined;
  return daUnidade ?? palavrasDaGrandeza(t)[0]?.familia ?? "outra";
}
function partesDitas(t: string, familia: Familia): string[] {
  const ditas = (PARTES[familia] ?? []).filter(([, re]) => re.test(t)).map(([n]) => n);
  if (familia === "pressao" && !ditas.includes("succao") && !ditas.includes("descarga")) ditas.push(...PARTE_POPULAR.filter(([, re]) => re.test(t)).map(([n]) => n));
  return ditas;
}
const partesDoItem = (item: ItemMedido, familia: Familia) => [...partesDitas(sem(item.texto), familia), ...(PARTES_DA_GRANDEZA[item.grandeza ?? ""] ?? [])];

/** Diferença de temperatura: K e °C são a mesma coisa */
export const unidadeEquivalente = (item: ItemMedido, u: string) => mesmaUnidade(item.unidade, u)
  || (["K", "°C"].includes(u) && ["K", "°C"].includes(item.unidade ?? "") && familiaDoItem(item) === "diferenca");

/* ───────── Os números da fala ───────── */

const MES = "janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";
const LUGAR = "sala|quarto|apto|ap|apartamento|bloco|andar|loja|box|setor|torre|galpao|predio|casa|numero|num|n[ºo°]?|maquina|aparelho|equipamento|unidade|split|tag|qr|os|codigo|modelo|serie|patrimonio|ramal|telefone|fone|celular|whats\\w*|zap|contato|ligar|cep|rua|avenida|km|nota|pedido|protocolo|contrato|pmoc|r|gas";
const ANTES = {
  hora: /\b(?:as|das|pelas|horario|hora)\s*$|\d\s*(?:h|horas?|:)\s*(?:e\s+)?$|\b(?:as|das|pelas)\s+\d{1,2}\s+e\s+$/,
  data: /\bdia\s*$|\d\/$/,
  dinheiro: /(?:r\$|\b(?:custa|custou|custava|cobrei|paguei|cobrado|cobrou))\s*(?:de\s+|por\s+)?$/,
  /** Só vale contra o número sem a unidade: "até 125 psi" é medição, "até 4" não */
  solto: new RegExp(`\\b(?:ate|desde|umas|em torno das|valor|preco|orcamento|${LUGAR})(?:\\s+(?:de|e|do|da|n[ºo°]?|numero))?\\s*[-:]?\\s*$`),
  faixa: /\bentre\s+$|\bentre\s+\d+(?:,\d+)?(?:\s+\S+)?\s+e\s+$|\d(?:\s+[a-z°%]+)?\s+(?:a|ou|ate)\s+$|\d\s*-\s*$/,
  lista: /\d\s+$/,
};
const DEPOIS = {
  hora: /^\s*(?:h\b|h\d|hs\b|hrs?\b|horas?\b|:\d|min\b|minutos?\b|segundos?\b|dias?\b|semanas?\b|mes(?:es)?\b|anos?\b|(?:da|de) (?:manha|tarde|noite|madrugada)\b|em ponto\b)/,
  data: new RegExp(`^\\s*(?:/\\d|(?:de |do )?(?:${MES})\\b)`),
  dinheiro: /^\s*(?:reais|real|contos?|pilas?|mil)\b/,
  faixa: /^(?:\s*[a-z°%]+)?\s+(?:a|ou|ate|para)\s+\d|^\s*-\s*\d/,
  lista: /^\s+\d/,
};
const FLUIDO = /^(?:134|22|32|290|404|407|410|507|600)$/;
/** O dado gravado na peça não é leitura: "disjuntor de 25 amperes", "capacitor de 440 volts" */
const PECA = /\b(?:disjuntor|contatora?|capacitor|fusivel|cabo|transformador|trafo|rele|fonte|bobina|tomada|valvula|botija|cilindro|regulador)(?:e?s)?\b(?!.*\b(?:disjuntor|contatora?|capacitor|fusivel|cabo|transformador|trafo|rele|fonte|bobina|tomada|valvula|botija|cilindro|regulador)(?:e?s)?\b)(.*)$/;
const LEITURA = /\b(?:deu|deram|ficou|ficaram|marcou|marcando|bateu|puxando|puxa|medi|medindo|medido|mediu|leu|lendo|subiu|baixou|caiu|foi|esta|estava|com)\b/;
const MAQUINA_DE = /\b(?:compressor|motor|ventilador|split|maquina|aparelho|equipamento|condensadora|evaporadora|ar)\s+(?:e\s+(?:de\s+)?|de\s+)$/;
const IDEAL = /\b(?:ideal|deveria|devia|tem que|tinha que|era para|nominal|recomendad\w+|esperad\w+|fabricante|etiqueta|maxim[oa]|minim[oa]|limite)\b/;
const AJUSTE = /\b(?:controle|termostato|programei|programad\w+|regulei|regulad\w+|ajustei|configurei|set ?-?point)\b/;
/** O que pode vir depois do número sem unidade. Outra palavra é o que ele conta: "2 compressores", "3 vezes" */
const SEGUE = /^\s*(?:$|[,;)]|(?:ok|normal|certinho|certo|bom|boa|no|na|nos|nas|do|da|com|depois|antes|agora|ainda|hoje|e|esta|ficou|dentro|mas|que|mesmo|de (?:succao|descarga|baixa|alta|corrente|amperagem|pressao|tensao|insuflamento|retorno|temperatura))\b)/;
const PISTA = /\b(?:correntes?|amperagem|tensao|voltagem|pressao|succao|descarga|baixa|alta|temperatura|insuflamento|retorno|entrada|saida|super ?-?aquecimento|sub ?-?resfriamento|compressor|ventilador(?:es)?)\b/;

interface Numero { valor: number; unidade: string | null; pos: number; fim: number; verbo: boolean }

/** Os números do trecho que podem ser leitura de instrumento (sem hora, data, sala, telefone, dinheiro…) */
function numerosPossiveis(t: string): Numero[] {
  const saida: Numero[] = [];
  for (const m of t.matchAll(/(?<![a-z0-9,.])\d+(?:,\d+)?(?!\d)/g)) {
    const pos = m.index, fim = pos + m[0].length, antes = t.slice(0, pos), depois = t.slice(fim);
    const unidade = unidadeFalada(depois), porExtenso = !!unidade && !/^\s*[a-z](?![a-z])/.test(depois);
    if (ANTES.hora.test(antes) || ANTES.data.test(antes) || ANTES.dinheiro.test(antes) || ANTES.faixa.test(antes) || ANTES.lista.test(antes)) continue;
    if (DEPOIS.hora.test(depois) || DEPOIS.data.test(depois) || DEPOIS.dinheiro.test(depois) || DEPOIS.faixa.test(depois) || DEPOIS.lista.test(depois)) continue;
    if (m[0].length >= 6 || (FLUIDO.test(m[0]) && (/^\s?[ac]\b/.test(depois) || /\b(?:r|gas)\s*-?$/.test(antes)))) continue;
    if (!porExtenso && ANTES.solto.test(antes)) continue;
    const peca = PECA.exec(antes);
    if (peca && !LEITURA.test(peca[1]) && !palavrasDaGrandeza(peca[1]).length) continue;
    if (MAQUINA_DE.test(antes) && !palavrasDaGrandeza(antes).length) continue;
    if (!unidade) {
      if (/^(?:19|20)\d\d$/.test(m[0])) continue;
      if (!SEGUE.test(depois) && !(PISTA.test(antes) && new RegExp(`^\\s*(?:a |o |e )?${PISTA.source}`).test(depois))) continue;
      // "compressor 2", "fase 1": o número pequeno pode ser o nome dele
      if (/^[1-4]$/.test(m[0]) && /\b(?:compressor|ventilador|motor|fase|circuito|condensadora|evaporadora|estagio)\s+$/.test(antes)) continue;
    }
    const negativo = /(?:^|\s)-$/.test(antes) || (/\bmenos\s+$/.test(antes) && !/\b(?:mais ou|pelo|ao) menos\s+$/.test(antes));
    const valor = Number(m[0].replace(",", ".")) * (negativo ? -1 : 1);
    saida.push({ valor, unidade, pos, fim, verbo: /\b(?:deu|deram|ficou|ficaram|marcou|marcando|bateu|puxando|leu|foi|para|em|com|esta|estava)\s+(?:de\s+|em\s+|para\s+|uns\s+)?-?$/.test(antes) });
  }
  return saida;
}

/** As leituras de um fragmento: "sucção 118 descarga 320" são duas; "6 amperes no compressor e 1,2 no ventilador" também */
export function separarLeituras(t: string): string[] {
  const nums = numerosPossiveis(t);
  const cortes: number[] = [];
  for (let i = 0; i + 1 < nums.length; i++) {
    const a = nums[i], b = nums[i + 1], de = a.fim, meio = t.slice(de, b.pos);
    const familias = [a, b].map((n) => (n.unidade ? DA_UNIDADE[n.unidade] : null));
    const pista = PISTA.exec(meio), e = /\s+e\s+/.exec(meio);
    if (!pista && !(familias[0] && familias[1] && familias[0] !== familias[1])) continue;
    if (e) cortes.push(de + e.index);
    // "118 na sucção 310 na descarga": a pista é do número de antes
    else if (!pista || /^\s*(?:[a-z°%]+\s+)?(?:de|da|do|na|no)\s/.test(meio)) cortes.push(b.pos);
    else cortes.push(de + pista.index);
  }
  return [...cortes, t.length].map((fim, i) => t.slice(i ? cortes[i - 1] : 0, fim).replace(/^\s*e\s+/, "").trim()).filter(Boolean);
}

/* ───────── A leitura de um item ───────── */

export interface Leitura {
  /** O trecho fala desta medição (com valor ou não) */
  cita: boolean;
  /** null = em branco: não foi dito, ou há dúvida */
  valor: number | null;
  unidade: string | null;
}
const NADA: Leitura = { cita: false, valor: null, unidade: null };

/** O valor do item no trecho. `frase` = a frase inteira, de onde vem a grandeza quando o trecho só diz a parte ("alta 300") */
export function lerMedicao(t: string, item: ItemMedido, frase = t): Leitura {
  const familia = familiaDoItem(item), ditas = palavrasDaGrandeza(t), daFrase = new Set(palavrasDaGrandeza(frase).map((p) => p.familia));
  const unidadesDaFrase = new Set(numerosPossiveis(frase).flatMap((n) => (n.unidade && DA_UNIDADE[n.unidade] ? [DA_UNIDADE[n.unidade]] : [])));
  const doItem = partesDoItem(item, familia), partes = partesDitas(t, familia);
  // a parte de outro item ("descarga" para a sucção) e a diferença de temperatura no lugar da temperatura
  if (partes.some((p) => !doItem.includes(p))) return NADA;
  const dif = ditas.some((p) => p.familia === "diferenca");
  if ((familia === "diferenca") !== dif && (familia === "diferenca" || familia === "temperatura")) return NADA;
  const dita = ditas.some((p) => p.familia === familia && (familia !== "outra" || sem(item.texto).includes(t.slice(p.pos).split(/\s/)[0])));
  const soDaFrase = !ditas.length && partes.length > 0 && ((daFrase.size === 1 && daFrase.has(familia)) || (!daFrase.size && unidadesDaFrase.size === 1 && unidadesDaFrase.has(familia)));
  const citaSem: Leitura = { cita: dita, valor: null, unidade: null };
  if (IDEAL.test(t) || (familia === "temperatura" && AJUSTE.test(t) && !doItem.includes("setpoint"))) return citaSem;
  const literal = item.unidade ? sem(item.unidade).trim() : null;
  const servem = numerosPossiveis(t).flatMap((n) => {
    if (n.unidade) {
      const f = DA_UNIDADE[n.unidade] ?? "outra";
      const serve = f === familia ? f !== "outra" || mesmaUnidade(n.unidade, item.unidade) : familia === "diferenca" && f === "temperatura";
      return serve ? [n] : [];
    }
    if (literal && new RegExp(`^\\s*${literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z])`).test(t.slice(n.fim))) return [{ ...n, unidade: item.unidade }];
    // sem unidade: a grandeza mais perto, antes do número (ou depois dele), tem de ser a do item
    const perto = [...ditas].reverse().find((p) => p.pos < n.pos) ?? ditas[0];
    return (perto ? perto.familia === familia && dita : soDaFrase) ? [n] : [];
  });
  const fortes = servem.filter((n) => n.unidade), comVerbo = servem.filter((n) => n.verbo);
  const melhores = fortes.length ? fortes : comVerbo.length ? comVerbo : servem;
  // "6, 7 amperes", "6 e 7": dois valores seguidos para o mesmo item (ou um decimal mal transcrito)
  const seguidos = servem.some((n, i) => i > 0 && n.valor !== servem[i - 1].valor && /^\s*,?\s*(?:e\s+)?$/.test(t.slice(servem[i - 1].fim, n.pos)));
  if (seguidos || new Set(melhores.map((n) => n.valor)).size !== 1) return citaSem;
  return { cita: true, valor: melhores[0].valor, unidade: melhores[0].unidade };
}

/** O número de uma pergunta numérica do formulário que não é medição ("Quantos filtros?"): um só, e nunca hora, data… */
export function numeroDaPergunta(t: string): number | null {
  const nums = [...t.matchAll(/(?<![a-z0-9,.])\d+(?:,\d+)?(?!\d)/g)].filter((m) => {
    const antes = t.slice(0, m.index), depois = t.slice(m.index + m[0].length);
    return m[0].length < 6 && !(["hora", "data", "dinheiro", "solto", "faixa", "lista"] as const).some((k) => ANTES[k].test(antes))
      && !(["hora", "data", "dinheiro", "faixa", "lista"] as const).some((k) => DEPOIS[k].test(depois));
  }).map((m) => Number(m[0].replace(",", ".")));
  return new Set(nums).size === 1 ? nums[0] : null;
}
/** A unidade diz uma grandeza medida (pressão, temperatura, corrente, tensão) */
export const perguntaDeMedicao = (texto: string, unidade: string | null) => familiaDoItem({ texto, unidade }) !== "outra";

/* ───────── As medições ditas, sem checklist ───────── */

const NOME_DA_PARTE: Record<string, string> = {
  succao: "de sucção", descarga: "de descarga", teste: "de teste", saida: "de saída", entrada: "de entrada", compressor: "do compressor", ventilador: "do ventilador", bomba: "da bomba", camara: "da câmara",
  agua: "da água", ambiente: "ambiente",
};
const NOME_DA_FAMILIA: Partial<Record<Familia, string>> = { corrente: "corrente", tensao: "tensão", pressao: "pressão", temperatura: "temperatura", diferenca: "diferença de temperatura" };
/** As grandezas sem família: a palavra e a unidade, se dita, têm de ser dela ("vácuo de 300 mícrons") */
const OUTRAS: [RegExp, string, string[]][] = [[/\bvacuo\b/, "vácuo", ["µmHg"]], [/\bvazao\b/, "vazão", ["m³/h"]], [/\bumidade\b/, "umidade", ["%"]], [/\bcapacitancia\b/, "capacitância", ["µF"]]];
const daFamilia = (n: Numero): Familia | undefined => (n.unidade ? DA_UNIDADE[n.unidade] ?? "outra" : undefined);

/** As leituras de instrumento que a fala traz ("corrente 6,2 A", "pressão de sucção 118"), para avisar que não foram lançadas. O peso não entra: é o gás usado */
export function medicoesDitas(fala: string): string[] {
  const ditas = fala.split(/[;\n]|\.(?!\d)/).flatMap((frase) => {
    // "Baixa 118 e alta 310 psi", "pressões, baixa 118 e alta 300": a grandeza dita uma vez vale para a parte que veio sem ela
    const daFrase = new Set([...palavrasDaGrandeza(frase).map((p) => p.familia), ...numerosPossiveis(frase).flatMap((n) => daFamilia(n) ?? [])].filter((x) => NOME_DA_FAMILIA[x]));
    const unica = daFrase.size === 1 ? [...daFrase][0] : undefined;
    return frase.split(/,(?!\d)/).flatMap(separarLeituras).flatMap((t) => {
      if (IDEAL.test(t) || AJUSTE.test(t)) return [];
      const palavras = palavrasDaGrandeza(t), outra = OUTRAS.find(([re]) => re.test(t));
      return numerosPossiveis(t).flatMap((n) => {
        const valor = `${n.valor.toLocaleString("pt-BR")}${n.unidade ? ` ${n.unidade}` : ""}`, daUnidade = daFamilia(n);
        const perto = ([...palavras].reverse().find((p) => p.pos < n.pos) ?? palavras[0])?.familia;
        if (outra && perto === "outra") return !n.unidade || outra[2].includes(n.unidade) ? [`${outra[1]} ${valor}`] : [];
        // "Delta T de 11 graus": a palavra diz mais que a unidade
        const familia = perto === "diferenca" && (!daUnidade || daUnidade === "temperatura") ? perto : daUnidade ?? perto ?? (unica && partesDitas(t, unica).length ? unica : undefined);
        const nome = familia && NOME_DA_FAMILIA[familia];
        if (!nome) return [];
        const partes = partesDitas(t, familia);
        if (familia === "diferenca") return [`${partes.includes("super") ? "superaquecimento" : partes.includes("sub") ? "sub-resfriamento" : nome} ${valor}`];
        return [[nome, ...partes.map((p) => (p === "entrada" && /\bretorno\b/.test(t) ? "de retorno" : NOME_DA_PARTE[p])).filter(Boolean), valor].join(" ")];
      });
    });
  });
  return [...new Set(ditas)];
}
