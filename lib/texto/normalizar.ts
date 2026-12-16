/**
 * Padronização de digitação (casing) do Frivo — a função compartilhada, uma só.
 *
 * O dado entra em CAPS, minúsculo ou misturado; aqui vira um padrão único. É a fonte da verdade:
 * o servidor normaliza antes de gravar (criar/editar, importação em massa, lead do site) e o
 * cliente ajeita no `onBlur`. A MESMA função roda nos dois lados e na limpeza dos dados antigos,
 * para o resultado ser sempre igual (idempotente).
 *
 * Regras (08/12, QA-29: a correção conserta, não reescreve):
 * - nome          → preserva o que a pessoa digitou. Só "conserta" o texto TODO em maiúsculas ou TODO
 *                   em minúsculas: vira "Nome Próprio" (inicial de cada palavra em maiúscula; conectores
 *                   de, da, do, das, dos, e em minúscula, menos na 1ª palavra; siglas da lista curada
 *                   SIGLAS em maiúsculas, LTDA→Ltda). Em texto misto ("Júlia Compras QA", "McDonald"),
 *                   palavra com maiúscula além da 1ª letra ou com ponto fica como está; palavra toda
 *                   minúscula ganha a inicial; conector volta ao minúsculo. Não há "todo token curto em
 *                   CAPS é sigla": isso transformaria nomes curtos (Ana, Ivo) em sigla; quem precisa
 *                   de uma sigla nova a acrescenta em SIGLAS. Palavra com número ("R-410A", "12000")
 *                   fica como foi digitada, menos o gás refrigerante, sempre em maiúsculas.
 *                   Acento faltando NÃO é corrigido (erraria nome próprio).
 * - email         → minúsculo + trim.
 * - cidade/endereço → padronizarEndereco: preserva o que a pessoa digitou. Só "conserta" o texto
 *                   TODO em maiúsculas ou TODO em minúsculas (vira Nome Próprio, com as siglas de
 *                   SIGLAS_ENDERECO, as palavras só de consoantes e as iniciais com ponto, como
 *                   "C.E.", em maiúsculas). Em texto misto, palavra com maiúscula além da 1ª letra
 *                   ("JM", "BR-153") ou com ponto ("Qd.", "C.E.") fica como está; o resto só ganha
 *                   a inicial maiúscula. Dado já gravado não muda (vale ao salvar de novo).
 * - livre         → só apara espaços; NÃO mexe no casing (observações, descrições).
 * Todo campo apara espaços (começo/fim e duplicados no meio). NÃO use em senha, token, documentos
 * mascarados (CNPJ/CPF/placa) nem em campos fiscais — a origem escolhe quais campos passam por aqui.
 *
 * A empresa pode desligar a correção (Configurações › Preferências, `corrigirDigitacao`, ligada de
 * fábrica): desligada, nome, cidade e endereço só aparam espaços. Quem diz se está ligada é o leitor
 * registrado em `definirLeitorCorrecao` — no servidor, o da requisição (lib/texto/correcao-server.ts);
 * no navegador, o da empresa logada (components/providers/correcao-digitacao.tsx). Sem leitor: ligada.
 */

export type TipoTexto = "nome" | "email" | "cidade" | "endereco" | "livre";

let leitorCorrecao: () => boolean = () => true;

/** Registra quem responde se a correção de maiúsculas e minúsculas está ligada (servidor: por requisição; navegador: a empresa logada). */
export function definirLeitorCorrecao(leitor: () => boolean): void {
  leitorCorrecao = leitor;
}

/** A correção de maiúsculas e minúsculas está ligada agora? (ligada quando nada disse o contrário) */
export function correcaoLigada(): boolean {
  return leitorCorrecao() !== false;
}

/** Conectores que ficam em minúsculo no meio de um nome próprio. */
const CONECTORES = new Set(["de", "da", "do", "das", "dos", "e"]);

