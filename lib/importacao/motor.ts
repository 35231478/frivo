/**
 * Importação em massa por planilha — MOTOR ÚNICO (puro, sem banco). Cada cadastro só declara as
 * colunas e como validar uma linha (lib/importacao/entidades.ts); o motor faz o resto, igual para todos:
 *  - lê o cabeçalho (nome exato do modelo ou apelidos; sem acento/maiúsculas), ignora o que não reconhece;
 *  - valida linha a linha — uma linha com erro NUNCA derruba as outras;
 *  - deduplica: dentro da planilha (a 2ª ocorrência vira erro) e contra o cadastro DA EMPRESA
 *    (achou → "atualizar"; sem permissão de editar → erro explicando). As chaves vêm em ordem de
 *    preferência (id_sistema → código / CNPJ-CPF → nome); duas chaves da mesma linha apontando para
 *    registros DIFERENTES = erro (nunca atualiza o registro errado);
 *  - linha que sumiu da planilha não apaga nada: a importação só cria e atualiza;
 *  - exporta no MESMO formato (as mesmas colunas), para baixar → editar → subir de novo;
 *  - teto de linhas, para não estourar o tempo da requisição;
 *  - LIGAR COLUNAS (de-para): a planilha exportada de outro sistema (cabeçalhos diferentes) é aceita
 *    sem renomear nada — a pessoa liga cada coluna do modelo a uma coluna da planilha; o resto segue
 *    automático. Faltando coluna obrigatória, o erro traz o cabeçalho da planilha para a tela ligar.
 * A gravação fica no servidor (lib/importacao/servidor.ts), que analisa o arquivo DE NOVO ao
 * confirmar — a prévia que o navegador mostrou nunca é a fonte da verdade.
 */
import type { Celula, Tabela } from "@/lib/folha/planilha";
import type { Acao } from "@/lib/permissoes";
import type { ContasNoFrivo } from "@/lib/importacao/ja-lancada";
import type { ContaDaLinha, Ligacao, LinhaComConta } from "@/lib/importacao/contas-iguais";
import { avisosDeTelefone, CAMPOS_TELEFONE } from "@/lib/importacao/aviso-telefone";
import { semZeroDeDiscagem } from "@/lib/importacao/telefones";
import { desprotegerFormula } from "@/lib/exportacao/formula";
import { avisoDeAcento, consertarTabela } from "@/lib/importacao/acento";
import { errosDeFormato, type TipoColuna } from "@/lib/importacao/formato-coluna";

export const MAX_LINHAS_IMPORTACAO = 5000;
export const MAX_BYTES_IMPORTACAO = 5 * 1024 * 1024;

export class ErroImportacao extends Error {}

/**
 * Falta coluna obrigatória: além da mensagem, o cabeçalho da planilha e o que o motor já ligou
 * sozinho — a tela mostra o "Ligar colunas" em vez de só recusar.
 */
export class ErroColunas extends ErroImportacao {
  constructor(mensagem: string, readonly ligar: LigacaoColunas) { super(mensagem); }
}

/**
 * De-para escolhido na tela: coluna do modelo → cabeçalho da planilha (texto exato, como veio) ou
 * null ("não importar"). Coluna do modelo fora do mapa segue a ligação automática (título/apelido).
 */
export type Ligacoes = Record<string, string | null>;

/** Para a tela: os cabeçalhos da planilha e a qual coluna do modelo cada um ficou ligado. */
export interface LigacaoColunas {
  cabecalho: string[];
  /** coluna do modelo → cabeçalho da planilha ligado (null = nenhum) */
  ligadas: Record<string, string | null>;
  faltando: string[];
}

/**
 * Lê o mapa de ligações que veio da tela (JSON): só colunas DESTE modelo, valores texto curto ou
 * null. Qualquer coisa fora disso → ErroImportacao (nunca adivinha).
 */
export function lerLigacoes(bruto: unknown, colunas: ColunaImportacao[]): Ligacoes | undefined {
  if (bruto == null || bruto === "") return undefined;
  let v: unknown = bruto;
  if (typeof bruto === "string") { try { v = JSON.parse(bruto); } catch { throw new ErroImportacao("Ligação de colunas inválida. Ligue as colunas de novo."); } }
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new ErroImportacao("Ligação de colunas inválida. Ligue as colunas de novo.");
  // Só as colunas do modelo (um mapa enorme já tem chave de fora e é recusado na 1ª)
  const entradas = Object.entries(v as Record<string, unknown>);
  const chaves = new Set(colunas.map((c) => c.chave));
  const saida: Ligacoes = {};
  for (const [k, x] of entradas) {
    if (!chaves.has(k)) throw new ErroImportacao(`Ligação de colunas inválida: “${k}” não é uma coluna do modelo.`);
    if (x !== null && (typeof x !== "string" || x.length > 200)) throw new ErroImportacao("Ligação de colunas inválida. Ligue as colunas de novo.");
    saida[k] = x as string | null;
  }
  return saida;
}

export interface ColunaImportacao {
  chave: string;
  /** Cabeçalho no modelo */
  titulo: string;
  obrig?: boolean;
  ajuda: string;
  exemplo: string;
  /** Data ou dinheiro: a coluna inteira é conferida (mês/dia/ano, ponto decimal; lib/importacao/formato-coluna) */
  tipo?: TipoColuna;
  /** Outros cabeçalhos aceitos (normalizados) */
  apelidos?: string[];
  /** Valores aceitos (aparecem na aba de instruções do modelo) */
  opcoes?: string[];
  /** Coluna só de quem tem a permissão (ex.: custo): sem ela, a coluna nem existe no modelo dessa pessoa (defPara) */
  restrita?: (permitido: (modulo: string, acao: Acao) => boolean, papel?: string) => boolean;
}

