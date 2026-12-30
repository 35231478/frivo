/**
 * A FICHA DE ADMISSÃO e o CONTRATO ASSINADO em PDF — o que o RH baixa e manda ao contador.
 *
 * A ficha segue os blocos do eSocial (evento S-2200, "Cadastramento Inicial do Vínculo e Admissão"):
 * identificação, documentos, endereço, contrato de trabalho, dependentes e dados bancários. Não é o
 * XML do eSocial — é a ficha em papel que o escritório de contabilidade usa para lançar o evento,
 * com os campos na ordem em que ele os procura.
 *
 * Nada aqui inventa dado. Campo que o colaborador não preencheu sai como "—", e não em branco: um
 * traço diz "foi perguntado e não veio", o vazio deixa a dúvida de se o sistema esqueceu.
 *
 * O desenho (folha, seção, tabela, rodapé) vem de lib/pdf/desenho, a mesma maquinaria do documento
 * do PMOC.
 */

import { PDFDocument } from "pdf-lib";
import { C, MARGEM, type Desenho } from "@/lib/pdf/desenho";
import { comUltimaFolhaCheia, type AjustesFolhas } from "@/lib/pdf/folhas";
import { documentoPadrao, timbre, type EmpresaDoTimbre } from "@/lib/pdf/timbre";
import { embutirFoto } from "@/lib/pdf/imagem";
import type { ArquivoGerado } from "@/lib/pdf/resposta";
import { comRubrica, partesDoPapel, provaReforcada, textoComTitulos, type ProvaNoPdf } from "@/lib/assinatura-reforcada/pdf";

/** O traço que ocupa o lugar do campo não preenchido. */
export const VAZIO = "—";

export const ou = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t || VAZIO;
};

/* ───────────────────────── o que a ficha mostra ───────────────────────── */

export interface LinhaFicha { rotulo: string; valor: string }

export interface DependenteFicha {
  nome: string; parentesco: string; nascimento: string; cpf: string;
  irrf: boolean; salarioFamilia: boolean;
}

export interface DadosFicha {
  /** Cabeçalho: quem emite */
  empresa: EmpresaDoTimbre;
  colaborador: { nome: string; cpf: string };
  /** "Emitido em …" do rodapé */
  geradoEm: string;
  /** Os blocos do S-2200, na ordem em que o contador procura */
  identificacao: LinhaFicha[];
  documentos: LinhaFicha[];
  endereco: LinhaFicha[];
  contrato: LinhaFicha[];
  dependentes: DependenteFicha[];
  bancarios: LinhaFicha[];
  /** Marcos da admissão digital: quando foi assinada, por quem, de onde */
  prova: LinhaFicha[];
  /** Avisos honestos no fim (ex.: campos que ficaram sem resposta) */
  pendencias: string[];
}

/* ───────────────────────── o desenho ───────────────────────── */

/** Uma seção com o título e os campos dela. Seção vazia não aparece. */
function bloco(d: Desenho, titulo: string, linhas: LinhaFicha[]) {
  if (!linhas.length) return;
  d.titulo(titulo);
  d.campos(linhas);
}

/**
 * As colunas da tabela de dependentes. Exportada porque cada CABEÇALHO precisa caber na sua
 * coluna. Um teste mede isso com a fonte de verdade.
 */
export const colunasDependentes = (util: number) => [
  { titulo: "Nome", largura: util - 384, negrito: true },
  { titulo: "Parentesco", largura: 84 },
  { titulo: "Nascimento", largura: 66 },
  { titulo: "CPF", largura: 84 },
  { titulo: "Imposto de renda", largura: 68 },
  { titulo: "Salário-família", largura: 82 },
];

function blocoDependentes(d: Desenho, dependentes: DependenteFicha[]) {
  d.titulo("Dependentes");
  if (!dependentes.length) {
    d.paragrafo("Nenhum dependente declarado.", { tamanho: 9, cor: C.apoio, depois: 8 });
    return;
  }
  d.tabela(
    colunasDependentes(d.util),
    dependentes.map((p) => [
      p.nome, p.parentesco, ou(p.nascimento), ou(p.cpf),
      p.irrf ? "Sim" : "Não", p.salarioFamilia ? "Sim" : "Não",
    ]),
  );
}

