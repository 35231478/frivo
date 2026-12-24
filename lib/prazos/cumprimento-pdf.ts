/**
 * RELATÓRIO DE CUMPRIMENTO DE PRAZOS em PDF — o documento que a empresa manda ao cliente para
 * provar o que foi prometido e o que foi cumprido no período.
 *
 * O desenho (folha, seção, tabela, rodapé) vem de lib/pdf/desenho, a mesma maquinaria do documento
 * do PMOC e da Ficha de Admissão. As contas vêm todas de ./cumprimento: nada é recalculado aqui.
 *
 * O documento é honesto por construção: os casos SEM REGISTRO aparecem com nome e número, ficam
 * FORA do percentual, e o papel diz por quê. Um relatório que escondesse isso — ou que o somasse
 * como descumprido — mentiria para os dois lados.
 */
import { PDFDocument } from "pdf-lib";
import { C, type Desenho } from "@/lib/pdf/desenho";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { documentoPadrao, timbre, type DocumentoPadrao, type EmpresaDoTimbre } from "@/lib/pdf/timbre";
import { rotuloDocumento } from "@/lib/documento";
import type { ArquivoGerado } from "@/lib/pdf/resposta";
import {
  AJUDA_PRAZO, ESTADOS, LEGENDA_ESTADO, NOTA_CAUSA_CLIENTE, NOTA_SEM_REGISTRO, PRAZOS, ROTULO_ESTADO, ROTULO_PRAZO,
  linhaPausada, textoMedidos, textoPercentual,
  type Contagem, type EstadoCumprimento, type LinhaCumprimento, type ResumoCumprimento,
} from "./cumprimento";

export interface DadosCumprimentoPdf {
  empresa: EmpresaDoTimbre;
  /** A quem o documento se dirige; sem cliente escolhido, o relatório é da operação inteira */
  cliente: { nome: string; documento: string } | null;
  contratoNumero: string | null;
  /** "1º a 30 de novembro de 2026" — o período por extenso, como a tela mostra */
  periodo: string;
  /** O recorte da tela, por extenso: sem ele o papel pareceria o período inteiro */
  localizacao?: string | null;
  colaborador?: string | null;
  tipoOs?: string | null;
  geradoEm: string;
  resumo: ResumoCumprimento;
  linhas: LinhaCumprimento[];
  /** dd/mm/aaaa de cada abertura, já no fuso de Brasília (a lib de fuso é de quem chama) */
  aberturaDe: (l: LinhaCumprimento) => string;
}

/** O traço que ocupa o lugar do prazo que o contrato não promete. */
const VAZIO = "—";
const celula = (e: EstadoCumprimento | null) => (e ? ROTULO_ESTADO[e] : VAZIO);

/** Teto de linhas no papel: acima disso o documento vira lista telefônica e ninguém lê. */
export const LINHAS_NO_PDF = 300;

function capa(doc: DocumentoPadrao, dados: DadosCumprimentoPdf) {
  doc.d.novaPagina();
  timbre(doc, "Relatório de cumprimento de prazos", { linhas: [["Período", dados.periodo]] });
  doc.d.campos([
    { rotulo: "Cliente", valor: dados.cliente?.nome ?? "Todos os clientes" },
    ...(dados.cliente?.documento ? [{ rotulo: rotuloDocumento(dados.cliente.documento), valor: dados.cliente.documento }] : []),
    ...(dados.localizacao ? [{ rotulo: "Localização", valor: dados.localizacao }] : []),
    ...(dados.contratoNumero ? [{ rotulo: "Contrato", valor: dados.contratoNumero }] : []),
    ...(dados.colaborador ? [{ rotulo: "Colaboradores", valor: dados.colaborador }] : []),
    ...(dados.tipoOs ? [{ rotulo: "Tipos de OS", valor: dados.tipoOs }] : []),
  ]);
}

/** O número que resume tudo, com o que entrou e o que ficou de fora ao lado (não escondido no rodapé) */
function destaque(d: Desenho, c: Contagem) {
  d.espaco(4);
  d.resumo([
    ["Cumprimento no período", textoPercentual(c)], ["Prazos medidos", textoMedidos(c)],
    ["Fora do prazo", `${c.descumpridos} ${c.descumpridos === 1 ? "descumprido" : "descumpridos"}`],
    ...(c.semRegistro ? [["Sem registro", `${c.semRegistro}, fora da conta`] as const] : []),
    ...(c.causaCliente ? [[ROTULO_ESTADO.CAUSA_CLIENTE, `${c.causaCliente}, fora da conta`] as const] : []),
  ]);
}

