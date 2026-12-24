/**
 * O CABEÇALHO E O PÉ dos documentos feitos no servidor, iguais aos dos que saem pela impressão do navegador
 * (components/documento/timbre-empresa.tsx): a logo, o nome, a razão social, o CNPJ, o endereço e os contatos; à direita o
 * que identifica o documento; o filete na cor da casa e o título no centro, em caixa alta.
 */
import type { AjustesFolhas } from "@/lib/pdf/folhas";
import type { PDFDocument, PDFImage } from "pdf-lib";
import { timbreEmpresa, type EmpresaTimbre } from "@/lib/orcamentos/proposta";
import { formatarCpfCnpj, formatarTelefone } from "@/lib/utils";
import { fontesDoDocumento } from "@/lib/pdf/fontes-documento";
import { embutirLogo } from "@/lib/pdf/imagem";
import { C, Desenho, MARGEM } from "@/lib/pdf/desenho";

export type EmpresaDoTimbre = EmpresaTimbre & { logo?: string | null };

/** Os campos do cadastro que o timbre usa */
export const SELECT_EMPRESA_TIMBRE = {
  nome: true, nomeFantasia: true, cnpj: true, inscricaoEstadual: true, inscricaoMunicipal: true, vendeProduto: true, vendeServico: true, email: true, telefone: true, celular: true,
  site: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true, cep: true, logo: true,
} as const;

/** "R$ 1.234,56" sem o "R$": na tabela, a coluna já diz que é dinheiro */
export const semCifrao = (valor: string) => valor.replace(/R\$\s*/, "");

/** "Empresa · CNPJ …": o mesmo começo de rodapé dos outros documentos */
export const nomeECnpj = (e: Pick<EmpresaTimbre, "nome" | "nomeFantasia" | "cnpj">) =>
  `${e.nomeFantasia?.trim() || e.nome}${e.cnpj?.trim() ? ` · CNPJ ${formatarCpfCnpj(e.cnpj)}` : ""}`;

export interface DocumentoPadrao { d: Desenho; empresa: EmpresaDoTimbre; logo: PDFImage | null }

/** Começa um documento no padrão: a letra, a logo e o pé de cada folha. `nome`: como o documento se chama no pé */
export async function documentoPadrao(doc: PDFDocument, empresa: EmpresaDoTimbre, nome: string, geradoEm: string, ajustes?: AjustesFolhas): Promise<DocumentoPadrao> {
  const [normal, negrito] = await fontesDoDocumento(doc);
  const d = new Desenho(doc, normal, negrito, { empresa: empresa.nomeFantasia?.trim() || empresa.nome, titulo: nome, geradoEm, pe: `${nome} · ${nomeECnpj(empresa)}`, ajustes });
  return { d, empresa, logo: await embutirLogo(doc, empresa.logo ?? null) };
}

export interface LadoDireito {
  /** "CONTRATO Nº" e o número em destaque */
  rotulo?: string; numero?: string;
  /** "Período" e "Dezembro de 2026" (o valor em negrito) */
  linhas?: readonly (readonly [rotulo: string, valor: string])[];
}

const LOGO_ALT = 66, LOGO_LARG = 120, NOME = 15, APOIO = 8.25, ENTRE = 12;

