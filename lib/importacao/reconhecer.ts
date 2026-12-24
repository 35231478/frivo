/**
 * Vários arquivos de uma vez: de que cadastro é cada planilha, e em que ordem elas entram. PURO: lê o cabeçalho pelas mesmas
 * colunas e apelidos da importação de cada cadastro; o nome do arquivo só desempata. Na dúvida, não escolhe: a pessoa diz.
 */
import type { Tabela } from "@/lib/folha/planilha";
import { ENTIDADES_IMPORTACAO, IMPORTACOES, MODULO_DA_IMPORTACAO, PERMISSOES_IMPORTACAO, type EntidadeImportacao } from "@/lib/importacao/entidades";
import { COLUNAS_LANCAMENTOS, COLUNAS_LIDAS_LANCAMENTOS, ENTIDADE_LANCAMENTOS } from "@/lib/importacao/lancamentos";
import { acharCabecalho, colunasDaLeitura, escolherAba, mapearCabecalho, normalizar, type ColunaImportacao } from "@/lib/importacao/motor";
import type { Acao } from "@/lib/permissoes";

/** Receitas e despesas entram pela planilha única de lançamentos, que tem a sua própria conferência */
export type Assunto = Exclude<EntidadeImportacao, "receitas" | "despesas"> | typeof ENTIDADE_LANCAMENTOS;

/** Quem é citado vem antes de quem cita: o local, o contato e o equipamento citam o cliente; o estoque, o produto; o lançamento, todos */
export const ORDEM: readonly Assunto[] = [
  "categorias-financeiras", "centros-custo", "contas-bancarias", "clientes", "fornecedores", "unidades", "contatos",
  "servicos", "produtos", "estoque", "colaboradores", "veiculos", "equipamentos", "contratos", "pmocs", ENTIDADE_LANCAMENTOS,
];
/** De que arquivos do mesmo envio cada um depende: com um deles parado, este espera */
export const DEPENDE: Partial<Record<Assunto, readonly Assunto[]>> = {
  unidades: ["clientes"], contatos: ["clientes"], equipamentos: ["clientes", "unidades"], estoque: ["produtos"],
  contratos: ["clientes", "unidades", "servicos"], pmocs: ["clientes", "unidades", "equipamentos"],
  lancamentos: ["clientes", "fornecedores", "categorias-financeiras", "centros-custo", "contas-bancarias"],
};
export const ehAssunto = (v: unknown): v is Assunto => (ORDEM as readonly unknown[]).includes(v);
export const nomeDoAssunto = (a: Assunto) => (a === ENTIDADE_LANCAMENTOS ? "receitas e despesas" : IMPORTACOES[a].plural);
export const posicao = (a: Assunto | null) => (a ? ORDEM.indexOf(a) : ORDEM.length);

/** O que a pessoa pode importar, na ordem de entrada: a permissão de criar de cada cadastro e o módulo ligado na empresa */
export function assuntosLiberados(pode: (modulo: string, acao: Acao) => boolean, temModulo: (modulo: string) => boolean): Assunto[] {
  const libera = (e: EntidadeImportacao) => (PERMISSOES_IMPORTACAO[e].criar?.some(([m, a]) => pode(m, a)) ?? true) && (!MODULO_DA_IMPORTACAO[e] || temModulo(MODULO_DA_IMPORTACAO[e]!));
  return ORDEM.filter((a) => (a === ENTIDADE_LANCAMENTOS ? libera("receitas") || libera("despesas") : libera(a)));
}

/** O cadastro novo do motor que ninguém pôs na ordem (o teste reprova) */
export const foraDaOrdem = () => ENTIDADES_IMPORTACAO.filter((e) => e !== "receitas" && e !== "despesas" && !ehAssunto(e));