/** Opção de um campo referenciado (unidade, segmento, tabela de preço…): valor gravado + o que se aceita digitar. */
export interface OpcaoRef { valor: string; rotulo: string; aceitos?: string[] }

export interface ContextoImportacao {
  /** Chave de dedup → id do registro existente (SÓ da empresa da sessão) */
  existentes: Map<string, string>;
  /** Opções dos campos referenciados (carregadas do cadastro da empresa) */
  refs: Record<string, OpcaoRef[]>;
  /** O usuário pode editar? Sem isso, duplicado não é atualizado (vira erro). */
  podeAtualizar: boolean;
  /** Permissões do usuário, para campos com permissão própria (ex.: dados fiscais). Ausente = nenhuma. */
  permitido?: (modulo: string, acao: Acao) => boolean;
  /**
   * Vínculos com OUTROS cadastros da empresa (ex.: "clientes": CNPJ/CPF só dígitos → id do cliente;
   * "unidadeDoCliente": id da unidade → id do cliente). Só da empresa da sessão.
   */
  mapas?: Record<string, Map<string, string>>;
  /**
   * id do registro → as colunas dele como a exportação escreve. A linha com id_sistema é comparada com elas: a célula
   * igual ao que está no cadastro NÃO é mudança (não valida, não regrava). É o que deixa a planilha exportada voltar
   * mesmo com um valor que hoje não se escolhe mais (tabela de preços inativa, documento antigo, capacidade em HP).
   */
  atuais?: Map<string, Record<string, string>>;
  /** Receitas e despesas: as contas da empresa, para a planilha enviada de novo (lib/importacao/ja-lancada) */
  contas?: ContasNoFrivo;
  /**
   * A planilha que só cadastra (contratos, PMOC) não tem id_sistema: as linhas como a exportação as escreve, pela chave
   * de `chaveExportada`. A linha igual à do cadastro fica de fora; a diferente diz quais colunas mudaram.
   */
  exportadas?: Map<string, Record<string, string>[]>;
}

export type ResultadoLinha =
  /** avisos: a linha ENTRA, mas a pessoa precisa saber (ex.: sem chave, possível duplicado) */
  | { ok: true; dados: Record<string, unknown>; chaves: string[]; rotulo: string; avisos?: string[]; /** O que a linha muda (LinhaAnalisada.muda) */ muda?: string; /** Receitas e despesas: com o que a linha é comparada (DefImportacao.conferirIguais) */ conta?: ContaDaLinha }
  /**
   * fora: a linha FICA DE FORA de propósito, com o motivo em `erros` (ex.: na planilha de pessoas do sistema anterior,
   * quem é só fornecedor não entra como cliente; a conta já lançada): não é erro para corrigir, não é gravada e não vai
   * para a planilha de erros.
   */
  | { ok: false; erros: string[]; rotulo: string; fora?: true; /** Só na que fica de fora: o que falta fazer à mão */ avisos?: string[]; /** O registro que a linha reconheceu */ existenteId?: string; conta?: ContaDaLinha };

