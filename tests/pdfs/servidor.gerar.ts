/**
 * Os PDFs feitos no servidor (lib/pdf/desenho), nos mesmos casos fictícios dos que saem pela impressão do navegador.
 * Um PDF por documento e caso, em $PDFS_SAIDA; tests/pdfs/gerar.mjs confere e tira as imagens.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "vitest";
import { cartasDeReajustePdf } from "@/lib/contratos/carta-reajuste-pdf";
import { montarRelatorioMensal } from "@/lib/contratos/relatorio-mensal";
import { gerarPdfRelatorioMensalContrato } from "@/lib/contratos/relatorio-mensal-pdf";
import { gerarDocumentoPdf } from "@/lib/documentos/documento-pdf";
import { montarRelacao, type ParcelaRelacao } from "@/lib/financeiro/relacao-contas";
import { desenharRelacaoContas } from "@/lib/financeiro/relacao-contas-exportar";
import { resumoCumprimento, type LinhaCumprimento } from "@/lib/prazos/cumprimento";
import { gerarCumprimentoPdf } from "@/lib/prazos/cumprimento-pdf";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";
import { desenharTabela } from "@/lib/relatorios/tabela-exportar";
import { CASOS, clienteDo, EMISSAO, empresaDo, itensDo, somaDe, type Caso } from "./casos";

const SAIDA = process.env.PDFS_SAIDA!, SO = (process.env.PDFS_SO ?? "").split(",").filter(Boolean);
const GERADO = "23/12/2026 às 14:30";
const dia = (n: number) => `2026-12-${String(1 + (n % 28)).padStart(2, "0")}`;
const enderecoDe = (c: Caso) => { const x = clienteDo(c); return [`${x.endereco}, ${x.numero}`, x.complemento, x.bairro, `${x.cidade}/${x.estado}`].filter(Boolean).join(", "); };

const parcelas = (c: Caso): ParcelaRelacao[] => itensDo(c).map((i, n) => ({
  id: i.id, lado: n % 2 ? "pagar" : "receber", data: dia(Math.floor(n / 3) * 2), descricao: i.descricao, nome: n % 2 ? "Distribuidora Exemplo Ltda" : clienteDo(c).nome, vencimento: dia(Math.floor(n / 3) * 2),
  aberto: n % 3 ? i.valorTotal : 0, baixado: n % 3 ? 0 : i.valorTotal, perda: 0, href: "#",
}));

/** Uma DRE por centro de custo: grupos, linhas recuadas, subtotais, valores negativos e colunas que não cabem numa folha */
const dre = (c: Caso): RelatorioTabela => {
  const centros = c.longo ? ["Filial de Vila Bela da Santíssima Trindade", "Contratos de manutenção predial", "Obras e instalações"] : ["Filial Norte", "Contratos", "Obras"];
  const itens = itensDo(c), v = (n: number, k: number) => (n % 4 === 3 ? -1 : 1) * Math.round(itens[n].valorTotal * (0.2 + k * 0.1) * 100) / 100;
  const linha = (n: number) => ({ nivel: 1, celulas: [itens[n].descricao, ...centros.map((_, k) => v(n, k)), itens[n].valorTotal, ((n * 7) % 100) + 0.4] });
  const soma = somaDe(itens);
  const linhas = itens.flatMap((_, n) => [
    ...(n % 8 === 0 ? [{ estilo: "secao" as const, celulas: [`${n / 8 + 1}. Grupo de contas`, ...centros.map(() => soma / 3), soma, 100] }] : []), linha(n),
  ]);
  return {
    titulo: "DRE por centro de custo", arquivo: "dre", filtros: ["Período: dezembro de 2026", `Cliente: ${clienteDo(c).nome}`, "Categoria: Todas", ...(c.texto ? [c.texto.slice(0, 600).replace(/\n+/g, " ")] : [])],
    secoes: [
      { titulo: "DRE por centro de custo", colunas: [{ titulo: "Conta" }, ...centros.map((titulo) => ({ titulo, tipo: "valor" as const })), { titulo: "Total", tipo: "valor" }, { titulo: "% da receita", tipo: "percentual" }],
        linhas: [...linhas, { estilo: "total", celulas: ["Resultado do período", ...centros.map(() => soma / 3), soma, 100] }] },
      { titulo: "Lançamentos sem centro de custo", colunas: [{ titulo: "Data" }, { titulo: "Descrição" }, { titulo: "Valor", tipo: "valor" }], linhas: [] },
    ],
  };
};

const ESTADOS = ["CUMPRIDO", "DESCUMPRIDO", "CUMPRIDO", "CAUSA_CLIENTE", "SEM_REGISTRO"] as const;
const chamados = (c: Caso): LinhaCumprimento[] => itensDo(c).map((_, n) => ({
  id: `l${n}`, numero: `CH-2026-${String(n + 1).padStart(4, "0")}`, clienteNome: clienteDo(c).nome, contratoNumero: "CTR-0012", abertura: new Date(Date.UTC(2026, 11, 1 + (n % 28), 12)), status: "CONCLUIDA",
  comparecer: ESTADOS[n % 5], resolver: ESTADOS[(n + 1) % 5], execucao: n % 3 ? null : ESTADOS[(n + 2) % 5], justificativa: null, motivo: n % 5 === 3 ? "Acesso ao local negado" : "",
}));

