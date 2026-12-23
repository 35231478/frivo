/**
 * OS CASOS DE PROVA dos PDFs, com dados fictícios: 1 item, 40 itens, nome e endereço muito longos, sem logo, logo
 * larga, logo alta e texto de 3 páginas. Todo documento é gerado em todos eles (docs/varredura/pdfs.md).
 */
import { deflateSync } from "node:zlib";

export interface Caso { id: string; itens: number; longo: boolean; logo: "normal" | "sem" | "larga" | "alta"; texto: string }

const FRASE = "A empresa executa a manutenção preventiva e corretiva dos equipamentos de climatização, com limpeza de filtros e serpentinas, conferência do dreno, medição de pressões e correntes, reaperto dos contatos elétricos e registro de cada visita. ";
/** Cerca de 3 folhas A4 no corpo dos documentos */
export const TEXTO_3_PAGINAS = Array.from({ length: 24 }, (_, i) => (i % 6 === 0 ? `CAPÍTULO ${i / 6 + 1}\n\n` : "") + FRASE.repeat(3).trim()).join("\n\n");

const PADRAO: Caso[] = [
  { id: "1-item", itens: 1, longo: false, logo: "normal", texto: "" },
  { id: "40-itens", itens: 40, longo: false, logo: "normal", texto: "" },
  { id: "nome-longo", itens: 6, longo: true, logo: "normal", texto: "" },
  { id: "sem-logo", itens: 6, longo: false, logo: "sem", texto: "" },
  { id: "logo-larga", itens: 6, longo: false, logo: "larga", texto: "" },
  { id: "logo-alta", itens: 6, longo: false, logo: "alta", texto: "" },
  { id: "texto-3-paginas", itens: 6, longo: false, logo: "normal", texto: TEXTO_3_PAGINAS },
];

/** PDFS_ITENS="1-45": no lugar dos casos, um documento por quantidade de itens (acha a quebra ruim que só aparece numa delas) */
const faixa = /^(\d+)-(\d+)$/.exec(process.env.PDFS_ITENS ?? "");
export const CASOS: Caso[] = !faixa ? PADRAO
  : Array.from({ length: Number(faixa[2]) - Number(faixa[1]) + 1 }, (_, i) => ({ id: `n${String(Number(faixa[1]) + i).padStart(2, "0")}`, itens: Number(faixa[1]) + i, longo: false, logo: "normal" as const, texto: "" }));

