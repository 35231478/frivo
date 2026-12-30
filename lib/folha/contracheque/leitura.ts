/**
 * O contracheque do contador: a leitura do PDF por texto e posição, sem IA. Regras puras; quem abre o arquivo é
 * pdf-server.ts. Cada formato de contador é um MODELO: reconhece a página e lê os contracheques dela. Contador novo com
 * outro formato = mais um item em MODELOS, e nada mais muda.
 */
import { chaveTexto, type Rubrica } from "@/lib/folha/contracheque/rubricas";

/** Um texto da página, com a posição dele: x da esquerda e y de cima para baixo */
export interface Pedaco { texto: string; x: number; y: number; largura: number; altura: number }

export interface Contracheque {
  empresa: string;
  /** Só os números; null = não achado */
  cnpj: string | null;
  mensal: boolean;
  /** "AAAA-MM" */
  competencia: string | null;
  codigo: string;
  nome: string;
  cargo: string | null;
  cbo: string | null;
  /** "AAAA-MM-DD" */
  admissao: string | null;
  rubricas: Rubrica[];
  vencimentos: number | null;
  descontos: number | null;
  liquido: number | null;
  salarioBase: number | null;
  baseInss: number | null;
  baseFgts: number | null;
  fgts: number | null;
  baseIrrf: number | null;
}
export interface ModeloDeContracheque {
  id: string;
  reconhece: (pagina: readonly Pedaco[]) => boolean;
  /** As vias iguais contam uma vez */
  ler: (pagina: readonly Pedaco[]) => Contracheque[];
}

const cent = (v: number | null | undefined) => Math.round((v ?? 0) * 100);

const DINHEIRO = /^-?\d{1,3}(?:\.\d{3})*,\d{2}-?$|^-?\d+,\d{2}-?$/;
const lerDinheiro = (s: string) => (s.includes("-") ? -1 : 1) * Number(s.replace(/[-.]/g, "").replace(",", "."));

/* ───────── A posição ───────── */

const direita = (p: Pedaco) => p.x + p.largura;
const meio = (p: Pedaco) => p.x + p.largura / 2;
const mesmaLinha = (a: Pedaco, b: Pedaco) => Math.abs(a.y - b.y) <= Math.max(a.altura, b.altura) * 0.5;

/** O maior espaço entre duas palavras da mesma frase: 45% da altura ou, na letra de largura fixa, uma letra (com folga). Dois espaços já são outra coluna */
const letra = (p: Pedaco) => p.largura / p.texto.length;
const espacoDaFrase = (a: Pedaco, b: Pedaco) => Math.max(Math.max(a.altura, b.altura) * 0.45, Math.min(letra(a), letra(b)) * 1.2);

/** Junta as palavras de uma mesma frase; o valor nunca se junta ao vizinho */
export function juntarPalavras(pedacos: readonly Pedaco[]): Pedaco[] {
  const ordem = pedacos.filter((p) => p.texto.trim()).map((p) => ({ ...p, texto: p.texto.trim() })).sort((a, b) => a.y - b.y || a.x - b.x);
  const linhas: Pedaco[][] = [];
  for (const p of ordem) {
    const linha = linhas.findLast((l) => mesmaLinha(l[0], p));
    if (linha) linha.push(p); else linhas.push([p]);
  }
  return linhas.flatMap((linha) => {
    const juntos: Pedaco[] = [];
    for (const p of linha.sort((a, b) => a.x - b.x)) {
      const antes = juntos.at(-1);
      const perto = antes && p.x - direita(antes) <= espacoDaFrase(antes, p);
      if (antes && perto && !DINHEIRO.test(p.texto) && !DINHEIRO.test(antes.texto)) {
        antes.texto = `${antes.texto}${p.x - direita(antes) > 0.5 ? " " : ""}${p.texto}`;
        antes.largura = direita(p) - antes.x;
      } else juntos.push({ ...p });
    }
    return juntos;
  });
}

/** Separa as vias: iguais, uma embaixo da outra ou lado a lado. `ancora` aparece uma vez em cada via */
export function separarVias(pagina: readonly Pedaco[], ancora: RegExp): Pedaco[][] {
  const marcas = pagina.filter((p) => ancora.test(chaveTexto(p.texto)));
  if (marcas.length < 2) return [[...pagina]];
  const eixo = marcas.every((m) => mesmaLinha(m, marcas[0])) ? (p: Pedaco) => p.x : (p: Pedaco) => p.y;
  const pontos = marcas.map(eixo).sort((a, b) => a - b);
  // Quanto a via tem antes da marca: a segunda começa à mesma distância da marca dela
  const antes = pontos[0] - Math.min(...pagina.map(eixo));
  const inicios = pontos.map((p, i) => (i ? p - antes - 2 : -Infinity));
  return inicios.map((de, i) => pagina.filter((p) => eixo(p) >= de && eixo(p) < (inicios[i + 1] ?? Infinity)));
}