const DOCS: Record<string, (c: Caso) => Promise<Uint8Array>> = {
  "documento-modelo": async (c) => (await gerarDocumentoPdf({
    empresa: empresaDo(c), colaborador: { nome: c.longo ? "Maximiliano Alexandrino de Albuquerque Cavalcanti Figueiredo da Silva" : "João Exemplo", cpf: "123.456.789-09" }, titulo: "Ficha de entrega de EPI", geradoEm: GERADO, tipo: "EPI",
    texto: c.texto || "Declaro que recebi os equipamentos de proteção individual abaixo, em bom estado, com a orientação de uso, guarda e conservação.\n\nComprometo-me a usar os equipamentos no trabalho e a pedir a troca quando houver dano.",
    itens: itensDo(c).map((i, n) => ({ descricao: i.descricao, ca: String(12345 + n), quantidade: 1 + (n % 3), entregaEm: dia(n) })), valores: { entregaEm: "2026-12-10" }, exigeAssinatura: true, selfie: null,
    assinatura: { nome: "João Exemplo", em: "23/12/2026 às 14:20", ip: "203.0.113.10", navegador: "Mozilla/5.0 (Linux; Android 14; Aparelho Exemplo) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" },
  })).bytes,
  "carta-reajuste": async (c) => cartasDeReajustePdf(empresaDo(c), [{
    numero: "CTR-0012", cliente: clienteDo(c).nome, documento: "12345678000195", endereco: enderecoDe(c), indice: "IPCA", percentual: 4.62, aniversario: { mes: 1, ano: 2027 }, inicioContrato: "2026-01-10",
    valorAtual: somaDe(itensDo(c)), valorNovo: Math.round(somaDe(itensDo(c)) * 104.62) / 100, valeDesde: { mes: 2, ano: 2027 }, primeiroVencimento: "2027-02-10", periodicidade: "MENSAL", pedeAceite: true,
    itens: c.itens === 1 ? [] : itensDo(c).map((i) => ({ descricao: i.descricao, de: i.valorTotal, para: Math.round(i.valorTotal * 104.62) / 100 })),
  }], EMISSAO),
  "relatorio-mensal-contrato": async (c) => (await gerarPdfRelatorioMensalContrato(montarRelatorioMensal({
    empresa: { nome: empresaDo(c).nomeFantasia, documento: "11.222.333/0001-81" }, cliente: { nome: clienteDo(c).nome, documento: "12.345.678/0001-95" }, contrato: { numero: "CTR-0012", inicio: "2026-01-10", fim: null }, mes: "2026-12", hoje: "2026-12-23", geradoEm: GERADO,
    toleranciaDias: 5, planos: ["PMOC do prédio administrativo"], prazos: { percentual: "91,7%", medidos: "11 de 12 prazos" }, art: { numero: "MT20260012345", rtNome: "Eng. Paula Exemplo", rtRegistro: "CREA MT-12345/D · UF MT", termino: "2027-06-30" },
    preventivas: itensDo(c).map((i, n) => ({ equipamentoId: `e${n}`, equipamento: c.longo ? `Evaporadora cassete quatro vias ${n + 1} do auditório principal, com painel decorativo e bomba de dreno` : `Split ${n + 1}`, local: c.longo ? enderecoDe(c) : `Sala ${101 + n}`, servico: i.descricao, osNumero: `OS-${4100 + n}`, periodo: "2026-12", dia: dia(n), feita: n % 3 !== 2, feitaEm: n % 3 !== 2 ? dia(n) : null, os: n % 3 !== 2 ? "CONCLUIDA" as const : "ABERTA" as const, motivoCliente: null })),
    chamados: itensDo(c).slice(0, 14).map((i, n) => ({ numero: `CH-2026-${String(n + 1).padStart(4, "0")}`, abertura: dia(n), servico: c.texto && !n ? c.texto.slice(0, 900) : i.descricao, situacao: n % 4 ? "Concluído" : "Em andamento", conclusao: n % 4 ? dia(n + 1) : null })),
  }), empresaDo(c))).bytes,
  "relacao-contas": async (c) => (await desenharRelacaoContas({ relacao: montarRelacao(parcelas(c), "2026-12-15"), params: { mes: "2026-12", filtro: "vencimento", lados: ["receber", "pagar"] }, empresa: empresaDo(c), geradoEm: GERADO })).pdf,
  "relatorio-tabela": async (c) => (await desenharTabela({ relatorio: dre(c), empresa: empresaDo(c), geradoEm: GERADO })).pdf,
  "cumprimento-prazos": async (c) => { const linhas = chamados(c); return (await gerarCumprimentoPdf({ empresa: empresaDo(c), cliente: { nome: clienteDo(c).nome, documento: "12.345.678/0001-95" }, contratoNumero: "CTR-0012", periodo: "1º a 31 de dezembro de 2026", geradoEm: GERADO, resumo: resumoCumprimento(linhas), linhas, aberturaDe: (l) => l.abertura.toLocaleDateString("pt-BR", { timeZone: "UTC" }) })).bytes; },
};

describe("gera os PDFs do servidor", () => {
  mkdirSync(SAIDA, { recursive: true });
  if (SO.length && !SO.some((d) => DOCS[d])) it.skip("nenhum destes foi pedido");
  for (const [doc, gerar] of Object.entries(DOCS)) for (const c of CASOS) {
    if (SO.length && !SO.includes(doc)) continue;
    it(`${doc} ${c.id}`, async () => { writeFileSync(path.join(SAIDA, `${doc}__${c.id}.pdf`), await gerar(c)); });
  }
});