/* ── Um PNG de verdade (sem biblioteca): moldura e barras, para a proporção da logo aparecer ── */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const bloco = (tipo: string, dados: Buffer) => {
  const t = Buffer.concat([Buffer.from(tipo), dados]), tam = Buffer.alloc(4), fim = Buffer.alloc(4);
  tam.writeUInt32BE(dados.length); fim.writeUInt32BE(crc(t));
  return Buffer.concat([tam, t, fim]);
};
export function png(l: number, a: number, cor: [number, number, number] = [14, 88, 110], assinatura = false): string {
  const linhas = Buffer.alloc((l * 3 + 1) * a, 255);
  for (let y = 0; y < a; y++) {
    linhas[y * (l * 3 + 1)] = 0;
    for (let x = 0; x < l; x++) {
      const m = Math.max(3, Math.round(Math.min(l, a) * 0.08));
      const pinta = assinatura
        ? Math.abs(y - (a / 2 + Math.sin(x / 9) * a * 0.28)) < 2.2 && x > l * 0.1 && x < l * 0.9
        : x < m || y < m || x >= l - m || y >= a - m || (Math.abs(y / a - (1 - x / l)) < 0.12);
      if (pinta) for (let k = 0; k < 3; k++) linhas[y * (l * 3 + 1) + 1 + x * 3 + k] = assinatura ? 20 : cor[k];
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(l, 0); ihdr.writeUInt32BE(a, 4); ihdr[8] = 8; ihdr[9] = 2;
  return `data:image/png;base64,${Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco("IHDR", ihdr), bloco("IDAT", deflateSync(linhas)), bloco("IEND", Buffer.alloc(0))]).toString("base64")}`;
}
export const ASSINATURA = png(320, 110, undefined, true);
export const logoDo = (c: Caso) => c.logo === "sem" ? null : c.logo === "larga" ? png(720, 120) : c.logo === "alta" ? png(130, 420) : png(260, 260);

const LONGO = "Companhia Brasileira de Administração de Condomínios Comerciais, Hospitais e Centros de Distribuição Integrados do Centro-Oeste";
export const D = (s: string) => new Date(s);
export const EMISSAO = D("2026-12-23T14:30:00-03:00");

export const empresaDo = (c: Caso) => ({
  id: "e1", nome: c.longo ? "Clima Fictícia Refrigeração, Climatização, Manutenção Predial e Instalações Elétricas Comerciais e Industriais Ltda" : "Clima Fictícia Refrigeração Ltda",
  nomeFantasia: c.longo ? "Clima Fictícia Refrigeração e Climatização Comercial e Industrial" : "Clima Fictícia", cnpj: "11222333000181",
  inscricaoEstadual: "123.456.789.110", inscricaoMunicipal: "98765-4", telefone: "6533334444", celular: null, email: c.longo ? "atendimento.comercial.e.contratos@clima-ficticia-refrigeracao.example.com" : "contato@ficticia.example.com",
  site: "www.ficticia.example.com", endereco: c.longo ? "Avenida Historiador Rubens de Mendonça da Silva e Albuquerque Cavalcanti" : "Rua das Acácias", numero: "1200",
  complemento: c.longo ? "Bloco B, 14º andar, salas 1401 a 1408, Edifício Empresarial Fictício" : null, bairro: "Centro", cidade: "Cuiabá", estado: "MT", cep: "78000000", logo: logoDo(c),
  bancoNome: "Banco Fictício", bancoAgencia: "0001", bancoConta: "12345-6", bancoTipoConta: "CORRENTE", bancoTitular: null, pixChave: "11222333000181",
});
export const clienteDo = (c: Caso) => ({
  id: "c1", nome: c.longo ? `${LONGO} S.A.` : "Mercado Exemplo Ltda", nomeFantasia: c.longo ? LONGO : "Mercado Exemplo", cpfCnpj: "12345678000195", inscricaoEstadual: null, contato: "Marina Teste",
  email: c.longo ? "departamento.de.manutencao.predial.e.suprimentos@companhia-brasileira-ficticia.example.com" : "compras@exemplo.example.com", telefone: "6532221111", celular: null,
  endereco: c.longo ? "Rodovia Governador Mário Covas, Marginal Direita do Anel Viário Sul" : "Avenida Brasil", numero: c.longo ? "km 14,5" : "500", complemento: c.longo ? "Galpão 7, Docas 12 a 18, Portaria 3" : null,
  bairro: c.longo ? "Distrito Industrial e Comercial Senador Atílio Fontana" : "Jardim", cidade: c.longo ? "Vila Bela da Santíssima Trindade" : "Várzea Grande", estado: "MT", cep: "78100000", tipoFaturamento: "COM_APROVACAO",
});

const NOMES = ["Manutenção preventiva de split hi-wall 12.000 BTU/h", "Limpeza química da evaporadora e da condensadora", "Troca do capacitor do compressor 35 µF 380 V", "Recarga de gás refrigerante R-410A com teste de vazamento", "Tubo de cobre 3/8 com isolamento térmico", "Instalação de cassete 36.000 BTU/h com suporte e dreno"];
const NOME_LONGO = "Instalação de unidade evaporadora do tipo cassete quatro vias com painel decorativo, bomba de dreno, suportes antivibração, interligação frigorígena em cobre com isolamento térmico e alimentação elétrica dedicada";
/** Itens com valores de 2 a 7 casas, para o alinhamento à direita aparecer */
export const itensDo = (c: Caso, preco = true) => Array.from({ length: c.itens }, (_, i) => {
  const quantidade = [1, 2, 12.5, 100, 3, 1][i % 6], valorUnitario = [180, 1250.5, 48.9, 7.35, 12890, 154320.77][i % 6];
  return {
    id: `i${i}`, ordem: i, descricao: c.longo && i % 2 === 0 ? NOME_LONGO : NOMES[i % 6], quantidade, unidade: ["un", "sv", "m", "kg"][i % 4],
    valorUnitario: preco ? valorUnitario : 0, valorTotal: preco ? Math.round(quantidade * valorUnitario * 100) / 100 : 0, observacao: i % 5 === 3 ? "Executar fora do horário comercial" : null, tipo: "SERVICO",
  };
});
export const somaDe = (itens: { valorTotal: number }[]) => Math.round(itens.reduce((s, i) => s + i.valorTotal, 0) * 100) / 100;