/** Os valores dos rótulos: na mesma linha, à direita, ou na linha de baixo, na coluna do rótulo */
function valoresDosRotulos<K extends string>(via: readonly Pedaco[], rotulos: Record<K, RegExp>): Record<K, number | null> {
  const nomes = Object.keys(rotulos) as K[];
  const achados = new Map<K, Pedaco>();
  for (const n of nomes) { const p = via.findLast((x) => rotulos[n].test(chaveTexto(x.texto))); if (p) achados.set(n, p); }
  const dinheiro = via.filter((p) => DINHEIRO.test(p.texto));
  return Object.fromEntries(nomes.map((n) => {
    const r = achados.get(n);
    if (!r) return [n, null];
    // O próximo texto da linha que não é valor fecha a coluna do rótulo
    const proximo = via.filter((p) => p !== r && mesmaLinha(p, r) && p.x > r.x && !DINHEIRO.test(p.texto) && /\p{L}/u.test(p.texto)).sort((a, b) => a.x - b.x)[0]?.x ?? Infinity;
    const aoLado = dinheiro.filter((p) => mesmaLinha(p, r) && p.x >= direita(r) - 1 && p.x < proximo).sort((a, b) => a.x - b.x)[0];
    if (aoLado) return [n, lerDinheiro(aoLado.texto)];
    const embaixo = dinheiro.filter((p) => p.y > r.y + r.altura * 0.4 && p.y - r.y <= r.altura * 4 && meio(p) >= r.x - r.altura && meio(p) < proximo).sort((a, b) => a.y - b.y || a.x - b.x)[0];
    return [n, embaixo ? lerDinheiro(embaixo.texto) : null];
  })) as Record<K, number | null>;
}

/** Cada valor na linha mais perto dele, uma vez só. O que ficou longe de todas volta em `soltos` */
function porLinha(linhas: readonly { y: number }[], valores: readonly Pedaco[], alcance: number) {
  const pares = valores.flatMap((v) => linhas.map((l, i) => ({ v, i, d: Math.abs(l.y - v.y) }))).filter((p) => p.d <= alcance).sort((a, b) => a.d - b.d);
  const daLinha = new Map<number, Pedaco>(), usados = new Set<Pedaco>();
  for (const { v, i } of pares) if (!daLinha.has(i) && !usados.has(v)) { daLinha.set(i, v); usados.add(v); }
  return { daLinha, soltos: valores.filter((v) => !usados.has(v)) };
}

/* ───────── Folha Mensal em duas vias ───────── */

const TOTAL_VENC = /^total (de |dos )?vencimentos/, TOTAL_DESC = /^total (de |dos )?descontos/;
const COLUNAS = { descricao: /^descricao/, referencia: /^ref(erencia)?$/, vencimentos: /^vencimentos$/, descontos: /^descontos$/ } as const;