/** Desenha o timbre no alto da folha atual (acabada de abrir) e deixa `d.y` no começo do conteúdo */
export function timbre({ d, empresa, logo }: DocumentoPadrao, titulo: string, direita: LadoDireito = {}) {
  const t = timbreEmpresa(empresa, { doc: formatarCpfCnpj, tel: formatarTelefone });
  const topo = MARGEM;
  let x = MARGEM, altura = 0;
  if (logo) {
    const escala = Math.min(LOGO_LARG / logo.width, LOGO_ALT / logo.height), w = logo.width * escala, h = logo.height * escala;
    d.pagina.drawImage(logo, { x: MARGEM, y: d.altura - topo - h, width: w, height: h });
    x += w + 12; altura = h;
  } else {
    d.caixa(MARGEM, topo, 60, 60, C.acento);
    const letras = d.limpo(t.titulo).slice(0, 2).toUpperCase(), w = d.negrito.widthOfTextAtSize(letras, 18);
    d.escrever(letras, MARGEM + (60 - w) / 2, topo + 22, { tamanho: 18, fonte: d.negrito, cor: C.branco });
    x += 72; altura = 60;
  }

  // À direita: o número do documento e a emissão, na largura do texto mais comprido
  const linhas = [...(direita.linhas ?? []), ["", `Emitido em ${d.m.geradoEm}`] as const];
  const largura = ([r, v]: readonly [string, string]) => d.normal.widthOfTextAtSize(d.limpo(r ? `${r} ` : v), APOIO) + (r ? d.negrito.widthOfTextAtSize(d.limpo(v), APOIO) : 0);
  const max = d.util * 0.42;
  const largDireita = Math.min(max, Math.max(...linhas.map(largura), direita.numero ? d.negrito.widthOfTextAtSize(d.limpo(direita.numero), 18) : 0));
  const fim = d.largura - MARGEM;
  let yd = topo;
  if (direita.rotulo) {
    const r = d.caber(direita.rotulo.toUpperCase(), max, 8);
    d.escrever(r, fim - d.normal.widthOfTextAtSize(r, 8), yd, { tamanho: 8, cor: C.apoio }); yd += 12;
  }
  if (direita.numero) {
    let tam = 18;
    while (tam > 10 && d.negrito.widthOfTextAtSize(d.limpo(direita.numero), tam) > max) tam -= 1;
    const n = d.caber(direita.numero, max, tam, d.negrito);
    d.escrever(n, fim - d.negrito.widthOfTextAtSize(n, tam), yd, { tamanho: tam, fonte: d.negrito, cor: C.acento }); yd += tam + 6;
  }
  for (const [r, v] of linhas) {
    const inicio = r ? `${r} ` : "", lr = r ? d.normal.widthOfTextAtSize(d.limpo(inicio), APOIO) : 0, fonte = r ? d.negrito : d.normal;
    const valor = d.caber(v, max - lr, APOIO, fonte), w = lr + fonte.widthOfTextAtSize(valor, APOIO);
    if (r) d.escrever(r, fim - w, yd, { tamanho: APOIO, cor: C.apoio });
    d.escrever(valor, fim - w + lr, yd, { tamanho: APOIO, fonte, cor: r ? C.texto : C.apoio });
    yd += ENTRE;
  }

  // A empresa: o nome inteiro (quebra em linhas), e cada parte do contato inteira na linha
  const util = fim - x - largDireita - 18;
  let y = topo;
  for (const l of d.linhas(t.titulo, util, NOME, d.negrito)) { d.escrever(l, x, y, { tamanho: NOME, fonte: d.negrito }); y += NOME * 1.25; }
  y += 1;
  const partes = (v: string | null | undefined, sep?: string) => (v ? d.linhasDePartes(v, util, APOIO, sep) : []);
  for (const l of [...(t.razaoSocial ? d.linhas(t.razaoSocial, util, APOIO) : []), ...partes(t.documentos), ...partes(t.endereco, " — "), ...partes(t.contato)]) {
    const w = d.normal.widthOfTextAtSize(l, APOIO);
    d.escrever(l, x, y, { tamanho: w > util ? (APOIO * util) / w : APOIO, cor: C.apoio }); y += ENTRE;
  }

  d.y = Math.max(topo + altura, y, yd) + d.vao(8);
  d.reta(MARGEM, d.y, fim, d.y, C.acento, 1.5);
  d.espaco(14);
  for (const l of d.linhas(titulo.toLocaleUpperCase("pt-BR"), d.util, 12, d.negrito)) {
    d.escrever(l, (d.largura - d.negrito.widthOfTextAtSize(l, 12)) / 2, d.y, { tamanho: 12, fonte: d.negrito }); d.y += 16;
  }
  d.espaco(10);
}