export interface DefImportacao {
  entidade: string;
  singular: string;
  plural: string;
  /** Palavra feminina (unidade): "atualizadas", "cadastradas"… nas frases da tela */
  feminino?: boolean;
  /** "CNPJ/CPF", "nome"… — explica a dedup nas mensagens */
  chaveDescricao: string;
  colunas: ColunaImportacao[];
  /**
   * Colunas que a planilha de OUTRO sistema pode trazer e o motor lê (ex.: "perfil" na planilha de pessoas do Conta
   * Azul), mas que não entram no modelo nem na exportação: o modelo e o round-trip ficam como estão.
   */
  colunasLidas?: ColunaImportacao[];
  /**
   * Chaves que, informadas, PRECISAM existir na empresa (ex.: id_sistema, código do produto): se não
   * existir, a linha vira erro com esta mensagem (nunca cria um registro "novo" com id de outra empresa).
   */
  chavesQueExistem?: { prefixo: string; erro: (valor: string) => string }[];
  /** Exportação: o registro do cadastro → o valor de cada coluna, no formato que a importação lê de volta */
  exportar: (registro: Record<string, unknown>, refs: Record<string, OpcaoRef[]>) => Record<string, string>;
  /**
   * Valida e converte uma linha. `chaves` = chaves de dedup em ordem de preferência (ex.: documento,
   * depois nome); a primeira que existir no cadastro decide o "atualizar". Campos vazios ficam
   * `undefined` (ao atualizar, vazio NUNCA apaga o que já existe). `atual`: as colunas do registro do id_sistema; as
   * opcionais iguais a ele já chegam vazias, e as obrigatórias a própria linha confere com `mesmoValor`.
   */
  validar: (v: Record<string, Celula>, ctx: ContextoImportacao, atual?: Record<string, string>, mudou?: string[], /** A conta do Frivo que é esta linha (null: nenhuma). Ausente = a própria linha procura */ propria?: string | null) => ResultadoLinha;
  /** Ajuste da linha que depende de como as colunas foram ligadas, antes de `validar` (ex.: lib/importacao/competencia-emissao) */
  prepararLinha?: (colunas: LigacaoColunas) => (v: Record<string, Celula>) => void;
  /**
   * Receitas e despesas (D-71): duas linhas iguais são duas contas. As linhas da planilha inteira são ligadas às contas
   * do Frivo, uma a uma, e a que sobra entra com aviso. Com isso, a chave repetida na planilha não é erro.
   */
  conferirIguais?: (linhas: LinhaComConta[], ctx: ContextoImportacao) => Ligacao & { vistas: ReadonlySet<string> };
  /** Só na planilha que apenas cadastra: a chave da linha exportada (número do contrato; cliente, local e nome do plano) */
  chaveExportada?: (v: Record<string, Celula>) => string | undefined;
  /**
   * Conferência ENTRE linhas, depois da análise linha a linha (ex.: duas linhas marcando "principal"
   * para o mesmo cliente). Devolve, por número de linha, o erro a aplicar.
   */
  conferirPlanilha?: (linhas: LinhaAnalisada[], ctx?: ContextoImportacao) => Map<number, string>;
  /** O que dizer na linha que repete a chave de outra (vazio = a frase padrão). Em receitas e despesas a repetida entra (conferirIguais) */
  msgRepetida?: (linhaAnterior: number, tipo: string) => string;
  /** Cadastro: a linha idêntica a outra da planilha fica de fora, sem erro (num lançamento, podem ser dois iguais) */
  linhaIgualFora?: true;
  /** Avisos ENTRE linhas que não impedem a gravação (ex.: duas linhas iguais sem nº de série). `todas`: inclui as de fora */
  avisarPlanilha?: (linhas: LinhaAnalisada[], todas: LinhaAnalisada[], ctx: ContextoImportacao) => Map<number, string>;
  /** Aviso fixo da prévia (ex.: "cada cliente novo ganha a unidade Principal"). */
  avisoPrevia?: string;
  /** Texto do link "baixar os já cadastrados" dentro do assistente (sem ele, o link não aparece lá) */
  baixar?: string;
  /**
   * A planilha SÓ CADASTRA (contratos, PMOC): o que já existe vira erro na prévia. O texto troca o "existentes são
   * atualizados" do assistente e a dica de edição em massa some.
   */
  soCadastra?: string;
}

/** fora: a linha não entra de propósito (o motivo fica em `erros`), e não é erro para corrigir */
export type StatusLinha = "criar" | "atualizar" | "erro" | "fora";

export interface LinhaAnalisada {
  /** Número da linha na planilha (1 = cabeçalho) */
  linha: number;
  status: StatusLinha;
  rotulo: string;
  erros: string[];
  /** A linha entra, mas com um aviso para a pessoa revisar */
  avisos?: string[];
  /** O que a linha muda no cadastro que já existe ("Muda: e-mail (a → b)."): informação, não aviso */
  muda?: string;
  existenteId?: string;
  /** Chave de dedup que casou com o cadastro (ex.: "doc:…", "nome:…") */
  chave?: string;
  dados?: Record<string, unknown>;
  /** Valores originais por coluna do modelo (para a planilha de erros) */
  valores: Record<string, string>;
}

export interface Analise {
  linhas: LinhaAnalisada[];
  /** fora: só aparece quando alguma linha ficou de fora de propósito (ResultadoLinha.fora) */
  resumo: { total: number; criar: number; atualizar: number; erros: number; avisos: number; fora?: number };
  /** Uma frase sobre a planilha inteira, no alto da prévia */
  nota?: string;
  colunasIgnoradas: string[];
  /** Como as colunas ficaram ligadas (a tela mostra e deixa trocar) */
  colunas: LigacaoColunas;
  /** Receitas e despesas: as contas do Frivo que a conferência viu. A gravação barra só as que apareceram depois */
  contasVistas?: ReadonlySet<string>;
}

/* ───────────────────────── Cabeçalho ───────────────────────── */