function lerRubricas(via: readonly Pedaco[]): Rubrica[] | null {
  const cabecas = via.filter((p) => COLUNAS.descricao.test(chaveTexto(p.texto)));
  for (const descricao of cabecas) {
    const naLinha = (re: RegExp) => via.find((p) => re.test(chaveTexto(p.texto)) && mesmaLinha(p, descricao));
    const ref = naLinha(COLUNAS.referencia), venc = naLinha(COLUNAS.vencimentos), desc = naLinha(COLUNAS.descontos);
    if (!ref || !venc || !desc) continue;
    const fim = Math.min(...via.filter((p) => p.y > descricao.y && TOTAL_VENC.test(chaveTexto(p.texto))).map((p) => p.y));
    const corpo = via.filter((p) => p.y > descricao.y + descricao.altura * 0.6 && p.y < fim - 1);
    const linhas = corpo.flatMap((p) => {
      const m = /^(\d{1,5})(?:\s+(\D.*))?$/.exec(p.texto);
      if (!m || p.x >= descricao.x) return [];
      const nome = m[2] ?? corpo.filter((q) => q !== p && mesmaLinha(p, q) && q.x > p.x && q.x < ref.x && !DINHEIRO.test(q.texto)).sort((a, b) => a.x - b.x).map((q) => q.texto).join(" ");
      return [{ y: p.y, altura: p.altura, codigo: m[1], descricao: nome }];
    }).sort((a, b) => a.y - b.y);
    if (!linhas.length) return [];
    const passos = linhas.slice(1).map((l, i) => l.y - linhas[i].y).sort((a, b) => a - b);
    const passo = passos[Math.floor(passos.length / 2)] ?? linhas[0].altura * 1.5;
    // A coluna é a de cabeçalho mais perto: o valor fica à direita da caixa, e a referência solta sobe ou desce uma linha
    const colunas = [ref, venc, desc];
    const naColuna = (c: Pedaco) => corpo.filter((p) => /\d/.test(p.texto) && !/\p{L}{2}/u.test(p.texto) && meio(p) > (descricao.x + ref.x) / 2
      && colunas.every((o) => Math.abs(meio(p) - meio(c)) <= Math.abs(meio(p) - meio(o))));
    const v = porLinha(linhas, naColuna(venc).filter((p) => DINHEIRO.test(p.texto)), passo * 0.7);
    const d = porLinha(linhas, naColuna(desc).filter((p) => DINHEIRO.test(p.texto)), passo * 0.7);
    const r = porLinha(linhas, naColuna(ref), passo * 1.2);
    return [
      ...linhas.map((l, i) => ({
        codigo: l.codigo, descricao: l.descricao, referencia: r.daLinha.get(i)?.texto ?? null,
        vencimento: v.daLinha.has(i) ? lerDinheiro(v.daLinha.get(i)!.texto) : 0, desconto: d.daLinha.has(i) ? lerDinheiro(d.daLinha.get(i)!.texto) : 0,
      })),
      // O valor sem linha não some: entra sem código, e a soma mostra a diferença
      ...v.soltos.map((p) => ({ codigo: "", descricao: "", referencia: null, vencimento: lerDinheiro(p.texto), desconto: 0 })),
      ...d.soltos.map((p) => ({ codigo: "", descricao: "", referencia: null, vencimento: 0, desconto: lerDinheiro(p.texto) })),
    ];
  }
  return null;
}

function lerPessoa(via: readonly Pedaco[]) {
  const rotulo = via.find((p) => /^nome( do (funcionario|empregado|colaborador))?$/.test(chaveTexto(p.texto)));
  const letras = (p: Pedaco) => /\p{L}{2}/u.test(p.texto);
  const perto = rotulo
    ? via.filter((p) => letras(p) && p.y > rotulo.y + rotulo.altura * 0.4 && p.y - rotulo.y <= rotulo.altura * 3.5 && p.x < direita(rotulo) + 40 && direita(p) > rotulo.x - 40).sort((a, b) => a.y - b.y || a.x - b.x)[0]
    : undefined;
  if (!perto) return { codigo: "", nome: "", cargo: null, cbo: null };
  const junto = /^(\d{1,8})\s+(\p{L}.*)$/u.exec(perto.texto);
  const naLinha = via.filter((p) => p !== perto && mesmaLinha(p, perto));
  const codigo = junto?.[1] ?? naLinha.filter((p) => /^\d{1,8}$/.test(p.texto) && direita(p) <= perto.x + 2).sort((a, b) => b.x - a.x)[0]?.texto ?? "";
  const cbo = naLinha.map((p) => /(?:^|\s)(\d{4})-?(\d{2})(?:\s|$)/.exec(p.texto)).find(Boolean);
  const cargo = via.filter((p) => letras(p) && p.y > perto.y + perto.altura * 0.5 && p.y - perto.y <= perto.altura * 3 && Math.abs(p.x - perto.x) <= 20 && !/^admiss|^cod|^descricao/.test(chaveTexto(p.texto))).sort((a, b) => a.y - b.y)[0];
  return { codigo: codigo.replace(/^0+(?=\d)/, ""), nome: junto?.[2] ?? perto.texto, cargo: cargo?.texto ?? null, cbo: cbo ? cbo[1] + cbo[2] : null };
}

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MES_E_ANO = new RegExp(`\\b(${MESES.join("|")})(?: de |\\s*/\\s*)(\\d{4})\\b`);
/** "outubro de 2026": "2026-10" */
function competenciaNoTexto(texto: string): string | null {
  const m = MES_E_ANO.exec(texto);
  return m ? `${m[2]}-${String(MESES.indexOf(m[1]) + 1).padStart(2, "0")}` : null;
}
const DATA = /(\d{2})\/(\d{2})\/(\d{4})/;
const paraIso = (m: RegExpExecArray | null) => (m ? `${m[3]}-${m[2]}-${m[1]}` : null);
function lerAdmissao(via: readonly Pedaco[]): string | null {
  const r = via.find((p) => /^(data (de |da )?)?admiss/.test(chaveTexto(p.texto)));
  if (!r) return null;
  if (DATA.test(r.texto)) return paraIso(DATA.exec(r.texto));
  const datas = via.filter((p) => DATA.test(p.texto) && p.y >= r.y - r.altura * 0.5 && p.y - r.y <= r.altura * 3 && p.x >= r.x - 10);
  const mais = datas.sort((a, b) => (Math.abs(a.y - r.y) + Math.abs(a.x - r.x)) - (Math.abs(b.y - r.y) + Math.abs(b.x - r.x)))[0];
  return mais ? paraIso(DATA.exec(mais.texto)) : null;
}