async function folhasDaFicha(dados: DadosFicha, ajustes: AjustesFolhas) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Ficha de admissão · ${dados.colaborador.nome}`);
  doc.setAuthor(dados.empresa.nome);
  doc.setSubject("Ficha de Admissão (eSocial S-2200)");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");

  const padrao = await documentoPadrao(doc, dados.empresa, `Ficha de admissão de ${dados.colaborador.nome}`, dados.geradoEm, ajustes), { d } = padrao;
  d.novaPagina();
  timbre(padrao, "Ficha de admissão", { linhas: [["eSocial", "Evento S-2200"]] });
  d.campos([{ rotulo: "Colaborador", valor: dados.colaborador.nome }, { rotulo: "CPF", valor: ou(dados.colaborador.cpf) }]);
  bloco(d, "Identificação", dados.identificacao);
  bloco(d, "Documentos", dados.documentos);
  bloco(d, "Endereço", dados.endereco);
  bloco(d, "Contrato de trabalho", dados.contrato);
  blocoDependentes(d, dados.dependentes);
  bloco(d, "Dados bancários", dados.bancarios);

  // Os campos sem resposta vão com a assinatura: a folha final nunca tem só o aviso
  const aviso = dados.pendencias.length ? `O colaborador não preencheu: ${dados.pendencias.join(", ")}. Estes campos aparecem como ${VAZIO} na ficha.` : "";
  d.manterJunto(23 + d.alturaCampos(dados.prova) + (aviso ? 23 + d.linhas(aviso, d.util, 9).length * 13.05 : 0));
  bloco(d, "Assinatura do colaborador", dados.prova);
  if (aviso) {
    d.titulo("Campos sem resposta", 0);
    d.paragrafo(aviso, { tamanho: 9, cor: C.apoio });
  }

  d.rodapes(d.paginas.length);
  return { d, salvar: async () => ({ bytes: await doc.save(), paginas: doc.getPageCount() }) };
}

async function desenharFicha(dados: DadosFicha): Promise<{ bytes: Uint8Array; paginas: number }> {
  return comUltimaFolhaCheia((ajustes) => folhasDaFicha(dados, ajustes));
}

/** O nome do arquivo que o RH recebe — o contador arquiva por nome, então ele diz o que é. */
export const nomeDaFicha = (nomeColaborador: string) =>
  `Ficha de Admissao - ${nomeColaborador}.pdf`.replace(/\s+/g, " ");

export async function gerarFichaPdf(dados: DadosFicha): Promise<ArquivoGerado & { paginas: number }> {
  const r = await desenharFicha(dados);
  return { ...r, nomeArquivo: nomeDaFicha(dados.colaborador.nome) };
}

/* ───────────────────────── o contrato assinado ───────────────────────── */

export interface DadosContratoPdf {
  empresa: EmpresaDoTimbre;
  colaborador: { nome: string; cpf: string };
  geradoEm: string;
  /** O texto congelado no momento da assinatura — nunca o modelo de agora */
  texto: string;
  assinatura: {
    nome: string | null;
    em: string | null;
    ip: string | null;
    navegador: string | null;
  };
  /** A selfie tirada na assinatura (data URL), se houver */
  selfie: string | null;
  /** A prova da assinatura reforçada. Sem ela, o contrato sai igual ao de sempre */
  reforcada?: ProvaNoPdf | null;
}

async function folhasDoContrato(dados: DadosContratoPdf, ajustes: AjustesFolhas) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Contrato assinado · ${dados.colaborador.nome}`);
  doc.setAuthor(dados.empresa.nome);
  doc.setSubject("Contrato de trabalho assinado eletronicamente");
  doc.setCreator("Frivo"); doc.setProducer("Frivo"); doc.setLanguage("pt-BR");

  const padrao = await documentoPadrao(doc, dados.empresa, `Contrato de trabalho de ${dados.colaborador.nome}`, dados.geradoEm, ajustes), { d } = padrao;
  const fechar = () => ({ d, salvar: async () => ({
    bytes: await doc.save(),
    paginas: doc.getPageCount(),
    nomeArquivo: `Contrato assinado - ${dados.colaborador.nome}.pdf`.replace(/\s+/g, " "),
  }) });
  if (dados.reforcada) {
    await comRubrica(doc, d, dados.reforcada, dados.assinatura);
    d.novaPagina();
    timbre(padrao, "Contrato de trabalho", { linhas: [["Situação", "Assinado"]] });
    d.campos(partesDoPapel(dados.empresa, dados.colaborador));
    textoComTitulos(d, dados.texto, { depois: 8 });
    await provaReforcada(doc, d, dados.reforcada, dados);
    d.rodapes(d.paginas.length);
    return fechar();
  }
  d.novaPagina();
  timbre(padrao, "Contrato de trabalho", { linhas: [["Situação", "Assinado"]] });
  d.campos([{ rotulo: "Colaborador", valor: dados.colaborador.nome }, { rotulo: "CPF", valor: ou(dados.colaborador.cpf) }]);

  // O texto congelado, como foi aceito, com as linhas em branco
  d.paragrafo(String(dados.texto ?? "").trim(), { tamanho: 9.5, depois: 8 });

  // A prova inteira na mesma folha: os dados da assinatura, a foto e a nota
  const prova = [
    { rotulo: "Assinado por", valor: ou(dados.assinatura.nome) },
    { rotulo: "Data e hora", valor: ou(dados.assinatura.em) },
    { rotulo: "Endereço de IP", valor: ou(dados.assinatura.ip) },
    { rotulo: "Navegador", valor: ou(dados.assinatura.navegador) },
  ];
  const selfie = await embutirFoto(doc, dados.selfie);
  const escala = selfie ? Math.min(190 / selfie.width, 250 / selfie.height) : 0, larguraFoto = (selfie?.width ?? 0) * escala, alturaFoto = (selfie?.height ?? 0) * escala;
  d.manterJunto(23 + d.alturaCampos(prova) + (selfie ? alturaFoto + 26 : 0) + 30);
  d.titulo("Prova da assinatura");
  d.campos(prova);
  if (selfie) {
    d.escrever("Foto tirada na assinatura", MARGEM, d.y, { tamanho: 8.25, cor: C.apoio });
    d.y += 14;
    d.pagina.drawImage(selfie, { x: MARGEM, y: d.altura - d.y - alturaFoto, width: larguraFoto, height: alturaFoto });
    d.y += alturaFoto; d.espaco(12);
  }
  d.paragrafo(
    "Documento assinado eletronicamente pelo colaborador, por link próprio, com registro de data, hora e endereço de IP.",
    { tamanho: 8.25, cor: C.apoio },
  );

  d.rodapes(d.paginas.length);
  return fechar();
}

/**
 * O contrato como prova: o texto que a pessoa leu e aceitou, mais quem assinou, quando, de onde e
 * a foto tirada na hora. É este arquivo que responde "o que foi assinado?" dois anos depois.
 */
export async function gerarContratoPdf(dados: DadosContratoPdf): Promise<ArquivoGerado & { paginas: number }> {
  return comUltimaFolhaCheia((ajustes) => folhasDoContrato(dados, ajustes));
}
