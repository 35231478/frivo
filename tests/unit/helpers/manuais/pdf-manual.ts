/**
 * Manuais de teste: PDFs fictícios gerados na hora (pdf-lib, Helvetica). Nenhum manual real de fabricante.
 */
import { randomBytes } from "node:crypto";
import { PDFDocument, StandardFonts } from "pdf-lib";

/**
 * Um PDF com uma página por item da lista (cada página: as linhas de texto, de cima para baixo). `enchimento`: bytes de
 * um anexo dentro do PDF, para chegar ao tamanho de um manual com figuras.
 */
export async function pdfDeTexto(paginas: string[][], enchimento = 0): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  for (const linhas of paginas) {
    const p = doc.addPage([595, 842]);
    linhas.forEach((l, i) => p.drawText(l, { x: 40, y: 800 - i * 16, size: 10, font: fonte }));
  }
  if (enchimento) await doc.attach(new Uint8Array(randomBytes(enchimento)), "figuras.bin");
  return doc.save();
}

/** O manual fictício do cassete LG (série ATNQ): a tabela de códigos na página 7, a limpeza do filtro na 9 */
export const PAGINAS_CASSETE: string[][] = [
  ["Manual de serviço", "Cassete Polar Linha ATNQ (fictício)", "Uso exclusivo de técnicos treinados."],
  ["Segurança", "Desligue o disjuntor antes de abrir o painel elétrico.", "Use luvas e óculos de proteção durante a manutenção."],
  ["Instalação", "Fixe o cassete na laje com quatro tirantes roscados.", "Mantenha 30 cm livres em volta da grelha de retorno."],
  ["Dreno", "A bomba de dreno eleva a água até 70 cm.", "Teste o dreno com 2 litros de água antes de fechar o forro."],
  ["Controle remoto", "Pressione MODE para trocar entre frio, ventilar e desumidificar."],
  ["Diagnóstico", "Os códigos de erro aparecem no display do painel frontal.", "Anote o código antes de desligar o aparelho."],
  [
    "Tabela de códigos de erro",
    "E4 Falha no sensor de temperatura da serpentina. Causa: sensor desconectado ou com resistência fora da curva.",
    "Solução: conferir o conector do sensor da serpentina na placa da evaporadora.",
    "CH05 Erro de comunicação entre a unidade interna e a externa. Causa: cabo de comunicação interrompido.",
    "Solução: conferir o cabo de comunicação e os bornes de ligação.",
    "P1 Proteção de alta pressão na descarga do compressor.",
  ],
  ["Peças", "Placa da evaporadora: código 6871A20000.", "Motor do ventilador: código 4681A20001."],
  ["Limpeza do filtro de ar", "Retire a grelha frontal e puxe o filtro de ar para baixo.", "Lave o filtro com água corrente e sabão neutro.", "Deixe o filtro secar à sombra antes de recolocar."],
];