/** As palavras do nome do arquivo que dizem o assunto, além do nome do cadastro */
const NOMES: Partial<Record<Assunto, string[]>> = {
  unidades: ["localizac", "locais", "unidade", "endereco"], servicos: ["servico"], produtos: ["produto", "material", "materiais", "peca"],
  estoque: ["estoque", "saldo", "inventario"], colaboradores: ["colaborador", "funcionario", "tecnico", "equipe"], fornecedores: ["fornecedor"], clientes: ["cliente"],
  contatos: ["contato"], equipamentos: ["equipamento", "ativo", "maquina"], contratos: ["contrato"], pmocs: ["pmoc"], veiculos: ["veiculo", "frota"],
  "contas-bancarias": ["bancaria", "banco"], "categorias-financeiras": ["categoria"], "centros-custo": ["centro"],
  lancamentos: ["receber", "pagar", "receita", "despesa", "lancamento", "extrato"],
};
const citado = (a: Assunto, nome: string) => (NOMES[a] ?? []).some((p) => normalizar(nome).includes(p));

const colunasDe = (a: Assunto): { colunas: ColunaImportacao[]; colunasLidas?: ColunaImportacao[] } =>
  a === ENTIDADE_LANCAMENTOS ? { colunas: COLUNAS_LANCAMENTOS, colunasLidas: COLUNAS_LIDAS_LANCAMENTOS.slice(COLUNAS_LANCAMENTOS.length) } : IMPORTACOES[a];

export interface Reconhecido { assunto: Assunto | null; linhas: number }

/** Quanto a mais o primeiro precisa ter sobre o segundo para valer sem perguntar, e o mínimo para valer */
const FOLGA = 0.05;
const MINIMO = 0.35;
/** Com o nome do arquivo (ou da aba) apontando um cadastro só, bastam estas colunas dele no cabeçalho */
const COLUNAS_COM_NOME = 3;
const LINHAS_DO_CABECALHO = 20;
/** Têm quase as mesmas colunas (nome, documento, telefone, e-mail): entre eles, quem decide é o nome */
const PESSOAS: readonly Assunto[] = ["clientes", "fornecedores", "contatos", "colaboradores"];

export function reconhecer(abas: { nome: string; tabela: Tabela }[], arquivo: string): Reconhecido {
  const notas = ORDEM.map((a) => {
    const def = colunasDe(a), colunas = colunasDaLeitura(def);
    const tabela = escolherAba(abas, def);
    const i = acharCabecalho(tabela, colunas);
    if (i < 0) return { a, nota: 0, achadas: 0, linhas: 0 };
    const { mapa, ignoradas } = mapearCabecalho(tabela[i], colunas);
    // Sem uma coluna obrigatória, cai pela metade (ainda dá para ligar à mão)
    const falta = colunas.some((c) => c.obrig && !mapa.has(c.chave));
    const entende = mapa.size ? 0.7 * (mapa.size / (mapa.size + ignoradas.length)) + 0.3 * Math.min(1, mapa.size / 6) : 0;
    return { a, nota: falta ? entende / 2 : entende, achadas: mapa.size, linhas: tabela.slice(i + 1).filter((l) => l.some((c) => c != null && String(c).trim() !== "")).length };
  }).sort((x, y) => y.nota - x.nota);
  const [um, dois] = notas;
  for (const nome of [arquivo.replace(/\.[^.]+$/, ""), abas.length === 1 ? abas[0].nome : ""]) {
    const [x, ...outros] = notas.filter((n) => n.achadas && citado(n.a, nome));
    if (x && !outros.length && (x.a === um.a || x.achadas >= COLUNAS_COM_NOME || (PESSOAS.includes(x.a) && PESSOAS.includes(um.a)))) return { assunto: x.a, linhas: x.linhas };
  }
  // Com uma coluna "Cliente" ou "Código do fornecedor", a lista não é a dos próprios clientes: o cabeçalho desmente
  const titulos = abas.flatMap((a) => a.tabela.slice(0, LINHAS_DO_CABECALHO).flat()).map((c) => (typeof c === "string" ? normalizar(c) : ""));
  const desmente = (um.a === "clientes" || um.a === "fornecedores") && (titulos.includes("cliente") || (um.a === "clientes" && titulos.some((t) => t.includes("fornecedor"))));
  return { assunto: um.nota >= MINIMO && um.nota - dois.nota >= FOLGA && !desmente ? um.a : null, linhas: um.linhas };
}
