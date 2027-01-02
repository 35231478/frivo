/**
 * Frivo IA, Fase 7 — a REGRA que roda antes do modelo, sobre o texto da pergunta (puro, sem banco):
 *  - normalizarFala: tira acento, pontuação e as abreviações do celular e da voz ("hj", "q", "pra", "o s 107");
 *  - periodoDaFala: o período citado ("mês passado", "semana que vem", "dia 10", "novembro") em datas AAAA-MM-DD, com
 *    a outra leitura quando a fala é ambígua (a conversa pergunta qual, lib/ia/duvida);
 *  - numeroOsDaFala: o número da OS ou do chamado citado;
 *  - pontuarNome: quanto um nome do cadastro bate com a fala (erro de digitação, sem acento, nome parecido).
 * O resultado vira as "pistas" que o servidor junta à pergunta (lib/ia/pistas-server) e a busca tolerante das
 * ferramentas (lib/ia/nomes-server). Nada aqui decide sozinho: na dúvida, a pista manda perguntar.
 */
import { chaveDiaBR } from "@/lib/fuso";

export const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Abreviações e vícios de digitação e de voz → a palavra inteira (sempre sem acento) */
const TROCAS: Record<string, string> = {
  hj: "hoje", hje: "hoje", hoj: "hoje", amnh: "amanha", amanh: "amanha", amnha: "amanha", amaha: "amanha", onte: "ontem",
  vc: "voce", vcs: "voces", q: "que", oq: "o que", oque: "o que", pq: "porque", qdo: "quando", qnd: "quando",
  qto: "quanto", qnto: "quanto", qnt: "quanto", qt: "quanto", qtos: "quantos", qnts: "quantos", qts: "quantos", qtas: "quantas",
  ta: "esta", tao: "estao", to: "estou", tah: "esta", pra: "para", pro: "para", pros: "para os", pras: "para as",
  td: "tudo", tds: "todos", mt: "muito", mto: "muito", mts: "muitos", n: "nao", naum: "nao", nd: "nada",
  msm: "mesmo", tb: "tambem", tbm: "tambem", cmg: "comigo", dps: "depois", ngm: "ninguem", hr: "hora", hrs: "horas",
  sab: "sabado", qua: "quarta", qui: "quinta", sex: "sexta", sesta: "sexta",
  prox: "proxima", mez: "mes", nro: "numero", nr: "numero",
};

/** Palavras que não dizem nada sozinhas (artigos, preposições, vícios de fala) */
const VAZIAS = new Set([
  "a", "o", "as", "os", "um", "uma", "de", "da", "do", "das", "dos", "e", "em", "na", "no", "nas", "nos", "para", "por", "com",
  "que", "qual", "quais", "ai", "ne", "tipo", "entao", "la", "ali", "me", "eu", "meu", "minha", "esse", "essa", "este", "esta",
  "isso", "aquele", "aquela", "ja", "so", "tem", "ter", "tinha", "ver", "fala", "diz", "mostra", "manda", "ve", "olha", "oi",
  "bom", "dia", "tarde", "noite", "por", "favor", "pf", "pfv", "obrigado", "quanto", "quantos", "quantas", "como", "quando",
  "onde", "quem", "ta", "estao", "voce", "seu", "sua", "nosso", "nossa", "gente", "agente", "cliente", "clientes", "tecnico",
]);

const POR_EXTENSO: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400,
  quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700,
  oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900, mil: 1000,
};

/** A voz escreve o número por extenso ("os cento e quatro", "dia vinte"): vira dígito. "um"/"uma" sozinhos ficam. */
function numerosFalados(palavras: string[]): string[] {
  const saida: string[] = [];
  for (let i = 0; i < palavras.length; i++) {
    if (!(palavras[i] in POR_EXTENSO)) { saida.push(palavras[i]); continue; }
    let total = 0, parcial = 0, j = i, usadas = 0;
    while (j < palavras.length) {
      const p = palavras[j];
      if (p in POR_EXTENSO) {
        const v = POR_EXTENSO[p];
        if (v === 1000) { total += (parcial || 1) * 1000; parcial = 0; } else parcial += v;
        usadas++; j++;
      } else if (p === "e" && j + 1 < palavras.length && palavras[j + 1] in POR_EXTENSO && usadas > 0) j++;
      else break;
    }
    if (usadas === 1 && (palavras[i] === "um" || palavras[i] === "uma")) { saida.push(palavras[i]); continue; }
    saida.push(String(total + parcial));
    i = j - 1;
  }
  return saida;
}