/** Um quadro por prazo prometido: comparecer, resolver e o prazo de execução. */
function porPrazo(d: Desenho, resumo: ResumoCumprimento) {
  d.secao(1, "O que foi prometido e o que foi cumprido");
  d.tabela(
    [
      { titulo: "Prazo", largura: 134 },
      { titulo: "Cumpridos", largura: 66, direita: true },
      { titulo: "Descumpridos", largura: 78, direita: true },
      { titulo: ROTULO_ESTADO.CAUSA_CLIENTE, largura: 86, direita: true },
      { titulo: "Sem registro", largura: 74, direita: true },
      { titulo: "Cumprimento", largura: d.util - 438, direita: true },
    ],
    PRAZOS.map((p) => {
      const c = resumo[p];
      return [
        ROTULO_PRAZO[p], String(c.cumpridos), String(c.descumpridos),
        c.causaCliente ? String(c.causaCliente) : VAZIO, c.semRegistro ? String(c.semRegistro) : VAZIO,
        textoPercentual(c),
      ];
    }),
  );
  d.paragrafo(
    `${AJUDA_PRAZO.comparecer.replace("Prazo de atendimento do contrato: e", "“Comparecer” e")} ${AJUDA_PRAZO.resolver.replace("Prazo de atendimento do contrato: e", "“Resolver” e")} “${ROTULO_PRAZO.execucao}”: ${AJUDA_PRAZO.execucao.replace("O compromisso", "o compromisso")}`,
    { tamanho: 8.5, cor: C.apoio, depois: 6 },
  );
  d.paragrafo(NOTA_SEM_REGISTRO, { tamanho: 8.5, cor: C.apoio, depois: resumo.geral.causaCliente ? 6 : 14 });
  if (resumo.geral.causaCliente) d.paragrafo(NOTA_CAUSA_CLIENTE, { tamanho: 8.5, cor: C.apoio, depois: 14 });
}

/** Chamado a chamado: o cliente confere o que é dele. */
function detalhe(d: Desenho, dados: DadosCumprimentoPdf) {
  d.secao(2, "Chamado a chamado");
  if (!dados.linhas.length) {
    d.paragrafo("Nenhum prazo a relatar no período.", { tamanho: 9, cor: C.apoio, depois: 12 });
    return;
  }
  const mostradas = dados.linhas.slice(0, LINHAS_NO_PDF);
  // "Causa do cliente" cabe numa linha só (quebrada, a tabela fica alta). Sem a coluna do cliente, as cinco dividem a folha
  const estado = dados.cliente ? 105 : 80, abertura = dados.cliente ? 90 : 64, numero = dados.cliente ? d.util - abertura - estado * 3 : 86;
  const colunas = [
    { titulo: "Número", largura: numero },
    { titulo: "Abertura", largura: abertura },
    ...(dados.cliente ? [] : [{ titulo: "Cliente", largura: d.util - numero - abertura - estado * 3 }]),
    { titulo: "Comparecer", largura: estado },
    { titulo: "Resolver", largura: estado },
    { titulo: "Execução", largura: estado },
  ];
  d.tabela(colunas, mostradas.map((l) => [
    l.numero, dados.aberturaDe(l),
    ...(dados.cliente ? [] : [l.clienteNome]),
    celula(l.comparecer), celula(l.resolver), celula(l.execucao),
  ]));
  if (dados.linhas.length > mostradas.length) {
    d.paragrafo(`Mostrando os ${mostradas.length} primeiros de ${dados.linhas.length} chamados do período. Os percentuais acima consideram todos.`,
      { tamanho: 8.5, cor: C.apoio, depois: 10 });
  }
  // o motivo de cada pausa, chamado a chamado: tirar do percentual sem dizer por quê seria esconder
  const pausados = mostradas.filter(linhaPausada);
  if (pausados.length) {
    d.paragrafo(`Fora do percentual por causa do cliente: ${pausados.map((l) => `${l.numero} — ${l.motivo || "motivo não informado"}`).join("; ")}.`,
      { tamanho: 8.5, cor: C.apoio, depois: 10 });
  }
}

/** O que cada palavra quer dizer — para o cliente ler sozinho, sem telefonar perguntando. */
function legenda(d: Desenho, resumo: ResumoCumprimento) {
  const linhas = [
    // os quatro estados, na mesma ordem e com as mesmas palavras da tela
    ...ESTADOS.map((e) => ({ rotulo: ROTULO_ESTADO[e], valor: LEGENDA_ESTADO[e] })),
    { rotulo: "Percentual de cumprimento", valor: `Prazos cumpridos dividido pelos prazos que contam (cumpridos + descumpridos). Fora dessa conta ficam os sem registro e os de causa do cliente, ambos listados acima. No período: ${textoPercentual(resumo.geral)}.` },
  ];
  // A legenda inteira na mesma folha, com o título
  d.manterJunto(d.alturaCampos(linhas) + 24);
  d.secao(3, "Como ler este relatório");
  d.campos(linhas);
}

async function folhasDoCumprimento(dados: DadosCumprimentoPdf, ajustes: AjustesFolhas) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Cumprimento de prazos — ${dados.cliente?.nome ?? (dados.empresa.nomeFantasia?.trim() || dados.empresa.nome)}`);
  pdf.setProducer("Frivo");
  const doc = await documentoPadrao(pdf, dados.empresa, "Cumprimento de prazos", dados.geradoEm, ajustes), { d } = doc;

  capa(doc, dados);
  destaque(d, dados.resumo.geral);
  porPrazo(d, dados.resumo);
  detalhe(d, dados);
  legenda(d, dados.resumo);
  d.rodapes(d.paginas.length);

  const alvo = dados.cliente?.nome ?? (dados.empresa.nomeFantasia?.trim() || dados.empresa.nome);
  return { d, salvar: async () => ({ bytes: await pdf.save(), nomeArquivo: `Cumprimento de prazos — ${alvo} — ${dados.periodo}.pdf` }) };
}

/** O relatório de cumprimento de prazos em PDF. */
export async function gerarCumprimentoPdf(dados: DadosCumprimentoPdf): Promise<ArquivoGerado> {
  return comUltimaFolhaCheia((ajustes) => folhasDoCumprimento(dados, ajustes));
}