/** Siglas/termos que ficam em MAIÚSCULO (comparação feita com o token em caixa alta). */
const SIGLAS = new Set([
  "ME", "EPP", "EIRELI", "MEI", "SA", "S/A", "S.A", "S.A.",
  "VRF", "PMOC", "BTU", "BTUS", "CNPJ", "CPF", "RG", "IE", "IM", "CEP", "UF",
  "LED", "AC", "QG", "TI", "RH", "CEO", "CFO",
  // 08/12: termos técnicos e da equipe que a correção não pode desfazer (QA-29: "QA" virava "Qa")
  "TR", "QR", "QA", "HVAC", "CFTV", "ABNT",
]);

/** Tratamentos abreviados no nome (chave em caixa alta), com a forma que ficam */
const TRATAMENTOS = new Map<string, string>([["DR", "Dr"], ["DRA", "Dra"], ["SR", "Sr"], ["SRA", "Sra"], ["STA", "Sta"], ["STO", "Sto"]]);

/** Gás refrigerante ("R-410A", "r22", "R-32"): sempre em maiúsculas */
const GAS_REFRIGERANTE = /^r-?\d{2,4}[a-z]?$/i;

/** Siglas com forma canônica em caixa mista (ganham de SIGLAS e da heurística). */
const ESPECIAIS = new Map<string, string>([
  ["LTDA", "Ltda"], ["LTDA.", "Ltda."],
]);

/**
 * Siglas e abreviações de ENDEREÇO com a forma que ficam (chave em caixa alta). É a lista única: quem precisa de
 * uma sigla nova acrescenta aqui. Palavra só de consoantes ("JM", "BR", "DF", "S/N") já vira sigla sem estar
 * aqui; a lista serve para as que têm vogal (GO, BA…) e para fixar a forma das abreviações (Qd, Lt, Km…).
 */
export const SIGLAS_ENDERECO = new Map<string, string>([
  ["GO", "GO"], ["BA", "BA"], ["PA", "PA"], ["CE", "CE"], ["AP", "AP"], ["AC", "AC"],
  ["QD", "Qd"], ["LT", "Lt"], ["KM", "Km"], ["BL", "Bl"], ["CJ", "Cj"], ["DR", "Dr"], ["SR", "Sr"], ["ST", "St"],
]);

/** Apara espaços de uma linha única: tira das pontas e reduz repetidos no meio a um só. */
export function apararLinha(valor: string): string {
  return valor.replace(/\s+/g, " ").trim();
}

/**
 * Apara espaços de texto livre: reduz espaços/tabs repetidos, tira espaço em volta das quebras e
 * das pontas, mas PRESERVA as quebras de linha (não junta parágrafos).
 */
export function apararTextoLivre(valor: string): string {
  return valor.replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").trim();
}

/** Deixa a primeira letra de uma palavra em maiúscula e o resto em minúscula (respeita acento). */
function capitalizar(palavra: string): string {
  if (!palavra) return palavra;
  const baixa = palavra.toLocaleLowerCase("pt-BR");
  return baixa.charAt(0).toLocaleUpperCase("pt-BR") + baixa.slice(1);
}

/** Processa um token (palavra) de um nome próprio, ciente da posição (pontuação das pontas preservada: "(QA)", "S.A."). */
function tokenNome(token: string, primeiro: boolean): string {
  const [, antes, nucleo, depois] = /^([^\p{L}\p{N}]*)([\s\S]*?)([^\p{L}\p{N}]*)$/u.exec(token)!;
  if (!nucleo) return token;
  return antes + nucleoNome(nucleo, primeiro, antes.includes("(")) + depois;
}