/** Texto da pergunta → minúsculas, sem acento e sem pontuação, com as abreviações trocadas. "o s 107" vira "os 107". */
export function normalizarFala(texto: string): string {
  const base = semAcento(texto.toLowerCase())
    .replace(/n[º°]\s*/g, "numero ")
    .replace(/(\d)[.](\d{3})(?!\d)/g, "$1$2") // 1.000 → 1000
    .replace(/[^a-z0-9/:\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const palavras = numerosFalados(base.split(" ").flatMap((p) => (Object.hasOwn(TROCAS, p) ? TROCAS[p] : p).split(" ")));
  return palavras.join(" ")
    .replace(/\b(?:o|oh?) (?:s|esse|ss)\b(?=\s*(?:numero\s*)?\d)/g, "os")
    .replace(/\bordem de servico\b/g, "os")
    .replace(/\bordem\b(?=\s*(?:numero\s*)?\d)/g, "os")
    .replace(/\s+/g, " ")
    .trim();
}

export const palavrasDaFala = (norm: string) => norm.split(" ").filter((p) => p && !VAZIAS.has(p));

/* ───────────────────────── período ───────────────────────── */

export interface PeriodoFala {
  /** O trecho da fala que deu o período ("mes passado") */
  expressao: string;
  de: string;
  ate: string;
  /** O mês inteiro (AAAA-MM), quando o período é um mês: é o que fluxo_mes recebe */
  mes?: string;
  rotulo: string;
  /** A fala tem mais de uma leitura e o verbo não resolve: a outra ("janeiro" pode ser o que passou ou o que vem) */
  ambiguo?: OutraLeitura;
}

export type OutraLeitura = Pick<PeriodoFala, "de" | "ate" | "mes" | "rotulo">;

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DIAS_SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

const pad = (n: number) => String(n).padStart(2, "0");
const chave = (a: number, m: number, d: number) => `${a}-${pad(m)}-${pad(d)}`;
const partes = (k: string) => k.split("-").map(Number) as [number, number, number];
const somarDias = (k: string, n: number) => {
  const [a, m, d] = partes(k);
  const x = new Date(Date.UTC(a, m - 1, d + n));
  return chave(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
};
const diaDaSemana = (k: string) => { const [a, m, d] = partes(k); return new Date(Date.UTC(a, m - 1, d)).getUTCDay(); };
const ultimoDia = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();
const br = (k: string) => { const [a, m, d] = partes(k); return `${pad(d)}/${pad(m)}/${a}`; };
const intervalo = (de: string, ate: string) => (de === ate ? br(de) : `${br(de)} a ${br(ate)}`);
const distanciaDias = (a: string, b: string) => { const [x, y] = [partes(a), partes(b)]; return Math.abs(Date.UTC(x[0], x[1] - 1, x[2]) - Date.UTC(y[0], y[1] - 1, y[2])) / 86_400_000; };

function doMes(a: number, m: number, expressao: string, ambiguo?: OutraLeitura): PeriodoFala {
  const de = chave(a, m, 1), ate = chave(a, m, ultimoDia(a, m));
  return { expressao, de, ate, mes: `${a}-${pad(m)}`, rotulo: `${MESES[m - 1].replace("marco", "março")} de ${a} (${intervalo(de, ate)})`, ...(ambiguo && { ambiguo }) };
}
const semExpressao = ({ de, ate, mes, rotulo }: PeriodoFala): OutraLeitura => ({ de, ate, ...(mes && { mes }), rotulo });
function deAte(de: string, ate: string, expressao: string, ambiguo?: OutraLeitura): PeriodoFala {
  return { expressao, de, ate, rotulo: intervalo(de, ate), ...(ambiguo && { ambiguo }) };
}

/* O verbo diz se é o que passou ou o que vem: "quanto recebi em janeiro" é o janeiro passado; "o que vence em janeiro", o próximo */
const PASSOU = /\b(?:foi|foram|fui|fomos|fez|fiz|fizemos|fizeram|teve|tive|tivemos|tiveram|deu|deram|entrou|entraram|saiu|sairam|(?:receb|vend|atend|venc)(?:i|eu|emos|eram)|(?:pag|fech|gast|lucr|ganh|compr|trabalh|visit|instal|aprov|us|consert)(?:uei|ei|ou|amos|aram)|fatur(?:ei|ou|amos|aram)|troquei|trocou|trocaram|abri|abriu|abriram|conclui|concluiu|concluiram|terminou|ficou|ficaram|(?:recebid|pag|faturad|vendid|concluid|realizad|vencid|gast|aprovad|atendid)[oa]s?|passad[oa]s?)\b/;
const VEM = /\b(?:vai|vao|vou|vamos|tem (?:que|para)|entra|entram|entrar|receber|pagar|vence|vencem|vencer|vencendo|vencimento|agend(?:a|ar|e)|marca|marcar|marque|remarca|remarcar|previst[oa]s?|previsao|falta|faltam|lanca|lancar|cobra|cobrar|voltar|retornar|esta para|estao para|que vem|proxim[oa]s?)\b/;
/* Resultado, margem, vendas e comissão são do que já aconteceu ("margem de março") */
const JA_FOI = /\b(?:margem|lucro|resultado|faturamento|vendas|comissao|comissoes|desempenho)\b/;
function tempoDaFala(norm: string): "passou" | "vem" | null {
  const passou = PASSOU.test(norm) || JA_FOI.test(norm), vem = VEM.test(norm);
  return passou === vem ? null : passou ? "passou" : "vem";
}

/** "rua 15 de novembro", "avenida sete de setembro": nome de rua, e não período */
const RUA_COM_DATA = new RegExp(`\\b(rua|r|avenida|av|praca|pc|travessa|alameda|largo) (?:\\d{1,2}|[a-z]+(?: e [a-z]+)?) de (?:${MESES.join("|")})\\b`, "g");
/** "Tubo de cobre 1/4", "3/8 de polegada": a bitola do tubo não é o dia 1º de abril. "O tubo vence 1/4" continua data */
const bitola = (norm: string, m: RegExpExecArray | RegExpMatchArray) => !m[3] && /^(?:1\/[24]|3\/[48]|[57]\/8)$/.test(m[0])
  && (/\b(?:tu[bv]\w*|tb|tambem|cobre|cobe|cano|mangueira|registro|conexao|luva|curva|uniao|porca|flange)(?: (?:de|da|do|em|cobre|cobe|fino|grosso|flexivel|rigido|isolado))* $/.test(norm.slice(0, m.index)) || /^(?: de)? ?(?:pol\b|polegadas?\b|")/.test(norm.slice(m.index! + m[0].length)));

/**
 * O período citado na fala (já normalizada), no fuso de Brasília. Semana = segunda a domingo, como a Agenda e a lista
 * de contas. Sem período na fala: null (vale o padrão de cada ferramenta).
 */
export function periodoDaFala(fala: string, agora: Date): PeriodoFala | null {
  const norm = fala.replace(RUA_COM_DATA, "$1"), p = periodoBruto(norm, agora);
  if (!p || p.de !== p.ate) return p;
  // "até sexta", "até dia 20", "até amanhã": de hoje até o dia (não só o dia)
  const hoje = chaveDiaBR(agora);
  const i = norm.indexOf(p.expressao);
  if (i > 0 && p.de > hoje && /\bate (?:o |a |na |no |dia )?$/.test(norm.slice(Math.max(0, i - 10), i))) {
    return { ...deAte(hoje, p.ate, `ate ${p.expressao}`), ...(p.ambiguo && { ambiguo: p.ambiguo }) };
  }
  return p;
}

function periodoBruto(norm: string, agora: Date): PeriodoFala | null {
  const hoje = chaveDiaBR(agora);
  const [ah, mh, dh] = partes(hoje);
  const segunda = somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7));
  const tempo = tempoDaFala(norm);
  /** Entre a leitura que passou e a que vem: o verbo decide; sem verbo, `natural` (se houver); senão, a mais perto com a outra ao lado */
  const escolher = <K extends string>(passou: K, vem: K, natural: K | null, distancias: [number, number]): { usado: K; outro?: K } => {
    if (tempo === "passou") return { usado: passou };
    // "a receber de novembro" em dezembro: o verbo aponta para a frente, mas o mês acabou de passar
    if (tempo) return natural === passou && passou !== vem ? { usado: vem, outro: passou } : { usado: vem };
    if (natural) return { usado: natural };
    return distancias[1] < distancias[0] ? { usado: vem, outro: passou } : { usado: passou, outro: vem };
  };
  const tem = (re: RegExp) => re.exec(norm)?.[0];
  let x: string | undefined;

  // datas explícitas: "de 01/12 a 10/12", "10/12/2026", "10/12"
  const dataRe = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;
  const datas = [...norm.matchAll(dataRe)].filter((m) => !bitola(norm, m)).map((m) => {
    const d = Number(m[1]), mes = Number(m[2]);
    if (m[3]) return { k: chave(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), mes, d), txt: m[0] };
    // sem o ano: o verbo decide ("vencimento 15/01" em dezembro é o janeiro que vem); sem verbo, a deste ano quando é a mais perto
    const neste = chave(ah, mes, d);
    const passou = neste <= hoje ? neste : chave(ah - 1, mes, d), vem = neste >= hoje ? neste : chave(ah + 1, mes, d);
    const dist: [number, number] = [distanciaDias(passou, hoje), distanciaDias(vem, hoje)];
    const { usado, outro } = escolher(passou, vem, neste === (dist[1] < dist[0] ? vem : passou) ? neste : null, dist);
    return { k: usado, txt: m[0], ...(outro && { ambiguo: { de: outro, ate: outro, rotulo: br(outro) } }) };
  }).filter((d) => { const [a, m, dd] = partes(d.k); return m >= 1 && m <= 12 && dd >= 1 && dd <= ultimoDia(a, m); });
  if (datas.length >= 2) return deAte(datas[0].k, datas[1].k, `${datas[0].txt} a ${datas[1].txt}`);
  if (datas.length === 1) return deAte(datas[0].k, datas[0].k, datas[0].txt, datas[0].ambiguo);

  if ((x = tem(/\bultimos? (\d{1,3}) dias\b/))) { const n = Number(/\d+/.exec(x)![0]); return deAte(somarDias(hoje, -(n - 1)), hoje, x); }
  if ((x = tem(/\bproximos? (\d{1,3}) dias\b/))) { const n = Number(/\d+/.exec(x)![0]); return deAte(hoje, somarDias(hoje, n - 1), x); }
  if ((x = tem(/\bdepois de amanha\b/))) { const k = somarDias(hoje, 2); return deAte(k, k, x); }
  if ((x = tem(/\bamanha\b/))) { const k = somarDias(hoje, 1); return deAte(k, k, x); }
  if ((x = tem(/\bontem\b/))) { const k = somarDias(hoje, -1); return deAte(k, k, x); }
  if ((x = tem(/\b(?:semana passada|ultima semana|semana anterior)\b/))) return deAte(somarDias(segunda, -7), somarDias(segunda, -1), x);
  if ((x = tem(/\b(?:semana que vem|proxima semana|semana seguinte)\b/))) return deAte(somarDias(segunda, 7), somarDias(segunda, 13), x);
  if ((x = tem(/\b(?:mes passado|ultimo mes|mes anterior)\b/))) return mh === 1 ? doMes(ah - 1, 12, x) : doMes(ah, mh - 1, x);
  if ((x = tem(/\b(?:mes que vem|proximo mes|mes seguinte)\b/))) return mh === 12 ? doMes(ah + 1, 1, x) : doMes(ah, mh + 1, x);
  if ((x = tem(/\b(?:ate o |no )?fim do mes\b/))) return deAte(hoje, chave(ah, mh, ultimoDia(ah, mh)), x);
  if ((x = tem(/\b(?:ano passado)\b/))) return deAte(chave(ah - 1, 1, 1), chave(ah - 1, 12, 31), x);
  // "no ano", "do ano": o ano corrente (o "ano que vem" fica sem período)
  if ((x = tem(/\b(?:esse|este|neste|nesse|desse|deste|no|do) ano\b(?! que vem)|\bano todo\b/))) return deAte(chave(ah, 1, 1), chave(ah, 12, 31), x);

  // de um mês a outro ("de outubro a dezembro", "outubro e novembro de 2026")
  const doisRe = new RegExp(`\\b(${MESES.join("|")})(?: de (\\d{4}))? (?:a|ate|e) (${MESES.join("|")})(?: de (\\d{4}))?\\b`);
  const dois = doisRe.exec(norm);
  if (dois && dois[1] !== dois[3]) {
    const m1 = MESES.indexOf(dois[1]) + 1, m2 = MESES.indexOf(dois[3]) + 1;
    const faixa = (fim: number) => { const a1 = dois[2] ? Number(dois[2]) : m1 > m2 ? fim - 1 : fim; return deAte(chave(a1, m1, 1), chave(fim, m2, ultimoDia(fim, m2)), dois[0]); };
    if (dois[4]) return faixa(Number(dois[4]));
    if (dois[2]) return faixa(Number(dois[2]) + (m1 > m2 ? 1 : 0));
    const passou = m2 <= mh ? ah : ah - 1;
    const { usado, outro } = escolher(String(passou), String(passou + 1), (mh - m2 + 12) % 12 <= 3 ? String(passou) : null, [(mh - m2 + 12) % 12, (m2 - mh + 12) % 12]);
    return { ...faixa(Number(usado)), ...(outro && { ambiguo: semExpressao(faixa(Number(outro))) }) };
  }

  // nome do mês, com ou sem ano ("novembro", "em janeiro de 2027")
  const mesRe = new RegExp(`\\b(${MESES.join("|")})(?: de (\\d{4}))?\\b`);
  const mm = mesRe.exec(norm);
  if (mm) {
    const m = MESES.indexOf(mm[1]) + 1;
    if (mm[2]) return doMes(Number(mm[2]), m, mm[0]);
    if (m === mh) return doMes(ah, m, mm[0]);
    // sem ano: o verbo decide; sem verbo, o que acabou de passar (até 3 meses) é o natural; os outros têm duas leituras
    const antes = m < mh ? ah : ah - 1, depois = m > mh ? ah : ah + 1;
    const distAntes = (mh - m + 12) % 12, distDepois = (m - mh + 12) % 12;
    const { usado, outro } = escolher(String(antes), String(depois), distAntes <= 3 ? String(antes) : null, [distAntes, distDepois]);
    return doMes(Number(usado), m, mm[0], outro ? semExpressao(doMes(Number(outro), m, "")) : undefined);
  }

  if ((x = tem(/\b(?:esse|este|neste|nesse|desse|deste|do|no) mes\b|\bmes atual\b|\bmes corrente\b/))) return doMes(ah, mh, x);
  if ((x = tem(/\b(?:essa|esta|nessa|nesta|dessa|desta|da|na|a) semana\b|\bsemana atual\b|\bsemana ate agora\b/))) return deAte(segunda, somarDias(segunda, 6), x);
  if ((x = tem(/\bhoje\b/))) return deAte(hoje, hoje, x);

  // "dia 10": o deste mês; se já passou faz mais de uma semana e o verbo não diz, pode ser o do mês que vem
  if ((x = tem(/\bdia (\d{1,2})\b/))) {
    const d = Number(/\d+/.exec(x)![0]);
    if (d >= 1 && d <= 31) {
      const neste = d <= ultimoDia(ah, mh) ? chave(ah, mh, d) : null;
      const [ap, mp] = mh === 12 ? [ah + 1, 1] : [ah, mh + 1];
      const [aa, ma] = mh === 1 ? [ah - 1, 12] : [ah, mh - 1];
      const proximo = d <= ultimoDia(ap, mp) ? chave(ap, mp, d) : null;
      const anterior = d <= ultimoDia(aa, ma) ? chave(aa, ma, d) : null;
      if (neste && d === dh) return deAte(neste, neste, x);
      const passou = d < dh ? neste : anterior, vem = d > dh ? neste : proximo;
      if (!passou || !vem) { const k = passou ?? vem; return k ? deAte(k, k, x) : null; }
      const { usado, outro } = escolher(passou, vem, neste && (d > dh || dh - d <= 7) ? neste : null, [distanciaDias(passou, hoje), distanciaDias(vem, hoje)]);
      return deAte(usado, usado, x, outro ? { de: outro, ate: outro, rotulo: br(outro) } : undefined);
    }
  }

  // dia da semana: "na sexta" = a próxima (ou hoje); "sexta passada" e "quanto entrou na sexta" = a anterior.
  // "segunda via", "segunda visita" não são o dia
  const dsRe = new RegExp(`\\b(${DIAS_SEMANA.join("|")})(?:-feira)?(?: feira)?( passada| que vem)?\\b(?! (?:via|visita|parcela|vez|opcao|etapa)\\b)`);
  const ds = dsRe.exec(norm);
  if (ds) {
    const alvo = DIAS_SEMANA.indexOf(ds[1]);
    const atual = diaDaSemana(hoje);
    if (ds[2]?.includes("passada")) { const k = somarDias(hoje, -(((atual - alvo + 7) % 7) || 7)); return deAte(k, k, ds[0]); }
    if (!ds[2] && tempo === "passou") { const k = somarDias(hoje, -((atual - alvo + 7) % 7)); return deAte(k, k, ds[0]); }
    const k = somarDias(hoje, ds[2]?.includes("vem") ? (((alvo - atual + 7) % 7) || 7) : (alvo - atual + 7) % 7);
    return deAte(k, k, ds[0]);
  }
  return null;
}

/* ───────────────────────── OS ───────────────────────── */

/** O número da OS ou do chamado citado ("os 107", "ordem 107", "chamado chm-12", "OS-2026-0107") */
export function numeroOsDaFala(norm: string): string | null {
  const longo = /\bos-(\d{4})-(\d{1,6})\b/.exec(norm);
  if (longo) return `OS-${longo[1]}-${longo[2]}`;
  const chm = /\b(?:chamado|chm)\s*(?:numero\s*)?-?\s*(\d{1,9})\b/.exec(norm);
  if (chm) return `CHM-${chm[1]}`;
  const os = /\bos\s*(?:numero\s*)?-?\s*(\d{1,9})\b/.exec(norm);
  return os ? os[1] : null;
}

/* ───────────────────────── nomes parecidos ───────────────────────── */

/** Palavras de tipo de negócio: sozinhas não identificam ninguém ("o hospital", "a padaria") */
const GENERICAS = new Set([
  "ltda", "me", "mei", "epp", "sa", "s/a", "eireli", "cia", "comercio", "servicos", "servico", "industria", "empresa", "grupo",
  "hospital", "clinica", "escola", "colegio", "padaria", "panificadora", "mercado", "supermercado", "condominio", "residencial",
  "edificio", "restaurante", "lanchonete", "loja", "lojas", "academia", "igreja", "hotel", "pousada", "posto", "farmacia",
  "drogaria", "centro", "shopping", "instituto", "associacao", "consultorio", "laboratorio", "distribuidora", "atacadao",
  "filial", "matriz", "unidade", "sede", "predio", "bloco", "torre", "ii", "iii", "iv",
]);

/** As palavras que identificam um nome do cadastro (sem acento, sem as de ligação) */
export function palavrasDoNome(nome: string) {
  return normalizarFala(nome).split(" ").filter((p) => p.length > 1 && !VAZIAS.has(p) && !["de", "da", "do", "das", "dos"].includes(p));
}

/** Distância de edição (Levenshtein), com corte: acima de `max` devolve max + 1 */
export function distancia(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let antes = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const linha = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      linha[j] = Math.min(antes[j] + 1, linha[j - 1] + 1, antes[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      menor = Math.min(menor, linha[j]);
    }
    if (menor > max) return max + 1;
    antes = linha;
  }
  return antes[b.length];
}

/** Duas letras vizinhas fora de ordem ("calra", "pelna"): um erro de digitação só */
const trocouDuas = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
};

/** Quanto uma palavra da fala bate com uma do nome: 1 igual, 0,8 com um erro de digitação, 0,6 apelido/começo; 0 não bate */
export function baterPalavra(fala: string, nome: string): number {
  if (fala === nome) return 1;
  if (fala.length >= 4 && nome.length >= 4 && (distancia(fala, nome, 1) <= 1 || trocouDuas(fala, nome))) return 0.8;
  if (fala.length >= 6 && nome.length >= 6 && distancia(fala, nome, 2) <= 2) return 0.7;
  if (fala.length >= 4 && nome.startsWith(fala)) return 0.6;
  return 0;
}

export interface Batida { pontos: number; palavras: number; todas: boolean; trecho: string[] }

/**
 * Quanto um nome do cadastro aparece na fala. Conta as palavras do nome que a fala tem (com erro de digitação ou sem
 * acento). Vale quando a fala tem todas as palavras que identificam o nome, ou duas delas, ou uma bem marcada (6+
 * letras, que não seja tipo de negócio). null = não bate.
 */
export function pontuarNome(falaNorm: string, nome: string, o: { pessoa?: boolean } = {}): Batida | null {
  const doNome = palavrasDoNome(nome);
  if (!doNome.length) return null;
  const fala = falaNorm.split(" ").filter((p) => p.length > 1);
  let pontos = 0, primeiroIgual = false;
  const trecho: string[] = [];
  const marcantes: string[] = [];
  for (const pn of doNome) {
    let melhor = 0, qual = "";
    for (const pf of fala) {
      const b = baterPalavra(pf, pn);
      if (b > melhor) { melhor = b; qual = pf; }
    }
    if (melhor === 1 && pn === doNome[0]) primeiroIgual = true;
    if (melhor > 0) {
      pontos += melhor;
      trecho.push(qual);
      if (!GENERICAS.has(pn)) marcantes.push(pn);
    }
  }
  const casadas = trecho.length;
  const identificam = doNome.filter((p) => !GENERICAS.has(p));
  const todas = casadas === doNome.length;
  const vale = (todas && (identificam.length === 0 ? doNome.length >= 2 : marcantes.length > 0))
    || marcantes.length >= 2
    || (marcantes.length === 1 && marcantes[0].length >= 6 && identificam.length <= 2)
    // pessoa: o primeiro nome igual basta ("a Ana", "o Rui"), mesmo curto
    || (!!o.pessoa && primeiroIgual && doNome[0].length >= 3);
  return vale ? { pontos, palavras: casadas, todas, trecho } : null;
}

/** Entre os nomes do cadastro, os que a fala cita, melhores primeiro (os empatados no topo = ambíguo) */
export function nomesCitados<T extends { nomes: (string | null | undefined)[] }>(falaNorm: string, cadastro: T[], o: { pessoa?: boolean } = {}): { item: T; batida: Batida }[] {
  const achados: { item: T; batida: Batida }[] = [];
  for (const item of cadastro) {
    let melhor: Batida | null = null;
    for (const n of item.nomes) {
      if (!n) continue;
      const b = pontuarNome(falaNorm, n, o);
      if (b && (!melhor || b.pontos > melhor.pontos || (b.pontos === melhor.pontos && b.todas && !melhor.todas))) melhor = b;
    }
    if (melhor) achados.push({ item, batida: melhor });
  }
  return achados.sort((a, b) => Number(b.batida.todas) - Number(a.batida.todas) || b.batida.pontos - a.batida.pontos);
}

/** Os do topo: os que empatam com o melhor (mesmo "todas" e mesma pontuação, com folga de 0,05) */
export function melhores<T>(achados: { item: T; batida: Batida }[]) {
  if (!achados.length) return [];
  const topo = achados[0].batida;
  return achados.filter((a) => a.batida.todas === topo.todas && topo.pontos - a.batida.pontos < 0.05);
}

/* ───────── o nome pelo som ───────── */

/** Como a palavra soa: "presso" e "preço", "orizonte" e "horizonte", "wilson" e "vilson" ficam iguais */
const somDe = (p: string) => p.replace(/ch/g, "x").replace(/ph/g, "f").replace(/[cçsz]+/g, "s").replace(/h/g, "").replace(/y/g, "i").replace(/w/g, "v").replace(/(.)\1+/g, "$1");
const bate = (fala: string, nome: string) => baterPalavra(fala, nome) || (fala.length >= 4 && nome.length >= 4 && somDe(fala) === somDe(nome) ? 0.75 : 0);

/** Todas as palavras que a pessoa disse estão no nome (com erro de digitação ou de som) */
export function falaNoNome(fala: string, nome: string): boolean {
  const ditas = palavrasDoNome(fala);
  const doNome = normalizarFala(nome).split(" ").filter((p) => p.length > 1);
  return ditas.length > 0 && ditas.every((d) => doNome.some((n) => bate(d, n) > 0));
}
