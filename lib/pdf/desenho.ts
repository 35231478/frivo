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

import type { AjustesFolhas, MedidaDaParte } from "@/lib/pdf/folhas";
import { PDFString, rgb, type PDFDocument, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { acento, neutro, status } from "@/lib/ui/tokens";

export const A4: [number, number] = [595.28, 841.89];
export const MARGEM = 42;
/** A altura da faixa com o nome do grupo nas tabelas */
export const ALTURA_DO_GRUPO = 17;
export const RODAPE = 34;
/** Onde o conteúdo começa numa folha nova (abaixo do cabeçalho corrido) */
export const TOPO_CONTEUDO = 58;

/** Texto mais alto que a folha: o mínimo de linhas que começa no fim de uma folha */
const LINHAS_NA_QUEBRA = 4;

export const cor = (hex: string): RGB => {
  const n = parseInt(hex.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** A cor sobre o papel branco, na força dada (0 a 1) */
const mistura = (hex: string, forca: number): RGB => {
  const { red, green, blue } = cor(hex), m = (v: number) => 1 - (1 - v) * forca;
  return rgb(m(red), m(green), m(blue));
};

export const C = {
  acento: cor(acento.DEFAULT), acentoClaro: cor(acento.claro), texto: cor(neutro.texto), apoio: cor(neutro.secundario),
  borda: cor(neutro.borda), linha: cor(neutro.linha), fundo: cor(neutro.fundo), zebra: mistura(neutro.fundo, 0.6), branco: rgb(1, 1, 1),
  ok: cor(status.ok.texto), okClaro: cor(status.ok.claro), atrasado: cor(status.atrasado.texto), atrasadoClaro: cor(status.atrasado.claro),
  atencao: cor(status.atencao.texto),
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
  /** "Emitido em …", no meio do rodapé (no padrão dos documentos, no cabeçalho: lib/pdf/timbre) */
  geradoEm: string;
  /**
   * O PADRÃO DOS DOCUMENTOS (docs/varredura/pdfs.md): o texto do pé de cada folha ("Extrato · Empresa · CNPJ …"), com
   * "Página X de Y" à direita, e as folhas seguintes sem cabeçalho corrido, como na impressão do navegador. As medidas de
   * letra, tabela e título também são as de lá. Sem ele, o documento segue o desenho antigo.
   */
  pe?: string;
  /** O ajuste para a última folha não ficar quase vazia (lib/pdf/folhas) */
  ajustes?: AjustesFolhas;
  /** A rubrica no pé de TODAS as folhas (assinatura reforçada): o desenho e quem rubricou. Só no padrão dos documentos */
  rubrica?: { imagem: PDFImage | null; texto: string };
}
/** O que a rubrica ocupa acima do pé */
const ALTURA_RUBRICA = 24;

/** Os totais no fim da tabela, na folha da última linha: as parcelas e o total em destaque */
export interface TotaisDoDocumento { linhas?: readonly (readonly [rotulo: string, valor: string])[]; total: readonly [rotulo: string, valor: string] }
/** O que fecha a tabela e nunca se separa da última linha */
export interface FechoTabela { altura: number; desenhar: () => void }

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

  /** Onde começa cada parte do arquivo (as cartas de um lote): a página X de Y e o pé são os da parte */
  private partes: { inicio: number; pe: string }[] = [];

  constructor(readonly doc: PDFDocument, readonly normal: PDFFont, readonly negrito: PDFFont, readonly m: Cabecalho) {
    this.escreve = new Set(normal.getCharacterSet());
  }

  /** O texto já limpo: cada célula passa aqui de duas a quatro vezes (medir, quebrar, escrever) */
  private limpos = new Map<string, string>();

  limpo(texto: string): string {
    const pronto = this.limpos.get(texto);
    if (pronto !== undefined) return pronto;
    let out = "";
    const por = (t: string) => { for (const c of t) if (c === "\n" || this.escreve.has(c.codePointAt(0)!)) out += c; };
    // NFC: o acento digitado separado da letra (texto colado do Mac) vira a letra acentuada que a fonte tem
    for (const ch of String(texto ?? "").normalize("NFC")) {
      if (TROCAS[ch] !== undefined) por(TROCAS[ch]);
      else if (ch === "\n" || this.escreve.has(ch.codePointAt(0)!)) out += ch;
      // O equivalente simples: "₂" → "2", "⅜" → "3/8", "℃" → "°C", "ő" → "o". O que não tem (emoji) sai
      else por([...ch.normalize("NFKD").replace(/\p{M}/gu, "")].map((c) => TROCAS[c] ?? c).join(""));
    }
    this.limpos.set(texto, out);
    return out;
  }

  /** Começa outra parte do arquivo, com a numeração e o pé dela */
  novaParte(pe: string) {
    this.partes.push({ inicio: this.paginas.length, pe });
    this.chamadas = 0; this.reservado = 0; this.junto = 0;
  }

  /** Até onde cada folha tem conteúdo desenhado (o espaço depois do último bloco não conta) */
  private fins: number[] = [];
  private fechado = false;
  private marcar(y: number) { if (this.fechado) return; const i = this.paginas.length - 1; this.fins[i] = Math.max(this.fins[i] ?? 0, y); }
  /** Os pontos em que a folha poderia acabar antes: começo de bloco ou de linha de tabela, sem separar o que anda junto */
  private pontos: { folha: number; n: number; y: number }[] = [];
  private chamadas = 0;
  /** Até onde vai o que o último `garantir` prometeu manter na mesma folha */
  private reservado = 0;
  /** O mesmo, do `manterJunto`: nem um título no meio dele pode começar outra folha */
  private junto = 0;

  private get ajuste() { return this.m.ajustes?.get(Math.max(0, this.partes.length - 1)); }
  /** O espaço de `pt` entre dois blocos, já com o aperto do documento. A letra e a entrelinha não passam por aqui */
  vao(pt: number) { return pt * (this.ajuste?.aperto ?? 1); }
  /** Desce o espaço entre dois blocos */
  espaco(pt: number) { this.y += this.vao(pt); }

  private corpo: number | null = null;
  /** Daqui em diante são anexos (a ART), cada um na sua folha: a regra da última folha vale para a do documento */
  comecarAnexos() { this.corpo ??= this.paginas.length; }

  /** Quanto cada parte ocupa das folhas dela: o que lib/pdf/folhas usa para decidir o ajuste */
  medidas(): MedidaDaParte[] {
    const inicios = this.partes.length ? this.partes.map((p) => p.inicio) : [0];
    return inicios.map((inicio, i) => {
      const ultima = (inicios[i + 1] ?? this.corpo ?? this.paginas.length) - 1, cheio = (folha: number, y: number) => {
        const altura = this.paginas[folha].getHeight() - MARGEM - 4 - this.reservaRubrica - this.topo;
        return Math.max(0, Math.min(1, (y - this.topo) / altura));
      };
      return {
        folhas: ultima - inicio + 1, ultima: cheio(ultima, this.fins[ultima] ?? 0), penultima: ultima > inicio ? cheio(ultima - 1, this.fins[ultima - 1] ?? 0) : 0,
        pontos: this.pontos.filter((p) => p.folha === ultima - 1 && p.folha >= inicio).map((p) => ({ n: p.n, ate: cheio(p.folha, p.y) })),
      };
    });
  }

  novaPagina(paisagem = false) {
    this.reservado = 0; this.junto = 0;
    this.paisagem = paisagem;
    [this.largura, this.altura] = paisagem ? [A4[1], A4[0]] : A4;
    this.pagina = this.doc.addPage([this.largura, this.altura]);
    this.paginas.push(this.pagina);
    if (this.padrao) { this.y = this.topo; return; }
    // Cabeçalho corrido (a capa desenha o seu por cima do topo)
    const titulo = this.caber(this.m.titulo, this.largura / 2, 8, this.normal), larguraTitulo = this.normal.widthOfTextAtSize(titulo, 8);
    // o nome longo da empresa para antes do título, em vez de passar por cima dele
    this.escrever(this.caber(this.m.empresa, this.util - larguraTitulo - 16, 8, this.normal), MARGEM, 30, { tamanho: 8, cor: C.apoio });
    this.escrever(titulo, this.largura - MARGEM - larguraTitulo, 30, { tamanho: 8, cor: C.apoio });
    this.reta(MARGEM, 38, this.largura - MARGEM, 38, C.borda);
    this.y = TOPO_CONTEUDO;
  }

  get util() { return this.largura - 2 * MARGEM; }
  private get reservaRubrica() { return this.padrao && this.m.rubrica ? ALTURA_RUBRICA : 0; }
  get fim() { return this.padrao ? this.altura - MARGEM - 4 - this.reservaRubrica : this.altura - MARGEM - RODAPE; }
  /** O documento segue o padrão da impressão do navegador */
  get padrao() { return !!this.m.pe; }
  /** Onde o conteúdo começa numa folha nova */
  get topo() { return this.padrao ? MARGEM : TOPO_CONTEUDO; }

  /** Garante `altura` livre na folha; se não couber, abre outra (na mesma orientação). `titulo`: começa uma seção */
  garantir(altura: number, titulo = false) {
    const n = ++this.chamadas, solto = this.y >= (titulo ? this.junto : Math.max(this.junto, this.reservado)) - 0.5;
    if (this.y + altura <= this.fim && !(this.ajuste?.quebraEm === n)) {
      if (solto && this.y > this.topo + 1) this.pontos.push({ folha: this.paginas.length - 1, n, y: this.y });
      this.reservado = Math.max(this.reservado, this.y + altura);
      return;
    }
    this.novaPagina(this.paisagem);
    this.aoQuebrar?.();
    this.reservado = this.y + altura;
  }

  /**
   * Mantém junto um conjunto de `altura` (ex.: a última seção e o bloco que fecha o documento): quando não cabe no
   * resto da folha, mas cabe numa folha nova, começa na próxima. Maior que uma folha: segue o fluxo normal.
   */
  manterJunto(altura: number) {
    if (altura > this.fim - this.topo) return;
    this.garantir(altura);
    this.junto = this.y + altura;
  }

  /** A altura que `campos` vai ocupar (para manter junto o que vem depois) */
  alturaCampos(linhas: { rotulo: string; valor: string }[], op: { colunas?: number } = {}): number {
    const colunas = op.colunas ?? 2, largura = (this.util - 16 * (colunas - 1)) / colunas, valor = this.padrao ? 9 : 9.5, rotulo = this.padrao ? 8.25 : 7;
    let total = this.vao(8);
    for (let i = 0; i < linhas.length; i += colunas) {
      const faixa = linhas.slice(i, i + colunas);
      total += Math.max(...faixa.map((l) => this.linhas(l.valor, this.padrao && faixa.length === 1 ? this.util : largura, valor).length * (valor * 1.35))) + rotulo + 9;
    }
    return total;
  }

  escrever(texto: string, x: number, yTopo: number, op: { tamanho?: number; fonte?: PDFFont; cor?: RGB } = {}) {
    const tamanho = op.tamanho ?? 10;
    const t = this.limpo(texto).replace(/\n/g, " ");
    if (!t) return;
    this.marcar(yTopo + tamanho);
    this.pagina.drawText(t, { x, y: this.altura - yTopo - tamanho * 0.78, size: tamanho, font: op.fonte ?? this.normal, color: op.cor ?? C.texto });
  }
  reta(x1: number, y1: number, x2: number, y2: number, c: RGB = C.borda, espessura = 0.6) {
    this.marcar(y2);
    this.pagina.drawLine({ start: { x: x1, y: this.altura - y1 }, end: { x: x2, y: this.altura - y2 }, thickness: espessura, color: c });
  }
  /**
   * Uma área clicável que abre `url` (endereço completo). O texto em si é desenhado à parte; isto só põe o link por
   * cima (o leitor de PDF muda o cursor e abre o navegador). "#nome" leva ao `destino` com esse nome, no próprio
   * documento. Endereço que não for http(s) não vira link.
   */
  link(x: number, yTopo: number, largura: number, altura: number, url: string) {
    if (url.startsWith("#")) { this.internos.push({ pagina: this.pagina, rect: [x, this.altura - yTopo - altura, x + largura, this.altura - yTopo], nome: url.slice(1) }); return; }
    if (!/^https?:\/\//i.test(url)) return;
    const ctx = this.doc.context;
    const anotacao = ctx.register(ctx.obj({
      Type: "Annot", Subtype: "Link", Rect: [x, this.altura - yTopo - altura, x + largura, this.altura - yTopo], Border: [0, 0, 0],
      A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
    }));
    this.pagina.node.addAnnot(anotacao);
  }

  /** Os links para dentro do documento: o destino pode ser desenhado depois do link (o índice vem antes) */
  private internos: { pagina: PDFPage; rect: number[]; nome: string }[] = [];
  private destinos = new Map<string, { pagina: PDFPage; y: number }>();
  /** Marca este ponto da folha como o destino de "#nome" */
  destino(nome: string) { this.destinos.set(nome, { pagina: this.pagina, y: this.altura - this.y + 6 }); }
  /** No fim do documento: cada link interno aponta para a folha e a altura do destino; sem destino, não vira link */
  ligarDestinos() {
    const ctx = this.doc.context;
    for (const l of this.internos.splice(0)) {
      const d = this.destinos.get(l.nome);
      if (!d) continue;
      l.pagina.node.addAnnot(ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: l.rect, Border: [0, 0, 0], Dest: [d.pagina.ref, "XYZ", null, d.y, null] })));
    }
  }
  caixa(x: number, yTopo: number, largura: number, altura: number, fundo?: RGB, borda?: RGB) {
    this.marcar(yTopo + altura);
    this.pagina.drawRectangle({ x, y: this.altura - yTopo - altura, width: largura, height: altura, color: fundo, borderColor: borda, borderWidth: borda ? 0.6 : 0 });
  }

  /** Quebra o texto em linhas que cabem em `largura` (respeita as quebras de linha do texto) */
  linhas(texto: string, largura: number, tamanho: number, fonte: PDFFont = this.normal): string[] {
    const out: string[] = [];
    for (const paragrafo of this.limpo(texto).split("\n")) {
      // O parágrafo que cabe inteiro (a maioria das células) não é medido palavra por palavra
      const inteiro = paragrafo.trim().replace(/\s+/g, " ");
      if (fonte.widthOfTextAtSize(inteiro, tamanho) <= largura) { out.push(inteiro); continue; }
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

  /** "Telefone · e-mail · site" em linhas: nenhuma parte quebra no meio, nem o separador sobra no fim da linha */
  linhasDePartes(texto: string, largura: number, tamanho: number, separador = " · "): string[] {
    const linhas: string[] = [];
    for (const parte of this.limpo(texto).split(separador).filter(Boolean)) {
      const junto = linhas.length ? `${linhas[linhas.length - 1]}${separador}${parte}` : parte;
      if (linhas.length && this.normal.widthOfTextAtSize(junto, tamanho) <= largura) linhas[linhas.length - 1] = junto;
      // Uma palavra só, um pouco maior que a linha (um e-mail comprido): fica inteira, e quem escreve diminui a letra
      else linhas.push(...(!parte.includes(" ") && this.normal.widthOfTextAtSize(parte, tamanho) <= largura * 1.2 ? [parte] : this.linhas(parte, largura, tamanho)));
    }
    return linhas;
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
      // Um título no meio do texto ("CLÁUSULA 3", sozinho entre linhas em branco) vai com o começo do que ele nomeia
      if (this.padrao && linha && linha.length < 90 && !/[.;,!?]\s*$/.test(linha) && !linhas[i - 1] && linhas[i + 1] === "" && i + 2 < linhas.length) this.garantir(entrelinha * 4);
      this.garantir(entrelinha * (i === 0 ? Math.min(faltam, faltam === 3 ? 3 : 2) : faltam === 2 && linhas.length > 3 ? 2 : 1));
      this.escrever(linha, x, this.y, op);
      this.y += entrelinha;
    });
    this.espaco(op.depois ?? 0);
  }

  /** O título grande do documento: quebra em linhas em vez de sair pela margem. `depois`: da última linha ao que vem */
  tituloGrande(texto: string, tamanho: number, depois: number) {
    const linhas = this.linhas(texto, this.util, tamanho, this.negrito);
    linhas.forEach((t, i) => { this.escrever(t, MARGEM, this.y + i * tamanho * 1.2, { tamanho, fonte: this.negrito }); });
    this.y += (Math.max(1, linhas.length) - 1) * tamanho * 1.2 + depois;
  }

  /** Título de seção: numeração, nome e a linha do acento embaixo. No padrão, o título dos outros documentos, sem número */
  secao(numero: number, titulo: string) {
    if (this.padrao) { this.titulo(titulo); return; }
    // o título (36) e o começo do que vem embaixo: nunca o título sozinho no fim da folha
    this.garantir(96);
    this.escrever(`${numero}. ${titulo}`, MARGEM, this.y, { tamanho: 14, fonte: this.negrito });
    this.y += 22;
    this.reta(MARGEM, this.y, MARGEM + 46, this.y, C.acento, 2);
    this.reta(MARGEM + 46, this.y, this.largura - MARGEM, this.y, C.borda);
    this.y += 14;
  }

  /** O título de seção do padrão. `junto`: a altura do que vem embaixo e não pode ficar na folha seguinte */
  titulo(texto: string, junto = 52) {
    if (this.y > this.topo + 1) this.espaco(6);
    const linhas = this.linhas(texto, this.util, 10, this.negrito);
    this.garantir(linhas.length * 13 + 4 + junto, true);
    for (const l of linhas) { this.escrever(l, MARGEM, this.y, { tamanho: 10, fonte: this.negrito }); this.y += 13; }
    this.espaco(4);
  }

  /** Os números do período, lado a lado (o `QuadroResumo` da impressão do navegador) */
  resumo(itens: readonly (readonly [rotulo: string, valor: string])[], porLinha = Math.min(5, itens.length)) {
    const vao = 6, w = (this.util - vao * (porLinha - 1)) / porLinha;
    for (let i = 0; i < itens.length; i += porLinha) {
      const faixa = itens.slice(i, i + porLinha).map(([r, v]) => ({ rotulo: this.linhas(r, w - 12, 7.5), valor: this.linhas(v, w - 12, 9, this.negrito) }));
      const extra = (Math.max(...faixa.map((f) => f.rotulo.length)) - 1) * 9.5, altura = 30 + extra + (Math.max(...faixa.map((f) => f.valor.length)) - 1) * 11;
      this.garantir(altura + 8);
      faixa.forEach((f, n) => {
        const x = MARGEM + n * (w + vao);
        this.caixa(x, this.y, w, altura, undefined, C.borda);
        f.rotulo.forEach((l, k) => this.escrever(l, x + 6, this.y + 6 + k * 9.5, { tamanho: 7.5, cor: C.apoio }));
        f.valor.forEach((l, k) => this.escrever(l, x + 6, this.y + 17 + extra + k * 11, { tamanho: 9, fonte: this.negrito }));
      });
      this.y += altura + vao;
    }
    this.espaco(6);
  }

  /** O quadro de totais à direita, para o `fecho` da tabela: as parcelas e a faixa clara com o total */
  totais({ linhas = [], total }: TotaisDoDocumento): FechoTabela {
    const altura = this.vao(8) + linhas.length * 13 + 24;
    return { altura, desenhar: () => {
      const w = Math.min(this.util, 250), x = this.largura - MARGEM - w;
      this.espaco(8);
      for (const [r, v] of linhas) {
        const valor = this.limpo(v), lv = this.normal.widthOfTextAtSize(valor, 8.25);
        this.escrever(this.caber(r, w - 28 - lv, 8.25), x + 9, this.y + 1, { tamanho: 8.25, cor: C.apoio });
        this.escrever(valor, x + w - 9 - lv, this.y + 1, { tamanho: 8.25 });
        this.y += 13;
      }
      this.caixa(x, this.y, w, 24, C.acentoClaro);
      const valor = this.limpo(total[1]), lv = this.negrito.widthOfTextAtSize(valor, 12);
      this.escrever(this.caber(total[0], w - 28 - lv, 9.75, this.negrito), x + 9, this.y + 7.5, { tamanho: 9.75, fonte: this.negrito, cor: C.acento });
      this.escrever(valor, x + w - 9 - lv, this.y + 6, { tamanho: 12, fonte: this.negrito, cor: C.acento });
      this.y += 24;
    } };
  }

  /**
   * Quem assina, lado a lado (até três por linha): a linha, o nome e o CPF ou CNPJ. Não parte entre folhas.
   * `imagem`: a assinatura feita no sistema, em cima da linha.
   */
  assinaturas(quem: readonly { nome: string; apoio?: string | null; imagem?: PDFImage | null }[]) {
    if (!quem.length) return;
    const colunas = Math.min(quem.length, 3), vao = 24, w = Math.min(240, (this.util - vao * (colunas - 1)) / colunas);
    const linha = quem.some((q) => q.imagem) ? 50 : Math.max(28, this.vao(36));
    for (let i = 0; i < quem.length; i += colunas) {
      const faixa = quem.slice(i, i + colunas).map((q) => ({ imagem: q.imagem, nome: this.linhas(q.nome, w, 9, this.negrito), apoio: q.apoio ? this.linhas(q.apoio, w, 9) : [] }));
      const altura = linha + 4 + Math.max(...faixa.map((f) => (f.nome.length + f.apoio.length) * 12)) + 6;
      this.garantir(altura);
      const inicio = MARGEM + (this.util - (faixa.length * w + (faixa.length - 1) * vao)) / 2;
      faixa.forEach((f, n) => {
        const x = inicio + n * (w + vao);
        this.reta(x, this.y + linha, x + w, this.y + linha, C.texto, 0.75);
        if (f.imagem) {
          const escala = Math.min(150 / f.imagem.width, 44 / f.imagem.height, 1), li = f.imagem.width * escala;
          this.pagina.drawImage(f.imagem, { x: x + (w - li) / 2, y: this.altura - (this.y + linha) + 2, width: li, height: f.imagem.height * escala });
        }
        [...f.nome.map((t) => [t, this.negrito, C.texto] as const), ...f.apoio.map((t) => [t, this.normal, C.apoio] as const)]
          .forEach(([t, fonte, cor], k) => this.escrever(t, x + (w - fonte.widthOfTextAtSize(t, 9)) / 2, this.y + linha + 4 + k * 12, { tamanho: 9, fonte, cor }));
      });
      this.y += altura;
    }
  }

  /**
   * Tabela com cabeçalho que se repete a cada folha. `colunas`: largura e título; cada célula é
   * quebrada em linhas dentro da coluna, e a linha da tabela só é partida entre folhas quando passa de um terço
   * da folha (antes o texto saía pela borda de baixo e sumia).
   */
  tabela(colunas: { titulo: string; largura: number; negrito?: boolean; direita?: boolean }[], linhas: string[][], op: {
    tamanho?: number;
    /** O espaço em cima e embaixo do texto da linha, somados (o relatório de muitas linhas usa menos) */
    folga?: number;
    /** O link de cada célula (mesma forma de `linhas`; vazio = sem link): o texto sai na cor do acento e a célula abre o endereço */
    links?: (string | null | undefined)[][];
    /** Sem os títulos e com o fundo de destaque: a linha de total, embaixo de outra tabela com as mesmas colunas */
    linhaDeTotal?: boolean;
    /** O título de seção em cima da tabela: vai para a folha do cabeçalho e da primeira linha, qualquer que seja a altura delas */
    secao?: string;
    /** O que fecha a tabela (o total): sai sempre na folha da última linha */
    fecho?: FechoTabela;
    /** O estilo de cada linha: o recuo da 1ª coluna, o negrito e o fundo (a do nível de cima, a de subtotal) */
    estilo?: (linha: number) => { recuo?: number; negrito?: boolean; fundo?: RGB; tinta?: (coluna: number) => RGB | undefined } | undefined;
    /** Linhas que não se separam da próxima (o título de um grupo) */
    junto?: (linha: number) => boolean;
    /** O grupo de cada linha (o local do equipamento): uma faixa com o nome antes da 1ª linha dele, repetida na folha seguinte */
    grupo?: (linha: number) => string | undefined;
  } = {}) {
    const padrao = this.padrao, tamanho = op.tamanho ?? (padrao ? 8.25 : 8.5), recuo = padrao ? 6 : 5, entrelinha = tamanho * 1.35, tamCab = padrao ? 8.25 : 7, passoCab = padrao ? 10.5 : 8.5;
    const folga = op.folga ?? (padrao ? 8 : 7), acima = padrao ? folga / 2 + tamanho * 0.17 : 4;
    const x0 = MARGEM;
    // O título da coluna pode ter quebra de linha ("Ocupantes\nfixos"): o cabeçalho cresce 8,5 pt por linha a mais
    const titulos = colunas.map((c) => (padrao ? this.linhas(c.titulo.replace(/\n/g, " "), c.largura - 2 * recuo, tamCab, this.negrito) : this.limpo(c.titulo.toUpperCase()).split("\n")));
    const alturaCabecalho = 18 + (Math.max(...titulos.map((t) => t.length)) - 1) * passoCab;
    const cabecalho = () => {
      this.caixa(x0, this.y, this.util, alturaCabecalho, C.fundo, padrao ? undefined : C.borda);
      if (padrao) for (const y of [this.y, this.y + alturaCabecalho]) this.reta(x0, y, x0 + this.util, y, C.borda);
      let x = x0;
      colunas.forEach((c, i) => {
        // coluna de número tem o cabeçalho à direita também: "QTD." à esquerda de uma coluna de
        // números alinhados à direita fica solto, parecendo cabeçalho da coluna vizinha
        // no padrão, os títulos se apoiam na linha de baixo
        const y0 = this.y + 5.5 + (padrao ? alturaCabecalho - 18 - (titulos[i].length - 1) * passoCab - 0.5 : 0);
        titulos[i].forEach((titulo, n) => {
          const dx = c.direita ? c.largura - recuo - this.negrito.widthOfTextAtSize(titulo, tamCab) : recuo;
          this.escrever(titulo, x + dx, y0 + n * passoCab, { tamanho: tamCab, fonte: this.negrito, cor: C.apoio });
        });
        x += c.largura;
      });
      this.y += alturaCabecalho;
      if (grupo) this.faixaDoGrupo(grupo);
    };
    let grupo = "";
    const folha = this.fim - this.topo - (op.linhaDeTotal ? 0 : alturaCabecalho);
    // Só parte entre folhas a linha com mais de um terço da folha: a menor vai inteira para a seguinte
    const parte = (total: number) => total * entrelinha + folga > folha / 3;
    if (!op.linhaDeTotal) {
      // O cabeçalho leva junto a primeira linha (ou o começo dela): nunca fica sozinho no fim da folha
      const primeira = Math.max(1, ...(linhas[0] ?? []).map((v, i) => this.linhas(v, colunas[i].largura - 2 * recuo, tamanho, colunas[i].negrito ? this.negrito : this.normal).length));
      const comeco = alturaCabecalho + (parte(primeira) ? LINHAS_NA_QUEBRA : Math.max(2, primeira)) * entrelinha + folga + (op.grupo?.(0) ? ALTURA_DO_GRUPO : 0) + (linhas.length === 1 ? op.fecho?.altura ?? 0 : 0);
      if (op.secao) this.titulo(op.secao, comeco);
      this.garantir(comeco);
      cabecalho();
    }
    const anterior = this.aoQuebrar;
    this.aoQuebrar = op.linhaDeTotal ? null : cabecalho;
    /** Quantas linhas de texto tem a linha `k` da tabela */
    const linhasDe = (k: number) => Math.max(1, ...linhas[k].map((v, i) => this.linhas(v, colunas[i].largura - 2 * recuo - (i ? 0 : op.estilo?.(k)?.recuo ?? 0), tamanho, op.estilo?.(k)?.negrito || colunas[i].negrito ? this.negrito : this.normal).length));
    linhas.forEach((linha, l) => {
      const est = op.estilo?.(l), daColuna = (i: number) => (est?.negrito || colunas[i].negrito ? this.negrito : this.normal), avanco = (i: number) => (i ? 0 : est?.recuo ?? 0);
      // Número não quebra no meio ("R$" numa linha e o valor na outra): a coluna à direita diminui a letra até caber
      const tamanhos = linha.map((v, i) => {
        const largura = colunas[i].largura - 2 * recuo, texto = this.limpo(v);
        const numero = colunas[i].direita && /^[-+]?\s*(R\$)?[-+\s\d.,%]+$/.test(texto);
        // No padrão, a data e o código também não quebram no meio, quando falta pouco para caber
        if (!numero && !(padrao && texto && !/\s/.test(texto))) return tamanho;
        const fonte = daColuna(i), w = Math.max(...texto.split("\n").map((t) => fonte.widthOfTextAtSize(t, tamanho)));
        if (!numero && w > largura * 1.25) return tamanho;
        return w > largura ? Math.max(5.5, (tamanho * largura) / w - 0.01) : tamanho;
      });
      const inteiras = linha.map((v, i) => this.linhas(v, colunas[i].largura - 2 * recuo - avanco(i), tamanhos[i], daColuna(i)));
      const total = Math.max(...inteiras.map((c) => c.length));
      const partida = parte(total);
      // O total e a última linha juntos; o título do grupo com a primeira linha dele
      let presa = l === linhas.length - 1 ? op.fecho?.altura ?? 0 : 0;
      for (let k = l; op.junto?.(k) && k < linhas.length - 1; k++) presa += linhasDe(k + 1) * entrelinha + folga + (k + 1 === linhas.length - 1 ? op.fecho?.altura ?? 0 : 0);
      const novo = op.grupo?.(l) ?? "";
      if (novo !== grupo) {
        // A faixa vai com a 1ª linha do grupo; na folha nova, quem a desenha é ela mesma, não o cabeçalho
        grupo = "";
        this.manterJunto(ALTURA_DO_GRUPO + (partida ? LINHAS_NA_QUEBRA : total) * entrelinha + folga + presa);
        grupo = novo;
        if (novo) this.faixaDoGrupo(novo);
      }
      for (let de = 0; de < total;) {
        this.garantir(partida ? Math.min(total - de, LINHAS_NA_QUEBRA) * entrelinha + folga : total * entrelinha + folga + presa);
        const cabem = partida ? Math.max(1, Math.floor((this.fim - this.y - folga) / entrelinha)) : total;
        const celulas = inteiras.map((c) => c.slice(de, de + cabem));
        const altura = Math.max(...celulas.map((c) => c.length)) * entrelinha + folga;
        de += cabem;
        const fundo = est?.fundo ?? (padrao && !op.linhaDeTotal && l % 2 ? C.zebra : undefined);
        if (fundo) this.caixa(x0, this.y, this.util, altura, fundo);
        if (op.linhaDeTotal) this.caixa(x0, this.y, this.util, altura, C.acentoClaro);
        let x = x0;
        celulas.forEach((linhasDaCelula, i) => {
          const url = op.links?.[l]?.[i];
          const fonte = daColuna(i), tamanho = tamanhos[i], tinta = est?.tinta?.(i);
          let largo = 0;
          linhasDaCelula.forEach((t, n) => {
            const w = fonte.widthOfTextAtSize(t, tamanho);
            largo = Math.max(largo, w);
            const dx = colunas[i].direita ? colunas[i].largura - recuo - w : recuo + avanco(i);
            this.escrever(t, x + dx, this.y + acima + n * entrelinha, { tamanho, fonte, ...(url ? { cor: C.acento } : tinta ? { cor: tinta } : {}) });
            if (url) this.reta(x + dx, this.y + acima + n * entrelinha + tamanho + 0.5, x + dx + w, this.y + acima + n * entrelinha + tamanho + 0.5, C.acento, 0.5);
          });
          if (url && linhasDaCelula.length) this.link(x + recuo - 1, this.y + 2, Math.min(largo + 2, colunas[i].largura - recuo), linhasDaCelula.length * entrelinha + 2, url);
          x += colunas[i].largura;
        });
        this.y += altura;
        this.reta(x0, this.y, x0 + this.util, this.y, C.linha);
      }
    });
    this.aoQuebrar = anterior;
    op.fecho?.desenhar();
    this.espaco(10);
  }

  /** A faixa com o nome do grupo (o local), dentro de uma tabela */
  faixaDoGrupo(nome: string) {
    this.caixa(MARGEM, this.y, this.util, ALTURA_DO_GRUPO, C.acentoClaro);
    this.escrever(this.caber(nome, this.util - 12, 8.25, this.negrito), MARGEM + 6, this.y + 4.5, { tamanho: 8.25, fonte: this.negrito });
    this.y += ALTURA_DO_GRUPO;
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
    const tamanhoRotulo = this.padrao ? 8.25 : 7, tamanhoValor = this.padrao ? 9 : 9.5;

    for (let i = 0; i < linhas.length; i += colunas) {
      const dupla = linhas.slice(i, i + colunas);
      const valores = dupla.map((l) => this.linhas(l.valor, this.padrao && dupla.length === 1 ? this.util : largura, tamanhoValor)), entrelinha = tamanhoValor * 1.35;
      const total = Math.max(...valores.map((v) => v.length)), moldura = tamanhoRotulo + 9;
      const partida = total * entrelinha + moldura > this.fim - this.topo;
      for (let de = 0; de < total;) {
        this.garantir((partida ? Math.min(total - de, LINHAS_NA_QUEBRA) : total) * entrelinha + moldura);
        const cabem = partida ? Math.max(1, Math.floor((this.fim - this.y - moldura) / entrelinha)) : total;
        const topo = this.y;
        dupla.forEach((linha, n) => {
          const x = MARGEM + n * (largura + vao);
          if (!de) this.escrever(this.padrao ? this.caber(linha.rotulo, largura, tamanhoRotulo) : linha.rotulo.toUpperCase(), x, topo, { tamanho: tamanhoRotulo, fonte: this.padrao ? this.normal : this.negrito, cor: C.apoio });
          valores[n].slice(de, de + cabem).forEach((texto, k) => this.escrever(texto, x, topo + tamanhoRotulo + 5 + k * entrelinha, { tamanho: tamanhoValor }));
        });
        this.y = topo + Math.min(cabem, total - de) * entrelinha + moldura;
        de += cabem;
      }
      this.reta(MARGEM, this.y - 3, MARGEM + this.util, this.y - 3, C.linha);
    }
    this.espaco(8);
  }

  /** A rubrica desta folha: a linha, quem rubricou à esquerda e o desenho à direita */
  private rubricar({ imagem, texto }: { imagem: PDFImage | null; texto: string }) {
    const topo = this.altura - MARGEM - ALTURA_RUBRICA, fim = this.largura - MARGEM;
    this.reta(MARGEM, topo, fim, topo, C.linha);
    let livre = this.util;
    if (imagem) {
      const escala = Math.min(90 / imagem.width, (ALTURA_RUBRICA - 4) / imagem.height, 1), w = imagem.width * escala, h = imagem.height * escala;
      this.pagina.drawImage(imagem, { x: fim - w, y: this.altura - topo - 2 - h, width: w, height: h });
      livre -= w + 12;
    }
    this.escrever(this.caber(texto, livre, 8), MARGEM, topo + 8, { tamanho: 8, cor: C.apoio });
  }

  /**
   * O rodapé de todas as folhas: empresa à esquerda, "Emitido em" no meio, paginação à direita.
   *
   * As três âncoras são fixas, mas o nome da empresa não: "Clima Total Refrigeração e
   * Climatização · Documento eletrônico" passava por cima do "Emitido em" do meio. Então a
   * esquerda é CORTADA para caber no espaço que sobra até o meio — o que importa ali é saber de
   * quem é o papel, e isso o começo do nome já diz.
   */
  rodapes(total: number) {
    this.fechado = true;
    const TAM = 7.5, VAO = 10;
    this.paginas.forEach((p, i) => {
      this.pagina = p;
      [this.largura, this.altura] = [p.getWidth(), p.getHeight()];
      if (this.m.pe) {
        const n = this.partes.findLastIndex((p) => p.inicio <= i), parte = this.partes[n];
        const pag = parte ? `Página ${i + 1 - parte.inicio} de ${(this.partes[n + 1]?.inicio ?? total) - parte.inicio}` : `Página ${i + 1} de ${total}`, larg = this.normal.widthOfTextAtSize(pag, 8), y = this.altura - 27;
        this.escrever(pag, this.largura - MARGEM - larg, y, { tamanho: 8, cor: C.apoio });
        const pe = this.linhasDePartes(parte?.pe ?? this.m.pe, this.util - larg - 24, 8).slice(0, 2);
        pe.forEach((l, k) => this.escrever(l, MARGEM, y - (pe.length - 1) * 5 + k * 10, { tamanho: 8, cor: C.apoio }));
        if (this.m.rubrica) this.rubricar(this.m.rubrica);
        return;
      }
      const y = this.altura - MARGEM - 8;
      this.reta(MARGEM, y - 8, this.largura - MARGEM, y - 8, C.borda);

      const meio = this.limpo(`Emitido em ${this.m.geradoEm}`);
      const larguraMeio = this.normal.widthOfTextAtSize(meio, TAM);
      const xMeio = (this.largura - larguraMeio) / 2;
      this.escrever(meio, xMeio, y, { tamanho: TAM, cor: C.apoio });

      const pag = `Página ${i + 1} de ${total}`;
      this.escrever(pag, this.largura - MARGEM - this.normal.widthOfTextAtSize(pag, TAM), y, { tamanho: TAM, cor: C.apoio });

      const esquerda = this.cortar(`${this.m.empresa} · Documento eletrônico`, xMeio - MARGEM - VAO, TAM);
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