/** `aparte`: palavra entre parênteses ("Ana S. (financeiro)") é nota e fica em minúsculas, menos sigla ("(QA)") */
function nucleoNome(token: string, primeiro: boolean, aparte = false): string {
  // Palavra com número fica como veio ("12000", "Bloco 2B"); o gás refrigerante vai em maiúsculas ("r-410a" → "R-410A")
  if (/\d/.test(token)) return GAS_REFRIGERANTE.test(token) ? token.toLocaleUpperCase("pt-BR") : token;
  const alto = token.toLocaleUpperCase("pt-BR");

  // Caso canônico (LTDA → Ltda)
  const especial = ESPECIAIS.get(alto);
  if (especial) return especial;

  // Sigla explícita (lista curada) → maiúsculo
  if (SIGLAS.has(alto)) return alto;

  // Iniciais com ponto ("C.E.", "J.R."): maiúsculas (antes viravam "C.e.")
  if (/^\p{L}(\.\p{L})+\.?$/u.test(token)) return alto;

  // Conector no meio → minúsculo; na 1ª palavra, capitaliza
  const baixo = token.toLocaleLowerCase("pt-BR");
  if (CONECTORES.has(baixo)) return primeiro ? capitalizar(token) : baixo;

  // Tratamento abreviado ("DR." → "Dr."); palavra só de consoantes é sigla ("LG", "JM", "TCL"), como no endereço;
  // número romano ("João Paulo II", "Bloco IV") também. Nome de gente sempre tem vogal: "Ana", "Ivo" não viram sigla
  const tratamento = TRATAMENTOS.get(alto);
  if (tratamento) return tratamento;
  if (!VOGAL.test(token) || /^X{0,3}(IX|IV|V?I{0,3})$/.test(alto)) return alto;
  if (aparte) return baixo;

  // Palavra comum: capitaliza por sub-partes separadas por hífen (ex.: "ana-maria" → "Ana-Maria")
  return token.split("-").map(capitalizar).join("-");
}

/**
 * Nome (cliente, colaborador, fornecedor, contato, equipe, produto). Texto TODO em maiúsculas ou TODO em minúsculas
 * vira "Nome Próprio"; no texto misto, palavra com maiúscula interna ou ponto fica como foi digitada ("Júlia Compras QA"
 * fica igual; "Júlia compras QA" vira "Júlia Compras QA"). Correção desligada pela empresa: só apara. Idempotente.
 */
export function padronizarNome(valor: string | null | undefined): string {
  const base = apararLinha(valor ?? "");
  if (!base || !correcaoLigada()) return base;
  const misto = /\p{Lu}/u.test(base) && /\p{Ll}/u.test(base);
  // o "primeiro" (para conector) é o 1º token que tem letra
  let jaViuPalavra = false;
  return base
    .split(" ")
    .map((tk) => {
      const temLetra = /\p{L}/u.test(tk);
      const primeiro = temLetra && !jaViuPalavra;
      if (temLetra) jaViuPalavra = true;
      return misto && palavraPreservada(tk) ? tk : tokenNome(tk, primeiro);
    })
    .join(" ");
}

const VOGAL = /[aeiouyáéíóúâêôãõàü]/iu;

/** Uma parte de palavra de endereço (entre hífen ou barra): sigla, abreviação fixa ou Nome Próprio */
function parteEndereco(parte: string): string {
  // Número e código com número ("24A", "153", "1º") ficam como vieram
  if (!/\p{L}/u.test(parte) || /\d/.test(parte)) return parte;
  const alto = parte.toLocaleUpperCase("pt-BR");
  const fixa = SIGLAS_ENDERECO.get(alto) ?? ESPECIAIS.get(alto);
  if (fixa) return fixa;
  if (SIGLAS.has(alto)) return alto;
  // Só consoantes não é palavra: é sigla ("JM", "BR", "DF", "S/N"); número romano ("Pedro II", "Quadra IV") idem
  if (!VOGAL.test(parte) || /^X{0,3}(IX|IV|V?I{0,3})$/.test(alto)) return alto;
  return capitalizar(parte);
}

/** Uma palavra de endereço no modo "consertar" (pontuação das pontas preservada) */
function tokenEndereco(token: string, primeiro: boolean): string {
  const [, antes, nucleo, depois] = /^([^\p{L}\p{N}]*)([\s\S]*?)([^\p{L}\p{N}]*)$/u.exec(token)!;
  if (!nucleo) return token;
  // Iniciais com ponto ("C.E.", "J.K."): maiúsculas
  if (/^\p{L}(\.\p{L})+$/u.test(nucleo)) return antes + nucleo.toLocaleUpperCase("pt-BR") + depois;
  const baixo = nucleo.toLocaleLowerCase("pt-BR");
  if (CONECTORES.has(baixo) && !depois.includes(".")) return antes + (primeiro ? capitalizar(nucleo) : baixo) + depois;
  return antes + nucleo.split(/([-/])/).map((p) => (p === "-" || p === "/" ? p : parteEndereco(p))).join("") + depois;
}