export function normalizar(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
/** Para comparar nomes: sem acento, minúsculas, espaços simples. */
export function chaveNome(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Colunas da planilha de erros que o motor aceita de volta sem reclamar */
const COLUNAS_DE_SERVICO = new Set(["linha_original", "motivo_do_erro", "aviso"]);

export function mapearCabecalho(cab: Celula[], colunas: ColunaImportacao[], ligacoes?: Ligacoes) {
  const mapa = new Map<string, number>();
  const usados = new Set<number>();
  const textos = cab.map((c) => (c == null ? "" : String(c).trim()));
  // 1º: o que a pessoa ligou na tela (vence a ligação automática); null = não importar esta coluna
  for (const [chave, alvo] of Object.entries(ligacoes ?? {})) {
    if (alvo === null) continue;
    const i = textos.findIndex((t, j) => t !== "" && t === alvo.trim() && !usados.has(j));
    if (i >= 0) { mapa.set(chave, i); usados.add(i); }
  }
  const desligadas = new Set(Object.entries(ligacoes ?? {}).filter(([, a]) => a === null).map(([k]) => k));
  // 2º: o apelido da frente vence o de trás (ex.: na planilha de contas a pagar do Conta Azul, com "Nome do
  // fornecedor" e "CPF/CNPJ", o fornecedor vem pelo CNPJ); o nome exato vale como o 1º apelido. Empate: a coluna mais
  // à esquerda (com "Razão Social" e "Nome", a que vier antes).
  const pares: { i: number; chave: string; nota: number }[] = [];
  textos.forEach((t, i) => {
    if (!t || usados.has(i)) return;
    const n = normalizar(t);
    if (!n || COLUNAS_DE_SERVICO.has(n)) return;
    for (const x of colunas) {
      if (mapa.has(x.chave) || desligadas.has(x.chave) || (ligacoes && x.chave in ligacoes)) continue;
      const exato = normalizar(x.titulo) === n || x.chave === n;
      const k = exato ? 0 : (x.apelidos ?? []).indexOf(n);
      if (k >= 0) pares.push({ i, chave: x.chave, nota: k });
    }
  });
  pares.sort((a, b) => a.nota - b.nota || a.i - b.i);
  for (const p of pares) if (!usados.has(p.i) && !mapa.has(p.chave)) { mapa.set(p.chave, p.i); usados.add(p.i); }
  // 3º: coluna OBRIGATÓRIA que ficou sem coluna e tem um apelido ligado a uma OPCIONAL fica com ela (ex.: a planilha de
  // produtos do Conta Azul traz só "Descrição": sem coluna de nome, a descrição é o nome). O que a pessoa ligou não muda.
  for (const x of colunas) {
    if (!x.obrig || mapa.has(x.chave) || desligadas.has(x.chave) || (ligacoes && x.chave in ligacoes)) continue;
    const dona = [...mapa].find(([chave, i]) => {
      const c = colunas.find((y) => y.chave === chave);
      return c && !c.obrig && !(ligacoes && chave in ligacoes) && (x.apelidos ?? []).includes(normalizar(textos[i]));
    });
    if (dona) { mapa.delete(dona[0]); mapa.set(x.chave, dona[1]); }
  }
  const ignoradas = textos.filter((t, i) => t && !usados.has(i) && normalizar(t) && !COLUNAS_DE_SERVICO.has(normalizar(t)));
  return { mapa, ignoradas };
}

/** Cabeçalho da planilha + a coluna dela ligada a cada coluna do modelo (para a tela de ligar colunas). */
export function ligacaoColunas(cab: Celula[], colunas: ColunaImportacao[], mapa: Map<string, number>): LigacaoColunas {
  const textos = cab.map((c) => (c == null ? "" : String(c).trim()));
  return {
    cabecalho: textos.filter((t) => t !== "" && !COLUNAS_DE_SERVICO.has(normalizar(t))),
    ligadas: Object.fromEntries(colunas.map((c) => [c.chave, mapa.has(c.chave) ? textos[mapa.get(c.chave)!] : null])),
    faltando: colunas.filter((c) => c.obrig && !mapa.has(c.chave)).map((c) => c.titulo),
  };
}

/* ───────────────────────── Leitura de células ───────────────────────── */

const vazia = (v: Celula) => v == null || (typeof v === "string" && v.trim() === "");
export const texto = (v: Celula) => (vazia(v) ? undefined : String(v).trim());

/** A célula é o mesmo valor que a exportação escreveu? (o Excel troca a quebra de linha e guarda "1250,50" como número) */
export function mesmoValor(v: Celula, exportado: string | undefined): boolean {
  if (exportado === undefined || vazia(v)) return false;
  const limpo = (s: string) => s.replace(/\r\n?/g, "\n").trim();
  return limpo(String(v)) === limpo(exportado) || (typeof v === "number" && numero(exportado) === v);
}

/** Número BR ou EN: "1.234,56", "1234.56", "12,5", 12.5. undefined = vazio; NaN = inválido. */
export function numero(v: Celula): number | undefined {
  if (vazia(v)) return undefined;
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  let s = String(v).trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(",", ".");
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/**
 * Valor de um campo referenciado (unidade, segmento, tabela…): casa pelo valor, rótulo ou apelidos,
 * sem acento/maiúsculas. Não existe → erro listando as opções válidas (nunca cria "lixo").
 */
/** Quantas opções a mensagem de "não existe" lista (o resto vira "e mais N") */
export const MAX_OPCOES_NA_MENSAGEM = 12;

export function opcao(v: Celula, opcoes: OpcaoRef[], campo: string): { valor?: string; erro?: string } {
  const t = texto(v);
  if (t === undefined) return {};
  const k = chaveNome(t);
  const achou = opcoes.find((o) => [o.valor, o.rotulo, ...(o.aceitos ?? [])].some((x) => chaveNome(x) === k));
  if (achou) return { valor: achou.valor };
  // Lista longa (ex.: as 150 categorias do plano) não cabe na linha: as primeiras e quantas faltam
  const rotulos = opcoes.map((o) => o.rotulo);
  const lista = rotulos.length > MAX_OPCOES_NA_MENSAGEM
    ? `${rotulos.slice(0, MAX_OPCOES_NA_MENSAGEM).join(", ")} e mais ${rotulos.length - MAX_OPCOES_NA_MENSAGEM} (veja todas no cadastro)`
    : rotulos.join(", ");
  return { erro: `${campo} “${t}” não existe. Opções válidas: ${lista || "(nenhuma cadastrada)"}.` };
}

/* ───────────────────────── Análise ───────────────────────── */

/** As colunas que o motor lê numa planilha: as do modelo + as só de leitura (colunasLidas) */
export const colunasDaLeitura = (def: Pick<DefImportacao, "colunas" | "colunasLidas">) => (def.colunasLidas?.length ? [...def.colunas, ...def.colunasLidas] : def.colunas);

/** Em quantas linhas do começo o cabeçalho é procurado (o arquivo do Omie e os relatórios trazem título e filtros antes dele) */
const LINHAS_ATE_O_CABECALHO = 20;
const notaDoCabecalho = (l: Celula[], colunas: ColunaImportacao[], ligacoes?: Ligacoes) => {
  const { mapa } = mapearCabecalho(l, colunas, ligacoes);
  return mapa.size + colunas.filter((c) => c.obrig && mapa.has(c.chave)).length * 100;
};
/**
 * A linha do cabeçalho: a 1ª preenchida, a não ser que outra, logo abaixo, reconheça mais colunas do modelo (com pelo
 * menos duas). Sem nenhuma reconhecida, a 1ª com duas células de texto (o título do relatório tem uma só).
 */
export function acharCabecalho(tabela: Tabela, colunas: ColunaImportacao[], ligacoes?: Ligacoes): number {
  const cheias = tabela.slice(0, 200).map((l, i) => ({ l, i })).filter(({ l }) => l.some((c) => !vazia(c))).slice(0, LINHAS_ATE_O_CABECALHO);
  if (!cheias.length) return tabela.findIndex((l) => l.some((c) => !vazia(c)));
  let melhor = cheias[0], nota = notaDoCabecalho(melhor.l, colunas, ligacoes);
  for (const c of cheias.slice(1)) {
    const n = notaDoCabecalho(c.l, colunas, ligacoes);
    if (n > nota && n % 100 + Math.floor(n / 100) >= 2) { melhor = c; nota = n; }
  }
  return nota > 0 ? melhor.i : (cheias.find(({ l }) => l.filter((c) => typeof c === "string" && !vazia(c)).length >= 2) ?? cheias[0]).i;
}
/** Das abas do arquivo, a que tem o cabeçalho deste cadastro (empate ou nenhuma: a primeira) */
export function escolherAba(abas: { nome: string; tabela: Tabela }[], def: Pick<DefImportacao, "colunas" | "colunasLidas">, ligacoes?: Ligacoes): Tabela {
  const colunas = colunasDaLeitura(def);
  const nota = (t: Tabela) => { const i = acharCabecalho(t, colunas, ligacoes); return i < 0 ? 0 : Math.floor(notaDoCabecalho(t[i], colunas, ligacoes) / 100); };
  let melhor = abas[0], n = nota(melhor.tabela);
  for (const a of abas.slice(1)) { const x = nota(a.tabela); if (x > n) { melhor = a; n = x; } }
  return melhor.tabela;
}

/** A célula como a pessoa a escreveria: a data do Excel (número) em dd/mm/aaaa e a vírgula nos centavos */
function comoNaPlanilha(v: Celula, tipo?: TipoColuna): string {
  if (v == null) return "";
  if (typeof v !== "number") return String(v);
  if (tipo === "data" && v > 30000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10).split("-").reverse().join("/");
  return String(v).replace(".", ",");
}

/** A linha exportada que voltou sem mudança (a mesma frase de lib/importacao/comparar) */
export const MSG_LINHA_IGUAL = "Já está igual no Frivo: nada muda.";
/** As colunas que a linha traz diferentes do que a exportação escreveu; undefined = não é linha exportada. Vazio não conta. */
function colunasMudadas(def: DefImportacao, ctx: ContextoImportacao, v: Record<string, Celula>): string[] | undefined {
  const chave = ctx.exportadas && def.chaveExportada?.(v);
  const linhas = chave ? ctx.exportadas!.get(chave) : undefined;
  if (!linhas?.length) return undefined;
  const difere = (atual: Record<string, string>) => def.colunas
    .filter((c) => !vazia(v[c.chave]) && !mesmoValor(v[c.chave], atual[c.chave] ?? "") && !mesmoValor(comoNaPlanilha(v[c.chave], c.tipo), atual[c.chave] ?? ""))
    .map((c) => c.titulo);
  return linhas.map(difere).sort((a, b) => a.length - b.length)[0];
}

/** "Total", "Total geral", "Totais:", "Total de clientes: 44" na 1ª célula preenchida: rodapé do relatório */
export const ehTotal = (l: Celula[]) => { const p = l.find((c) => !vazia(c)); return typeof p === "string" && /^(sub)?tota(l|is)(( geral| do periodo| do período)?\s*:?|( d[aeo]s? [\p{L} ]+)?\s*:\s*(r\$)?\s*[\d.,]*|( d[aeo]s? [\p{L} ]+)|\s+de\s+\d+ [\p{L} ]+)$/iu.test(p.trim()); };

/**
 * A linha inteira, para achar a que foi copiada duas vezes. Sem as colunas de serviço (linha_original, motivo_do_erro):
 * na planilha de erros enviada de volta, elas são o que as duas têm de diferente.
 */
const linhaInteira = (l: Celula[], servico: ReadonlySet<number>) => JSON.stringify(l.map((c, i) => (vazia(c) || servico.has(i) ? "" : String(c).trim()))).replace(/(,"")+\]$/, "]");

export function analisar(original: Tabela, def: DefImportacao, ctx: ContextoImportacao, ligacoes?: Ligacoes): Analise {
  const tabela = consertarTabela(original);
  const lidas = colunasDaLeitura(def);
  const iCab = acharCabecalho(tabela, lidas, ligacoes);
  if (iCab < 0) throw new ErroImportacao("A planilha está vazia.");
  const { mapa, ignoradas } = mapearCabecalho(tabela[iCab], lidas, ligacoes);
  const colunas = ligacaoColunas(tabela[iCab], lidas, mapa);
  if (colunas.faltando.length)
    throw new ErroColunas(`Faltam colunas obrigatórias: ${colunas.faltando.join(", ")}. Ligue cada uma a uma coluna da sua planilha (ou baixe o modelo de ${def.plural} e preencha nele).`, colunas);

  const corpo = tabela.slice(iCab + 1).map((l, i) => ({ l, linha: iCab + 2 + i })).filter(({ l }) => l.some((c) => !vazia(c)));
  if (corpo.length === 0) throw new ErroImportacao("A planilha não tem nenhuma linha preenchida abaixo do cabeçalho.");
  if (corpo.length > MAX_LINHAS_IMPORTACAO)
    throw new ErroImportacao(`A planilha tem ${corpo.length} linhas; o limite é ${MAX_LINHAS_IMPORTACAO} por importação. Divida em arquivos menores.`);

  // A coluna inteira, antes de cada linha: data em mês/dia/ano e valor com ponto não passam calados
  const deFormato = new Map<number, string[]>();
  for (const c of lidas) {
    const i = mapa.get(c.chave);
    if (!c.tipo || i === undefined) continue;
    for (const [k, e] of errosDeFormato(c.tipo, c.titulo, corpo.map(({ l }) => l[i] ?? null))) deFormato.set(corpo[k].linha, [...(deFormato.get(corpo[k].linha) ?? []), e]);
  }
  const preparar = def.prepararLinha?.(colunas);
  const vistas = new Map<string, number>(); // chave de dedup → primeira linha da planilha
  const inteiras = new Map<number, string>(); // linha da planilha → tudo que ela traz
  const servico = new Set(tabela[iCab].flatMap((c, i) => (COLUNAS_DE_SERVICO.has(normalizar(String(c ?? ""))) ? [i] : [])));
  const contas = new Map<number, ContaDaLinha>();
  const ler = ({ l, linha }: (typeof corpo)[number], propria?: string | null): LinhaAnalisada => {
    const v: Record<string, Celula> = {};
    const valores: Record<string, string> = {};
    for (const c of lidas) {
      const i = mapa.get(c.chave);
      // A exportação protege o texto que começa com = + - @ com um apóstrofo: na volta ele sai (lib/exportacao/formula)
      v[c.chave] = i === undefined ? null : desprotegerFormula(l[i] ?? null);
      valores[c.titulo] = comoNaPlanilha(v[c.chave], c.tipo);
    }
    // Só sobrou texto nas colunas que não entram (a categoria arrastada até o fim da planilha): não há o que corrigir
    if (Object.values(v).every(vazia)) return { linha, status: "fora", rotulo: ehTotal(l) ? "Total" : "", erros: [ehTotal(l) ? "É a linha de total do relatório." : "Linha sem dado nas colunas que entram."], valores };
    const acento = avisoDeAcento(original[linha - 1], l);
    const atual = ctx.atuais?.get(texto(v.id_sistema) ?? "");
    if (atual) for (const c of def.colunas) if (!c.obrig && c.chave !== "id_sistema" && mesmoValor(v[c.chave], atual[c.chave])) v[c.chave] = null;
    for (const c of CAMPOS_TELEFONE) if (typeof v[c] === "string") v[c] = semZeroDeDiscagem(v[c] as string);
    preparar?.(v);
    let r: ResultadoLinha;
    const mudou = colunasMudadas(def, ctx, v);
    if (mudou && !mudou.length) return { linha, status: "fora", rotulo: String(v[def.colunas[0].chave] ?? ""), erros: [MSG_LINHA_IGUAL], valores };
    try { r = def.validar(v, ctx, atual, mudou, propria); } catch { r = { ok: false, erros: ["Não foi possível ler esta linha. Tente de novo."], rotulo: "" }; }
    if (r.conta && !deFormato.has(linha)) contas.set(linha, r.conta); else contas.delete(linha);
    if (!r.ok && r.fora) return { linha, status: "fora", rotulo: r.rotulo, erros: r.erros, valores, ...(r.avisos?.length && { avisos: r.avisos }), ...(r.existenteId && { existenteId: r.existenteId }) };
    // Cliente sem documento é aceito: o "Total geral" sozinho na linha viraria um cliente com esse nome
    if (ehTotal(l) && (!r.ok || l.filter((c) => !vazia(c)).length === 1)) return { linha, status: "fora", rotulo: r.rotulo || "Total", erros: ["É a linha de total do relatório."], valores };
    const formato = deFormato.get(linha) ?? [];
    if (!r.ok || formato.length) return { linha, status: "erro", rotulo: r.rotulo, erros: [...(r.ok ? [] : r.erros), ...formato], valores };

    // Repetida na própria planilha (a 1ª ocorrência vale)
    const kRep = def.conferirIguais ? undefined : r.chaves.find((k) => vistas.has(k));
    if (kRep !== undefined && def.linhaIgualFora && inteiras.get(vistas.get(kRep)!) === linhaInteira(l, servico))
      return { linha, status: "fora", rotulo: r.rotulo, erros: [`Igual à linha ${vistas.get(kRep)}: entra uma vez só.`], valores };
    if (kRep !== undefined)
      return { linha, status: "erro", rotulo: r.rotulo, erros: [def.msgRepetida?.(vistas.get(kRep)!, tipoChave(kRep)) ?? `Repete a linha ${vistas.get(kRep)} (mesmo ${tipoChave(kRep)}). Apague uma das duas ou corrija a chave.`], valores };
    for (const k of r.chaves) vistas.set(k, linha);
    if (def.linhaIgualFora) inteiras.set(linha, linhaInteira(l, servico));

    const naoExiste = def.chavesQueExistem?.map((c) => {
      const k = r.chaves.find((x) => x.startsWith(c.prefixo) && !ctx.existentes.has(x));
      return k ? c.erro(k.slice(c.prefixo.length)) : null;
    }).find(Boolean);
    if (naoExiste) return { linha, status: "erro", rotulo: r.rotulo, erros: [naoExiste], valores };
    // Chaves que casaram com registros DIFERENTES (ex.: id_sistema de um, código de outro): não adivinha
    const achadas = def.conferirIguais ? [] : r.chaves.filter((k) => ctx.existentes.has(k));
    if (new Set(achadas.map((k) => ctx.existentes.get(k))).size > 1)
      return { linha, status: "erro", rotulo: r.rotulo, erros: [`Esta linha aponta para ${def.plural} diferentes: ${achadas.map(descreverChave).join(" e ")} são de cadastros distintos. Confira a planilha.`], valores };
    const chave = achadas[0];
    const existenteId = chave ? ctx.existentes.get(chave) : undefined;
    if (existenteId && !ctx.podeAtualizar)
      return { linha, status: "erro", rotulo: r.rotulo, erros: [`Já existe ${def.singular} com este ${tipoChave(chave!)} e falta a permissão de editar. Retire a linha da planilha.`], valores };
    const fones = avisosDeTelefone(r.dados);
    return {
      linha, status: existenteId ? "atualizar" : "criar", rotulo: r.rotulo, erros: [], existenteId, chave: existenteId ? chave : undefined, dados: r.dados, valores, ...(r.muda && { muda: r.muda }),
      ...((r.avisos?.length || acento || fones.length > 0) && { avisos: [...(r.avisos ?? []), ...fones, ...(acento ? [acento] : [])] }),
    };
  };
  const linhas = corpo.map((c) => ler(c));

  // Contas iguais: cada conta do Frivo é uma linha só. A linha que mudou de conta é lida de novo com a certa
  const iguais = def.conferirIguais?.([...contas].map(([linha, conta]) => ({ linha, conta })), ctx);
  if (iguais)
    for (const [i, c] of corpo.entries()) {
      const id = iguais.destino.get(c.linha);
      if (id !== undefined && id !== (linhas[i].existenteId ?? null)) linhas[i] = ler(c, id);
      const l = linhas[i], aviso = iguais.avisos.get(c.linha), erro = iguais.erros.get(c.linha);
      if (l.status === "criar" && erro) linhas[i] = { linha: l.linha, status: "erro", rotulo: l.rotulo, erros: [erro], valores: l.valores };
      else if (l.status === "criar" && aviso) l.avisos = [aviso, ...(l.avisos ?? [])];
    }

  // Conferência entre linhas (ex.: dois "principal" para o mesmo cliente): a linha vira erro
  const extras = def.conferirPlanilha?.(linhas.filter((l) => l.status !== "erro" && l.status !== "fora"), ctx);
  if (extras?.size)
    for (const l of linhas) {
      const e = extras.get(l.linha);
      if (e) Object.assign(l, { status: "erro" as const, erros: [e], dados: undefined, existenteId: undefined, chave: undefined, avisos: undefined });
    }
  // Avisos entre linhas (não barram): somam aos da própria linha
  const avisosExtras = def.avisarPlanilha?.(linhas.filter((l) => l.status !== "erro" && l.status !== "fora"), linhas, ctx);
  if (avisosExtras?.size)
    for (const l of linhas) {
      const a = avisosExtras.get(l.linha);
      if (a) l.avisos = [...(l.avisos ?? []), a];
    }

  return {
    colunas,
    linhas,
    resumo: resumoDasLinhas(linhas),
    colunasIgnoradas: ignoradas,
    ...(iguais && { contasVistas: iguais.vistas }),
  };
}

/** As contagens da prévia (também refeitas pelo servidor quando uma conferência muda o status de uma linha) */
export function resumoDasLinhas(linhas: LinhaAnalisada[]): Analise["resumo"] {
  const n = (s: StatusLinha) => linhas.filter((l) => l.status === s).length;
  const fora = n("fora");
  return {
    total: linhas.length, criar: n("criar"), atualizar: n("atualizar"), erros: n("erro"),
    avisos: linhas.filter((l) => l.status !== "erro" && l.avisos?.length).length,
    ...(fora > 0 && { fora }),
  };
}

const TIPOS_CHAVE: Record<string, string> = {
  id: "id_sistema", cod: "código", doc: "CNPJ/CPF", nome: "nome", serie: "nº de série", pat: "patrimônio/TAG", orig: "código de origem", sku: "código (SKU)", cpf: "CPF", placa: "placa",
  // Cadastros que vivem DENTRO de um cliente: a chave é "<id do cliente>|<valor>"
  un: "nome de local no mesmo cliente", ctmail: "e-mail no mesmo cliente", ctnome: "nome no mesmo cliente",
  // Receitas (lib/importacao/receitas): com código de referência e sem
  ref: "cliente, código de referência e vencimento", rec: "cliente, descrição, vencimento e valor",
  // Despesas (lib/importacao/despesas): com código de referência e sem
  dref: "fornecedor, código de referência e vencimento", desp: "fornecedor, descrição, vencimento e valor",
};
/** "doc:123" → "CNPJ/CPF" (qual chave casou, para as mensagens) */
export const tipoChave = (k: string) => TIPOS_CHAVE[k.slice(0, k.indexOf(":"))] ?? "identificador";
/** "id:abc" → "o id_sistema abc"; "cod:LIMP01" → "o código LIMP01"… */
export const descreverChave = (k: string) => {
  const v = k.slice(k.indexOf(":") + 1);
  return `o ${tipoChave(k)} ${v.includes("|") ? v.slice(v.indexOf("|") + 1) : v}`;
};

/* ───────────────────────── Modelo, exportação e planilha de erros ───────────────────────── */

/**
 * Exportação: as MESMAS colunas do modelo (e da importação), uma linha por registro — baixar, editar e
 * subir de novo atualiza (id_sistema / código / CNPJ-CPF casam o registro) em vez de duplicar.
 */
export function linhasExportacao(def: DefImportacao, registros: Record<string, unknown>[], refs: Record<string, OpcaoRef[]> = {}) {
  return [
    def.colunas.map((c) => c.titulo),
    ...registros.map((r) => { const v = def.exportar(r, refs); return def.colunas.map((c) => v[c.chave] ?? ""); }),
  ];
}


/** Modelo: cabeçalho + 1 linha de exemplo preenchida; aba de instruções com obrigatórias e opções. */
export function linhasModelo(def: DefImportacao, refs: Record<string, OpcaoRef[]> = {}, o: { exportada?: boolean; exemplos?: number } = {}) {
  const cabecalho = def.colunas.map((c) => c.titulo);
  const exemplo = def.colunas.map((c) => c.exemplo);
  const instrucoes = [
    ["coluna", "obrigatória", "o que preencher", "valores aceitos"],
    ...def.colunas.map((c) => [c.titulo, c.obrig ? "sim" : "não", c.ajuda, (c.opcoes ?? refs[c.chave]?.map((o) => o.rotulo) ?? []).join(", ")]),
    [],
    o.exportada && def.soCadastra
      ? ["Importante", "", "Esta planilha veio do sistema. A linha sem mudança fica de fora ao voltar; a linha nova é cadastrada.", ""]
      : o.exportada
      ? ["Importante", "", `Esta planilha veio do sistema: edite e envie de volta em “Importar planilha”. Cada linha atualiza o cadastro pelo id_sistema: não altere essa coluna. Linhas novas (id_sistema vazio) são cadastradas.`, ""]
      : ["Importante", "", o.exemplos === 2 ? "As linhas de exemplo (2 e 3) são só um modelo: apague ou troque pelos seus dados antes de enviar." : `A linha de exemplo (linha 2) é só um modelo: apague ou troque pelos seus dados antes de enviar.`, ""],
    // A planilha que só cadastra (contratos, PMOC, receitas, despesas) diz isso no lugar do "são atualizados"
    ["", "", def.soCadastra ?? `${def.plural[0].toUpperCase()}${def.plural.slice(1)} que já existem (mesmo ${def.chaveDescricao}) são ${def.feminino ? "ATUALIZADAS" : "ATUALIZADOS"}; células vazias não apagam nada.`, ""],
    ...(def.avisoPrevia ? [["", "", def.avisoPrevia, ""]] : []),
    ["", "", `Até ${MAX_LINHAS_IMPORTACAO} linhas por arquivo. Nada é gravado antes da sua confirmação na prévia.`, ""],
    ["", "", `Linha apagada da planilha NÃO apaga nada no sistema: a importação só ${def.soCadastra ? "cria" : "cria e atualiza"}.`, ""],
  ];
  return { cabecalho, exemplo, instrucoes };
}

/**
 * Planilha com os erros: TODAS as linhas nas colunas do modelo + linha original + motivo nas que falharam. A importação
 * é tudo ou nada: só com as linhas erradas, a pessoa corrigiria e perderia as outras.
 * Com `avisos`, o mesmo formato vira o relatório de revisão (última coluna = "aviso").
 */
export function linhasErros(def: DefImportacao, erros: { linha: number; erros: string[]; valores: Record<string, string> }[], o: { avisos?: boolean } = {}) {
  // Uma coluna só de leitura (ex.: perfil) volta na planilha de erros quando alguma linha a trouxe preenchida ou o
  // motivo pede para preenchê-la ("acrescente a coluna perfil")
  const pede = (e: { erros: string[]; valores: Record<string, string> }, t: string) => !!e.valores[t] || e.erros.some((m) => m.includes(`coluna ${t}`));
  const titulos = [...def.colunas, ...(def.colunasLidas ?? []).filter((c) => erros.some((e) => pede(e, c.titulo)))].map((c) => c.titulo);
  return [
    [...titulos, "linha_original", o.avisos ? "aviso" : "motivo_do_erro"],
    ...erros.map((e) => [...titulos.map((t) => e.valores[t] ?? ""), String(e.linha), e.erros.join(" | ")]),
  ];
}
