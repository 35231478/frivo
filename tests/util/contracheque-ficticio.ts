/**
 * O PDF fictício dos contracheques, no formato do contador: uma página por pessoa com duas vias iguais, código, nome,
 * cargo cortado pela largura, CBO, admissão, rubricas em colunas e as bases no rodapé. Nenhum nome, CNPJ ou valor é real.
 */
import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

export interface RubricaFicticia { codigo: string; descricao: string; ref?: string; venc?: number; desc?: number; /** A referência sai fora da linha: negativo = para cima */ refDy?: number }
export interface PessoaFicticia {
  codigo: string; nome: string; cargo: string; cbo: string; admissao: string; salarioBase: number; rubricas: RubricaFicticia[]; fgts?: number;
  /** No lugar da soma, para testar a página que não fecha */
  liquido?: number;
}
export interface FolhaFicticia { empresa: string; cnpj: string; mes: string; titulo?: string; pessoas: PessoaFicticia[] }

const soma = (rs: RubricaFicticia[], k: "venc" | "desc") => Math.round(rs.reduce((s, r) => s + (r[k] ?? 0), 0) * 100) / 100;
const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const LINHA = 11;

function via(page: PDFPage, f: PDFFont, n: PDFFont, topo: number, x0: number, d: FolhaFicticia, p: PessoaFicticia, fixa = false) {
  const t = (s: string, x: number, y: number, o: { fonte?: PDFFont; tam?: number; fim?: boolean } = {}) => {
    const tam = o.tam ?? (fixa ? 9 : 8), fonte = o.fonte ?? f;
    const inicio = x0 + (o.fim ? x - fonte.widthOfTextAtSize(s, tam) : x);
    if (!fixa) return page.drawText(s, { x: inicio, y: topo - y, size: tam, font: fonte });
    // Letra de largura fixa, cada palavra num pedaço e de trás para a frente: o leitor de PDF não junta nada sozinho
    const letra = fonte.widthOfTextAtSize("A", tam);
    [...s.matchAll(/\S+/g)].reverse().forEach((m) => page.drawText(m[0], { x: inicio + m.index * letra, y: topo - y, size: tam, font: fonte }));
  };
  const venc = soma(p.rubricas, "venc"), desc = soma(p.rubricas, "desc"), fgts = p.fgts ?? Math.round(venc * 8) / 100;
  // Fora de ordem de propósito: o rodapé antes das rubricas, como sai de muito programa de folha
  t("Total de Vencimentos", 330, 262, { tam: 6.5 }); t("Total de Descontos", 420, 262, { tam: 6.5 });
  t(brl(venc), 408, 273, { fim: true }); t(brl(desc), 498, 273, { fim: true });
  t("Valor Líquido", 340, 290, { fonte: n }); t(brl(p.liquido ?? Math.round((venc - desc) * 100) / 100), 498, 290, { fonte: n, fim: true });
  [["Salário Base", p.salarioBase], ["Sal. Contr. INSS", venc], ["Base Cálc. FGTS", venc], ["F.G.T.S. do Mês", fgts], ["Base Cálc. IRRF", venc - desc]].forEach(([r, v], i) => {
    t(r as string, 34 + i * 82, 308, { tam: 6.5 }); t(brl(v as number), 104 + i * 82, 319, { fim: true });
  });
  t("Faixa IRRF", 446, 308, { tam: 6.5 }); t("0,00", 498, 319, { fim: true });
  t("Declaro ter recebido a importância líquida discriminada neste recibo.", 34, 336, { tam: 6 });
  t(d.empresa, 34, 14, { fonte: n, tam: 9 }); t("CNPJ:", 34, 26); t(d.cnpj, 60, 26);
  t("CC: GERAL", 220, 26); t(d.titulo ?? "Folha Mensal", 498, 14, { fim: true }); t(d.mes, 498, 26, { fim: true });
  t("Código", 34, 42, { tam: 6.5 }); t("Nome do Funcionário", 74, 42, { tam: 6.5 }); t("CBO", 300, 42, { tam: 6.5 }); t("Departamento", 350, 42, { tam: 6.5 }); t("Filial", 430, 42, { tam: 6.5 });
  t(p.codigo, 34, 53); t(p.nome, 74, 53, { fonte: n }); t(p.cbo, 300, 53); t("1", 360, 53); t("1", 435, 53);
  t(p.cargo.slice(0, 22), 74, 64); t(`Admissão: ${p.admissao}`, 350, 64);
  [["Código", 34], ["Descrição", 74], ["Referência", 270], ["Vencimentos", 345], ["Descontos", 440]].forEach(([r, x]) => t(r as string, x as number, 80, { tam: 6.5 }));
  p.rubricas.forEach((r, i) => {
    const y = 94 + i * LINHA;
    if (r.ref) t(r.ref, 310, y + (r.refDy ?? 0), { fim: true });
    if (r.venc) t(brl(r.venc), 408, y, { fim: true });
    if (r.desc) t(brl(r.desc), 498, y, { fim: true });
    t(r.descricao, 74, y); t(r.codigo, 34, y);
  });
}

export async function contrachequesFicticios(d: FolhaFicticia, op: { deitada?: boolean; umaVia?: boolean; /** Largura fixa (altura 9, letra e espaço de 5,4), palavra por palavra */ fixa?: boolean } = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(op.fixa ? StandardFonts.Courier : StandardFonts.Helvetica), n = await doc.embedFont(op.fixa ? StandardFonts.CourierBold : StandardFonts.HelveticaBold);
  for (const p of d.pessoas) {
    const page = doc.addPage(op.deitada ? [1080, 420] : [595.28, 841.89]);
    const alto = page.getHeight();
    via(page, f, n, alto - 24, 20, d, p, op.fixa);
    if (!op.umaVia) (op.deitada ? via(page, f, n, alto - 24, 540, d, p, op.fixa) : via(page, f, n, alto - 24 - 400, 20, d, p, op.fixa));
  }
  return doc.save();
}

/** Um PDF que é só imagem: página sem nenhum texto */
export async function pdfSemTexto(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([595, 842]).drawRectangle({ x: 50, y: 50, width: 200, height: 300 });
  return doc.save();
}
