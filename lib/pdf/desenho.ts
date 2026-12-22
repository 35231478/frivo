/**
 * A MAQUINARIA DE DESENHO dos PDF do sistema (pdf-lib: JavaScript puro, sem navegador nem binário
 * nativo — cabe numa função da Vercel).
 *
 * Nasceu no documento do PMOC e saiu de lá quando a Ficha de Admissão precisou da mesma coisa:
 * folha A4, cabeçalho corrido, seção, parágrafo que quebra de página sozinho, tabela com cabeçalho
 * que se repete e rodapé numerado. Nada aqui sabe o que é um PMOC ou uma admissão — o que varia
 * entre documentos entra pelo `Cabecalho`.
 *
 * As cores vêm dos tokens da interface (lib/ui/tokens), para o papel e a tela falarem a mesma
 * língua. O texto usa as fontes padrão do PDF (Helvetica), que não são embutidas: um documento sem
 * anexo fica em dezenas de KB.
 */

import { PDFString, rgb, type PDFDocument, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { acento, neutro, status } from "@/lib/ui/tokens";

export const A4: [number, number] = [595.28, 841.89];
export const MARGEM = 42;
export const RODAPE = 34;
/** Onde o conteúdo começa numa folha nova (abaixo do cabeçalho corrido) */
export const TOPO_CONTEUDO = 58;

/** Texto mais alto que a folha: o mínimo de linhas que começa no fim de uma folha */
const LINHAS_NA_QUEBRA = 4;

export const cor = (hex: string): RGB => {
  const n = parseInt(hex.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

export const C = {
  acento: cor(acento.DEFAULT), acentoClaro: cor(acento.claro), texto: cor(neutro.texto), apoio: cor(neutro.secundario),
  borda: cor(neutro.borda), linha: cor(neutro.linha), fundo: cor(neutro.fundo), branco: rgb(1, 1, 1),
  ok: cor(status.ok.texto), okClaro: cor(status.ok.claro), atrasado: cor(status.atrasado.texto), atrasadoClaro: cor(status.atrasado.claro),
  previsto: cor(status.previsto.texto), previstoClaro: cor(status.previsto.claro),
};

/** Troca o que a Helvetica do PDF não escreve (ela cobre o português, não setas, letras gregas nem emojis) */
const TROCAS: Record<string, string> = {
  "→": "->", "←": "<-", "≤": "<=", "≥": ">=", "≠": "<>", "≈": "~", "∼": "~", "✓": "", "✔": "", "\u00a0": " ", "\t": " ", "‑": "-", "−": "-", "‒": "-", "―": "-",
  "Δ": "Delta ", "∆": "Delta ", "μ": "µ", "Ω": "ohm", "⌀": "Ø", "′": "'", "″": '"', "⁄": "/", "Ł": "L", "ł": "l", "Đ": "D", "đ": "d",
  "\r": "", "\u2028": "\n", "\u2029": "\n",
};

/**
 * O que muda de um documento para outro: o que vai no alto de cada folha, o que vai no rodapé e a
 * data de emissão. É só isto que o PMOC e a admissão não têm em comum.
 */
export interface Cabecalho {
  /** Canto esquerdo do topo e começo do rodapé — normalmente o nome da empresa */
  empresa: string;
  /** Canto direito do topo — o nome do documento */
  titulo: string;
  /** "Emitido em …", no meio do rodapé */
  geradoEm: string;
}

export class Desenho {
  pagina!: PDFPage;
  /** Distância do topo da folha até onde o próximo conteúdo entra */
  y = 0;
  largura = A4[0];
  altura = A4[1];
  paisagem = false;
  /** Páginas do documento (as anexadas depois, como a ART do PMOC, não entram aqui) */
  paginas: PDFPage[] = [];
  private escreve: Set<number>;
  /** Chamado quando uma tabela continua noutra folha: redesenha o cabeçalho dela */
  aoQuebrar: (() => void) | null = null;

  constructor(readonly doc: PDFDocument, readonly normal: PDFFont, readonly negrito: PDFFont, readonly m: Cabecalho) {
    this.escreve = new Set(normal.getCharacterSet());
  }

  limpo(texto: string): string {
    let out = "";
    const por = (t: string) => { for (const c of t) if (c === "\n" || this.escreve.has(c.codePointAt(0)!)) out += c; };
    // NFC: o acento digitado separado da letra (texto colado do Mac) vira a letra acentuada que a fonte tem
    for (const ch of String(texto ?? "").normalize("NFC")) {
      if (TROCAS[ch] !== undefined) por(TROCAS[ch]);
      else if (ch === "\n" || this.escreve.has(ch.codePointAt(0)!)) out += ch;
      // O equivalente simples: "₂" → "2", "⅜" → "3/8", "℃" → "°C", "ő" → "o". O que não tem (emoji) sai
      else por([...ch.normalize("NFKD").replace(/\p{M}/gu, "")].map((c) => TROCAS[c] ?? c).join(""));
    }
    return out;
  }

  novaPagina(paisagem = false) {
    this.paisagem = paisagem;
    [this.largura, this.altura] = paisagem ? [A4[1], A4[0]] : A4;
    this.pagina = this.doc.addPage([this.largura, this.altura]);
    this.paginas.push(this.pagina);
    // Cabeçalho corrido (a capa desenha o seu por cima do topo)
    const titulo = this.caber(this.m.titulo, this.largura / 2, 8, this.normal), larguraTitulo = this.normal.widthOfTextAtSize(titulo, 8);
    // o nome longo da empresa para antes do título, em vez de passar por cima dele
    this.escrever(this.caber(this.m.empresa, this.util - larguraTitulo - 16, 8, this.normal), MARGEM, 30, { tamanho: 8, cor: C.apoio });
    this.escrever(titulo, this.largura - MARGEM - larguraTitulo, 30, { tamanho: 8, cor: C.apoio });
    this.reta(MARGEM, 38, this.largura - MARGEM, 38, C.borda);
    this.y = TOPO_CONTEUDO;
  }

  get util() { return this.largura - 2 * MARGEM; }
  get fim() { return this.altura - MARGEM - RODAPE; }

  /** Garante `altura` livre na folha; se não couber, abre outra (na mesma orientação) */
  garantir(altura: number) {
    if (this.y + altura <= this.fim) return;
    this.novaPagina(this.paisagem);
    this.aoQuebrar?.();
  }

  /**
   * Mantém junto um conjunto de `altura` (ex.: a última seção e o bloco que fecha o documento): quando não cabe no
   * resto da folha, mas cabe numa folha nova, começa na próxima. Maior que uma folha: segue o fluxo normal.
   */
  manterJunto(altura: number) {
    if (altura <= this.fim - TOPO_CONTEUDO) this.garantir(altura);
  }

  /** A altura que `campos` vai ocupar (para manter junto o que vem depois) */
  alturaCampos(linhas: { rotulo: string; valor: string }[], op: { colunas?: number } = {}): number {
    const colunas = op.colunas ?? 2, largura = (this.util - 16 * (colunas - 1)) / colunas;
    let total = 8;
    for (let i = 0; i < linhas.length; i += colunas) {
      total += Math.max(...linhas.slice(i, i + colunas).map((l) => this.linhas(l.valor, largura, 9.5).length * (9.5 * 1.35))) + 7 + 9;
    }
    return total;
  }

  escrever(texto: string, x: number, yTopo: number, op: { tamanho?: number; fonte?: PDFFont; cor?: RGB } = {}) {
    const tamanho = op.tamanho ?? 10;
    const t = this.limpo(texto).replace(/\n/g, " ");
    if (!t) return;
    this.pagina.drawText(t, { x, y: this.altura - yTopo - tamanho * 0.78, size: tamanho, font: op.fonte ?? this.normal, color: op.cor ?? C.texto });
  }
  reta(x1: number, y1: number, x2: number, y2: number, c: RGB = C.borda, espessura = 0.6) {
    this.pagina.drawLine({ start: { x: x1, y: this.altura - y1 }, end: { x: x2, y: this.altura - y2 }, thickness: espessura, color: c });
  }
  /**
   * Uma área clicável que abre `url` (endereço completo). O texto em si é desenhado à parte; isto só põe o link por
   * cima (o leitor de PDF muda o cursor e abre o navegador). Endereço que não for http(s) não vira link.
   */
  link(x: number, yTopo: number, largura: number, altura: number, url: string) {
    if (!/^https?:\/\//i.test(url)) return;
    const ctx = this.doc.context;
    const anotacao = ctx.register(ctx.obj({
      Type: "Annot", Subtype: "Link", Rect: [x, this.altura - yTopo - altura, x + largura, this.altura - yTopo], Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
    }));
    this.pagina.node.addAnnot(anotacao);
  }
  caixa(x: number, yTopo: number, largura: number, altura: number, fundo?: RGB, borda?: RGB) {
    this.pagina.drawRectangle({ x, y: this.altura - yTopo - altura, width: largura, height: altura, color: fundo, borderColor: borda, borderWidth: borda ? 0.6 : 0 });
  }

  /** Quebra o texto em linhas que cabem em `largura` (respeita as quebras de linha do texto) */
  linhas(texto: string, largura: number, tamanho: number, fonte: PDFFont = this.normal): string[] {
    const out: string[] = [];
    for (const paragrafo of this.limpo(texto).split("\n")) {
      let atual = "";
      for (const palavra of paragrafo.split(/\s+/).filter(Boolean)) {
        let resto = palavra;
        // palavra maior que a coluna: parte onde couber
        while (fonte.widthOfTextAtSize(resto, tamanho) > largura && resto.length > 1) {
          let n = resto.length - 1;
          while (n > 1 && fonte.widthOfTextAtSize(resto.slice(0, n), tamanho) > largura) n--;
          if (atual) { out.push(atual); atual = ""; }
          out.push(resto.slice(0, n)); resto = resto.slice(n);
        }
        const tentativa = atual ? `${atual} ${resto}` : resto;
        if (fonte.widthOfTextAtSize(tentativa, tamanho) <= largura) atual = tentativa;
        else { out.push(atual); atual = resto; }
      }
      out.push(atual);
    }
    return out.length ? out : [""];
  }

  /** Uma linha só, cortada com reticências se não couber */
  caber(texto: string, largura: number, tamanho: number, fonte: PDFFont = this.normal): string {
    const t = this.limpo(texto).replace(/\n/g, " ");
    if (fonte.widthOfTextAtSize(t, tamanho) <= largura) return t;
    let n = t.length;
    while (n > 1 && fonte.widthOfTextAtSize(`${t.slice(0, n)}...`, tamanho) > largura) n--;
    return `${t.slice(0, n).trimEnd()}...`;
  }

  /** Texto corrido a partir de `this.y`, quebrando de folha quando precisa */
  paragrafo(texto: string, op: { tamanho?: number; fonte?: PDFFont; cor?: RGB; x?: number; largura?: number; entrelinha?: number; depois?: number } = {}) {
    const tamanho = op.tamanho ?? 10, entrelinha = op.entrelinha ?? tamanho * 1.45, x = op.x ?? MARGEM;
    const linhas = this.linhas(texto, op.largura ?? this.util - (x - MARGEM), tamanho, op.fonte);
    linhas.forEach((linha, i) => {
      // Nem a primeira nem a última linha do parágrafo fica sozinha numa folha
      const faltam = linhas.length - i;
      this.garantir(entrelinha * (i === 0 ? Math.min(faltam, faltam === 3 ? 3 : 2) : faltam === 2 && linhas.length > 3 ? 2 : 1));
      this.escrever(linha, x, this.y, op);
      this.y += entrelinha;
    });
    this.y += op.depois ?? 0;
  }

  /** O título grande do documento: quebra em linhas em vez de sair pela margem. `depois`: da última linha ao que vem */
  tituloGrande(texto: string, tamanho: number, depois: number) {
    const linhas = this.linhas(texto, this.util, tamanho, this.negrito);
    linhas.forEach((t, i) => { this.escrever(t, MARGEM, this.y + i * tamanho * 1.2, { tamanho, fonte: this.negrito }); });
    this.y += (Math.max(1, linhas.length) - 1) * tamanho * 1.2 + depois;
  }

  /** Título de seção: numeração, nome e a linha do acento embaixo */
  /** O título grande do documento: quebra em linhas em vez de sair pela margem. `depois`: da última linha ao que vem */
  tituloGrande(texto: string, tamanho: number, depois: number) {
    const linhas = this.linhas(texto, this.util, tamanho, this.negrito);
    linhas.forEach((t, i) => { this.escrever(t, MARGEM, this.y + i * tamanho * 1.2, { tamanho, fonte: this.negrito }); });
    this.y += (Math.max(1, linhas.length) - 1) * tamanho * 1.2 + depois;
  }

  secao(numero: number, titulo: string) {
    // o título (36) e o começo do que vem embaixo: nunca o título sozinho no fim da folha
    this.garantir(96);
    this.escrever(`${numero}. ${titulo}`, MARGEM, this.y, { tamanho: 14, fonte: this.negrito });
    this.y += 22;
    this.reta(MARGEM, this.y, MARGEM + 46, this.y, C.acento, 2);
    this.reta(MARGEM + 46, this.y, this.largura - MARGEM, this.y, C.borda);
    this.y += 14;
  }

  /**
   * Tabela com cabeçalho que se repete a cada folha. `colunas`: largura e título; cada célula é
   * quebrada em linhas dentro da coluna, e a linha da tabela só é partida entre folhas quando passa de um terço
   * da folha (antes o texto saía pela borda de baixo e sumia).
   */
  tabela(colunas: { titulo: string; largura: number; negrito?: boolean; direita?: boolean }[], linhas: string[][], op: {
    tamanho?: number;
    /** O link de cada célula (mesma forma de `linhas`; vazio = sem link): o texto sai na cor do acento e a célula abre o endereço */
    links?: (string | null | undefined)[][];
    /** Sem os títulos e com o fundo de destaque: a linha de total, embaixo de outra tabela com as mesmas colunas */
    linhaDeTotal?: boolean;
  } = {}) {
    const tamanho = op.tamanho ?? 8.5, recuo = 5, entrelinha = tamanho * 1.35;
    const x0 = MARGEM;
    // O título da coluna pode ter quebra de linha ("Ocupantes\nfixos"): o cabeçalho cresce 8,5 pt por linha a mais
    const titulos = colunas.map((c) => this.limpo(c.titulo.toUpperCase()).split("\n"));
    const alturaCabecalho = 18 + (Math.max(...titulos.map((t) => t.length)) - 1) * 8.5;
    const cabecalho = () => {
      this.caixa(x0, this.y, this.util, alturaCabecalho, C.fundo, C.borda);
      let x = x0;
      colunas.forEach((c, i) => {
        // coluna de número tem o cabeçalho à direita também: "QTD." à esquerda de uma coluna de
        // números alinhados à direita fica solto, parecendo cabeçalho da coluna vizinha
        titulos[i].forEach((titulo, n) => {
          const dx = c.direita ? c.largura - recuo - this.negrito.widthOfTextAtSize(titulo, 7) : recuo;
          this.escrever(titulo, x + dx, this.y + 5.5 + n * 8.5, { tamanho: 7, fonte: this.negrito, cor: C.apoio });
        });
        x += c.largura;
      });
      this.y += alturaCabecalho;
    };
    const folha = this.fim - TOPO_CONTEUDO - (op.linhaDeTotal ? 0 : alturaCabecalho);
    // Só parte entre folhas a linha com mais de um terço da folha: a menor vai inteira para a seguinte
    const parte = (total: number) => total * entrelinha + 7 > folha / 3;
    if (!op.linhaDeTotal) {
      // O cabeçalho leva junto a primeira linha (ou o começo dela): nunca fica sozinho no fim da folha
      const primeira = Math.max(1, ...(linhas[0] ?? []).map((v, i) => this.linhas(v, colunas[i].largura - 2 * recuo, tamanho, colunas[i].negrito ? this.negrito : this.normal).length));
      this.garantir(alturaCabecalho + (parte(primeira) ? LINHAS_NA_QUEBRA : Math.max(2, primeira)) * entrelinha + 7);
      cabecalho();
    }
    const anterior = this.aoQuebrar;
    this.aoQuebrar = op.linhaDeTotal ? null : cabecalho;
    linhas.forEach((linha, l) => {
      // Número não quebra no meio ("R$" numa linha e o valor na outra): a coluna à direita diminui a letra até caber
      const tamanhos = linha.map((v, i) => {
        const largura = colunas[i].largura - 2 * recuo, texto = this.limpo(v);
        if (!colunas[i].direita || !/^[-+]?\s*(R\$)?[-+\s\d.,%]+$/.test(texto)) return tamanho;
        const fonte = colunas[i].negrito ? this.negrito : this.normal, w = Math.max(...texto.split("\n").map((t) => fonte.widthOfTextAtSize(t, tamanho)));
        return w > largura ? Math.max(5.5, (tamanho * largura) / w - 0.01) : tamanho;
      });
      const inteiras = linha.map((v, i) => this.linhas(v, colunas[i].largura - 2 * recuo, tamanhos[i], colunas[i].negrito ? this.negrito : this.normal));
      const total = Math.max(...inteiras.map((c) => c.length));
      const partida = parte(total);
      for (let de = 0; de < total;) {
        this.garantir(partida ? Math.min(total - de, LINHAS_NA_QUEBRA) * entrelinha + 7 : total * entrelinha + 7);
        const cabem = partida ? Math.max(1, Math.floor((this.fim - this.y - 7) / entrelinha)) : total;
        const celulas = inteiras.map((c) => c.slice(de, de + cabem));
        const altura = Math.max(...celulas.map((c) => c.length)) * entrelinha + 7;
        de += cabem;
        if (op.linhaDeTotal) this.caixa(x0, this.y, this.util, altura, C.acentoClaro);
        let x = x0;
        celulas.forEach((linhasDaCelula, i) => {
          const url = op.links?.[l]?.[i];
          const fonte = colunas[i].negrito ? this.negrito : this.normal, tamanho = tamanhos[i];
          let largo = 0;
          linhasDaCelula.forEach((t, n) => {
            const w = fonte.widthOfTextAtSize(t, tamanho);
            largo = Math.max(largo, w);
            const dx = colunas[i].direita ? colunas[i].largura - recuo - w : recuo;
            this.escrever(t, x + dx, this.y + 4 + n * entrelinha, { tamanho, fonte, ...(url ? { cor: C.acento } : {}) });
            if (url) this.reta(x + dx, this.y + 4 + n * entrelinha + tamanho + 0.5, x + dx + w, this.y + 4 + n * entrelinha + tamanho + 0.5, C.acento, 0.5);
          });
          if (url && linhasDaCelula.length) this.link(x + recuo - 1, this.y + 2, Math.min(largo + 2, colunas[i].largura - recuo), linhasDaCelula.length * entrelinha + 2, url);
          x += colunas[i].largura;
        });
        this.y += altura;
        this.reta(x0, this.y, x0 + this.util, this.y, C.linha);
      }
    });
    this.aoQuebrar = anterior;
    this.y += 10;
  }

  /**
   * Campos rotulados em duas colunas, com uma linha fina separando as faixas — o jeito da casa de
   * mostrar "rótulo em cima, valor embaixo" num documento. Nasceu na Ficha de Admissão e virou
   * método aqui quando o motor de Modelos de documento precisou do mesmo bloco.
   *
   * A altura da faixa é a do campo mais alto dela: o par só é partido entre folhas quando é maior que uma folha.
   */
  campos(linhas: { rotulo: string; valor: string }[], op: { colunas?: number } = {}) {
    // as medidas aqui e em alturaCampos andam juntas
    const colunas = op.colunas ?? 2;
    const vao = 16;
    const largura = (this.util - vao * (colunas - 1)) / colunas;
    const tamanhoRotulo = 7, tamanhoValor = 9.5;

    for (let i = 0; i < linhas.length; i += colunas) {
      const dupla = linhas.slice(i, i + colunas);
      const valores = dupla.map((l) => this.linhas(l.valor, largura, tamanhoValor)), entrelinha = tamanhoValor * 1.35;
      const total = Math.max(...valores.map((v) => v.length)), moldura = tamanhoRotulo + 9;
      const partida = total * entrelinha + moldura > this.fim - TOPO_CONTEUDO;
      for (let de = 0; de < total;) {
        this.garantir((partida ? Math.min(total - de, LINHAS_NA_QUEBRA) : total) * entrelinha + moldura);
        const cabem = partida ? Math.max(1, Math.floor((this.fim - this.y - moldura) / entrelinha)) : total;
        const topo = this.y;
        dupla.forEach((linha, n) => {
          const x = MARGEM + n * (largura + vao);
          if (!de) this.escrever(linha.rotulo.toUpperCase(), x, topo, { tamanho: tamanhoRotulo, fonte: this.negrito, cor: C.apoio });
          valores[n].slice(de, de + cabem).forEach((texto, k) => this.escrever(texto, x, topo + tamanhoRotulo + 5 + k * entrelinha, { tamanho: tamanhoValor }));
        });
        this.y = topo + Math.min(cabem, total - de) * entrelinha + moldura;
        de += cabem;
      }
      this.reta(MARGEM, this.y - 3, MARGEM + this.util, this.y - 3, C.linha);
    }
    this.y += 8;
  }

  /**
   * O rodapé de todas as folhas: empresa à esquerda, "Emitido em" no meio, paginação à direita.
   *
   * As três âncoras são fixas, mas o nome da empresa não: "Clima Total Refrigeração e
   * Climatização · Documento eletrônico — Frivo" passava por cima do "Emitido em" do meio. Então a
   * esquerda é CORTADA para caber no espaço que sobra até o meio — o que importa ali é saber de
   * quem é o papel, e isso o começo do nome já diz.
   */
  rodapes(total: number) {
    const TAM = 7.5, VAO = 10;
    this.paginas.forEach((p, i) => {
      this.pagina = p;
      [this.largura, this.altura] = [p.getWidth(), p.getHeight()];
      const y = this.altura - MARGEM - 8;
      this.reta(MARGEM, y - 8, this.largura - MARGEM, y - 8, C.borda);

      const meio = this.limpo(`Emitido em ${this.m.geradoEm}`);
      const larguraMeio = this.normal.widthOfTextAtSize(meio, TAM);
      const xMeio = (this.largura - larguraMeio) / 2;
      this.escrever(meio, xMeio, y, { tamanho: TAM, cor: C.apoio });

      const pag = `Página ${i + 1} de ${total}`;
      this.escrever(pag, this.largura - MARGEM - this.normal.widthOfTextAtSize(pag, TAM), y, { tamanho: TAM, cor: C.apoio });

      const esquerda = this.cortar(`${this.m.empresa} · Documento eletrônico — Frivo`, xMeio - MARGEM - VAO, TAM);
      if (esquerda) this.escrever(esquerda, MARGEM, y, { tamanho: TAM, cor: C.apoio });
    });
  }

  /** O texto que cabe em `largura`, com reticências quando sobra. Vazio quando nem isso cabe. */
  cortar(original: string, largura: number, tamanho: number, fonte: PDFFont = this.normal): string {
    if (largura <= 0) return "";
    const texto = this.limpo(original).replace(/\n/g, " "); // medir um símbolo que a fonte não tem derruba o PDF inteiro
    if (fonte.widthOfTextAtSize(texto, tamanho) <= largura) return texto;
    let corte = texto;
    while (corte && fonte.widthOfTextAtSize(`${corte}…`, tamanho) > largura) corte = corte.slice(0, -1);
    return corte ? `${corte.trimEnd()}…` : "";
  }
}
