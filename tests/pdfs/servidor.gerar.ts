/**
 * Os PDFs feitos no servidor (lib/pdf/desenho), nos mesmos casos fictícios dos que saem pela impressão do navegador.
 * Um PDF por documento e caso, em $PDFS_SAIDA; tests/pdfs/gerar.mjs confere e tira as imagens.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, it } from "vitest";
import { gerarContratoPdf, gerarFichaPdf } from "@/lib/admissao/admissao-pdf";
import { gerarPdfDocumento } from "@/lib/pmoc-documento-pdf";
import { gerarPdfRelatorioMensal } from "@/lib/pmoc-relatorio-mensal-pdf";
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
import { gerarPdfAditivo } from "@/lib/projetos/aditivo-pdf";
import { gerarPdfBoletim } from "@/lib/projetos/boletim-pdf";
import { empresaDaObra } from "@/lib/projetos/cabecalho-documento";
import type { DiaCliente } from "@/lib/projetos/diario";
import { gerarPdfRelatorio } from "@/lib/projetos/relatorio-pdf";
import { gerarPdfTermo } from "@/lib/projetos/termo-pdf";
import { ASSINATURA, CASOS, clienteDo, EMISSAO, empresaDo, itensDo, somaDe, type Caso } from "./casos";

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
  comparecer: ESTADOS[n % 5], resolver: ESTADOS[(n + 1) % 5], execucao: n % 3 ? null : ESTADOS[(n + 2) % 5], situacoes: { comparecer: null, resolver: null, execucao: null }, justificativa: null, motivo: n % 5 === 3 ? "Acesso ao local negado" : "",
}));

const obraDo = (c: Caso) => ({
  numero: "OB-0007", titulo: c.longo ? "Modernização do sistema de climatização central com troca de equipamentos e automação do bloco administrativo" : "Climatização da loja", cliente: clienteDo(c).nome, cpfCnpj: "12.345.678/0001-95",
  local: c.longo ? enderecoDe(c) : "Loja 2 · Avenida Brasil, 500 — Jardim — Várzea Grande/MT",
});
const aprovacaoDo = (c: Caso) => (c.itens % 2 ? null : { em: "2026-12-22T18:40:00.000Z", origem: "LINK", nome: c.longo ? "Maximiliano Alexandrino de Albuquerque Cavalcanti Figueiredo" : "Marina Teste", documento: "123.456.789-09", assinaturaUrl: ASSINATURA });
const linhaBoletim = (i: ReturnType<typeof itensDo>[number], n: number) => {
  const contratado = i.valorTotal, anterior = n % 3 ? 0 : Math.round(contratado * 30) / 100, periodo = Math.round(contratado * 40) / 100, acumulado = Math.round((anterior + periodo) * 100) / 100;
  return { codigo: `1.${n + 1}`, descricao: i.descricao, unidade: i.unidade, quantidadePeriodo: Math.round(i.quantidade * 40) / 100, quantidadeAcumulada: 0, saldoQuantidade: 0, percentualAcumulado: n % 3 ? 40 : 70, contratado, anterior, periodo, acumulado, saldo: Math.round((contratado - acumulado) * 100) / 100 };
};
const somaBoletim = (l: ReturnType<typeof linhaBoletim>[]) => { const t = (k: "contratado" | "anterior" | "periodo" | "acumulado" | "saldo") => Math.round(l.reduce((s, x) => s + x[k], 0) * 100) / 100; return { contratado: t("contratado"), anterior: t("anterior"), periodo: t("periodo"), acumulado: t("acumulado"), saldo: t("saldo") }; };
const diarioDo = (c: Caso): DiaCliente[] => itensDo(c).slice(0, 12).map((i, n) => ({
  dia: dia(n), titulo: `Terça-feira, ${dia(n).split("-").reverse().join("/")}`, pessoas: ["Carlos Exemplo", "Bruna Exemplo"], nota: n % 4 ? null : { clima: "Sol", visitaCliente: null, observacao: c.texto && !n ? c.texto : "Acesso liberado às 8h." },
  itens: [{ osNumero: `OS-${4200 + n}`, etapa: "Instalação", titulo: i.descricao, situacao: "Concluída", feito: "Fixação dos suportes, passagem da linha frigorígena e teste de estanqueidade.", quantidade: i.quantidade, unidade: i.unidade, pausas: [], fotos: Array.from({ length: n % 4 }, (_, k) => ({ id: `f${n}-${k}`, src: "https://ficticia.example.com/foto" })) }],
}));
let foto: Promise<string> | null = null;
const lerFoto = () => (foto ??= sharp({ create: { width: 640, height: 480, channels: 3, background: "#9fb7c1" } }).jpeg().toBuffer().then((b) => `data:image/jpeg;base64,${b.toString("base64")}`));

/* ── PMOC, relatório mensal do PMOC e admissão ── */
const empresaPmoc = (c: Caso) => {
  const { logo, ...e } = empresaDo(c);
  return { nome: e.nomeFantasia, linhas: ["CNPJ 11.222.333/0001-81", `${e.endereco}, ${e.numero} — ${e.bairro} — ${e.cidade}/${e.estado}`, `(65) 3333-4444 · ${e.email} · ${e.site}`], logo, timbre: e };
};
const equipamentosDe = (c: Caso) => Array.from({ length: c.itens }, (_, n) => ({
  tag: `AC-${String(n + 1).padStart(3, "0")}`, descricao: c.longo && n % 2 === 0 ? "Evaporadora cassete quatro vias Marca Exemplo XR-60 com condensadora no telhado técnico do bloco administrativo" : `Marca Exemplo XR-${12 + n}`,
  tipo: "Split hi-wall", capacidade: "12.000 BTU/h", local: c.longo ? "Bloco administrativo · Auditório principal do segundo pavimento" : `Térreo · Sala ${101 + n}`,
}));
const MESES_PMOC = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"];
const SITUACOES_PMOC = [["REALIZADA", "OK"], ["REALIZADA", "OK"], ["ATRASADA", "ATR"], ["NAO_REALIZADA", "NÃO"], ["CANCELADA", "CANC"], ["PREVISTA", "PREV"]] as const;
const ddmm = (m: string, n: number) => `${String(1 + (n % 28)).padStart(2, "0")}/${m.slice(5)}`;
const RT = { nome: "Paula Exemplo Fictícia", crea: "CREA MT-012345", registroUf: "MT", rnp: "1234567890" };
const TEXTO_PMOC = "Este Plano de Manutenção, Operação e Controle atende à Lei 13.589/2018 e à Portaria GM/MS 3.523/1998.\n\nOs serviços seguem a ABNT NBR 13971 e a Resolução RE nº 09/2003 da Anvisa.";
const pmocDe = (c: Caso) => {
  const equipamentos = equipamentosDe(c), cliente = clienteDo(c), n = equipamentos.length;
  const ocorrencias = equipamentos.slice(0, 12).map((e, i) => ({ data: `${String(i + 1).padStart(2, "0")}/12/2026`, equipamento: `${e.tag} · ${e.descricao}`, descricao: "Dreno obstruído, com água na bandeja.", resolucao: i % 2 ? "Dreno desobstruído e testado." : "", gravidade: "Média", situacao: i % 2 ? "Resolvida em 15/12/2026" : "Aberta", os: `OS-${4200 + i}`, osHref: "https://ficticia.example.com/os" }));
  return {
    nome: c.longo ? "PMOC do complexo administrativo, hospitalar e de distribuição do Centro-Oeste" : "PMOC Mercado Exemplo", status: "VIGENTE", statusRotulo: "Vigente", vigencia: "01/07/2026 a 30/06/2027", empresa: empresaPmoc(c),
    identificacao: [
      { grupo: "Estabelecimento", campos: [{ rotulo: "Cliente", valor: cliente.nome }, { rotulo: "CNPJ/CPF", valor: "12.345.678/0001-95" }, { rotulo: "Local", valor: "Matriz" }, { rotulo: "Endereço", valor: enderecoDe(c) }] },
      { grupo: "Plano", campos: [{ rotulo: "Vigência", valor: "01/07/2026 a 30/06/2027" }, { rotulo: "Equipamentos cobertos", valor: String(n) }, { rotulo: "Empresa responsável", valor: empresaDo(c).nomeFantasia }] },
      { grupo: "Responsabilidade técnica", campos: [{ rotulo: "Responsável Técnico", valor: RT.nome }, { rotulo: "Registro", valor: "CREA MT-012345 · RNP 1234567890" }, { rotulo: "Contato", valor: "(65) 3333-4444" }, { rotulo: "ART nº", valor: "1020260012345" }] },
    ],
    rt: RT, art: { numero: "1020260012345", arquivo: null }, texto: (c.texto || TEXTO_PMOC).split("\n\n"),
    recomendacoes: ["Em parada, ruído anormal, vazamento de água ou de fluido refrigerante, ou gelo no equipamento: desligar no controle ou no disjuntor e chamar a empresa responsável.", "Não abrir o equipamento nem tentar religar mais de uma vez.", "Toda falha vira ocorrência no plano: pelo portal do cliente ou pelo contato da empresa responsável.", "Contato da empresa responsável: (65) 3333-4444."],
    equipamentos, inativos: n > 5 ? 1 : 0, servicos: [{ tipoOsId: "a", codigo: "MP", nome: "Manutenção preventiva" }, { tipoOsId: "b", codigo: "LQ", nome: "Limpeza química" }],
    itens: [{ codigo: "MP", servico: "Manutenção preventiva", aplicaSe: "Todos os equipamentos", equipamentos: n, frequencia: "Mensal", dia: 5, fimSemana: "Próximo dia útil", inicio: "05/07/2026" }, { codigo: "LQ", servico: "Limpeza química", aplicaSe: "Split hi-wall", equipamentos: n, frequencia: "Semestral", dia: 5, fimSemana: "Próximo dia útil", inicio: "05/12/2026" }],
    meses: MESES_PMOC, cronograma: equipamentos.map((e, i) => ({ equipamentoId: `q${i}`, ...e, celulas: MESES_PMOC.map((m, k) => (k === 3 ? null : { codigo: k % 6 === 5 ? "LQ" : "MP", data: ddmm(m, i), iso: `${m}-05` })) })), totalExecucoes: n * 11, observacoes: [],
    planejamento: ["Split hi-wall", "Cassete"].slice(0, n > 1 ? 2 : 1).map((tipo) => ({ tipo, equipamentos: n, atividades: Array.from({ length: Math.min(4 + n, 22) }, (_, i) => ["Limpar os filtros de ar", "Verificar a drenagem da bandeja e desobstruir quando necessário", "Medir a corrente do compressor e comparar com a placa do equipamento", "Reapertar os contatos elétricos"][i % 4]), formularios: [{ servico: "Manutenção preventiva", nome: "Preventiva mensal", campos: ["Temperatura de insuflamento", "Pressão de sucção", "Corrente"] }] })),
    ocorrencias, resumoOcorrencias: `${ocorrencias.length} registradas`,
    laudos: [{ local: "Matriz", coleta: "10/08/2026", laboratorio: "Laboratório Exemplo", validade: "10/02/2027", resultado: "Conforme", situacao: "Válido até 10/02/2027", observacao: "", valores: "CO2 780 ppm (limite 1.000) · Temperatura 23 °C · Umidade 52%" }],
    ambientes: { linhas: equipamentos.slice(0, 15).map((e, i) => ({ ambiente: `Sala ${101 + i}\nTérreo`, equipamentos: e.tag, capacidade: "12.000", area: `${20 + i}*`, fixos: "4", flutuantes: "6", carga: "11.400" })), total: { area: "300", fixos: "60", flutuantes: "90" }, estimada: true },
    cumprimento: {
      ate: "23/12/2026", resumo: "Até 23/12/2026: 83% das manutenções que já venceram foram realizadas.", percentual: "83%", meses: MESES_PMOC.slice(0, 6), totalMes: ["100%", "90%", "80%", "—", "75%", "70%"],
      linhas: equipamentos.map((e, i) => ({ tag: e.tag, descricao: e.descricao, percentual: "83%", celulas: MESES_PMOC.slice(0, 6).map((m, k) => { if (k === 3) return null; const [situacao, sigla] = SITUACOES_PMOC[(i + k) % 6]; return { situacao, sigla, data: ddmm(m, i), href: sigla === "OK" ? "https://ficticia.example.com/os" : null }; }) })),
      pendencias: equipamentos.slice(0, 10).map((e, i) => ({ data: `${String(i + 1).padStart(2, "0")}/11/2026`, equipamento: `${e.tag} · ${e.descricao}`, servico: "Manutenção preventiva", os: `OS-${4100 + i}`, situacao: "Atrasada", osHref: null })),
    },
    geradoEm: "23/12/2026", nomeArquivo: "x.pdf",
  };
};
const relatorioPmocDe = (c: Caso) => {
  const p = pmocDe(c);
  return {
    nome: p.nome, mes: "2026-12", mesTitulo: "Dezembro de 2026", empresa: p.empresa, vigenciaEncerrada: null, numeros: { previstas: c.itens, realizadas: Math.floor(c.itens / 2), atrasadas: 1, naoRealizadas: 0, aVencer: 0, percentual: "83%" }, resumoMes: "",
    identificacao: [...p.identificacao[0].campos, { rotulo: "Plano", valor: p.nome }, { rotulo: "Vigência", valor: p.vigencia }, { rotulo: "Responsável Técnico", valor: `${RT.nome} · ${RT.crea}` }, { rotulo: "ART nº", valor: p.art.numero }],
    resumoAcumulado: "No plano, até 23/12/2026: 83% das manutenções que já venceram foram realizadas.",
    manutencoes: p.equipamentos.map((e, i) => ({ data: `${String(1 + (i % 28)).padStart(2, "0")}/12/2026`, equipamento: `${e.tag} · ${e.descricao}`, servico: "Manutenção preventiva", os: `OS-${4200 + i}`, osHref: i % 2 ? null : "https://ficticia.example.com/os", situacao: i % 2 ? "Prevista" : "Realizada", atendimento: c.texto && !i ? c.texto : i % 2 ? "" : "Carlos Exemplo. Filtros limpos e dreno testado." })),
    ocorrencias: p.ocorrencias.map((o) => ({ ...o, descricao: [o.descricao, o.resolucao && `Resolução: ${o.resolucao}`].filter(Boolean).join("\n") })), ocorrenciasAbertas: p.ocorrencias.slice(0, 2),
    pendenciasAnteriores: p.cumprimento.pendencias, assinaturas: { rt: [RT.nome, `Responsável Técnico · ${RT.crea}`, `ART nº ${p.art.numero}`], estabelecimento: clienteDo(c).nome, aprovacao: null }, geradoEm: "23/12/2026", nomeArquivo: "x.pdf",
  };
};
const PESSOA = (c: Caso) => ({ nome: c.longo ? "Maximiliano Alexandrino de Albuquerque Cavalcanti Figueiredo da Conceição" : "Carlos Exemplo", cpf: "123.456.789-09" });
const provaDe = (c: Caso) => ({ nome: PESSOA(c).nome, em: "22/12/2026 15:40", ip: "203.0.113.10", navegador: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36" });
const linhasFicha = (o: Record<string, string>) => Object.entries(o).map(([rotulo, valor]) => ({ rotulo, valor }));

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
  "obra-aditivo": async (c) => {
    const itens = itensDo(c), meio = Math.ceil(itens.length / 2);
    const novos = itens.slice(0, meio).map((i, n) => ({ capitulo: "Climatização", codigo: `A${n + 1}`, descricao: i.descricao, unidade: i.unidade, quantidade: i.quantidade, valorUnitario: i.valorUnitario, valor: i.valorTotal }));
    const alteracoes = itens.slice(meio).map((i, n) => ({ codigo: `1.${n + 1}`, descricao: i.descricao, unidade: i.unidade, quantidadeAnterior: i.quantidade * 2, quantidade: n % 2 ? i.quantidade : -i.quantidade, quantidadeNova: n % 2 ? i.quantidade * 3 : i.quantidade, valorUnitario: i.valorUnitario, valor: n % 2 ? i.valorTotal : -i.valorTotal }));
    const valor = Math.round([...novos, ...alteracoes].reduce((s, l) => s + l.valor, 0) * 100) / 100, aprovacao = aprovacaoDo(c);
    return (await gerarPdfAditivo({ empresa: empresaDaObra(empresaDo(c)), obra: obraDo(c), situacao: aprovacao ? "APROVADO" : "ENVIADO", situacaoRotulo: "Aprovado", aditivo: { numero: 1, titulo: "1º aditivo", data: "2026-12-20", motivo: c.texto || "Inclusão de equipamentos pedida pelo cliente depois da visita técnica.", tipos: ["VALOR", "PRAZO"], observacao: null },
      novos, alteracoes, valores: { contratoAntes: 850000, aditivo: valor, contratoDepois: 850000 + valor, valorOriginal: 850000 }, prazo: { anterior: "2027-01-30", novo: "2027-02-28" }, aprovacao, emitidoEm: "2026-12-23", nomeArquivo: "x.pdf" } as any)).bytes;
  },
  "obra-termo": async (c) => { const a = aprovacaoDo(c); return (await gerarPdfTermo({
    empresa: empresaDaObra(empresaDo(c)), obra: { ...obraDo(c), dataEntrega: "2026-12-22" }, situacao: a ? "ASSINADO" : "PENDENTE", garantia: { meses: 12, ate: "2027-12-22", prevista: false },
    equipamentos: itensDo(c).map((_, n) => ({ nome: c.longo ? `Evaporadora cassete quatro vias ${n + 1} do auditório principal` : `Split ${n + 1}`, fabricante: "Marca Exemplo XR-12", capacidade: "12.000 BTU/h", numeroSerie: `SN2026${10000 + n}`, tag: `AC-${String(n + 1).padStart(3, "0")}`, ambiente: `Sala ${101 + n}`, garantiaAte: "2027-12-22", startup: n % 3 ? "Feito em 20/12/2026" : "Não se aplica" })),
    pendenciasJustificadas: [{ descricao: "Pintura do acabamento", justificativa: c.texto ? c.texto : "O cliente fará com a equipe dele." }], assinatura: a && { ...a, assinadoEm: a.em }, emitidoEm: "2026-12-23", nomeArquivo: "x.pdf" } as any)).bytes; },
  "obra-boletim": async (c) => {
    const linhas = itensDo(c).map(linhaBoletim), meio = Math.ceil(linhas.length / 2), partes = linhas.length > 1 ? [linhas.slice(0, meio), linhas.slice(meio)] : [linhas], total = somaBoletim(linhas);
    const entrada = Math.round(total.periodo * 10) / 100, retencao = Math.round(total.periodo * 5) / 100;
    return (await gerarPdfBoletim({ empresaId: "e1", empresa: empresaDaObra(empresaDo(c)), obra: obraDo(c), situacao: aprovacaoDo(c) ? "APROVADA" : "ENVIADA", situacaoRotulo: "Aprovada", medicao: { numero: 2, titulo: "Medição 2", periodo: "01/12/2026 a 23/12/2026", inicio: "2026-12-01", fim: "2026-12-23", base: "ITENS", observacao: c.texto || "Medição conferida na obra." },
      capitulos: partes.map((l, n) => ({ nome: n ? "Instalação e testes" : "Equipamentos", linhas: l, total: somaBoletim(l) })), total, valores: { valorBruto: total.periodo, descontoEntrada: entrada, retencaoPercentual: 5, retencaoValor: retencao, valorLiquido: Math.round((total.periodo - entrada - retencao) * 100) / 100 },
      os: itensDo(c).slice(0, 15).map((i, n) => ({ data: dia(n), numero: `OS-${4200 + n}`, etapa: "Instalação", quantidade: i.quantidade, href: "https://ficticia.example.com/os" })), etapas: [{ nome: "Projeto", avanco: 100 }, { nome: "Instalação", avanco: 62.5 }], diario: null, aprovacao: aprovacaoDo(c), emitidoEm: "2026-12-23", nomeArquivo: "x.pdf" } as any)).bytes;
  },
  "obra-relatorio": async (c) => (await gerarPdfRelatorio({
    empresaId: "e1", empresa: empresaDaObra(empresaDo(c)), obra: { ...obraDo(c), responsavel: "Paula Exemplo", situacao: "Em andamento", dataInicio: "2026-11-01", dataFim: "2027-02-28", dataEntrega: null }, periodoTexto: "Toda a obra", emitidoEm: "2026-12-23", nomeArquivo: "x.pdf",
    resumo: { avanco: 62.5, avancoEsperado: 60, prazo: "No prazo", estadoPrazo: "NO_PRAZO", os: { total: c.itens, concluidas: Math.floor(c.itens / 2) } }, etapas: itensDo(c).slice(0, 20).map((i, n) => ({ nome: i.descricao, dataInicio: dia(n), dataFim: dia(n + 3), avanco: (n * 13) % 101, situacaoRotulo: n % 2 ? "Em andamento" : "Concluída" })),
    financeiro: { medicoes: itensDo(c).slice(0, 8).map((i, n) => ({ titulo: `Medição ${n + 1}`, periodo: "01/12/2026 a 23/12/2026", valor: i.valorTotal, situacao: "Aprovada", href: "https://ficticia.example.com/m" })), medido: somaDe(itensDo(c).slice(0, 8)), recebido: 1200 },
    os: itensDo(c).map((i, n) => ({ numero: `OS-${4200 + n}`, data: dia(n), etapa: "Instalação", quantidade: i.quantidade, unidade: i.unidade, situacao: n % 2 ? "Concluída" : "Agendada", href: "https://ficticia.example.com/os" })), diario: diarioDo(c),
  } as any, { lerFoto })).bytes,
  "pmoc": async (c) => (await gerarPdfDocumento(pmocDe(c) as any)).bytes,
  "pmoc-relatorio-mensal": async (c) => (await gerarPdfRelatorioMensal(relatorioPmocDe(c) as any)).bytes,
  "ficha-admissao": async (c) => (await gerarFichaPdf({
    empresa: { ...empresaDo(c), nome: empresaDo(c).nomeFantasia }, colaborador: PESSOA(c), geradoEm: "23/12/2026 14:30",
    identificacao: linhasFicha({ "Nome completo": PESSOA(c).nome, "Nome social": "—", "Data de nascimento": "10/05/1990", "Sexo": "Masculino", "Estado civil": "Casado(a)", "Nacionalidade": "Brasileira", "Nome da mãe": "Ana Exemplo", "Nome do pai": "—", "Telefone": "(65) 99999-0000", "E-mail": "carlos@exemplo.example.com" }),
    documentos: linhasFicha({ "CPF": "123.456.789-09", "RG": "1234567-8 SSP/MT", "PIS": "123.45678.90-1", "CTPS": "12345 série 001", "Título de eleitor": "—", "CNH": "—" }),
    endereco: linhasFicha({ "Logradouro": enderecoDe(c), "CEP": "78000-000", "Cidade": "Cuiabá/MT" }), contrato: linhasFicha({ "Cargo": "Técnico de refrigeração", "CBO": "9112-05", "Salário": "R$ 3.200,00", "Data de admissão": "04/01/2027", "Jornada": c.texto || "Segunda a sexta, das 8h às 17h48", "Empregador": empresaDo(c).nomeFantasia }),
    dependentes: Array.from({ length: c.itens }, (_, n) => ({ nome: c.longo ? `Maria Eduarda Alexandrina de Albuquerque Cavalcanti ${n + 1}` : `Dependente ${n + 1}`, parentesco: "Filho(a) ou enteado(a)", nascimento: "10/05/2018", cpf: "123.456.789-09", irrf: true, salarioFamilia: n % 2 === 0 })),
    bancarios: linhasFicha({ "Banco": "Banco Fictício", "Agência": "0001", "Conta": "12345-6", "Tipo de conta": "Corrente", "Chave PIX": "—" }), prova: linhasFicha({ "Assinado por": provaDe(c).nome, "Data e hora": provaDe(c).em, "Endereço de IP": provaDe(c).ip, "Consentimento (LGPD)": provaDe(c).em }), pendencias: ["Título de eleitor", "Nome do pai"],
  } as any)).bytes,
  "contrato-trabalho": async (c) => (await gerarContratoPdf({
    empresa: { ...empresaDo(c), nome: empresaDo(c).nomeFantasia }, colaborador: PESSOA(c), geradoEm: "23/12/2026 14:30", assinatura: provaDe(c), selfie: c.itens % 2 ? null : await lerFoto(),
    texto: c.texto || itensDo(c).map((_, n) => `CLÁUSULA ${n + 1}\n\nO empregado executará a manutenção preventiva e corretiva dos equipamentos de climatização, com o registro de cada visita no sistema da empresa.`).join("\n\n"),
  } as any)).bytes,
};

describe("gera os PDFs do servidor", () => {
  mkdirSync(SAIDA, { recursive: true });
  if (SO.length && !SO.some((d) => DOCS[d])) it.skip("nenhum destes foi pedido");
  for (const [doc, gerar] of Object.entries(DOCS)) for (const c of CASOS) {
    if (SO.length && !SO.includes(doc)) continue;
    it(`${doc} ${c.id}`, async () => { writeFileSync(path.join(SAIDA, `${doc}__${c.id}.pdf`), await gerar(c)); });
  }
});
