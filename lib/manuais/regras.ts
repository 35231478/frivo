/**
 * FRIVO IA › MANUAIS DA EMPRESA: as regras puras (sem banco, sem IA). O servidor (lib/manuais/servidor.ts) e os
 * testes leem daqui.
 *
 * A resposta ao técnico NUNCA é texto gerado: é o código da tabela ou o trecho literal da página, com o documento e a
 * página. Por isso a pergunta não custa nada e não há como inventar procedimento elétrico, de gás ou de pressão. A IA
 * entra só na leitura do PDF (organizar a tabela de códigos), e cada código que ela acha é conferido contra o texto da
 * página: o que não está escrito lá não entra.
 */

/* ───────── Limites ───────── */

/** Manual de VRF e de chiller passa de 20 MB: até 50 MB, enviado em partes ao armazenamento (lib/arquivos/partes) */
export const MAX_BYTES_PDF = 50 * 1024 * 1024;
/** Cada parte: a hospedagem recusa corpo acima de 4,5 MB. O arquivo que cabe numa parte vai num pedido só. */
export const BYTES_PARTE = 3 * 1024 * 1024;
export const MAX_PARTES = Math.ceil(MAX_BYTES_PDF / BYTES_PARTE);
/** Com o armazenamento desligado ou fora do ar, o arquivo fica no banco só até este tamanho */
export const MAX_BYTES_NO_BANCO = 4 * 1024 * 1024;
/** O id do envio, criado no aparelho: reenviar a mesma parte não duplica */
export const ENVIO_VALIDO = /^[A-Za-z0-9-]{16,64}$/;
export const MAX_PAGINAS = 1000;
export const MAX_BYTES_TABELA = 512 * 1024;
export const MAX_LINHAS_TABELA = 5000;
/** Leitura pela IA: no máximo estes caracteres de páginas com códigos (o custo de cada leitura fica limitado) */
export const MAX_CARACTERES_LEITURA = 120_000;
export const MAX_PERGUNTA = 300;

/* ───────── Mensagens (problema e ação; menos de 110 caracteres) ───────── */

export const MSG = {
  pdfGrande: "Manual acima de 50 MB. Envie só o capítulo de códigos de erro ou a tabela em CSV.",
  semArmazenamento: "Arquivo acima de 4 MB não gravado: armazenamento fora do ar. Tente de novo em instantes.",
  incompleto: "O arquivo chegou incompleto. Envie de novo.",
  parou: "O envio parou no meio. Confira a internet e toque em Tentar de novo.",
  naoGravado: "Manual não gravado. Tente de novo.",
  escolha: "Escolha o arquivo do manual.",
  paginasDemais: `Manual acima de ${MAX_PAGINAS} páginas. Envie só o capítulo de códigos de erro.`,
  semTexto: "PDF sem texto (digitalizado). Envie o PDF original do fabricante ou a tabela em CSV.",
  pdfInvalido: "Arquivo não abre como PDF. Envie o PDF do manual ou a tabela em CSV.",
  tipo: "Formato não aceito. Envie o manual em PDF ou a tabela de códigos em CSV.",
  planilha: "Planilha do Excel não aceita. No Excel, use Salvar como › CSV e envie o CSV.",
  tabelaGrande: "Tabela acima de 512 KB. Divida por marca e envie em partes.",
  tabelaSemColunas: "Tabela sem as colunas código e descrição. Confira o cabeçalho do CSV.",
  tabelaVazia: "Tabela sem nenhum código. Confira o arquivo.",
  marca: "Informe a marca.",
  semManual: "Nenhum manual desta marca e modelo foi enviado.",
  naoAchou: "Os manuais enviados não trazem isto.",
  perigoso: "Elétrica, fluido refrigerante e pressão: siga só o manual do fabricante. Nada aqui foi deduzido.",
  semMarca: "Equipamento sem marca no cadastro. Corrija o cadastro para buscar o manual.",
  perguntaVazia: "Digite o código do erro ou a dúvida.",
  limiteHora: "Limite de leituras por hora atingido. Tente mais tarde ou envie a tabela em CSV.",
} as const;

/* ───────── Texto normalizado (sem acento, minúsculo) com a mesma posição do original ───────── */