function lerVia(via: readonly Pedaco[]): Contracheque {
  const tudo = via.map((p) => p.texto).join("\n");
  const cnpj = /\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}/.exec(tudo)?.[0].replace(/\D/g, "") ?? null;
  const topo = via.filter((p) => /\p{L}{2}/u.test(p.texto) && !/^(cnpj|folha mensal|recibo|demonstrativo)/.test(chaveTexto(p.texto))).sort((a, b) => a.y - b.y || a.x - b.x)[0];
  const totais = valoresDosRotulos(via, {
    vencimentos: TOTAL_VENC, descontos: TOTAL_DESC, liquido: /^valor liquido|^liquido a receber/,
    salarioBase: /^sal(ario)? base/, baseInss: /(contr|base).*inss|^inss.*base/, baseFgts: /base.*fgts/, fgts: /^fgts (do )?mes/, baseIrrf: /base.*irr?f/,
  });
  return {
    empresa: topo?.texto ?? "", cnpj, mensal: /\bfolha mensal\b/.test(chaveTexto(tudo)), competencia: competenciaNoTexto(chaveTexto(tudo)),
    ...lerPessoa(via), admissao: lerAdmissao(via), rubricas: lerRubricas(via) ?? [], ...totais,
  };
}

/** Duas vias da mesma pessoa com os mesmos valores são uma só */
export function semRepetidas(lidos: readonly Contracheque[]): Contracheque[] {
  const chave = (c: Contracheque) => JSON.stringify([c.codigo, chaveTexto(c.nome), c.competencia, c.vencimentos, c.descontos, c.liquido]);
  return lidos.filter((c, i) => lidos.findIndex((o) => chave(o) === chave(c)) === i);
}

/** Uma pessoa por página, em duas vias: cabeçalho, rubricas com vencimentos e descontos, totais e bases no rodapé */
const folhaMensalDuasVias: ModeloDeContracheque = {
  id: "FOLHA_MENSAL",
  reconhece: (pagina) => { const t = juntarPalavras(pagina).map((p) => chaveTexto(p.texto)); return [TOTAL_VENC, TOTAL_DESC, /^valor liquido/].every((re) => t.some((x) => re.test(x))); },
  ler: (pagina) => semRepetidas(separarVias(juntarPalavras(pagina), TOTAL_VENC).map(lerVia)),
};

export const MODELOS: readonly ModeloDeContracheque[] = [folhaMensalDuasVias];

/* ───────── A conferência ───────── */

/** Por que a página não fecha; vazio = fecha */
export function problemasDoContracheque(c: Contracheque): string[] {
  const ps: string[] = [];
  if (!c.nome || !c.codigo) ps.push("Sem o código ou o nome do colaborador.");
  if (c.vencimentos === null || c.descontos === null || c.liquido === null) return [...ps, "Sem os totais."];
  if (cent(c.vencimentos) - cent(c.descontos) !== cent(c.liquido)) ps.push("Vencimentos menos descontos não dá o líquido.");
  const soma = (k: "vencimento" | "desconto") => c.rubricas.reduce((s, r) => s + cent(r[k]), 0);
  if (soma("vencimento") !== cent(c.vencimentos) || soma("desconto") !== cent(c.descontos)) ps.push("As linhas não somam os totais.");
  return ps;
}