/**
 * No texto misto, a palavra fica como a pessoa digitou quando tem ponto ("Qd.", "C.E."), caixa mista por dentro
 * ("McDonald", "iPhone") ou é sigla curta em maiúsculas ("QA", "JM", "BR-153"). Palavra comum toda em maiúsculas
 * ("GERENTE de COMPRAS") e conector em maiúsculas ("Ana DE Souza") são consertados.
 */
function palavraPreservada(token: string): boolean {
  return token.includes(".") || token.split(/[-/]/).some(parteEspecial);
}

/** Uma parte de palavra (entre hífen ou barra) escrita de propósito: sigla curta em maiúsculas ou caixa mista de verdade */
function parteEspecial(parte: string): boolean {
  const letras = [...parte.replace(/[^\p{L}]/gu, "")];
  if (!letras.slice(1).some((c) => /\p{Lu}/u.test(c))) return false;
  if (!letras.some((c) => /\p{Ll}/u.test(c))) return letras.length <= 3 && !CONECTORES.has(letras.join("").toLocaleLowerCase("pt-BR"));
  // Caixa mista de verdade: cada maiúscula do meio abre um pedaço de palavra ("McDonald", "iPhone", "DeLuca");
  // maiúscula solta no meio ("SaNtOs", "jOãO") é digitação embaralhada e é consertada
  return letras.every((c, i) => i === 0 || !/\p{Lu}/u.test(c) || (/\p{Ll}/u.test(letras[i + 1] ?? "") && /\p{Ll}/u.test(letras[i + 2] ?? "")));
}

/**
 * Endereço e cidade (logradouro, complemento, bairro, cidade). Preserva o que foi digitado: texto TODO em maiúsculas
 * ou TODO em minúsculas vira Nome Próprio (siglas de SIGLAS_ENDERECO, palavras só de consoantes e iniciais com ponto
 * em maiúsculas); no texto misto, só as palavras sem maiúscula interna e sem ponto ganham a inicial maiúscula.
 * "C.E. Jardim" e "Rua JM 24" ficam como estão; "RUA JM 24" vira "Rua JM 24". Idempotente.
 */
export function padronizarEndereco(valor: string | null | undefined): string {
  const base = apararLinha(valor ?? "");
  if (!base || !correcaoLigada()) return base;
  const misto = /\p{Lu}/u.test(base) && /\p{Ll}/u.test(base);
  let jaViuPalavra = false;
  return base
    .split(" ")
    .map((tk) => {
      const temLetra = /\p{L}/u.test(tk);
      const primeiro = temLetra && !jaViuPalavra;
      if (temLetra) jaViuPalavra = true;
      return misto && palavraPreservada(tk) ? tk : tokenEndereco(tk, primeiro);
    })
    .join(" ");
}

/** E-mail: minúsculo + trim (sem espaços internos). */
export function padronizarEmail(valor: string | null | undefined): string {
  return (valor ?? "").replace(/\s+/g, "").toLocaleLowerCase("pt-BR");
}

/** Despacha pela natureza do campo. `livre` só apara (não muda o casing). */
export function normalizarTexto(valor: string | null | undefined, tipo: TipoTexto): string {
  const v = valor ?? "";
  switch (tipo) {
    case "email": return padronizarEmail(v);
    case "nome": return padronizarNome(v);
    case "cidade":
    case "endereco": return padronizarEndereco(v);
    case "livre": return apararTextoLivre(v);
  }
}

/**
 * Versão que preserva nulo/indefinido e devolve `null` quando sobra vazio — conveniente para os
 * campos opcionais dos schemas e da limpeza (não grava "" onde havia null).
 */
export function normalizarOpcional(valor: string | null | undefined, tipo: TipoTexto): string | null {
  if (valor === null || valor === undefined) return valor ?? null;
  const r = normalizarTexto(valor, tipo);
  return r === "" ? null : r;
}