/** Um caractere por caractere: a posição no texto normalizado é a mesma no original (para cortar o trecho literal) */
export function normalizarMesmaPosicao(texto: string): string {
  let out = "";
  for (const c of texto) {
    const n = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    // um caractere vira um (ou "", quando é só acento solto): mantém o tamanho em unidades de código
    const um = n.length ? n[0] : " ";
    out += c.length === 2 ? `${um} ` : um;
  }
  return out;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const soLetrasNumeros = (s: string) => semAcento(s).replace(/[^a-z0-9]+/g, "");

/* ───────── Códigos de erro ───────── */

/** "E-4", "e 4", "CH05" → "E4", "CH05" */
export function normalizarCodigo(codigo: string): string {
  return codigo.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
}

/** Refrigerante e norma não são código de erro */
const NAO_CODIGO = /^(R(22|32|134A?|290|404A?|407C?|410A?|600A?)|NBR\d+|OS\d+|BTU\d*|PMOC|NR\d+)$/;

/**
 * Os códigos citados na pergunta ("E4 neste cassete", "erro CH 05", "pisca P-1"): 1 a 3 letras e 1 a 3 dígitos,
 * com ou sem espaço ou hífen no meio; também o número sozinho depois de "erro"/"código" ("erro 43").
 */
export function codigosDaPergunta(pergunta: string): string[] {
  const out: string[] = [];
  const t = pergunta.normalize("NFD").replace(/\p{M}/gu, "");
  for (const m of t.matchAll(/(?<![A-Za-z0-9])([A-Za-z]{1,3})[\s.-]?(\d{1,3})(?![A-Za-z0-9])/g)) {
    const c = normalizarCodigo(`${m[1]}${m[2]}`);
    if (!NAO_CODIGO.test(c)) out.push(c);
  }
  for (const m of t.matchAll(/\b(?:erro|codigo|falha|alarme)\s+(?:n[ºo°.]?\s*)?(\d{1,3})\b/gi)) out.push(normalizarCodigo(m[1]));
  return [...new Set(out)].slice(0, 5);
}

/** O código aparece no texto como palavra ("E4", "E-4", "E 4"), não dentro de outro ("E41", "PE4") */
export function codigoNoTexto(codigo: string, texto: string): boolean {
  return posicaoDoCodigo(codigo, texto) >= 0;
}

/** Página com cara de tabela de códigos: dois ou mais códigos diferentes (para mandar à leitura pela IA) */
export function paginaComCodigos(texto: string): boolean {
  const achados = new Set<string>();
  for (const m of semAcento(texto).matchAll(/(?<![a-z0-9])([a-z]{1,3})[\s-]?(\d{1,3})(?![a-z0-9])/g)) {
    const c = normalizarCodigo(`${m[1]}${m[2]}`);
    if (!NAO_CODIGO.test(c)) achados.add(c);
    if (achados.size >= 2) return true;
  }
  return false;
}

/** A página fala de erro (o cabeçalho da tabela, nas línguas dos manuais que chegam) */
const FALA_DE_ERRO = /codigos? de (erro|falha|avaria|defeito)|(error|fault|failure|alarm|malfunction) codes?|codigos? de error|autodiagnostico|self.?diagnos|tabela de erros/;

/**
 * O quanto a página parece a tabela de códigos: códigos diferentes que ela traz (até 40), com peso para a que se diz de
 * erro. Num manual de 600 páginas, a leitura pela IA tem limite: vão primeiro as páginas com mais cara de tabela, e não
 * as primeiras do arquivo (que trazem modelo e especificação).
 */
export function pontosDeTabela(texto: string): number {
  const t = semAcento(texto);
  const achados = new Set<string>();
  for (const m of t.matchAll(/(?<![a-z0-9])([a-z]{1,3})[\s-]?(\d{1,3})(?![a-z0-9])/g)) {
    const c = normalizarCodigo(`${m[1]}${m[2]}`);
    if (!NAO_CODIGO.test(c)) achados.add(c);
  }
  return Math.min(achados.size, 40) + (FALA_DE_ERRO.test(t) ? 50 : 0);
}

/* ───────── O código lido pela IA só entra se estiver escrito na página ───────── */

const palavras = (s: string) => semAcento(s).split(/[^a-z0-9]+/).filter((p) => p.length >= 4);

/** A frase está na página: pelo menos 80% das palavras de 4 letras ou mais aparecem no texto */
export function fraseNaPagina(frase: string, pagina: string): boolean {
  const ps = palavras(frase);
  if (!ps.length) return soLetrasNumeros(pagina).includes(soLetrasNumeros(frase)) && soLetrasNumeros(frase).length > 0;
  const texto = new Set(palavras(pagina));
  return ps.filter((p) => texto.has(p)).length / ps.length >= 0.8;
}

export interface CodigoLido { codigo: string; descricao: string; causa: string | null; solucao: string | null; pagina: number | null }

/**
 * Confere o que a IA leu contra o texto das páginas: o código e a descrição têm de estar na página indicada; causa e
 * solução que não estão escritas lá saem (ficam vazias). O que não passa é descartado, nunca corrigido.
 */
export function conferirCodigo(c: CodigoLido, paginas: ReadonlyMap<number, string>): CodigoLido | null {
  if (c.pagina == null) return null;
  const texto = paginas.get(c.pagina);
  const codigo = normalizarCodigo(c.codigo ?? "");
  if (!texto || !codigo || NAO_CODIGO.test(codigo) || !codigoNoTexto(codigo, texto)) return null;
  const descricao = (c.descricao ?? "").trim();
  if (!descricao || !fraseNaPagina(descricao, texto)) return null;
  const conferir = (s: string | null) => (s && s.trim() && fraseNaPagina(s, texto) ? s.trim().slice(0, 1500) : null);
  return { codigo: c.codigo.trim().slice(0, 30), descricao: descricao.slice(0, 1500), causa: conferir(c.causa), solucao: conferir(c.solucao), pagina: c.pagina };
}

/* ───────── Marca e modelo ───────── */

/** A marca do manual vale para o equipamento: "LG" e "LG Electronics" sim; "LG" e "Elgin" não */
export function marcaCombina(marcaManual: string, marcaEquipamento: string | null | undefined): boolean {
  if (!marcaEquipamento) return false;
  const a = semAcento(marcaManual).split(/[^a-z0-9]+/).filter(Boolean);
  const b = semAcento(marcaEquipamento).split(/[^a-z0-9]+/).filter(Boolean);
  if (!a.length || !b.length) return false;
  const [menor, maior] = a.length <= b.length ? [a, b] : [b, a];
  return menor.every((p) => maior.includes(p));
}

/**
 * O modelo do manual vale para o equipamento. Vazio = todos os modelos da marca. Pode ter vários ("ATNQ18 / ATNQ24") e
 * vale também como início do modelo (a série "ATNQ" cobre "ATNQ24GPLE7"). Devolve a força: 2 = o modelo exato,
 * 1 = a série, 0 = a marca toda; null = não vale.
 */
export function forcaDoModelo(modeloManual: string | null | undefined, modeloEquipamento: string | null | undefined): 0 | 1 | 2 | null {
  const lista = (modeloManual ?? "").split(/[/,;|]+/).map(soLetrasNumeros).filter(Boolean);
  if (!lista.length) return 0;
  const eq = soLetrasNumeros(modeloEquipamento ?? "");
  if (!eq) return null;
  if (lista.includes(eq)) return 2;
  return lista.some((m) => m.length >= 2 && eq.startsWith(m)) ? 1 : null;
}

/* ───────── Busca por assunto (sem código) ───────── */

const PARADAS = new Set([
  "como", "qual", "quais", "onde", "quando", "para", "pra", "com", "sem", "que", "este", "esta", "neste", "nesta", "esse",
  "essa", "nesse", "nessa", "isso", "isto", "aqui", "fazer", "faco", "faço", "deve", "devo", "posso", "pode", "tem", "uma",
  "um", "dos", "das", "nos", "nas", "por", "aparelho", "equipamento", "manual", "cassete", "split", "piso", "teto", "janela",
  "ar", "condicionado", "modelo", "marca", "erro", "codigo", "código", "significa", "mostra", "aparece", "pisca", "display",
]);

/** As palavras que importam na pergunta (sem acento, 3 letras ou mais, sem as palavras de ligação) */
export function termosDaPergunta(pergunta: string): string[] {
  const t = semAcento(pergunta).split(/[^a-z0-9]+/).filter((p) => p.length >= 3 && !PARADAS.has(p));
  // radical para "limpar/limpeza", "filtro/filtros": tira até 3 letras do fim, fica com pelo menos 4
  return [...new Set(t.map((p) => (p.length >= 6 ? p.slice(0, Math.max(4, p.length - 3)) : p)))].slice(0, 8);
}

/** Quantos termos diferentes a página tem; 0 se não alcança o mínimo (todos, até 2; 2 de 3 ou mais) */
export function pontosDaPagina(texto: string, termos: readonly string[]): number {
  if (!termos.length) return 0;
  const t = normalizarMesmaPosicao(texto);
  const achados = termos.filter((p) => new RegExp(`(?<![a-z0-9])${p}`).test(t)).length;
  const minimo = termos.length <= 2 ? termos.length : Math.max(2, Math.ceil(termos.length * 0.6));
  return achados >= minimo ? achados : 0;
}

/** O trecho LITERAL da página em volta do primeiro termo achado (até ~500 caracteres, cortado em palavra) */
export function trechoDaPagina(texto: string, termos: readonly string[], tamanho = 500): string {
  const t = normalizarMesmaPosicao(texto);
  let pos = -1;
  for (const p of termos) {
    const m = new RegExp(`(?<![a-z0-9])${p}`).exec(t);
    if (m && (pos < 0 || m.index < pos)) pos = m.index;
  }
  return cortarTrecho(texto, Math.max(0, pos), tamanho);
}

/** Onde o código aparece na página ("E4", "E-4", "E 4"); -1 se não aparece */
export function posicaoDoCodigo(codigo: string, texto: string): number {
  const m = normalizarCodigo(codigo).match(/^([A-Z]*)(\d*)$/);
  if (!m || !m[0]) return -1;
  const meio = m[1] && m[2] ? "[\\s.-]?" : "";
  return normalizarMesmaPosicao(texto).search(new RegExp(`(?<![a-z0-9])${m[1].toLowerCase()}${meio}${m[2]}(?![a-z0-9])`));
}

/** O trecho LITERAL em volta da posição (cerca de 500 caracteres, cortado em palavra, com "…" onde cortou) */
export function cortarTrecho(texto: string, pos: number, tamanho = 500): string {
  let ini = Math.max(0, pos - Math.floor(tamanho / 3));
  let fim = Math.min(texto.length, ini + tamanho);
  if (ini > 0) { const e = texto.lastIndexOf(" ", ini); ini = e > 0 && ini - e < 40 ? e + 1 : ini; }
  if (fim < texto.length) { const e = texto.indexOf(" ", fim); fim = e > 0 && e - fim < 40 ? e : fim; }
  const corpo = texto.slice(ini, fim).replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return `${ini > 0 ? "… " : ""}${corpo}${fim < texto.length ? " …" : ""}`;
}

/* ───────── Assunto perigoso: elétrico, gás, pressão ───────── */

const PERIGOSO = /\b(eletric\w*|tensao|voltagem|volts?|\d+\s?v\b|corrente|amper\w*|capacitor\w*|fiac\w*|fio|fios|disjuntor\w*|curto|aterramento|choque|gas|gases|refrigerante|fluido|carga|recarg\w*|vacuo|vazamento|solda\w*|nitrogenio|pressao|psi|bar|kgf|manifold|manometro|r-?22|r-?32|r-?410a?)\b/;

/** A pergunta toca em elétrico, gás ou pressão: sem trecho do manual, a resposta diz que nada foi deduzido */
export const assuntoPerigoso = (pergunta: string) => PERIGOSO.test(semAcento(pergunta));

/* ───────── Tabela de códigos em CSV ───────── */

export interface LinhaTabela { marca: string | null; modelo: string | null; codigo: string; descricao: string; causa: string | null; solucao: string | null; linha: number }

const COLUNAS: Record<keyof Omit<LinhaTabela, "linha">, RegExp> = {
  marca: /^(marca|fabricante|brand)$/,
  modelo: /^(modelo|modelos|model|serie)$/,
  codigo: /^(codigo|cod|erro|codigo de erro|code|error|error code|alarme)$/,
  descricao: /^(descricao|defeito|significado|description|problema|mensagem)$/,
  causa: /^(causa|causas|cause|possivel causa|causa provavel)$/,
  solucao: /^(solucao|acao|o que fazer|procedimento|solution|verificar|verificacao|correcao)$/,
};

/** Separa uma linha de CSV respeitando aspas */
function campos(linha: string, sep: string): string[] {
  const out: string[] = [];
  let atual = ""; let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (aspas) {
      if (c === '"' && linha[i + 1] === '"') { atual += '"'; i++; } else if (c === '"') aspas = false; else atual += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { out.push(atual); atual = ""; } else atual += c;
  }
  out.push(atual);
  return out.map((s) => s.trim());
}

/** O texto do CSV: UTF-8 ou, quando os bytes não são UTF-8, Windows-1252 (o "Salvar como CSV" do Excel no Brasil) */
export function textoDaTabela(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/**
 * Lê a tabela de códigos (CSV com ";", "," ou tabulação; cabeçalho na primeira linha). Colunas: código e descrição
 * (obrigatórias), causa, solução, marca e modelo (opcionais: sem elas, vale a marca e o modelo do envio).
 */
export function lerTabelaCsv(texto: string): { ok: true; linhas: LinhaTabela[] } | { ok: false; erro: string } {
  const linhas = texto.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return { ok: false, erro: MSG.tabelaVazia };
  if (linhas.length > MAX_LINHAS_TABELA + 1) return { ok: false, erro: MSG.tabelaGrande };
  const cab = linhas[0];
  const sep = [";", "\t", ","].map((s) => [s, cab.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const nomes = campos(cab, sep).map((c) => semAcento(c).replace(/[^a-z ]/g, "").trim());
  const idx = Object.fromEntries(Object.entries(COLUNAS).map(([k, re]) => [k, nomes.findIndex((n) => re.test(n))])) as Record<keyof typeof COLUNAS, number>;
  if (idx.codigo < 0 || idx.descricao < 0) return { ok: false, erro: MSG.tabelaSemColunas };
  const pega = (cs: string[], k: keyof typeof COLUNAS) => (idx[k] >= 0 ? (cs[idx[k]] ?? "").trim() || null : null);
  const out: LinhaTabela[] = [];
  linhas.slice(1).forEach((l, i) => {
    const cs = campos(l, sep);
    const codigo = pega(cs, "codigo"); const descricao = pega(cs, "descricao");
    if (!codigo || !descricao || !normalizarCodigo(codigo)) return;
    out.push({
      marca: pega(cs, "marca"), modelo: pega(cs, "modelo"), codigo: codigo.slice(0, 30), descricao: descricao.slice(0, 1500),
      causa: pega(cs, "causa")?.slice(0, 1500) ?? null, solucao: pega(cs, "solucao")?.slice(0, 1500) ?? null, linha: i + 2,
    });
  });
  return out.length ? { ok: true, linhas: out } : { ok: false, erro: MSG.tabelaVazia };
}

/* ───────── A resposta ───────── */

export interface Fonte { manualId: string; nome: string; tipo: "PDF" | "TABELA"; pagina: number | null; href: string }
export interface RespostaCodigo { codigo: string; descricao: string; causa: string | null; solucao: string | null; fonte: Fonte }
export interface RespostaTrecho { texto: string; fonte: Fonte }
export interface RespostaManual {
  /** "codigo" = achou na tabela; "trecho" = achou nas páginas; "nao_achou" = há manual, mas não traz; "sem_manual" */
  tipo: "codigo" | "trecho" | "nao_achou" | "sem_manual";
  mensagem: string | null;
  codigos: RespostaCodigo[];
  trechos: RespostaTrecho[];
  /** Os manuais desta marca e modelo (para "Abrir manual" quando não achou) */
  manuais: { id: string; nome: string; href: string }[];
  /** A pergunta toca em elétrico, gás ou pressão */
  perigoso: boolean;
}

/** O endereço que abre o arquivo no ponto citado: o PDF na página ("#page=", do leitor do navegador); a tabela na linha */
export const hrefDaFonte = (manualId: string, pagina: number | null, tipo: "PDF" | "TABELA") =>
  `/api/manuais/${encodeURIComponent(manualId)}/arquivo?inline=1${!pagina ? "" : tipo === "PDF" ? `#page=${pagina}` : `&linha=${pagina}#l${pagina}`}`;

/** "Manual Cassete LG, p. 12" / "Tabela de códigos LG, linha 8" */
export const rotuloDaFonte = (f: Pick<Fonte, "nome" | "tipo" | "pagina">) =>
  f.pagina ? `${f.nome}, ${f.tipo === "TABELA" ? "linha" : "p."} ${f.pagina}` : f.nome;
