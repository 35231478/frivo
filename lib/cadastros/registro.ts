import { UNIDADES_PRODUTO } from "@/lib/estoque/unidades";
import { PERMISSOES_GRAVAR_PRODUTOS } from "@/lib/estoque/produtos-acesso";
import "@/lib/forms/zod-ptbr";
import { MAX_CONVERSOES } from "@/lib/produtos/conversao-compra";
import { CODIGOS_TIPO_ITEM, TIPOS_ITEM } from "@/lib/produtos/tipo-item";
import { GARANTIA_PECA_MESES_MAX } from "@/lib/garantia/regras";
import { z } from "zod";
import { diaIsoExiste } from "@/lib/datas/dia-existe";
import { corDado } from "@/lib/ui/tokens";
import { AJUDA_USO, COMPORTAMENTOS, LABEL_USO, OPCOES_USO, USO_PADRAO, USOS } from "@/lib/estoque/categoria";
import { erroDasLinhas, erroDosItensDoKit } from "@/lib/estoque/composicao";
import { AJUDA_MATERIAL_EQUIPAMENTO, MAX_LINHAS_MATERIAL_EQUIPAMENTO, MSG_FAIXA_INVALIDA, faixaValida } from "@/lib/tecnico/material-padrao";
import { TIPOS_PERFIL_LABEL, type Acao } from "@/lib/permissoes";
import { REGIMES, REGIME_LABEL } from "@/lib/folha/calculo";
import { itensEncargoSchema } from "@/lib/folha/validacao";
import { variantesDocumento, type Direcao, type MapaOrdem } from "@/lib/listagem";
import { descricaoLc116, LISTA_LC116 } from "@/lib/nfse/lc116";
import type { OpcaoCodigo } from "@/lib/nfse/busca-codigo";
import { ERRO_FORMATO_NBS, formatarNbs, normalizarNbs } from "@/lib/nfse/nbs";
import { erroAliquota, formatarCnae, normalizarCnae, normalizarLc116, TRIBUTACOES_ISS } from "@/lib/nfse/servico";
import { ehClassTribNfse, ehIndOpNfse, rotuloClassTrib, rotuloIndOp } from "@/lib/nfse/classificacao-ibscbs";
import { CCLASSTRIB_NFSE, INDICADORES_OPERACAO } from "@/lib/nfse/tabelas-ibscbs";
import {
  CSOSNS, CODIGOS_CSOSN, CODIGOS_CST_PIS_COFINS, CSTS_PIS_COFINS, DESTINATARIOS, OPCOES_ORIGEM, ROTULO_DESTINATARIO, ROTULO_TIPO_NATUREZA, TIPOS_NATUREZA,
  cfopSaidaValido, formatarCest, formatarNcm, normalizarCest, normalizarGtin, normalizarNcm, normalizarNcmRegra, normalizarUnidadeTributavel,
} from "@/lib/nfe/fiscal-produto";
import { MENSAGEM_NUMERO, MENSAGEM_SERIE, NUMERO_NFE_MAXIMO, SERIE_MAXIMA, SERIE_MINIMA } from "@/lib/nfe/serie-nfe";
import { ORIGEM_MERCADORIA } from "@/lib/compras/rotulos";
import { OPCOES_TIPO_TABELA, whereTipoTabela, whereSituacaoTabela } from "@/lib/precos/tabela-vigente";
import { padronizarNome, type TipoTexto } from "@/lib/texto/normalizar";
import { CATEGORIAS } from "@/lib/colaborador/documentos";
import { TIPOS, TIPOS_DOCUMENTO } from "@/lib/documentos/modelos";
import { LABEL_TIPO_SERVICO, TIPOS_SERVICO } from "@/lib/servicos/tipo";
import { FORMATOS_PRODUTO, LABEL_FORMATO } from "@/lib/produtos/formato";
import { SKU_MAX } from "@/lib/produtos/codigo";
import { variacoesSchema } from "@/lib/produtos/variacao";
import { prazoDiasSchema } from "@/lib/os/prazo-execucao";
import { ETAPAS_TIPO_OS, ROTULO_ETAPAS, etapasTipoOsSchema } from "@/lib/os/perfil-tipo-os";
import { MODOS_MATERIAIS, ROTULO_MODO_MATERIAIS } from "@/lib/tecnico/materiais-concluir";
import { MODO_ACOMPANHANTE_PADRAO, MODOS_ACOMPANHANTE, ROTULO_MODO_ACOMPANHANTE } from "@/lib/tecnico/acompanhante";
import { FOTOS_MINIMAS_PADRAO, fotosMinimoSchema } from "@/lib/tecnico/fotos-minimas";
import { URGENCIA_INFO, URGENCIAS } from "@/lib/portal/chamado-urgencia";
import { iconeValido } from "@/lib/equipamento/icones";
import { BANCOS, bancoDoCodigo, rotuloBanco } from "@/lib/financeiro/bancos";
import { BANDEIRAS, MODALIDADES, TIPOS_CONTA } from "@/lib/financeiro/contas-financeiras";
import { TITULO_APP } from "@/lib/colaborador/app";
import { formatarDocumento } from "@/lib/documento";
import { numeroDigitado } from "@/lib/forms/erros";

const OPCOES_URGENCIA = URGENCIAS.map((u) => ({ value: u, label: URGENCIA_INFO[u].rotulo }));
const ROTULO_URGENCIA: Record<string, string> = Object.fromEntries(URGENCIAS.map((u) => [u, URGENCIA_INFO[u].rotulo]));

/**
 * Cadastros padronizados — registro DECLARATIVO (mesmo espírito do ENTIDADE das ações em massa).
 * Puro (sem Prisma): usado pela tela (CadastroPadrao/SeletorCadastro) e pelo servidor
 * (/api/cadastros/[entidade]). Cada cadastro declara:
 *  - modelo Prisma, rótulos, módulo e a permissão de cada ação;
 *  - campos do formulário e colunas da lista;
 *  - o schema de validação, que RECUSA campo desconhecido (empresaId, id, criadoEm… nunca entram
 *    pelo corpo: a empresa vem sempre da sessão).
 * Ativar/inativar NÃO passa pelo schema: é uma ação própria (regras.ts › definirAtivoCadastro).
 */

export const ENTIDADES_CADASTRO = [
  "produtos", "servicos", "cargos", "categorias-financeiras",
  // Leva 4: acesso ao sistema e custo de pessoal
  "perfis-acesso", "modelos-encargos", "usuarios",
  // Leva 3: cadastros operacionais que ficaram para trás
  "tipos-equipamento", "tabelas-preco", "termos-referencia", "modelos-prazo",
  // D1: motivos de pausa da atividade no app do técnico
  "motivos-pausa",
  // Dias sem expediente da empresa: entram nos prazos, na fila de visitas e nos avisos do WhatsApp
  "feriados",
  // Leva 5.2: fornecedor de verdade (ligado na conta a pagar)
  "fornecedores",
  // E2.1: centro de custo (toda conta a pagar; aprendido por fornecedor na nota de compra)
  "centros-custo",
  // CR robusto: onde o dinheiro entra (a conta a receber escolhe a conta bancária por ID)
  "contas-bancarias",
  // Estoque E3.1: categoria de produto com o comportamento de faturamento (venda à parte / incluso)
  "categorias-produto",
  // Estoque (23/12): a unidade do produto e os lugares em que ele fica guardado
  "unidades-medida", "locais-estoque",
  // Como no Conta Azul: a marca escolhida no produto
  "marcas",
  // Estoque E3.2: kit de produtos (produtos + quantidades), reutilizado na composição do serviço
  "kits-material",
  // Padronização (leva 1): os dois cadastros de apoio que ainda estavam na tela antiga
  "tipos-os", "tipos-problema",
  // Portal rodada 2 (C): os motivos de Urgente e Crítico que o cliente marca no chamado
  "motivos-urgencia",
  // Modelos de documento: o texto com os campos entre chaves que vira ficha de EPI, termo,
  // advertência ou aditivo na ficha do colaborador
  "modelos-documento",
  // OS igual ao Field (parte 12): os marcadores da OS e as classificações da atividade, que nasciam só na OS
  "os-marcadores", "classificacoes-atividade",
  // NF-e de produto (PR1): naturezas de operação e regras fiscais de saída
  "naturezas-operacao", "regras-fiscais",
  // NF-e de produto (PR2): a série e o próximo número da NF-e
  "series-nfe",
] as const;
export type EntidadeCadastro = (typeof ENTIDADES_CADASTRO)[number];
export type ModeloCadastro = "produto" | "servico" | "cargo" | "categoriaFinanceira" | "perfilAcesso" | "modeloEncargos" | "usuario"
  | "tipoEquipamentoCustom" | "tabelaPreco" | "termoReferenciaTemplate" | "prazoTemplate" | "fornecedor" | "centroCusto" | "contaBancaria" | "categoriaProduto" | "marca" | "kitMaterial"
  | "tipoOs" | "tipoProblema" | "documentoModelo" | "motivoPausa" | "motivoUrgencia" | "osMarcador" | "classificacaoAtividade"
  | "naturezaOperacao" | "regraFiscalProduto" | "nfeSerie" | "unidadeMedida" | "localEstoque" | "feriado";
export type AcaoCadastro = "listar" | "criar" | "editar" | "inativar" | "reativar";

/** Basta UMA das permissões. `null` = qualquer usuário logado (catálogo lido nos seletores de outras telas). */
export type Requisito = [modulo: string, acao: Acao][] | null;

/** Telefone com DDD (10 ou 11 dígitos) com a máscara; 0800, +55 e o que tiver outro texto ficam como foram digitados */
export function telefoneParaMostrar(v: string): string {
  const d = v.replace(/\D/g, "");
  if (/[^\d\s()-]/.test(v) || d.startsWith("0") || (d.length !== 10 && d.length !== 11)) return v;
  return d.length === 11 ? d.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3") : d.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
}

export interface CampoCadastro {
  key: string;
  label: string;
  /**
   * "cadastro": vínculo com outro cadastro (grava o id). "estruturado": valor composto (lista/objeto) editado por
   * uma seção própria (`grupo` com componente): no formulário viaja como JSON; fora da planilha de exportação.
   */
  tipo?: "texto" | "textarea" | "moeda" | "numero" | "inteiro" | "cor" | "select" | "email" | "booleano" | "data" | "cadastro" | "estruturado";
  opcoes?: { value: string; label: string }[];
  /** tipo "select": as opções são as unidades de medida da empresa (grava a sigla); `opcoes` vale até elas carregarem */
  unidadeDaEmpresa?: boolean;
  /** tipo "cadastro": o outro cadastro de onde vem a escolha (grava o id) e o nome da relação no registro (para mostrar/exportar o nome) */
  cadastro?: EntidadeCadastro;
  relacao?: string;
  /** tipo "cadastro": o texto da opção vazia, no formulário e na visualização (padrão: "Sem <cadastro>") */
  vazio?: string;
  obrigatorio?: boolean;
  placeholder?: string;
  /** Agrupa no formulário (ex.: "Dados fiscais") */
  grupo?: string;
  /** Seção do formulário só no desenho (abre e fecha pelo título); o campo continua no cadastro rápido, que olha o `grupo` */
  secao?: string;
  /** Padroniza a digitação ao sair do campo (onBlur); o servidor normaliza de novo ao gravar */
  caixa?: TipoTexto;
  /** Texto de ajuda discreto embaixo do campo */
  ajuda?: string;
  /** Booleano: o que "Sim" e "Não" querem dizer, ao lado da caixa (vazio = "Sim"/"Não") */
  rotulosBooleano?: { sim: string; nao: string };
  /** Como mostrar o valor gravado no formulário (ex.: CNAE 4321500 → 4321-5/00); o servidor normaliza de volta */
  formatar?: (v: string) => string;
  /** Ajuda que depende do que foi digitado (ex.: a descrição do código LC 116); null = a `ajuda` fixa */
  descrever?: (v: string) => string | null;
  /** Lista de códigos para a busca-e-seleção (filtra por código ou descrição); o digitado também vale */
  opcoesCodigo?: readonly OpcaoCodigo[];
  /**
   * Permissão a mais para ALTERAR este campo (além de editar o cadastro). Sem ela, a tela mostra o
   * campo só para leitura e o servidor recusa a mudança (lib/cadastros/especificos.ts).
   */
  permissao?: [modulo: string, acao: Acao];
}

export interface ColunaCadastro {
  key: string;
  label: string;
  /** O rótulo no cartão do celular, quando o da coluna é longo para dois dados por linha */
  rotuloNoCartao?: string;
  /** "codigo": código do item (fonte mono; no celular vai junto do nome no título do cartão) */
  formato?: "texto" | "moeda" | "data" | "cor-nome" | "codigo";
  /** Coluna de texto longo (descrição): fica elástica na tabela, em vez da largura fixa das demais */
  larga?: boolean;
  /** Valor gravado → rótulo na tela (ex.: uso MATERIAL → "Material"); o que não estiver aqui aparece como veio */
  rotulos?: Record<string, string>;
  /**
   * Ordenar clicando no cabeçalho: nome do campo (escalar) ou o orderBy do Prisma para a direção
   * (relação/contagem). Sem isto a coluna não é ordenável — o servidor só aceita a lista branca.
   */
  ordenar?: string | ((dir: "asc" | "desc") => unknown);
  /** Escondida por padrão: aparece quando a pessoa liga no menu Colunas */
  oculta?: boolean;
  /** Número à direita na tabela */
  aDireita?: boolean;
  /** Largura própria na tabela do computador (px), no lugar da padrão (coluna curta: data, situação, contagem) */
  largura?: number;
}

/** Requisito de cada ação: "logado" não existe aqui — use null em listar. */

/** Um filtro da lista por campo de vínculo (?param=id | "sem"): o select vem de outro cadastro */
export interface FiltroCadastro {
  param: string;
  campo: string;
  rotulo: string;
  /** As opções vêm de outro cadastro (o filtro por vínculo) ... */
  opcoesDe?: EntidadeCadastro;
  /** ... ou são fixas (um campo de opções, ex.: o tipo do perfil). Só um valor desta lista entra no filtro. */
  opcoes?: readonly { valor: string; rotulo: string }[];
  /** Rótulo da opção "sem vínculo" (?param=sem → campo nulo) */
  semValor?: string;
  /**
   * Filtro calculado (só com `opcoes`): o where de cada opção, em vez de `campo = valor`. Ex.: a situação da tabela de
   * preços (vigente, agendada, vencida) depende das datas de hoje, não de uma coluna.
   */
  where?: (valor: string) => Record<string, unknown>;
}

/** Uma faixa da lista (?aba=id): a situação do registro e, se precisar, mais uma condição */
export interface FaixaCadastro { id: string; rotulo: string; ativo: FiltroAtivo; where?: () => Record<string, unknown> }

export interface DefCadastro {
  entidade: EntidadeCadastro;
  modelo: ModeloCadastro;
  singular: string;
  plural: string;
  feminino?: boolean;
  /** Módulo da tela (ver lista / exportar) */
  modulo: string;
  permissoes: Record<AcaoCadastro, Requisito>;
  campos: CampoCadastro[];
  colunas: ColunaCadastro[];
  /** Campos usados na busca (?q=) */
  busca: string[];
  /** Campos numéricos que a busca acha quando se digita só o número (ex.: código do produto) */
  buscaNumero?: string[];
  /** CNPJ/CPF gravado só com dígitos: a busca acha também pelo número digitado com pontuação */
  buscaDocumento?: string[];
  /** Campo mostrado ao lado do nome nas sugestões da busca (ex.: CNPJ do fornecedor) */
  detalheSugestao?: string;
  /** O que os outros registros gravam ao escolher este cadastro (categoria: o NOME) */
  chave: "id" | "nome";
  /** Tela do cadastro completo (link "Abrir cadastro completo" no cadastro rápido) */
  rota?: string;
  schemaCriar: z.ZodTypeAny;
  schemaEditar: z.ZodTypeAny;
  /** Colunas que NUNCA saem em resposta nenhuma (ex.: senha do usuário) */
  ocultos?: string[];
  /**
   * SEG-10: colunas que só saem para quem vê o CUSTO DE COMPRA (lib/estoque/custo-acesso), como no catálogo da OS. A
   * margem sobre a venda, com o preço, dá o custo; o custo de referência do kit é o próprio custo.
   */
  soComCusto?: string[];
  /** include do Prisma na lista/registro (dados puros, sem funções) */
  incluir?: Record<string, unknown>;
  /** include a mais só no registro único (GET /[id], edição, impacto) — ex.: itens da tabela de preço */
  incluirItem?: Record<string, unknown>;
  /** orderBy da lista (padrão: nome) */
  ordem?: unknown;
  /**
   * Primeiro os que têm código, em ordem numérica, depois os sem código pelo nome (lib/financeiro/centros-custo): na
   * lista, enquanto ninguém escolhe outra coluna, e nos seletores, com o código antes do nome.
   */
  porCodigo?: boolean;
  /** O formulário é um editor próprio (passado pela página ao CadastroPadrao), não os `campos` */
  editorProprio?: boolean;
  /**
   * PJ4.2 (decisão 16): a gaveta guarda RASCUNHO (muita coisa digitada): fechar com mudança não salva pergunta antes.
   * Só tabela de preço, produto e serviço — as outras gavetas fecham como sempre.
   */
  perguntarAoFechar?: boolean;
  /**
   * Anotações 02/12 (clique = ver, botão = editar): o clique na linha abre a VISUALIZAÇÃO (gaveta só leitura, com
   * "Editar" só para quem pode editar); o lápis da linha segue indo direto à edição. Ligado em produtos e
   * fornecedores; os outros cadastros abrem a edição no clique, como antes (dá para ligar aqui, um a um).
   */
  visualizarAoAbrir?: boolean;
  /** Entra nas ações em massa (lib/acoes-massa/acoes.ts) */
  massa?: boolean;
  /** Filtros da lista por vínculo (ex.: produtos por categoria), na URL e no "selecionar todos do filtro" */
  filtros?: FiltroCadastro[];
  /**
   * Dá para EXCLUIR de vez quando nada usa (nenhum registro ligado): a lixeira da linha. Em uso, a rota recusa e
   * diz onde está em uso (o caminho é inativar). Ligado só em cadastros simples, sem histórico próprio (marcadores e
   * classificações da OS).
   */
  excluivel?: boolean;
  /**
   * Frente F (item 4): "Clonar" na linha. Abre o formulário de NOVO registro com os campos do escolhido (o nome ganha
   * "(cópia)"); grava pela mesma criação de sempre. `naoClonar`: campos que identificam um registro só e ficam vazios.
   */
  clonavel?: boolean;
  naoClonar?: string[];
  /** Frente F (item 4): "Salvar e criar outro" no formulário de novo registro (grava e deixa o formulário limpo) */
  criarOutro?: boolean;
  /**
   * Lista como a do Conta Azul: botão Ações na linha (com Editar ao lado), clique na linha edita, barra de seleção sempre à
   * vista e formulário em tela cheia (components/cadastros/cadastro-padrao)
   */
  padraoContaAzul?: boolean;
  /** O título da coluna da situação, quando o Conta Azul usa outro (Serviços: Status) */
  tituloSituacao?: string;
  /** A coluna da situação aparece em todas as abas, e não só em Todos (Locais de estoque, como no Conta Azul) */
  situacaoSempre?: boolean;
  /** Editar e Excluir com o nome à vista na linha, no lugar dos ícones */
  acoesComNome?: boolean;
  /** A coluna que vai embaixo do nome, na mesma célula, em vez de coluna própria (a descrição, nas listas de Configurações) */
  detalhe?: string;
  /** As faixas do alto da lista (com a contagem de cada uma), no lugar de Ativos / Inativos / Todos. A primeira é a padrão. */
  faixas?: readonly FaixaCadastro[];
  /** Edição em lote na própria lista (coluna → campo gravado): o lápis acima da tabela abre as células, com Salvar e Cancelar */
  editarNaLista?: Readonly<Record<string, string>>;
  /**
   * Registros que ficam embaixo de outro (as variações do produto): sem pesquisa nem filtro, a lista mostra o principal
   * com a seta que os abre. `campo` = a coluna do vínculo; `pai` = a relação; `contagem` = a do _count.
   */
  agrupar?: { campo: string; pai: string; contagem: string };
}

/* ───────── Peças de validação ───────── */
const vazio = (v: unknown) => v === undefined || v === null || (typeof v === "string" && !v.trim());

/** Texto opcional: "" vira null (limpa o campo). */
const textoOpcional = (max = 2000) => z.preprocess((v) => (vazio(v) ? null : v), z.string().trim().max(max).nullable());
const nome = z.string().trim().min(1, "Informe o nome.").max(200);

/** Número opcional: "" vira null (não informado), aceita "12,5" e "1.234,56"; nunca erro 500. Sem `max`, vale o da menor coluna (Int4 ou Decimal 10,2; caçada PC5-8). */
const MAX_INTEIRO = 2_147_483_647;
const MAX_DECIMAL = 99_999_999.99;
const MAX_DECIMAL_12 = 9_999_999_999.99;
const numero = (o: { inteiro?: boolean; min?: number; max?: number } = {}) => z.preprocess((v) => {
  if (vazio(v)) return null;
  // "1.500" é mil e quinhentos e "1.234,56" vale: a leitura única de lib/forms/erros (antes "1.500" gravava 1,50)
  if (typeof v === "string") return numeroDigitado(v) ?? v;
  if (typeof v === "number" && !Number.isFinite(v)) return null;
  return v;
}, (o.inteiro ? z.number({ invalid_type_error: "Informe um número." }).int("Use um número inteiro.") : z.number({ invalid_type_error: "Informe um número." }))
  .min(o.min ?? 0, "Não pode ser negativo.").max(o.max ?? (o.inteiro ? MAX_INTEIRO : MAX_DECIMAL), "Número alto demais: confira o que foi digitado.").nullable());

/** De 0 a 100%, com até 2 casas; vazio = sem limite */
const limitePercentual = z.preprocess((v) => (vazio(v) ? null : typeof v === "string" ? numeroDigitado(v) ?? v : v),
  z.number({ invalid_type_error: "Informe um percentual." }).min(0, "Não pode ser negativo.").max(100, "O limite vai até 100%.").transform((n) => Math.round(n * 100) / 100).nullable());

/** Medida ou peso: vazio = não informado; o que passa das casas da coluna é arredondado */
const medida = (max: number, casas: number) => numero().refine((n) => n == null || n < max, "Valor muito alto.").transform((n) => (n == null ? null : Math.round(n * 10 ** casas) / 10 ** casas));
/** Unidade: vazia ("Selecione") vira "un" na criação. */
const unidade = z.preprocess((v) => (vazio(v) ? "un" : v), z.string().trim().min(1).max(20));
const cor = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida (use #RRGGBB).");
/** Ícone do tipo de equipamento: um do conjunto (lib/equipamento/icones.ts) ou vazio (null = automático pelo tipo base) */
const iconeTipo = z.preprocess((v) => (vazio(v) ? null : v),
  z.unknown().refine((v) => v === null || iconeValido(v) !== null, "Ícone inválido. Escolha outro.").transform((v) => (v === null ? null : iconeValido(v))));

/**
 * Monta os dois schemas a partir dos campos:
 * - criar: obrigatórios exigidos, opcionais com padrão;
 * - editar: TODOS opcionais e SEM padrão (só muda o que veio — reativar nunca zera nada).
 * Os dois são `.strict()`: campo desconhecido (ex.: empresaId) = 400.
 */
function schemas<T extends z.ZodRawShape>(shape: T, padroes: Partial<Record<keyof T, unknown>> = {}, opts: { soCriar?: (keyof T)[] } = {}) {
  const criar = z.object(Object.fromEntries(Object.entries(shape).map(([k, s]) =>
    [k, k in padroes ? (s as z.ZodTypeAny).optional().transform((v) => (v === undefined ? padroes[k as keyof T] : v)) : s],
  )) as z.ZodRawShape).strict();
  // `soCriar`: definidos só na criação (ex.: e-mail de login) — na edição viram "campo não permitido"
  const editavel = Object.fromEntries(Object.entries(shape).filter(([k]) => !opts.soCriar?.includes(k as keyof T))) as z.ZodRawShape;
  const editar = z.object(editavel).partial().strict();
  return { schemaCriar: criar, schemaEditar: editar };
}

/**
 * O valor que o servidor grava num campo quando a criação não o manda: lido do próprio `schemaCriar` (os padrões de
 * `schemas()` e os preprocess como `booleanoPadraoVerdadeiro`). O formulário novo começa com ele — um jeito só de
 * dizer o padrão (auditoria 05/12, C5: "O técnico escreve o motivo" nascia Sim com o schema em Não).
 */
export function padraoAoCriar(def: Pick<DefCadastro, "schemaCriar">, key: string): unknown {
  const campo = (def.schemaCriar as z.AnyZodObject).shape?.[key] as z.ZodTypeAny | undefined;
  const r = campo?.safeParse(undefined);
  return r?.success ? r.data : undefined;
}

/* ───────── Dados fiscais do serviço (NFS-e) ───────── */
/** Texto passado por uma normalização que devolve { valor | erro } (a normalização já trata o vazio = null) */
const normalizado = (fn: (v: unknown) => { valor: string | null; erro?: string }) =>
  z.union([z.null(), z.string()]).transform((v, ctx) => {
    if (v === null) return null;
    const r = fn(v);
    if (r.erro) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: r.erro }); return z.NEVER; }
    return r.valor;
  });
/** CBO com 6 números, gravado como sai no documento ("9112-05"); vazio = null */
const cbo = normalizado((v) => {
  const t = String(v).trim(), d = t.replace(/\D/g, "");
  if (!t) return { valor: null };
  if (d.length !== 6 || /[^\d\s.-]/.test(t)) return { valor: null, erro: "Use os 6 números (ex.: 9112-05)." };
  return { valor: `${d.slice(0, 4)}-${d.slice(4)}` };
});
const lc116 = normalizado((v) => { const r = normalizarLc116(v); return { valor: r.codigo, erro: r.erro }; });
/** NBS com 9 dígitos; se o código existe na tabela oficial, o servidor confere ao gravar (cadastros/especificos) */
const codigoNbs = normalizado((v) => { const n = normalizarNbs(v); return vazio(v) ? { valor: null } : n ? { valor: n } : { valor: null, erro: ERRO_FORMATO_NBS }; });
const cnae = normalizado((v) => { const r = normalizarCnae(v); return { valor: r.cnae, erro: r.erro }; });
/** Reforma tributária: só códigos da tabela oficial vigente para a NFS-e (lib/nfse/tabelas-ibscbs); vazio = o padrão da empresa */
const classTribIbsCbs = z.preprocess((v) => (vazio(v) ? null : String(v).trim()),
  z.string().refine(ehClassTribNfse, "Classificação tributária do IBS/CBS fora da tabela oficial para a NFS-e.").nullable());
const indOpIbsCbs = z.preprocess((v) => (vazio(v) ? null : String(v).trim()),
  z.string().refine(ehIndOpNfse, "Indicador da operação fora do Anexo VII da NFS-e.").nullable());
const aliquotaIss = numero().refine((v) => !erroAliquota(v), "Alíquota de ISS deve estar entre 0 e 100%.");
const aliquota = (rotulo: string) => numero().refine((v) => !erroAliquota(v), `Alíquota de ${rotulo} deve estar entre 0 e 100%.`);
/** "true"/"false" do formulário (ou booleano); vazio/ausente = false */
const booleano = z.preprocess((v) => (v === "true" ? true : v === "false" || vazio(v) ? false : v), z.boolean());
/** Banco da conta bancária: código COMPE da lista do Banco Central (lib/financeiro/bancos.ts); vazio = null */
const codigoBanco = z.preprocess((v) => (vazio(v) ? null : typeof v === "string" ? v.trim() : v),
  z.string().refine((c) => !!bancoDoCodigo(c), "Escolha o banco na lista.").nullable());
/** Valor em reais que pode ser negativo (saldo inicial de conta no vermelho); vazio = null, aceita "1.234,56" */
const valorComSinal = z.preprocess((v) => {
  if (vazio(v)) return null;
  if (typeof v === "string") return numeroDigitado(v) ?? v;
  return v;
}, z.number({ invalid_type_error: "Informe um valor." }).min(-1e10, "Valor inválido. Confira o campo.").max(1e10, "Valor inválido. Confira o campo.").nullable());
/** Data AAAA-MM-DD; vazio = null */
const dataOpcional = z.preprocess((v) => (vazio(v) ? null : typeof v === "string" ? v.trim().slice(0, 10) : v),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.").refine(diaIsoExiste, "Data inválida. Confira o dia, o mês e o ano.").nullable()); // caçada FI2-3: 30/02 não vira 02/03
/** Frente F: o percentual da regra automática da tabela de preço (−20 = 20% de desconto); vazio = sem regra. Aceita "−20,5" */
const percentualRegra = z.preprocess((v) => {
  if (vazio(v)) return null;
  if (typeof v === "string") { const n = Number(v.trim().replace("−", "-").replace(",", ".")); return Number.isFinite(n) ? n : v; }
  return v;
}, z.number({ invalid_type_error: "Informe o percentual da regra." }).min(-100, "O desconto vai até 100%.").max(1000, "O acréscimo vai até 1000%.").nullable());
/** A mesma regra em reais, com sinal (−10 = R$ 10,00 a menos em cada item); vazio = sem regra em reais */
const valorRegra = z.preprocess((v) => {
  if (vazio(v)) return null;
  if (typeof v === "string") return numeroDigitado(v.trim().replace("−", "-")) ?? v;
  return v;
}, z.number({ invalid_type_error: "Informe o valor da regra em reais." }).min(-9_999_999, "Valor inválido. Confira o campo.").max(9_999_999, "Valor inválido. Confira o campo.").nullable());
/** Uma opção de uma lista fechada (texto); vazio = null */
const opcaoDe = (lista: readonly string[], msg: string) =>
  z.preprocess((v) => (vazio(v) ? null : v), z.string().refine((x) => lista.includes(x), msg).nullable());
/** Dia do mês (1 a 31); vazio = null */
const diaDoMes = (msg: string) => z.preprocess((v) => (vazio(v) ? null : typeof v === "string" ? Number(v.trim()) : v),
  z.number({ invalid_type_error: msg }).int(msg).min(1, msg).max(31, msg).nullable());
/** Idem, mas vazio/ausente = true (ex.: "controla estoque": quem não diz nada controla) */
/**
 * Frente F (item 6): campo do formulário que a rota genérica NÃO grava. A seção Variações tem rota própria
 * (/api/produtos/[id]/variacoes); o formulário manda o campo vazio ao criar e ele é descartado aqui.
 */
const gravadoPorRotaPropria = z.unknown().transform(() => undefined);
const booleanoPadraoVerdadeiro = z.preprocess((v) => (v === "false" ? false : v === "true" || vazio(v) ? true : v), z.boolean());
const nfseTributacao = z.preprocess((v) => (vazio(v) ? null : v),
  z.enum(TRIBUTACOES_ISS.map((t) => t.id) as [string, ...string[]], { errorMap: () => ({ message: "Tributação do ISS inválida. Escolha outra." }) }).nullable());

export const GRUPO_NFSE = "Dados fiscais (NFS-e)";
/** Leva de campo 05/12 (T2): o grupo do tipo de OS com o que o app do colaborador mostra */
export const GRUPO_APP_TIPO_OS = TITULO_APP;
const FISCAL: [string, Acao] = ["financeiro", "fiscal"];
/** Campos da NFS-e no cadastro do serviço: alterar exige Financeiro › Fiscal (tela e servidor) */
export const CAMPOS_NFSE_SERVICO: CampoCadastro[] = [
  // Classificação do serviço
  { key: "codigoLc116", label: "Código do serviço (LC 116)", placeholder: "Busque pelo código ou pela descrição", grupo: GRUPO_NFSE, permissao: FISCAL,
    opcoesCodigo: LISTA_LC116,
    ajuda: "Subitem da lista de serviços da Lei Complementar 116/2003, no formato NN.NN.",
    descrever: (v) => { const n = normalizarLc116(v).codigo; const d = descricaoLc116(n); return d ? `${n} — ${d}` : null; } },
  { key: "codigoMunicipal", label: "Código municipal", placeholder: "Em branco: código LC 116", grupo: GRUPO_NFSE, permissao: FISCAL,
    ajuda: "Preencha apenas se a prefeitura adotar codificação própria de serviços. Em branco, a nota usa o código LC 116." },
  { key: "cnae", label: "CNAE", placeholder: "Ex: 4322-3/02", grupo: GRUPO_NFSE, permissao: FISCAL, formatar: formatarCnae,
    ajuda: "Em branco, a nota usa o CNAE principal da empresa." },
  // Tributação
  { key: "nfseTributacao", label: "Tributação do ISS", tipo: "select", grupo: GRUPO_NFSE, permissao: FISCAL,
    opcoes: [{ value: "", label: `${TRIBUTACOES_ISS[0].label} (padrão)` }, ...TRIBUTACOES_ISS.slice(1).map((t) => ({ value: t.id, label: t.label }))] },
  { key: "aliquotaISS", label: "Alíquota de ISS (%)", tipo: "numero", placeholder: "Ex: 5,00", grupo: GRUPO_NFSE, permissao: FISCAL,
    ajuda: "Em branco, a nota usa a alíquota de ISS da empresa." },
  { key: "issRetido", label: "ISS retido pelo tomador", tipo: "select", grupo: GRUPO_NFSE, permissao: FISCAL,
    opcoes: [{ value: "false", label: "Não" }, { value: "true", label: "Sim: o tomador retém e recolhe o ISS" }] },
  // 17/12, item 2: exceção da LC 116, art. 3º (padrão: ISS devido no município do prestador)
  { key: "issDevidoNoLocal", label: "ISS devido no local da prestação", tipo: "select", grupo: GRUPO_NFSE, permissao: FISCAL,
    opcoes: [{ value: "false", label: "Não: no município do prestador (regra geral)" }, { value: "true", label: "Sim: exceção da LC 116, art. 3º" }] },
  // Reforma tributária (NT 009): vazio = o padrão da empresa, em Dados fiscais
  { key: "ibscbsClassTrib", label: "Classificação tributária do IBS/CBS", tipo: "select", grupo: GRUPO_NFSE, permissao: FISCAL,
    opcoes: [{ value: "", label: "Padrão da empresa" }, ...CCLASSTRIB_NFSE.map((c) => ({ value: c.codigo, label: rotuloClassTrib(c.codigo) }))] },
  { key: "ibscbsIndOp", label: "Indicador da operação (IBS/CBS)", tipo: "select", grupo: GRUPO_NFSE, permissao: FISCAL,
    opcoes: [{ value: "", label: "Padrão da empresa" }, ...INDICADORES_OPERACAO.map((i) => ({ value: i.codigo, label: rotuloIndOp(i.codigo) }))] },
  // NBS (regra E0322 da NFS-e Nacional): vazio = o padrão do item da LC 116, em Dados fiscais
  { key: "codigoNbs", label: "NBS", placeholder: "Busque pelo código ou pela descrição", grupo: GRUPO_NFSE, permissao: FISCAL, formatar: formatarNbs,
    ajuda: "Em branco, vale a NBS definida para o item da LC 116 em Dados fiscais." },
  // Discriminação
  { key: "discriminacaoPadrao", label: "Discriminação padrão", tipo: "textarea", grupo: GRUPO_NFSE, permissao: FISCAL,
    placeholder: "Ex: Manutenção preventiva de equipamentos de ar-condicionado conforme contrato.",
    ajuda: "Texto-base da discriminação da NFS-e. Pode ser ajustado no momento da emissão." },
];

/**
 * Retenções na fonte que o faturamento herda do serviço: caixinha "reter" + a alíquota do serviço.
 * Padrão Simples Nacional: desmarcadas. (O ISS retido é o issRetido + aliquotaISS, acima.)
 */
export const RETENCOES_FEDERAIS_SERVICO = [
  { reter: "retIr", aliquota: "aliquotaIR", rotulo: "IR", exemplo: "1,50" },
  { reter: "retPis", aliquota: "aliquotaPIS", rotulo: "PIS", exemplo: "0,65" },
  { reter: "retCofins", aliquota: "aliquotaCOFINS", rotulo: "COFINS", exemplo: "3,00" },
  { reter: "retCsll", aliquota: "aliquotaCSLL", rotulo: "CSLL", exemplo: "1,00" },
  { reter: "retInss", aliquota: "aliquotaINSS", rotulo: "INSS", exemplo: "11,00" },
] as const;
export const CAMPOS_RETENCAO_SERVICO: CampoCadastro[] = RETENCOES_FEDERAIS_SERVICO.flatMap((r) => [
  { key: r.reter, label: `Reter ${r.rotulo}`, tipo: "select" as const, grupo: GRUPO_NFSE, permissao: FISCAL,
    opcoes: [{ value: "false", label: "Não" }, { value: "true", label: `Sim: o tomador retém o ${r.rotulo}` }] },
  { key: r.aliquota, label: `Alíquota ${r.rotulo} (%)`, tipo: "numero" as const, placeholder: `Ex: ${r.exemplo}`, grupo: GRUPO_NFSE, permissao: FISCAL },
]);

/* ───────── Dados fiscais do produto (NF-e) ───────── */
export const GRUPO_NFE = "Dados fiscais (NF-e)";
const ncmProduto = normalizado(normalizarNcm);
const cestProduto = normalizado(normalizarCest);
const gtinProduto = normalizado(normalizarGtin);
const unidadeTributavel = normalizado(normalizarUnidadeTributavel);
const origemMercadoria = opcaoDe(Object.keys(ORIGEM_MERCADORIA), "Origem da mercadoria inválida: de 0 a 8.");
/**
 * NF-e de produto (PR1): os dados fiscais do produto, que já vinham da nota de compra, ficam editáveis. Alterar exige
 * Financeiro › Fiscal (tela e servidor), como os dados da NFS-e no serviço.
 */
export const CAMPOS_NFE_PRODUTO: CampoCadastro[] = [
  { key: "ncm", label: "NCM", placeholder: "Ex.: 8415.10.11", grupo: GRUPO_NFE, permissao: FISCAL, formatar: formatarNcm,
    ajuda: "8 dígitos. Escolhe a regra fiscal da NF-e de saída." },
  { key: "tipoItem", label: "Tipo de produto", tipo: "select", grupo: GRUPO_NFE, permissao: FISCAL,
    opcoes: [{ value: "", label: "Não informado" }, ...TIPOS_ITEM] },
  { key: "cest", label: "CEST", placeholder: "Ex.: 21.064.00", grupo: GRUPO_NFE, permissao: FISCAL, formatar: formatarCest,
    ajuda: "Só para mercadoria com substituição tributária." },
  { key: "origemMercadoria", label: "Origem da mercadoria", tipo: "select", grupo: GRUPO_NFE, permissao: FISCAL,
    opcoes: [{ value: "", label: "Não informada" }, ...OPCOES_ORIGEM] },
  { key: "unidadeTributavel", label: "Unidade tributável", placeholder: "Ex.: UN", grupo: GRUPO_NFE, permissao: FISCAL,
    ajuda: "Em branco, a nota usa a unidade do produto." },
];

/** Seção "Materiais padrão" do serviço (E3.2): desenho próprio (components/servicos/secao-materiais-servico.tsx) */
export const GRUPO_MATERIAIS = "Materiais padrão";
export const GRUPO_PRECO = "Formação de preço";
/** As primeiras seções do produto e do serviço, com o nome do Conta Azul (só desenho: CampoCadastro.secao) */
export const SECAO_PRODUTO = "Informações do produto";
export const SECAO_ESTOQUE = "Estoque";
export const GRUPO_MEDIDAS = "Pesos e dimensões";
export const SECAO_SERVICO = "Informações do serviço";
/** Frente F (item 6): a seção das variações do produto (components/produtos/variacoes-produto.tsx; grava pela própria rota) */
export const GRUPO_VARIACOES = "Variações";
/** A unidade em que o fornecedor vende e quanto ela vale na do estoque: components/produtos/conversao-compra.tsx */
export const GRUPO_CONVERSAO = "Conversão de unidade na compra";
/** Até 5 fotos, com descrição (rota própria, api/produtos/[id]/fotos): components/produtos/fotos-produto.tsx */
export const GRUPO_FOTOS = "Fotos";
/** Os produtos do kit (formato Kit): components/produtos/itens-do-kit.tsx */
export const GRUPO_ITENS_KIT = "Produtos do kit";
/** O Formato não é coluna: sai do que o produto tem (lib/produtos/formato) */
function whereDoFormato(f: string): Record<string, unknown> {
  if (f === "KIT") return { kit: { isNot: null } };
  if (f === "COM_VARIACAO") return { variacoes: { some: { ativo: true } } };
  return { kit: { is: null }, variacoes: { none: { ativo: true } } };
}
/**
 * Leva campo (item 16) e A17: o material do campo do serviço, por OS ou por equipamento
 * (components/servicos/secao-material-equipamento.tsx)
 */
export const GRUPO_MATERIAL_EQUIPAMENTO = "Material do campo (por OS ou por equipamento)";
/** O que a composição precisa saber do produto (nome, unidade, categoria → comportamento) */
export const PRODUTO_DA_COMPOSICAO = { id: true, nome: true, unidade: true, unidadeUso: true, fatorUso: true, ativo: true, uso: true, categoriaProduto: { select: { id: true, nome: true, comportamento: true } } } as const;
const ITENS_DO_KIT = { orderBy: { ordem: "asc" }, select: { produtoId: true, quantidade: true, escalaComprimento: true, arredondaCima: true, valorUnitario: true, produto: { select: PRODUTO_DA_COMPOSICAO } } } as const;

const SO_GESTOR: Requisito = [["configuracoes", "gerenciar"]];
const SO_FOLHA: Requisito = [["financeiro", "folha"]];
/** Mexer nos MODELOS de documento é configuração do RH, não de quem só gera o papel. */
const SO_MODELOS: Requisito = [["documentos", "gerenciar"]];
const PERMISSOES_CONFIG: Record<AcaoCadastro, Requisito> = {
  listar: null, criar: SO_GESTOR, editar: SO_GESTOR, inativar: SO_GESTOR, reativar: SO_GESTOR,
};
/** Produtos e o que os organiza: ler, todo login (os seletores usam); gravar, lib/estoque/produtos-acesso */
const PERMISSOES_PRODUTOS: Record<AcaoCadastro, Requisito> = {
  listar: null, criar: PERMISSOES_GRAVAR_PRODUTOS, editar: PERMISSOES_GRAVAR_PRODUTOS, inativar: PERMISSOES_GRAVAR_PRODUTOS, reativar: PERMISSOES_GRAVAR_PRODUTOS,
};
/** NF-e de produto: naturezas e regras fiscais. Ler: qualquer usuário logado (a emissão escolhe); gravar: Financeiro › Fiscal */
const SO_FISCAL: Requisito = [["financeiro", "fiscal"]];
const PERMISSOES_FISCAL: Record<AcaoCadastro, Requisito> = {
  listar: null, criar: SO_FISCAL, editar: SO_FISCAL, inativar: SO_FISCAL, reativar: SO_FISCAL,
};
/** CFOP de saída da natureza: 4 dígitos, começando por 5, 6 ou 7 (aceita 5.102) */
const cfopSaida = z.preprocess((v) => (typeof v === "string" ? v.replace(/\D/g, "") : v),
  z.string({ required_error: "Informe o CFOP." }).refine(cfopSaidaValido, "CFOP de saída: 4 dígitos, começando por 5, 6 ou 7."));
const cstPisCofins = (rotulo: string) => z.preprocess((v) => (vazio(v) ? undefined : v),
  z.string().refine((c) => CODIGOS_CST_PIS_COFINS.includes(c), `CST do ${rotulo} inválido. Confira o código.`));

const UNIDADES_SERVICO = [
  { value: "un", label: "Unidade (un)" }, { value: "hora", label: "Hora (h)" },
  { value: "m2", label: "Metro quadrado (m²)" }, { value: "m", label: "Metro linear (m)" },
];

/* Itens de tabela de preço e etapas de modelo de prazo (enums literais: o registro é puro, sem Prisma) */
const idOpcional = z.preprocess((v) => (vazio(v) ? null : v), z.string().max(40).nullable());
export const itemTabelaSchema = z.object({
  servicoId: idOpcional.optional(),
  produtoId: idOpcional.optional(),
  tipoPreco: z.enum(["VALOR_FIXO", "DESCONTO_PERCENTUAL"]).default("VALOR_FIXO"),
  valorFixo: numero({ max: MAX_DECIMAL_12 }).optional(),
  descontoPercent: numero().refine((v) => v == null || v <= 100, "Desconto vai até 100%.").optional(),
  bloqueado: z.boolean().default(false),
}).strict().refine((it) => !!it.servicoId !== !!it.produtoId, { message: "Cada item da tabela é um serviço OU um produto." });
/* Estoque E3.2: itens do kit e linhas da composição do serviço (a conferência é a regra pura de lib/estoque/composicao) */
const quantidadeMaterial = z.preprocess((v) => {
  if (vazio(v)) return v;
  if (typeof v === "string") { const n = Number(v.trim().replace(",", ".")); return Number.isFinite(n) ? n : v; }
  return v;
}, z.number({ invalid_type_error: "Informe a quantidade.", required_error: "Informe a quantidade." }).positive("A quantidade precisa ser maior que zero.").max(999_999_999));
/** Lista estruturada que pode chegar como JSON (texto) do formulário genérico; vazio = lista vazia */
const listaOuJson = (v: unknown) => {
  if (vazio(v)) return [];
  if (typeof v === "string") { try { return JSON.parse(v); } catch { return v; } }
  return v;
};
/** Objeto estruturado que pode chegar como JSON (texto) do formulário genérico; vazio = não veio */
const objetoOuJson = (v: unknown) => {
  if (vazio(v)) return undefined;
  if (typeof v === "string") { try { return JSON.parse(v); } catch { return v; } }
  return v;
};
const comRegra = <T,>(regra: (xs: T[]) => string | null) => (xs: T[], ctx: z.RefinementCtx) => {
  const erro = regra(xs);
  if (erro) ctx.addIssue({ code: z.ZodIssueCode.custom, message: erro });
};
export const itemKitSchema = z.object({
  produtoId: z.string().trim().min(1, "Cada item do kit precisa de um produto.").max(40), quantidade: quantidadeMaterial,
  // Parte 3 (metros de linha): acompanha os metros (a quantidade é POR METRO) e arredonda para cima
  escalaComprimento: z.boolean().optional().default(false), arredondaCima: z.boolean().optional().default(false),
  // O preço do item dentro do kit; vazio = o valor de venda do produto
  valorUnitario: z.preprocess((v) => (vazio(v) ? null : typeof v === "string" ? Number(v.replace(",", ".")) : v),
    z.number({ invalid_type_error: "Valor unitário inválido. Confira o campo." }).min(0, "O valor unitário não pode ser negativo. Informe zero ou mais.").max(99_999_999, "Valor unitário muito alto.").nullable()).optional(),
}).strict();
export const itensKitSchema = z.preprocess(listaOuJson, z.array(itemKitSchema, { invalid_type_error: "Itens do kit inválidos. Confira os campos e tente de novo." }).max(500, "Um kit vai até 500 itens.").superRefine(comRegra(erroDosItensDoKit)));
export const conversoesCompraSchema = z.preprocess(listaOuJson, z.array(z.object({
  fornecedorId: z.preprocess((v) => (vazio(v) ? null : v), z.string().max(40).nullable()).optional().default(null),
  unidade: z.string({ required_error: "Informar a unidade da compra." }).trim().min(1, "Informar a unidade da compra.").max(20, "Unidade: até 20 caracteres."),
  fator: z.preprocess((v) => (typeof v === "string" ? numeroDigitado(v) ?? v : v),
    z.number({ invalid_type_error: "Informar a quantidade da conversão.", required_error: "Informar a quantidade da conversão." }).positive("A quantidade da conversão precisa ser maior que zero.").max(99_999_999, "Quantidade muito alta.")),
}).strict(), { invalid_type_error: "Conversões inválidas. Confira os campos e tente de novo." }).max(MAX_CONVERSOES, `Até ${MAX_CONVERSOES} conversões por produto.`));
export const linhaComposicaoSchema = z.object({
  produtoId: idOpcional.optional(),
  kitId: idOpcional.optional(),
  quantidade: quantidadeMaterial,
  // Override pontual (só produto solto); vazio = o da categoria do produto
  comportamento: z.preprocess((v) => (vazio(v) ? null : v), z.enum(COMPORTAMENTOS, { errorMap: () => ({ message: "Comportamento de faturamento inválido. Escolha outro." }) }).nullable()).optional(),
}).strict();
export const materiaisSchema = z.preprocess(listaOuJson, z.array(linhaComposicaoSchema, { invalid_type_error: "Materiais padrão inválidos. Confira os campos e tente de novo." }).max(500, "A composição vai até 500 linhas.").superRefine(comRegra(erroDasLinhas)));
/* Leva campo (item 16): material padrão POR EQUIPAMENTO do serviço (o app sugere ao concluir), com faixa de capacidade opcional */
const capacidadeBtuhCampo = z.preprocess((v) => {
  if (vazio(v)) return null;
  if (typeof v === "string") { const n = Number(v.trim().replace(/\./g, "")); return Number.isFinite(n) ? n : v; }
  return v;
}, z.number({ invalid_type_error: "Capacidade inválida (em BTU/h, como 12000)." }).int("Capacidade em BTU/h, sem casas decimais.").min(0).max(10_000_000).nullable());
export const linhaMaterialEquipamentoSchema = z.object({
  produtoId: z.string().trim().min(1, "Cada linha precisa de um produto.").max(40),
  quantidade: quantidadeMaterial,
  // A17: "Por OS" (quantidade fixa) ou "Por equipamento" (vazio = por equipamento, o de antes)
  por: z.preprocess((v) => (vazio(v) ? "EQUIPAMENTO" : v), z.enum(["OS", "EQUIPAMENTO"], { errorMap: () => ({ message: "Escolha Por OS ou Por equipamento." }) })).optional().default("EQUIPAMENTO"),
  capacidadeMin: capacidadeBtuhCampo.optional().default(null),
  capacidadeMax: capacidadeBtuhCampo.optional().default(null),
}).strict().refine((l) => faixaValida(l.capacidadeMin, l.capacidadeMax), { message: MSG_FAIXA_INVALIDA })
  .refine((l) => l.por !== "OS" || (l.capacidadeMin == null && l.capacidadeMax == null), { message: "Material por OS não tem faixa de capacidade." });
export const materiaisEquipamentoSchema = z.preprocess(listaOuJson, z.array(linhaMaterialEquipamentoSchema, { invalid_type_error: "Material por equipamento inválido. Escolha outro." })
  .max(MAX_LINHAS_MATERIAL_EQUIPAMENTO, `O material padrão por equipamento vai até ${MAX_LINHAS_MATERIAL_EQUIPAMENTO} linhas.`));

export const etapaPrazoSchema = z.object({
  nome: z.string().trim().min(1, "Toda etapa precisa de um nome.").max(120),
  prazoHoras: z.preprocess((v) => (vazio(v) ? 24 : typeof v === "string" ? Number(v.replace(",", ".")) : v),
    z.number({ invalid_type_error: "Prazo da etapa inválido. Confira o campo." }).positive("O prazo da etapa precisa ser maior que zero.").max(24 * 365)),
  responsavel: z.enum(["COMPRADOR", "GESTOR", "TECNICO", "CLIENTE"]).default("COMPRADOR"),
  canal: z.enum(["WHATSAPP", "EMAIL", "SISTEMA"]).default("WHATSAPP"),
  mensagem: textoOpcional(2000).optional(),
  // A ordem é a posição na lista (o cliente pode mandar, mas é ignorada)
  ordem: z.number().optional(),
}).strict();

/** CNPJ/CPF: guarda só os dígitos; vazio = sem documento; precisa ter 11 (CPF) ou 14 (CNPJ) dígitos. */
export const documentoSchema = z.preprocess((v) => {
  if (vazio(v)) return null;
  return typeof v === "string" ? v.replace(/\D/g, "") : v;
}, z.string().refine((d) => d.length === 11 || d.length === 14, "CNPJ/CPF inválido: use 14 dígitos (CNPJ) ou 11 (CPF).").nullable());
const emailOpcional = z.preprocess((v) => (vazio(v) ? null : typeof v === "string" ? v.trim().toLowerCase() : v),
  z.string().email("E-mail inválido: confira o endereço.").max(160).nullable());

/* ───────── Registro ───────── */
export const CADASTROS: Record<EntidadeCadastro, DefCadastro> = {
  produtos: {
    entidade: "produtos", modelo: "produto", massa: true, singular: "produto", plural: "produtos", perguntarAoFechar: true,
    visualizarAoAbrir: true,
    // Frente F (item 4): o código de barras e o código do sistema anterior são de um produto só
    // Frente F (item 6): a cópia nasce Simples; as variações são do produto de origem
    clonavel: true, naoClonar: ["sku", "gtin", "codigoOrigem", "descricao", "variacaoAtributos", "fotos"], criarOutro: true, padraoContaAzul: true,
    editarNaLista: { nome: "nome", codigo: "sku", valorPadrao: "valorPadrao", custoInformado: "custoInformado" }, agrupar: { campo: "produtoPaiId", pai: "produtoPai", contagem: "variacoes" },
    modulo: "configuracoes", permissoes: PERMISSOES_PRODUTOS, chave: "id", rota: "/configuracoes/produtos",
    // Código: número gerado pelo sistema ao criar (não é campo do formulário); a busca acha por ele
    busca: ["nome", "sku", "gtin", "descricao", "codigoOrigem", "fabricante"], buscaNumero: ["codigo"], detalheSugestao: "codigo",
    soComCusto: ["margemVenda", "custoMedio", "custoInformado"],
    // A ordem e as seções do Conta Azul: Informações do produto, Estoque, dados fiscais e variações. O Formato (Simples,
    // Com variação ou Kit), a quantidade inicial e os itens do kit têm desenho próprio (components/config/telas/produtos)
    campos: [
      { key: "nome", secao: SECAO_PRODUTO, label: "Nome", obrigatorio: true, placeholder: "Ex.: Fluido R410A cilindro 11 kg", caixa: "nome" },
      { key: "sku", secao: SECAO_PRODUTO, label: "Código (SKU)", placeholder: "Vazio = número gerado", ajuda: "O código da empresa para o produto. Em branco, vale o número gerado pelo sistema." },
      { key: "valorPadrao", secao: SECAO_PRODUTO, label: "Valor de venda (R$)", tipo: "moeda", placeholder: "0,00" },
      {
        key: "custoInformado", secao: SECAO_PRODUTO, label: "Custo informado (R$)", tipo: "moeda", placeholder: "0,00",
        ajuda: "Custo de uma unidade, para formar o preço antes da primeira compra. Com entrada no estoque ou nota de compra, vale o custo da compra.",
      },
      { key: "gtin", secao: SECAO_PRODUTO, label: "Código EAN", placeholder: "Código de barras", ajuda: "O código de barras do produto. Em branco, a NF-e sai como SEM GTIN." },
      { key: "unidade", secao: SECAO_PRODUTO, label: "Unidade", tipo: "select", opcoes: UNIDADES_PRODUTO, unidadeDaEmpresa: true },
      {
        key: "categoriaProdutoId", secao: SECAO_PRODUTO, label: "Categoria", tipo: "cadastro", cadastro: "categorias-produto", relacao: "categoriaProduto",
        // D3 (05/12): só agrupa (listas, filtros, contagens); não sugere mais o Uso
        ajuda: "Só agrupa os produtos nas listas, filtros e contagens. Quem decide a cobrança é o campo Uso.",
      },
      {
        key: "centroCustoId", secao: SECAO_PRODUTO, label: "Centro de custo", tipo: "cadastro", cadastro: "centros-custo", relacao: "centroCusto", vazio: "Sem centro de custo",
      },
      {
        // D3 (05/12): a categoria não sugere mais o Uso; o produto novo começa em Material (padrão do schema)
        key: "uso", secao: SECAO_PRODUTO, label: "Uso", tipo: "select", opcoes: OPCOES_USO,
        ajuda: AJUDA_USO,
      },
      // Anotações 03/12: "Disponível para" — vazio = todos os clientes; uma tabela = só os clientes dela (lib/precos/catalogo-cliente)
      {
        key: "tabelaExclusivaId", secao: SECAO_PRODUTO, label: "Disponível para", tipo: "cadastro", cadastro: "tabelas-preco", relacao: "tabelaExclusiva", vazio: "Todos os clientes",
        ajuda: "“Todos os clientes” = catálogo geral. Escolha uma tabela de preço para o item ser exclusivo dela: nos orçamentos, OS, contratos e faturas ele só aparece para os clientes ligados a essa tabela (e nunca para cliente sem tabela).",
      },
      { key: "codigoOrigem", secao: SECAO_PRODUTO, label: "Código de origem", placeholder: "Ex.: 004512", ajuda: "O código deste produto no sistema anterior, para achar pela busca." },
      // A17: opcionais. Com registro, o produto lançado na OS vira o "Produto aplicado" do relatório da atividade (R12)
      { key: "marcaId", secao: SECAO_PRODUTO, label: "Marca", tipo: "cadastro", cadastro: "marcas", relacao: "marca" },
      { key: "fabricante", secao: SECAO_PRODUTO, label: "Fabricante", placeholder: "Ex.: Danfoss" },
      // Lote 8: a garantia da peça aparece no topo da OS quando o defeito volta (lib/garantia)
      {
        key: "garantiaFabricanteMeses", secao: SECAO_PRODUTO, label: "Garantia do fabricante (meses)", tipo: "inteiro", placeholder: "Ex.: 12",
        ajuda: "Opcional. Conta do dia em que a OS que usou a peça foi concluída. Se o defeito voltar, a garantia da peça aparece no topo da nova OS.",
      },
      {
        key: "registro", secao: SECAO_PRODUTO, label: "Registro (Anvisa/MAPA)", placeholder: "Ex.: 3.0000.0000.000-0",
        ajuda: "Opcional. Produto com registro lançado na OS aparece em \"Produto aplicado\" no relatório da atividade, com fabricante e registro. Na higienização, sem nenhum lançado, vale o padrão de Configurações › Impressão da OS.",
      },
      { key: "descricao", secao: SECAO_PRODUTO, label: "Descrição", tipo: "textarea" },
      // Frente F (item 6): atributos e combinações; cada variação é um produto (lib/produtos/variacao-server)
      { key: "variacaoAtributos", label: "Variações", tipo: "estruturado", grupo: GRUPO_VARIACOES },
      { key: "fotos", label: GRUPO_FOTOS, tipo: "estruturado", grupo: GRUPO_FOTOS },
      // Só no formato Kit: os produtos do kit e os metros de linha (as mesmas regras do kit dos materiais padrão)
      { key: "itensKit", label: "Produtos do kit", tipo: "estruturado", grupo: GRUPO_ITENS_KIT },
      {
        // Anotações 01/12 (F): o que a caixa faz, dito ao lado dela (e não só na ajuda)
        key: "controlaEstoque", secao: SECAO_ESTOQUE, label: "Controla estoque", tipo: "booleano",
        rotulosBooleano: { sim: "Sim: tem saldo, alerta de mínimo e entra nas contagens", nao: "Não: sem saldo, fora das contagens e dos alertas" },
        ajuda: "Desmarque para item sob encomenda ou serviço embalado: ele sai da tela Estoque, dos alertas, da sugestão de compra e das contagens. O histórico de movimentações fica.",
      },
      { key: "estoqueMinimo", secao: SECAO_ESTOQUE, label: "Estoque mínimo", tipo: "inteiro", placeholder: "0" },
      { key: "estoqueMaximo", secao: SECAO_ESTOQUE, label: "Estoque máximo", tipo: "inteiro", placeholder: "0", ajuda: "Opcional. A sugestão de compra completa o saldo até este número; em branco, completa até o mínimo." },
      // ANOTAÇÕES 02/12 (Estoque): texto livre, colunas da lista do Estoque (e da planilha de produtos)
      { key: "localEstoque", secao: SECAO_ESTOQUE, label: "Local no estoque", placeholder: "Ex.: Almoxarifado · prateleira B3", ajuda: "Onde o produto fica guardado. Só informativo: o saldo continua um só por produto." },
      // ESTOQUE-CONTAGEM (parte 2): opcional — estoca numa unidade, usa em outra (lib/estoque/unidade-uso)
      {
        key: "unidadeUso", secao: SECAO_ESTOQUE, label: "Unidade de uso", tipo: "select", opcoes: [{ value: "", label: "A mesma do estoque" }, ...UNIDADES_PRODUTO], unidadeDaEmpresa: true,
        ajuda: "Opcional. Ex.: tubo de cobre estocado em kg e usado em metro. No kit, no serviço, no orçamento e na OS digita-se em metro; o estoque guarda e baixa em kg.",
      },
      { key: "fatorUso", secao: SECAO_ESTOQUE, label: "1 unidade de uso vale", tipo: "numero", placeholder: "Ex.: 0,123", ajuda: "Na unidade do estoque. Ex.: 1 m de tubo de cobre 1/4 = 0,123 kg." },
      { key: "conversoesCompra", label: GRUPO_CONVERSAO, tipo: "estruturado", grupo: GRUPO_CONVERSAO },
      { key: "profundidadeCm", grupo: GRUPO_MEDIDAS, label: "Profundidade (cm)", tipo: "numero", placeholder: "0,00" },
      { key: "larguraCm", grupo: GRUPO_MEDIDAS, label: "Largura (cm)", tipo: "numero", placeholder: "0,00" },
      { key: "alturaCm", grupo: GRUPO_MEDIDAS, label: "Altura (cm)", tipo: "numero", placeholder: "0,00" },
      { key: "volumeM3", grupo: GRUPO_MEDIDAS, label: "Volume (m³)", tipo: "numero", placeholder: "0,000" },
      { key: "pesoLiquidoKg", grupo: GRUPO_MEDIDAS, label: "Peso líquido (kg)", tipo: "numero", placeholder: "0,000", ajuda: "Peso de uma unidade. Preenche o peso da NF-e quando todos os produtos da nota têm peso." },
      { key: "pesoBrutoKg", grupo: GRUPO_MEDIDAS, label: "Peso bruto (kg)", tipo: "numero", placeholder: "0,000", ajuda: "Peso de uma unidade, com a embalagem. Preenche o peso da NF-e quando todos os produtos da nota têm peso." },
      ...CAMPOS_NFE_PRODUTO,
    ],
    colunas: [
      { key: "nome", label: "Produto", ordenar: "nome", larga: true },
      { key: "codigo", label: "SKU", formato: "codigo", largura: 136, ordenar: "codigo" },
      // Frente F (item 6): Simples, Com variação ou Variação (como o Formato do Conta Azul)
      { key: "formato", label: "Formato" },
      { key: "uso", label: "Uso", rotulos: LABEL_USO, ordenar: "uso", oculta: true },
      { key: "categoriaProduto", label: "Categoria", ordenar: (dir) => ({ categoriaProduto: { nome: dir } }), oculta: true },
      { key: "marca", label: "Marca", ordenar: (dir) => ({ marca: { nome: dir } }), oculta: true },
      // Como no Conta Azul: valor de venda e estoque disponível (com a unidade); o custo médio e o resto, no menu Colunas
      { key: "valorPadrao", label: "Valor (R$)", formato: "moeda", ordenar: "valorPadrao" },
      { key: "saldo", label: "Estoque disponível", ordenar: "saldo", largura: 132, aDireita: true },
      { key: "custoMedio", label: "Custo médio (R$)", formato: "moeda", largura: 120, aDireita: true, oculta: true },
      { key: "custoInformado", label: "Custo informado (R$)", formato: "moeda", ordenar: "custoInformado", largura: 120, aDireita: true, oculta: true },
      { key: "unidade", label: "Unidade", ordenar: "unidade", oculta: true },
      { key: "estoqueMinimo", label: "Est. mín.", ordenar: "estoqueMinimo", oculta: true, aDireita: true },
      { key: "estoqueMaximo", label: "Est. máx.", ordenar: "estoqueMaximo", oculta: true, aDireita: true },
    ],
    // A categoria vem junto (nome + comportamento) para a lista, a planilha e o orçamento (E3.3)
    incluir: { categoriaProduto: { select: { id: true, nome: true, comportamento: true, ativo: true } }, tabelaExclusiva: { select: { id: true, nome: true, ativo: true } }, marca: { select: { id: true, nome: true, ativo: true } }, centroCusto: { select: { id: true, nome: true, ativo: true } }, conversoesCompra: { select: { fornecedorId: true, unidade: true, fator: true, fornecedor: { select: { id: true, nome: true } } }, orderBy: { criadoEm: "asc" } }, produtoPai: { select: { id: true, nome: true } }, _count: { select: { variacoes: { where: { ativo: true } } } }, kit: { select: { id: true, comprimentoPadrao: true, valorMetroAdicional: true, itens: ITENS_DO_KIT } } },
    filtros: [
      { param: "formato", campo: "nome", rotulo: "Formato", opcoes: FORMATOS_PRODUTO.map((f) => ({ valor: f, rotulo: LABEL_FORMATO[f] })), where: whereDoFormato },
      { param: "categoria", campo: "categoriaProdutoId", rotulo: "Categoria", opcoesDe: "categorias-produto", semValor: "Sem categoria" },
      { param: "marca", campo: "marcaId", rotulo: "Marca", opcoesDe: "marcas", semValor: "Sem marca" },
      { param: "disponivel", campo: "tabelaExclusivaId", rotulo: "Disponível para", opcoesDe: "tabelas-preco", semValor: "Todos os clientes" },
      // NF-e de produto (PR6): achar os produtos que ainda não saem na NF-e (sem NCM)
      { param: "ncm", campo: "ncm", rotulo: "NCM", opcoes: [], semValor: "Sem NCM" },
    ],
    ...schemas({
      nome, descricao: textoOpcional(), unidade,
      // Os dois juntos ou nenhum, fator > 0, unidade diferente da de estoque: conferido em especificos.ts (erroUnidadeUso)
      unidadeUso: textoOpcional(20), fatorUso: numero(),
      valorPadrao: numero(), custoInformado: medida(10_000_000, 4), estoqueMinimo: numero({ inteiro: true }), estoqueMaximo: numero({ inteiro: true }), controlaEstoque: booleanoPadraoVerdadeiro, variacaoAtributos: gravadoPorRotaPropria, fotos: gravadoPorRotaPropria,
      localEstoque: textoOpcional(120), codigoOrigem: textoOpcional(60), centroCustoId: textoOpcional(40), marcaId: textoOpcional(40),
      fabricante: textoOpcional(120), registro: textoOpcional(60),
      garantiaFabricanteMeses: numero({ inteiro: true }).refine((v) => v === null || v <= GARANTIA_PECA_MESES_MAX, `No máximo ${GARANTIA_PECA_MESES_MAX} meses.`),
      // Vínculo por id (da empresa e ativa — regra em especificos.ts); vazio = sem categoria
      categoriaProdutoId: textoOpcional(40),
      // Anotações 03/12: tabela de preço da empresa (regra em especificos.ts); vazio = todos os clientes
      tabelaExclusivaId: textoOpcional(40),
      // D3 (05/12): vazio ao criar = Material (a categoria só agrupa); vazio ao editar = não muda
      uso: z.preprocess((v) => (vazio(v) ? undefined : v), z.enum(USOS, { errorMap: () => ({ message: "Uso inválido: Material ou Peça." }) }).optional()),
      // NF-e de produto (PR1): normalizados (só dígitos; EAN com o dígito verificador)
      ncm: ncmProduto, cest: cestProduto, origemMercadoria, unidadeTributavel, gtin: gtinProduto,
      sku: textoOpcional(SKU_MAX),
      tipoItem: z.preprocess((v) => (vazio(v) ? null : v), z.string().refine((c) => CODIGOS_TIPO_ITEM.includes(c), "Tipo de produto inválido. Escolha outro.").nullable()),
      profundidadeCm: medida(99_999_999, 2), larguraCm: medida(99_999_999, 2), alturaCm: medida(99_999_999, 2),
      volumeM3: medida(999_999, 6), pesoLiquidoKg: medida(999_999_999, 3), pesoBrutoKg: medida(999_999_999, 3),
      conversoesCompra: conversoesCompraSchema.optional(),
      // Formato Kit: os itens e os metros de linha moram no kit (lib/produtos/kit-server)
      itensKit: itensKitSchema.optional(), comprimentoPadrao: numero().optional(), valorMetroAdicional: numero().optional(),
      // Só ao criar: o formato, a quantidade que já existe, o custo dela e as variações, gravados de uma vez
      formato: z.enum(FORMATOS_PRODUTO, { errorMap: () => ({ message: "Formato inválido: Simples, Com variação ou Kit de produtos." }) }).optional(),
      quantidadeInicial: numero().optional(), custoInicial: numero().optional(), variacoes: z.preprocess(objetoOuJson, variacoesSchema.optional()),
    }, { descricao: null, tipoItem: null, profundidadeCm: null, larguraCm: null, alturaCm: null, volumeM3: null, pesoLiquidoKg: null, pesoBrutoKg: null, unidade: "un", unidadeUso: null, fatorUso: null, valorPadrao: null, estoqueMinimo: null, estoqueMaximo: null, controlaEstoque: true, categoriaProdutoId: null, centroCustoId: null, localEstoque: null, codigoOrigem: null, fabricante: null, registro: null, garantiaFabricanteMeses: null, tabelaExclusivaId: null, uso: USO_PADRAO, ncm: null, cest: null, origemMercadoria: null, unidadeTributavel: null, gtin: null, sku: null },
    { soCriar: ["formato", "quantidadeInicial", "custoInicial", "variacoes"] }),
  },
  servicos: {
    entidade: "servicos", modelo: "servico", massa: true, singular: "serviço", plural: "serviços", perguntarAoFechar: true, criarOutro: true,
    // Como no Conta Azul: Ações na linha, cadastro em tela cheia, Clonar e Excluir (só sem uso)
    visualizarAoAbrir: true, clonavel: true, naoClonar: ["codigo", "descricao"], excluivel: true, padraoContaAzul: true, tituloSituacao: "Status", soComCusto: ["valorCusto"],
    editarNaLista: { nome: "nome", codigo: "codigo", valorCusto: "valorCusto", valorPadrao: "valorPadrao" },
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/servicos",
    busca: ["codigo", "nome", "descricao", "codigoLc116", "codigoMunicipal"], detalheSugestao: "codigo",
    campos: [
      { key: "nome", secao: SECAO_SERVICO, label: "Nome", obrigatorio: true, placeholder: "Ex: Manutenção Preventiva", caixa: "nome" },
      { key: "codigo", secao: SECAO_SERVICO, label: "Código", placeholder: "Vazio = gerado pelo nome (ex.: MANU01)" },
      {
        key: "tipo", secao: SECAO_SERVICO, label: "Tipo", tipo: "select", opcoes: TIPOS_SERVICO.map((t) => ({ value: t, label: LABEL_TIPO_SERVICO[t] })),
        ajuda: "Prestado: vendido ao cliente. Tomado: contratado de terceiros, fora das escolhas de venda.",
      },
      { key: "valorCusto", secao: SECAO_SERVICO, label: "Valor de custo (R$)", tipo: "moeda", placeholder: "0,00" },
      { key: "valorPadrao", secao: SECAO_SERVICO, label: "Valor de venda (R$)", tipo: "moeda", placeholder: "0,00" },
      {
        key: "centroCustoId", secao: SECAO_SERVICO, label: "Centro de custo", tipo: "cadastro", cadastro: "centros-custo", relacao: "centroCusto", vazio: "Sem centro de custo",
      },
      { key: "unidade", secao: SECAO_SERVICO, label: "Unidade", tipo: "select", opcoes: UNIDADES_SERVICO },
      // COM-1: categoria livre (ex.: "Instalação") — as regras de comissão podem valer para uma categoria inteira
      { key: "categoria", secao: SECAO_SERVICO, label: "Categoria", placeholder: "Ex.: Instalação, Manutenção", ajuda: "Agrupa serviços parecidos. As regras de comissão podem valer para uma categoria inteira." },
      // Anotações 03/12: "Disponível para" — vazio = todos os clientes; uma tabela = só os clientes dela (lib/precos/catalogo-cliente)
      {
        key: "tabelaExclusivaId", secao: SECAO_SERVICO, label: "Disponível para", tipo: "cadastro", cadastro: "tabelas-preco", relacao: "tabelaExclusiva", vazio: "Todos os clientes",
        ajuda: "“Todos os clientes” = catálogo geral. Escolha uma tabela de preço para o item ser exclusivo dela: nos orçamentos, OS, contratos e faturas ele só aparece para os clientes ligados a essa tabela (e nunca para cliente sem tabela).",
      },
      { key: "descricao", secao: SECAO_SERVICO, label: "Descrição", tipo: "textarea" },
      // E3.2: composição (produto solto ou kit + quantidade; override opcional). Viaja como JSON; serviço sem composição = como sempre
      { key: "materiais", label: "Materiais padrão", tipo: "estruturado", grupo: GRUPO_MATERIAIS,
        ajuda: "Produtos e kits que este serviço costuma consumir. No orçamento/OS eles entram pré-preenchidos (e editáveis). Peça (venda à parte) é cobrada do cliente; material (incluso) só baixa o estoque." },
      // Formação de preço: o tempo, a equipe e as visitas de uma unidade do serviço; a conta fica embaixo, na mesma seção
      { key: "horasPrevistas", grupo: GRUPO_PRECO, label: "Tempo previsto (horas)", tipo: "numero", placeholder: "Ex.: 1,5", ajuda: "Tempo no local para uma unidade do serviço. Ex.: 1,5 = 1 h 30 min." },
      { key: "equipePessoas", grupo: GRUPO_PRECO, label: "Pessoas na equipe", tipo: "inteiro", placeholder: "1" },
      { key: "visitasPrevistas", grupo: GRUPO_PRECO, label: "Visitas", tipo: "numero", placeholder: "1", ajuda: "Visitas para uma unidade do serviço. Quatro unidades por visita = 0,25. Zero deixa o deslocamento fora do preço." },
      // Leva campo (item 16): por equipamento, com faixa de capacidade opcional. Viaja como JSON; vazio = o app não sugere
      { key: "materiaisEquipamento", label: GRUPO_MATERIAL_EQUIPAMENTO, tipo: "estruturado", grupo: GRUPO_MATERIAL_EQUIPAMENTO, ajuda: AJUDA_MATERIAL_EQUIPAMENTO },
      ...CAMPOS_NFSE_SERVICO,
      ...CAMPOS_RETENCAO_SERVICO,
      { key: "observacaoFiscal", label: "Observação fiscal", tipo: "textarea", grupo: "Outros tributos" },
    ],
    colunas: [
      { key: "nome", label: "Nome do serviço", ordenar: "nome", larga: true }, { key: "codigo", label: "Código", formato: "codigo", ordenar: "codigo" },
      { key: "tipo", label: "Tipo", rotulos: LABEL_TIPO_SERVICO, ordenar: "tipo" },
      // 156: o título cabe numa linha, com a seta ao lado
      { key: "valorCusto", label: "Valor de custo (R$)", rotuloNoCartao: "Custo (R$)", formato: "moeda", ordenar: "valorCusto", largura: 156 },
      { key: "valorPadrao", label: "Valor de venda (R$)", rotuloNoCartao: "Venda (R$)", formato: "moeda", ordenar: "valorPadrao", largura: 156 },
      { key: "unidade", label: "Unidade", ordenar: "unidade", oculta: true },
      { key: "materiais", label: "Materiais", ordenar: (dir) => ({ materiais: { _count: dir } }), oculta: true },
      { key: "horasPrevistas", label: "Tempo previsto (h)", ordenar: "horasPrevistas", oculta: true, aDireita: true },
      { key: "codigoLc116", label: "LC 116", ordenar: "codigoLc116", oculta: true },
    ],
    // A lista só conta as linhas da composição; a composição inteira (com o kit "aberto") vem no registro único
    incluir: { _count: { select: { materiais: true } }, tabelaExclusiva: { select: { id: true, nome: true, ativo: true } }, centroCusto: { select: { id: true, nome: true, ativo: true } } },
    filtros: [{ param: "tipo", campo: "tipo", rotulo: "Tipo", opcoes: TIPOS_SERVICO.map((t) => ({ valor: t, rotulo: LABEL_TIPO_SERVICO[t] })) }, { param: "disponivel", campo: "tabelaExclusivaId", rotulo: "Disponível para", opcoesDe: "tabelas-preco", semValor: "Todos os clientes" }],
    incluirItem: {
      materiais: { orderBy: { ordem: "asc" }, include: { produto: { select: PRODUTO_DA_COMPOSICAO }, kit: { select: { id: true, nome: true, ativo: true, comprimentoPadrao: true, valorMetroAdicional: true, itens: ITENS_DO_KIT } } } },
      materiaisEquipamento: { orderBy: { ordem: "asc" }, select: { produtoId: true, quantidade: true, por: true, capacidadeMinBtuh: true, capacidadeMaxBtuh: true, produto: { select: { id: true, nome: true, unidade: true, ativo: true } } } },
    },
    ...schemas({
      // Código: normalizado e conferido (único na empresa) pela regra do cadastro (especificos.ts)
      nome, codigo: textoOpcional(40), descricao: textoOpcional(), unidade, valorPadrao: numero(), categoria: textoOpcional(60), materiais: materiaisSchema,
      tipo: z.preprocess((v) => (vazio(v) ? undefined : v), z.enum(TIPOS_SERVICO, { errorMap: () => ({ message: "Tipo inválido: Prestado, Tomado ou Prestado e tomado." }) }).optional()),
      valorCusto: numero(), centroCustoId: textoOpcional(40),
      horasPrevistas: medida(10_000, 2), equipePessoas: numero({ inteiro: true, min: 1, max: 100 }), visitasPrevistas: medida(1_000, 2),
      materiaisEquipamento: materiaisEquipamentoSchema,
      tabelaExclusivaId: textoOpcional(40),
      codigoMunicipal: textoOpcional(50), codigoLc116: lc116,
      aliquotaISS: aliquotaIss, aliquotaPIS: aliquota("PIS"), aliquotaCOFINS: aliquota("COFINS"), aliquotaCSLL: aliquota("CSLL"),
      aliquotaIR: aliquota("IR"), aliquotaINSS: aliquota("INSS"),
      retIr: booleano, retPis: booleano, retCofins: booleano, retCsll: booleano, retInss: booleano,
      observacaoFiscal: textoOpcional(),
      nfseTributacao, issRetido: booleano, issDevidoNoLocal: booleano, cnae, discriminacaoPadrao: textoOpcional(),
      ibscbsClassTrib: classTribIbsCbs, ibscbsIndOp: indOpIbsCbs, codigoNbs,
    }, {
      codigo: null, descricao: null, unidade: "un", valorPadrao: null, tipo: "PRESTADO", valorCusto: null, centroCustoId: null, categoria: null, materiais: [], materiaisEquipamento: [], tabelaExclusivaId: null, codigoMunicipal: null, codigoLc116: null,
      aliquotaISS: null, aliquotaPIS: null, aliquotaCOFINS: null, aliquotaCSLL: null, aliquotaIR: null, aliquotaINSS: null, observacaoFiscal: null,
      nfseTributacao: null, cnae: null, discriminacaoPadrao: null, ibscbsClassTrib: null, ibscbsIndOp: null, codigoNbs: null,
    }),
  },
  cargos: {
    entidade: "cargos", modelo: "cargo", massa: true, singular: "cargo", plural: "cargos",
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/cargos",
    busca: ["nome", "descricao"],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Técnico de Refrigeração" },
      { key: "cbo", label: "CBO", placeholder: "Ex.: 9112-05", ajuda: "Código da ocupação. Sai na Ficha de Admissão e nos documentos com o campo CBO do cargo." },
      { key: "descricao", label: "Descrição", tipo: "textarea", placeholder: "Atribuições do cargo" },
    ],
    colunas: [{ key: "nome", label: "Nome", ordenar: "nome" }, { key: "descricao", label: "Descrição", ordenar: "descricao" }],
    ...schemas({ nome, cbo, descricao: textoOpcional() }, { cbo: null, descricao: null }),
  },
  "categorias-financeiras": {
    entidade: "categorias-financeiras", modelo: "categoriaFinanceira", massa: true, singular: "categoria", plural: "categorias", feminino: true,
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG,
    // As contas (a receber e a pagar) gravam o ID da categoria (Leva 5.1): renomear não desliga nada
    chave: "id", rota: "/configuracoes/financeiro/categorias",
    busca: ["nome"],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Contrato Mensal" },
      { key: "cor", label: "Cor", tipo: "cor" },
    ],
    colunas: [{ key: "nome", label: "Nome", formato: "cor-nome", ordenar: "nome" }],
    ...schemas({ nome, cor }, { cor: corDado.cinza }),
  },
  "perfis-acesso": {
    entidade: "perfis-acesso", modelo: "perfilAcesso", singular: "perfil de acesso", plural: "perfis de acesso", massa: true,
    modulo: "configuracoes",
    // Listar: quem vê Configurações e quem cadastra colaborador (o formulário escolhe o perfil)
    permissoes: { listar: [["configuracoes", "visualizar"], ["equipes", "gerenciar"]], criar: SO_GESTOR, editar: SO_GESTOR, inativar: SO_GESTOR, reativar: SO_GESTOR },
    chave: "id", editorProprio: true,
    busca: ["nome", "descricao"],
    incluir: { _count: { select: { usuarios: true, colaboradores: true } } },
    ordem: [{ padraoSistema: "desc" }, { nome: "asc" }],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true },
      { key: "descricao", label: "Descrição", tipo: "textarea" },
      { key: "tipo", label: "Tipo" },
      { key: "cor", label: "Cor", tipo: "cor" },
    ],
    // Grupos de permissão do Field (q04): Nome, Descrição, Tipo e Situação; "Em uso" é só do Frivo
    colunas: [
      { key: "nome", label: "Nome", formato: "cor-nome", ordenar: "nome" }, { key: "descricao", label: "Descrição", larga: true, ordenar: "descricao" },
      { key: "tipo", label: "Tipo", ordenar: "tipo" }, { key: "situacao", label: "Situação", ordenar: "ativo" },
      { key: "uso", label: "Em uso", ordenar: (dir) => ({ usuarios: { _count: dir } }) },
    ],
    filtros: [{ param: "tipo", campo: "tipo", rotulo: "Tipo", opcoes: Object.entries(TIPOS_PERFIL_LABEL).map(([valor, rotulo]) => ({ valor, rotulo })) }],
    ...schemas({
      nome: nome.max(80), descricao: textoOpcional(500),
      tipo: z.enum(["ADMINISTRADOR", "SUPERVISOR", "FINANCEIRO", "TECNICO", "AUXILIAR", "ADMINISTRATIVO", "CONTADOR", "PERSONALIZADO"]),
      cor,
      permissoes: z.record(z.string(), z.record(z.string(), z.boolean())),
      exigirDoisFatores: z.boolean(),
      // Vazio = sem limite. Duas casas, como a coluna
      limiteDesconto: limitePercentual,
    }, { descricao: null, tipo: "PERSONALIZADO", cor: corDado.roxo, permissoes: {}, exigirDoisFatores: false, limiteDesconto: null }),
  },
  "modelos-encargos": {
    clonavel: true, padraoContaAzul: true, entidade: "modelos-encargos", modelo: "modeloEncargos", singular: "modelo de encargos", plural: "modelos de encargos", massa: true,
    modulo: "financeiro",
    permissoes: { listar: SO_FOLHA, criar: SO_FOLHA, editar: SO_FOLHA, inativar: SO_FOLHA, reativar: SO_FOLHA },
    chave: "id", editorProprio: true,
    busca: ["nome"],
    incluir: { _count: { select: { colaboradores: true } } },
    ordem: [{ regime: "asc" }, { padrao: "desc" }, { nome: "asc" }],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true },
      { key: "regime", label: "Tipo de contrato", tipo: "select", opcoes: REGIMES.map((r) => ({ value: r, label: REGIME_LABEL[r] })) },
      { key: "padrao", label: "Padrão do tipo" },
    ],
    colunas: [{ key: "nome", label: "Modelo", ordenar: "nome" }, { key: "regime", label: "Tipo de contrato", ordenar: "regime" }, { key: "total", label: "Encargos" }, { key: "uso", label: "Em uso", ordenar: (dir) => ({ colaboradores: { _count: dir } }) }],
    ...schemas({
      nome: nome.max(80), regime: z.enum(REGIMES), padrao: z.boolean(), itens: itensEncargoSchema,
    }, { padrao: false, itens: [] }),
  },
  usuarios: {
    entidade: "usuarios", modelo: "usuario", singular: "usuário", plural: "usuários",
    modulo: "configuracoes",
    // Dados de contato e de acesso: só quem gerencia as Configurações (igual à tela antiga)
    permissoes: { listar: SO_GESTOR, criar: SO_GESTOR, editar: SO_GESTOR, inativar: SO_GESTOR, reativar: SO_GESTOR },
    chave: "id", editorProprio: true,
    busca: ["nome", "email"], detalheSugestao: "email",
    // Nunca saem em resposta nenhuma: o hash da senha, o segredo e os códigos de recuperação da verificação em duas
    // etapas (cifrado e em hash, mas são da pessoa), o passo usado e as marcas de sessão (aparelho ativo, "Sair")
    ocultos: ["senha", "totpSegredo", "totpUltimoPasso", "totpRecuperacao", "sessaoAtiva", "sessoesEncerradas"],
    incluir: { perfilAcesso: { select: { id: true, nome: true, cor: true, ativo: true, tipo: true } } },
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, caixa: "nome" },
      { key: "email", label: "E-mail", tipo: "email", obrigatorio: true },
    ],
    // Por perfil: os administradores primeiro (o papel) e cada perfil junto, na ordem dos cartões da tela
    colunas: [{ key: "nome", label: "Usuário", ordenar: "nome" }, { key: "perfil", label: "Perfil de acesso", largura: 250, ordenar: (dir) => [{ role: dir }, { perfilAcesso: { nome: dir } }, { nome: "asc" }] }, { key: "ultimoAcesso", label: "Último acesso", ordenar: (dir) => ({ ultimoAcesso: { sort: dir, nulls: "last" } }) }],
    ...schemas({
      nome: z.string().trim().min(2, "Informe o nome (mín. 2 letras).").max(120).transform(padronizarNome),
      email: z.string().trim().toLowerCase().email("E-mail inválido: confira o endereço.").max(160),
      perfilAcessoId: z.preprocess((v) => (vazio(v) ? null : v), z.string().max(40).nullable()),
    }, { perfilAcessoId: null }, { soCriar: ["email"] }),
  },
  "tipos-equipamento": {
    entidade: "tipos-equipamento", modelo: "tipoEquipamentoCustom", massa: true, singular: "tipo de equipamento", plural: "tipos de equipamento",
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", editorProprio: true,
    busca: ["nome", "descricao"],
    incluir: { _count: { select: { equipamentos: true, formTypeMappings: true, checklistItens: { where: { ativo: true } } } } },
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Split, Chiller, VRF" },
      { key: "descricao", label: "Observações", tipo: "textarea" },
    ],
    colunas: [{ key: "nome", label: "Tipo", ordenar: "nome" }, { key: "descricao", label: "Observações", ordenar: "descricao" }, { key: "uso", label: "Em uso", ordenar: (dir) => ({ equipamentos: { _count: dir } }) }],
    // chaveEnum (âncora dos tipos padrão) nunca entra pelo corpo
    // icone: um do conjunto (lib/equipamento/icones.ts) ou vazio (= automático pelo tipo base)
    ...schemas({ nome: nome.max(120), descricao: textoOpcional(1000), icone: iconeTipo }, { descricao: null, icone: null }),
  },
  "tabelas-preco": {
    entidade: "tabelas-preco", modelo: "tabelaPreco", massa: true, singular: "tabela de preços", plural: "tabelas de preços", feminino: true, perguntarAoFechar: true, padraoContaAzul: true, clonavel: true, rota: "/estoque/tabelas-preco",
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", editorProprio: true,
    busca: ["nome", "descricao"],
    incluir: { _count: { select: { itens: true, clientes: true, contratos: true } } },
    // Os itens só no registro único (o editor busca ao abrir): a lista e os seletores ficam leves
    incluirItem: {
      itens: { include: { servico: { select: { id: true, nome: true, valorPadrao: true, ativo: true } }, produto: { select: { id: true, nome: true, valorPadrao: true, ativo: true } } } },
    },
    // Decisão D4 (05/12): o "Tipo" (Padrão, Contrato, Personalizada) não tinha efeito em regra nenhuma e saiu da tela
    // (campo, coluna e ordem da lista). A coluna fica no banco com o que já está gravado.
    ordem: [{ nome: "asc" }],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true },
      { key: "descricao", label: "Descrição", tipo: "textarea" },
    ],
    // Frente F (item 1, referência de mercado): término, método de ajuste e situação em colunas próprias
    colunas: [
      { key: "nome", label: "Tabela", ordenar: "nome" }, { key: "vigenciaFim", label: "Término", ordenar: "vigenciaFim", largura: 96 },
      { key: "regraPercentual", label: "Método de ajuste de preços", ordenar: "regraPercentual", largura: 232 }, { key: "situacaoTabela", label: "Situação", largura: 96 },
      { key: "itens", label: "Itens", ordenar: (dir) => ({ itens: { _count: dir } }), largura: 84 }, { key: "uso", label: "Clientes", ordenar: (dir) => ({ clientes: { _count: dir } }) },
    ],
    faixas: [
      { id: "todas", rotulo: "Todas", ativo: "todos" },
      { id: "ativas", rotulo: "Ativas", ativo: "sim", where: () => whereSituacaoTabela("vigentes") },
      { id: "agendadas", rotulo: "Agendadas", ativo: "sim", where: () => whereSituacaoTabela("agendadas") },
      { id: "rascunhos", rotulo: "Rascunhos", ativo: "sim", where: () => whereSituacaoTabela("rascunhos") },
      { id: "vencidas", rotulo: "Vencidas", ativo: "sim", where: () => whereSituacaoTabela("vencidas") },
      { id: "inativas", rotulo: "Inativas", ativo: "nao" },
    ],
    filtros: [{ param: "tipo", campo: "tipo", rotulo: "Tipo", opcoes: OPCOES_TIPO_TABELA, where: whereTipoTabela }],
    ...schemas({
      nome: z.string().trim().min(2, "Informe o nome da tabela.").max(120), descricao: textoOpcional(1000),
      // D4: não exigido; a tabela nova grava o padrão da coluna (Personalizada) e a edição sem ele não mexe no gravado
      tipo: z.enum(["PADRAO", "CONTRATO", "PERSONALIZADA"]), precosBloqueados: z.boolean(),
      itens: z.array(itemTabelaSchema).max(2000),
      // Os itens como o editor os abriu: quem salva por último não volta o preço que outra pessoa mudou (lib/precos/juntar-itens)
      itensAntes: z.array(itemTabelaSchema).max(2000).optional(),
      // Frente F (item 1): regra automática (% sobre o catálogo, −100 a 1000), vigência e rascunho (lib/precos/tabela-vigente)
      regraPercentual: percentualRegra, regraValor: valorRegra, regraAplicaEm: opcaoDe(["TODOS", "SERVICOS", "PRODUTOS"], "Escolha onde a regra vale."),
      regraArredondamento: opcaoDe(["INTEIRO", "NOVENTA", "NOVENTA_E_NOVE"], "Escolha o arredondamento."),
      vigenciaInicio: dataOpcional, vigenciaFim: dataOpcional, rascunho: booleano,
    }, { descricao: null, tipo: "PERSONALIZADA", precosBloqueados: false, itens: [], regraPercentual: null, regraValor: null, regraAplicaEm: null, regraArredondamento: null, vigenciaInicio: null, vigenciaFim: null, rascunho: false }),
  },
  "termos-referencia": {
    entidade: "termos-referencia", modelo: "termoReferenciaTemplate", massa: true, singular: "termo de referência", plural: "termos de referência",
    modulo: "configuracoes",
    // Ler: quem vê Configurações (a proposta recebe os termos já carregados pela página)
    permissoes: { ...PERMISSOES_CONFIG, listar: [["configuracoes", "visualizar"]] },
    chave: "id", editorProprio: true,
    busca: ["nome", "descricao"],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true },
      { key: "descricao", label: "Descrição" },
      { key: "conteudo", label: "Conteúdo", tipo: "textarea" },
    ],
    colunas: [{ key: "nome", label: "Termo", ordenar: "nome" }, { key: "descricao", label: "Descrição", ordenar: "descricao" }],
    ...schemas({
      nome: nome.max(160), descricao: textoOpcional(500),
      conteudo: z.preprocess((v) => (v == null ? "" : v), z.string().max(100_000)),
    }, { descricao: null, conteudo: "" }),
  },
  "modelos-prazo": {
    // "Etapas com prazo" na interface (eram "modelos de prazo / SLA"): fluxos de etapas com responsável e horas
    clonavel: true, entidade: "modelos-prazo", modelo: "prazoTemplate", massa: true, singular: "modelo de etapas", plural: "modelos de etapas",
    // Ler: qualquer usuário logado (a OS escolhe o modelo); gravar: Configurações › gerenciar
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", editorProprio: true,
    busca: ["nome", "descricao"],
    incluir: { etapas: { orderBy: { ordem: "asc" } }, _count: { select: { osPrazos: true } } },
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true },
      { key: "descricao", label: "Descrição", tipo: "textarea" },
      { key: "cor", label: "Cor", tipo: "cor" },
    ],
    colunas: [{ key: "nome", label: "Modelo", formato: "cor-nome", ordenar: "nome" }, { key: "etapas", label: "Etapas", ordenar: (dir) => ({ etapas: { _count: dir } }) }, { key: "uso", label: "Usado em", ordenar: (dir) => ({ osPrazos: { _count: dir } }) }],
    ...schemas({
      nome: z.string().trim().min(2, "Informe o nome do modelo.").max(120), descricao: textoOpcional(1000), cor,
      etapas: z.array(etapaPrazoSchema).min(1, "Adicione ao menos uma etapa.").max(50),
    }, { descricao: null, cor: corDado.azul }),
  },
  fornecedores: {
    entidade: "fornecedores", modelo: "fornecedor", massa: true, singular: "fornecedor", plural: "fornecedores",
    visualizarAoAbrir: true,
    // Ver: quem usa o financeiro (a conta a pagar escolhe o fornecedor) ou Compras / quem edita o pedido de
    // compra na OS/orçamento (o PC vai ao fornecedor); gravar: quem lança contas a pagar ou gerencia as configurações
    modulo: "financeiro",
    permissoes: {
      listar: [["financeiro", "visualizar"], ["configuracoes", "visualizar"], ["compras", "visualizar"], ["ordens", "editar"], ["orcamentos", "editar"]],
      criar: [["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]],
      editar: [["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]],
      inativar: [["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]],
      reativar: [["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]],
    },
    chave: "id", rota: "/financeiro/fornecedores",
    busca: ["nome", "documento", "email", "telefone"], buscaDocumento: ["documento"], detalheSugestao: "documento",
    // Frente F, item 5: o cliente do mesmo cadastro (perfil Fornecedor do cadastro único)
    incluir: { _count: { select: { contasPagar: true } }, cliente: { select: { id: true, nome: true, nomeFantasia: true } } },
    campos: [
      { key: "nome", label: "Nome / razão social", obrigatorio: true, placeholder: "Ex: Frigelar Distribuidora", caixa: "nome" },
      // VF-14: o valor gravado aparece com a máscara no formulário, como na lista
      { key: "documento", label: "CNPJ / CPF", placeholder: "00.000.000/0000-00", formatar: formatarDocumento },
      { key: "telefone", label: "Telefone", placeholder: "(00) 00000-0000", formatar: telefoneParaMostrar },
      { key: "email", label: "E-mail", tipo: "email", placeholder: "contato@fornecedor.com.br" },
      { key: "observacoes", label: "Observações", tipo: "textarea" },
    ],
    colunas: [{ key: "nome", label: "Nome", ordenar: "nome" }, { key: "documento", label: "CPF/CNPJ", ordenar: "documento" }, { key: "contato", label: "Contato" }, { key: "uso", label: "Contas a pagar", ordenar: (dir) => ({ contasPagar: { _count: dir } }) }],
    ...schemas({
      nome: nome.transform(padronizarNome), documento: documentoSchema, telefone: textoOpcional(30), email: emailOpcional, observacoes: textoOpcional(2000),
    }, { documento: null, telefone: null, email: null, observacoes: null }),
  },
  "centros-custo": {
    entidade: "centros-custo", modelo: "centroCusto", massa: true, singular: "centro de custo", plural: "centros de custo",
    // Igual às categorias financeiras (a outra classificação da despesa): qualquer usuário logado lê
    // (seletor da conta a pagar e da nota de compra); gravar: Configurações › gerenciar
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/financeiro/centros-custo",
    busca: ["codigo", "nome"], detalheSugestao: "codigo", criarOutro: true, porCodigo: true,
    campos: [
      { key: "codigo", label: "Código", placeholder: "Opcional", grupo: "Informações gerais" },
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Obra Shopping Norte, Frota, Administrativo", grupo: "Informações gerais" },
    ],
    // Código, Nome e Situação, como no Conta Azul; "Usado em" é do Frivo (receitas, despesas e contratos)
    colunas: [
      { key: "codigo", label: "Código", formato: "codigo", ordenar: (dir) => ({ codigo: { sort: dir, nulls: "last" } }), largura: 120 },
      { key: "nome", label: "Nome", ordenar: "nome" }, { key: "situacao", label: "Situação", ordenar: "ativo", largura: 110 },
      { key: "uso", label: "Usado em", largura: 260 },
    ],
    // Excluir, como no CA: só o centro que nada usa, pelo menu Ações da tela (excluirSemUso)
    // Nome único na empresa (sem diferença de maiúsculas): regra em especificos.ts
    ...schemas({ codigo: textoOpcional(20), nome: nome.max(120) }, { codigo: null }),
  },
  "categorias-produto": {
    entidade: "categorias-produto", modelo: "categoriaProduto", massa: true, singular: "categoria de produto", plural: "categorias de produto", feminino: true,
    // Como as categorias financeiras: qualquer usuário logado lê (seletor do produto); gravar: Configurações › gerenciar
    modulo: "configuracoes", permissoes: PERMISSOES_PRODUTOS, chave: "id", rota: "/configuracoes/categorias-produto", padraoContaAzul: true,
    busca: ["nome"],
    incluir: { _count: { select: { produtos: true } } },
    // Decisão D3 (05/12): a categoria só AGRUPA. A cobrança é o Uso do produto; o "comportamento de faturamento" saiu da
    // tela (campo e coluna). A coluna fica no banco, com o que já está gravado; categoria nova grava o padrão dela.
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Peças de reposição, Materiais de instalação/consumo" },
    ],
    colunas: [
      { key: "nome", label: "Categoria", ordenar: "nome" },
      { key: "uso", label: "Produtos", ordenar: (dir) => ({ produtos: { _count: dir } }) },
    ],
    // Nome único na empresa (sem diferença de maiúsculas): regra em especificos.ts; as duas do Zé vêm pré-cadastradas (seed por empresa).
    // `comportamento`: opcional e sem efeito na cobrança (D3); quem ainda manda um valor válido não é recusado
    ...schemas({ nome: nome.max(120), comportamento: z.enum(COMPORTAMENTOS, { errorMap: () => ({ message: "Escolha o comportamento: venda à parte ou incluso no serviço." }) }).optional() }),
  },
  "unidades-medida": {
    entidade: "unidades-medida", modelo: "unidadeMedida", massa: true, singular: "unidade de medida", plural: "unidades de medida", feminino: true,
    // Qualquer usuário logado lê (o campo Unidade do produto); gravar: Configurações › gerenciar
    modulo: "configuracoes", permissoes: PERMISSOES_PRODUTOS, chave: "id", rota: "/estoque/unidades", padraoContaAzul: true,
    busca: ["nome", "sigla"],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex.: Caixa" },
      { key: "sigla", label: "Sigla", obrigatorio: true, placeholder: "Ex.: cx", ajuda: "Até 6 letras ou números. Sai no produto, na lista e na nota fiscal." },
    ],
    colunas: [
      { key: "nome", label: "Nome", ordenar: "nome" },
      { key: "sigla", label: "Sigla", ordenar: "sigla" },
    ],
    // Sigla em uso não muda (o produto grava a sigla) e não se repete: regras em especificos.ts
    ...schemas({
      nome: nome.max(60),
      sigla: z.string({ required_error: "Informe a sigla." }).trim().min(1, "Informe a sigla.").max(6, "Sigla com até 6 caracteres.").regex(/^[\p{L}\p{N}²³]+$/u, "Use só letras e números na sigla.")
        .transform((v) => v.replace(/²/g, "2").replace(/³/g, "3")),
    }),
  },
  "locais-estoque": {
    entidade: "locais-estoque", modelo: "localEstoque", massa: true, singular: "local de estoque", plural: "locais de estoque",
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/estoque/locais", padraoContaAzul: true, situacaoSempre: true,
    busca: ["nome", "descricao"], ordem: [{ padrao: "desc" }, { nome: "asc" }],
    campos: [
      { key: "nome", label: "Nome do local", obrigatorio: true, placeholder: "Ex.: Depósito 2" },
      { key: "descricao", label: "Descrição", tipo: "textarea" },
      { key: "padrao", label: "Local padrão", tipo: "booleano", ajuda: "A movimentação nova já vem com ele. A compra entra e a venda e a OS saem dele." },
    ],
    colunas: [
      { key: "nome", label: "Nome do local", ordenar: "nome" },
      { key: "descricao", label: "Descrição", larga: true },
      { key: "padrao", label: "Padrão", rotulos: { true: "Sim", false: "Não" }, largura: 96 },
    ],
    // Nome único, um padrão só, e o principal, o padrão e o local com saldo não se inativam: regras em especificos.ts
    ...schemas({ nome: nome.max(60), descricao: textoOpcional(), padrao: booleano }, { descricao: null, padrao: false }),
  },
  marcas: {
    entidade: "marcas", modelo: "marca", massa: true, singular: "marca", plural: "marcas", feminino: true,
    modulo: "configuracoes", permissoes: PERMISSOES_PRODUTOS, chave: "id", rota: "/estoque/marcas", padraoContaAzul: true,
    busca: ["nome"],
    incluir: { _count: { select: { produtos: true } } },
    campos: [{ key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex.: nome do fabricante" }],
    colunas: [
      { key: "nome", label: "Marca", ordenar: "nome" },
      { key: "uso", label: "Produtos", ordenar: (dir) => ({ produtos: { _count: dir } }) },
    ],
    ...schemas({ nome: nome.max(120) }),
  },
  "kits-material": {
    clonavel: true, entidade: "kits-material", modelo: "kitMaterial", massa: true, singular: "kit de produtos", plural: "kits de produtos",
    // Como os outros cadastros do catálogo: qualquer usuário logado lê (seletor do serviço); gravar: Configurações › gerenciar
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/kits-material", editorProprio: true,
    busca: ["nome", "descricao"],
    soComCusto: ["custoReferencia"],
    // Os itens vêm na lista (poucos por kit): a seção do serviço mostra o kit "aberto" e a lista soma o custo de referência
    incluir: { _count: { select: { servicoMateriais: true } }, itens: ITENS_DO_KIT },
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Kit instalação split 12k" },
      { key: "descricao", label: "Descrição", tipo: "textarea" },
    ],
    colunas: [
      { key: "nome", label: "Kit", ordenar: "nome" }, { key: "itens", label: "Itens", ordenar: (dir) => ({ itens: { _count: dir } }) },
      { key: "custo", label: "Custo ref." }, { key: "uso", label: "Serviços", ordenar: (dir) => ({ servicoMateriais: { _count: dir } }) },
    ],
    // Nome único na empresa (sem diferença de maiúsculas) e itens da empresa: regras em especificos.ts
    // Parte 3: comprimento padrão (m) e valor do metro adicional (R$), opcionais; regra em lib/orcamentos/metros-linha
    ...schemas({ nome: nome.max(120), descricao: textoOpcional(1000), comprimentoPadrao: numero(), valorMetroAdicional: numero({ max: MAX_DECIMAL_12 }), itens: itensKitSchema }, { descricao: null, comprimentoPadrao: null, valorMetroAdicional: null, itens: [] }),
  },
  "contas-bancarias": {
    // FIN-39b: "Nova conta bancária", abas "Ativas/Inativas"
    // Contas financeiras (docs/fluxo-extrato, Parte 6): o nome do Conta Azul; a entidade segue "contas-bancarias"
    entidade: "contas-bancarias", modelo: "contaBancaria", singular: "conta financeira", plural: "contas financeiras", feminino: true,
    // Ler: quem usa o financeiro (a conta a receber escolhe onde o dinheiro entra); gravar: quem lança o
    // fluxo de caixa ou gerencia as configurações (igual ao fornecedor)
    modulo: "financeiro",
    permissoes: {
      listar: [["financeiro", "visualizar"], ["configuracoes", "visualizar"]],
      criar: [["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]],
      editar: [["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]],
      inativar: [["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]],
      reativar: [["financeiro", "fluxoCaixa"], ["configuracoes", "gerenciar"]],
    },
    // Telas de banco (Edione, #606): gaveta própria (banco da lista, saldo inicial, conta padrão, emite boleto) e
    // saldo / situação do boleto calculados no servidor (especificos.ts › enriquecer)
    chave: "id", rota: "/financeiro/contas-financeiras", editorProprio: true,
    busca: ["nome", "banco", "codigoBanco", "agencia", "conta"], detalheSugestao: "banco",
    incluir: { _count: { select: { contasReceber: true, recebimentos: true } } },
    // A padrão primeiro, depois pelo nome
    ordem: [{ padrao: "desc" }, { nome: "asc" }],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Inter PJ, Itaú movimento" },
      { key: "codigoBanco", label: "Banco", tipo: "select", opcoes: BANCOS.map((b) => ({ value: b.codigo, label: rotuloBanco(b) })) },
      { key: "agencia", label: "Agência", placeholder: "0001" },
      { key: "conta", label: "Conta com dígito", placeholder: "12345-6" },
      { key: "saldoInicial", label: "Saldo inicial", tipo: "moeda" },
      { key: "saldoInicialEm", label: "Saldo inicial em" },
      { key: "padrao", label: "Conta padrão", tipo: "booleano" },
    ],
    colunas: [
      { key: "nome", label: "Conta", ordenar: "nome" }, { key: "banco", label: "Banco", ordenar: "codigoBanco" },
      { key: "agconta", label: "Agência / conta" }, { key: "boleto", label: "Boleto", larga: true }, { key: "saldo", label: "Saldo", formato: "moeda" },
    ],
    // Nome único na empresa (sem diferença de maiúsculas), uma padrão por empresa e o nome do banco pelo código: em
    // especificos.ts. "banco" (texto livre) segue aceito para quem grava pela API; com o código, vira o nome da lista.
    ...schemas({
      nome: nome.max(120), banco: textoOpcional(120), codigoBanco: codigoBanco, agencia: textoOpcional(20), conta: textoOpcional(30),
      saldoInicial: valorComSinal, saldoInicialEm: dataOpcional, padrao: booleano,
      // O cadastro em passos (lib/financeiro/contas-financeiras.ts): tipo, modalidade e os campos do cartão. Os campos
      // obrigatórios de cada tipo são conferidos em especificos.ts, com as mensagens da tela
      tipo: opcaoDe(TIPOS_CONTA, "Escolha o tipo de conta."), modalidade: opcaoDe(MODALIDADES, "Escolha a modalidade da conta."),
      cartaoFinal: z.preprocess((v) => (vazio(v) ? null : typeof v === "string" ? v.trim() : v), z.string().regex(/^\d{4}$/, "Informe os 4 últimos números do cartão.").nullable()),
      cartaoBandeira: opcaoDe(BANDEIRAS, "Escolha a bandeira do cartão."), contaPagamentoId: textoOpcional(40),
      diaFechamento: diaDoMes("Informe o dia do fechamento (1 a 31)."), diaVencimento: diaDoMes("Informe o dia do vencimento (1 a 31)."),
    }, {
      banco: null, codigoBanco: null, agencia: null, conta: null, saldoInicial: null, saldoInicialEm: null, padrao: false,
      tipo: null, modalidade: null, cartaoFinal: null, cartaoBandeira: null, contaPagamentoId: null, diaFechamento: null, diaVencimento: null,
    }),
  },
  "tipos-os": {
    clonavel: true, entidade: "tipos-os", modelo: "tipoOs", massa: true, singular: "tipo de OS", plural: "tipos de OS",
    // Catálogo lido nas telas de OS, orçamento, contrato e cliente: qualquer usuário logado lê; gravar: Configurações › gerenciar
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/tipos-os",
    busca: ["nome", "descricao"],
    // Os formulários ativos vão junto (as telas de OS leem daqui); a contagem alimenta a coluna "Em uso"
    // e os obrigatórios para concluir, por tipo de equipamento (a Nova OS avisa antes de salvar)
    incluir: {
      formularios: { where: { ativo: true }, select: { id: true, nome: true } }, _count: { select: { atividades: true } },
      formTypeMappings: { where: { obrigatorioConcluir: true, formularioTemplate: { ativo: true } }, select: { tipoEquipamentoId: true, formularioTemplate: { select: { nome: true } } } },
    },
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Manutenção Preventiva" },
      { key: "descricao", label: "Descrição", tipo: "textarea", placeholder: "O que este tipo de serviço cobre" },
      { key: "cor", label: "Cor", tipo: "cor", ajuda: "Identifica o tipo na agenda e nas listas de OS." },
      {
        key: "exigeEquipamento", label: "Exige equipamento para concluir", tipo: "booleano",
        ajuda: "Sim: a OS só é concluída com ao menos um equipamento atendido e o checklist completo (manutenção, instalação). Não: serviço sem equipamento, como visita técnica, vistoria e orçamento.",
      },
      {
        key: "prazoExecucaoDias", label: "Prazo padrão (dias)", tipo: "inteiro", placeholder: "Sem prazo padrão",
        ajuda: "Quantos dias, a partir do dia agendado, a OS deste tipo tem para ser concluída. Preenche o “Prazo para concluir” ao criar a OS; cada OS pode ser ajustada à mão. 0 = no próprio dia agendado. Vazio = sem prazo padrão.",
      },
      {
        // R5: a OS concluída com este tipo vira "Orçamento a fazer" para quem faz orçamento (lib/orcamentos/pendencia)
        key: "pedirOrcamento", label: "Ao concluir, pedir orçamento", tipo: "booleano",
        ajuda: "Sim: concluir a OS avisa quem faz orçamento, no sino, nas Pendências e por e-mail. Não: conclui sem aviso, e o técnico ainda pode marcar “Precisa de orçamento” no app.",
      },
      {
        // Equipe da preventiva do contrato (30/12). Vazio = ligado nos tipos usados em cronograma, desligado nos outros
        key: "usarEquipeContrato", label: "Usar a equipe do contrato", tipo: "select",
        opcoes: [{ value: "", label: "Padrão" }, { value: "true", label: "Usar" }, { value: "false", label: "Não usar" }],
        ajuda: "Usar: a OS com contrato já vem com a Equipe da preventiva dele e o veículo dela, e pode ser trocada. Não usar: a equipe fica livre (corretiva). Padrão: usa nos tipos que estão em cronograma de PMOC.",
      },
      // Leva de campo 05/12 (T2, item 13): o que o app do técnico mostra neste tipo (lib/os/perfil-tipo-os.ts). O grupo
      // tem seção própria (components/cadastros/telas/tipos-os.tsx): no tipo novo, sugere pelo nome
      {
        key: "etapasEquipamento", label: "Abas do equipamento no app", tipo: "select", grupo: GRUPO_APP_TIPO_OS,
        opcoes: ETAPAS_TIPO_OS.map((v) => ({ value: v, label: ROTULO_ETAPAS[v] })),
        ajuda: "Antes e depois automático (padrão): uma câmera por equipamento; as primeiras fotos são de antes e, depois de “Iniciar limpeza”, de depois; o técnico corrige arrastando entre os grupos. Em abas: o técnico escolhe a aba Antes ou Depois. Fotos e Checklist: vistoria, sem antes e depois.",
      },
      {
        key: "abaMateriais", label: "Aba Materiais no app", tipo: "booleano", grupo: GRUPO_APP_TIPO_OS,
        ajuda: "Não: a OS deste tipo não mostra a aba Materiais no app do colaborador (ex.: vistoria).",
      },
      {
        key: "checklistGeral", label: "Usar o checklist geral", tipo: "booleano", grupo: GRUPO_APP_TIPO_OS,
        ajuda: "Sim: sem um modelo de checklist próprio para este tipo, vale o checklist geral do tipo de equipamento. Não: sem modelo próprio, o equipamento abre sem checklist.",
      },
      {
        // Fotos mínimas por equipamento (lib/tecnico/fotos-minimas): 0 desliga o lado; vazio = o padrão (1)
        key: "fotosAntesMinimo", label: "Fotos de antes por equipamento (mínimo)", tipo: "inteiro", grupo: GRUPO_APP_TIPO_OS, placeholder: String(FOTOS_MINIMAS_PADRAO.antes),
        ajuda: "De 0 a 10. Abaixo do mínimo, o equipamento não conta como concluído e o app avisa ao concluir. 0 = não exige. Vazio = 1. Só vale nos tipos com antes e depois.",
      },
      {
        key: "fotosDepoisMinimo", label: "Fotos de depois por equipamento (mínimo)", tipo: "inteiro", grupo: GRUPO_APP_TIPO_OS, placeholder: String(FOTOS_MINIMAS_PADRAO.depois),
        ajuda: "De 0 a 10. Abaixo do mínimo, o equipamento não conta como concluído e o app avisa ao concluir. 0 = não exige. Vazio = 1. Só vale nos tipos com antes e depois.",
      },
      {
        // A17: o passo "Materiais" do Concluir no app (lib/tecnico/materiais-concluir). Vazio = o padrão pela aba Materiais
        // (com a aba, Obrigatório; sem ela, Não usa), gravado ao salvar (lib/cadastros/especificos › tiposOs)
        key: "materiaisAoConcluir", label: "Materiais ao concluir", tipo: "select", grupo: GRUPO_APP_TIPO_OS,
        opcoes: [{ value: "", label: "Padrão pela aba Materiais" }, ...MODOS_MATERIAIS.map((v) => ({ value: v, label: ROTULO_MODO_MATERIAIS[v] }))],
        ajuda: "Obrigatório: para concluir no app, o técnico confirma o material usado (a lista vem pronta com o previsto) ou toca em Não usei material. Opcional: o passo aparece e só trava quando há material previsto. Não usa: o passo não aparece. Padrão: Obrigatório com a aba Materiais, Não usa sem ela.",
      },
      {
        // Item 4 (2ª rodada do app): "Acompanhado por" no Concluir (lib/tecnico/acompanhante)
        key: "acompanhanteAoConcluir", label: "Acompanhado por, ao concluir", tipo: "select", grupo: GRUPO_APP_TIPO_OS,
        opcoes: MODOS_ACOMPANHANTE.map((v) => ({ value: v, label: ROTULO_MODO_ACOMPANHANTE[v] })),
        ajuda: "Sugerido: no Concluir do app, o campo já vem com quem acompanhou a última visita no local (sem ela, o contato do cliente) e o técnico confirma com um toque ou troca. Em branco: o campo vem vazio. Não usa: o campo não aparece no app. O nome confirmado sai no relatório e já preenche a assinatura do cliente.",
      },
      {
        // Item 4: "Precisa de orçamento" já marcado pela situação dos equipamentos (lib/tecnico/orcamento-situacao)
        key: "orcamentoPelaSituacao", label: "Orçamento pela situação do equipamento", tipo: "booleano", grupo: GRUPO_APP_TIPO_OS,
        ajuda: "Sim: no Concluir do app, “Precisa de orçamento” já vem marcado quando algum equipamento ficou em Atenção ou Parado; o técnico pode desmarcar. Não: vem desmarcado.",
      },
      {
        // Menos toques (decisão do Edione, 22/12): a pergunta "Concluir com menos equipamentos?" (lib/tecnico/conferir-conclusao)
        key: "avisarNaoAtendidos", label: "Avisar equipamentos não atendidos", tipo: "select", grupo: GRUPO_APP_TIPO_OS,
        opcoes: [{ value: "", label: "Padrão" }, { value: "true", label: "Avisar" }, { value: "false", label: "Não avisar" }],
        ajuda: "Avisar: no Concluir do app, pergunta “Concluir com menos equipamentos?” quando há equipamento do local sem registro ou menos que o previsto (preventiva, PMOC, higienização). Não avisar: conclui direto (conserto). Padrão: avisa quando o tipo exige equipamento e usa o checklist geral. Equipamento da OS ainda a fazer avisa sempre.",
      },
    ],
    colunas: [
      { key: "nome", label: "Tipo", formato: "cor-nome", ordenar: "nome" }, { key: "descricao", label: "Descrição", ordenar: "descricao", larga: true },
      { key: "exigeEquipamento", label: "Equipamento", ordenar: "exigeEquipamento" },
      { key: "pedirOrcamento", label: "Pede orçamento" },
      { key: "prazoExecucaoDias", label: "Prazo padrão", ordenar: "prazoExecucaoDias" },
      { key: "uso", label: "Em uso", ordenar: (dir) => ({ atividades: { _count: dir } }) },
    ],
    ...schemas({
      nome: nome.max(120), descricao: textoOpcional(1000), cor, exigeEquipamento: booleanoPadraoVerdadeiro,
      // o formulário manda texto ("3"); a regra (inteiro de 0 a 365, vazio = sem padrão) é a do motor de prazos
      prazoExecucaoDias: z.preprocess((v) => (vazio(v) ? null : typeof v === "string" ? Number(v.trim()) : v), prazoDiasSchema),
      // R5: Sim/Não; vazio = Não (só "Sim" pede orçamento ao concluir)
      pedirOrcamento: booleano,
      etapasEquipamento: etapasTipoOsSchema, abaMateriais: booleanoPadraoVerdadeiro, checklistGeral: booleanoPadraoVerdadeiro,
      // A17: vazio = null (o padrão pela aba Materiais é gravado ao salvar, em especificos.ts)
      materiaisAoConcluir: z.preprocess((v) => (vazio(v) ? null : v), z.enum(MODOS_MATERIAIS, { errorMap: () => ({ message: "Materiais ao concluir: opção inválida. Escolha outra." }) }).nullable()),
      // Item 4 (2ª rodada do app): vazio = o padrão de fábrica (Sugerido; ligado)
      acompanhanteAoConcluir: z.preprocess((v) => (vazio(v) ? MODO_ACOMPANHANTE_PADRAO : v), z.enum(MODOS_ACOMPANHANTE, { errorMap: () => ({ message: "Acompanhado por, ao concluir: opção inválida." }) })),
      orcamentoPelaSituacao: booleanoPadraoVerdadeiro,
      // Menos toques (22/12): vazio = null (o padrão: exige equipamento e usa o checklist geral); "true"/"false" = a escolha da empresa
      avisarNaoAtendidos: z.preprocess((v) => (vazio(v) ? null : v === "true" ? true : v === "false" ? false : v), z.boolean({ invalid_type_error: "Avisar equipamentos não atendidos: opção inválida." }).nullable()),
      // Equipe da preventiva (30/12): vazio = null (o padrão, pelo uso em cronograma); "true"/"false" = a escolha da empresa
      usarEquipeContrato: z.preprocess((v) => (vazio(v) ? null : v === "true" ? true : v === "false" ? false : v), z.boolean({ invalid_type_error: "Usar a equipe do contrato: opção inválida." }).nullable()),
      // Item 16 (2ª rodada do app): fotos mínimas de antes e de depois por equipamento (0 a 10; vazio = o padrão de
      // fábrica, 1)
      fotosAntesMinimo: fotosMinimoSchema, fotosDepoisMinimo: fotosMinimoSchema,
    }, {
      descricao: null, cor: corDado.azulForte, exigeEquipamento: true, prazoExecucaoDias: null, pedirOrcamento: false, materiaisAoConcluir: null, avisarNaoAtendidos: null, usarEquipeContrato: null,
      fotosAntesMinimo: FOTOS_MINIMAS_PADRAO.antes, fotosDepoisMinimo: FOTOS_MINIMAS_PADRAO.depois,
    }),
  },
  /**
   * MODELOS DE DOCUMENTO: o texto da empresa que vira ficha de EPI, termo de responsabilidade,
   * advertência ou aditivo. Quem GERA precisa listar (escolher o modelo na ficha de alguém); só
   * quem tem "Documentos do colaborador › gerenciar" cria, edita e inativa.
   */
  "modelos-documento": {
    // `massa: false`: ação em massa exige a entidade registrada em lib/acoes-massa/acoes.ts, e
    // modelo de documento é um punhado por empresa — selecionar vários não resolve problema nenhum.
    clonavel: true, entidade: "modelos-documento", modelo: "documentoModelo", massa: false,
    singular: "modelo de documento", plural: "modelos de documento",
    modulo: "documentos",
    permissoes: {
      listar: [["documentos", "criar"], ["documentos", "gerenciar"]],
      criar: SO_MODELOS, editar: SO_MODELOS, inativar: SO_MODELOS, reativar: SO_MODELOS,
    },
    chave: "id", editorProprio: true, rota: "/configuracoes/modelos-documento",
    busca: ["nome", "texto"],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Ficha de entrega de EPI" },
      { key: "tipo", label: "Tipo", tipo: "select", opcoes: TIPOS.map((x) => ({ value: x.id, label: x.rotulo })), obrigatorio: true },
      { key: "texto", label: "Texto do documento", tipo: "textarea" },
      { key: "categoria", label: "Gaveta na ficha", tipo: "select", opcoes: CATEGORIAS.map((c) => ({ value: c.id, label: c.rotulo })) },
      { key: "temItens", label: "Tem lista de itens", tipo: "booleano" },
      { key: "validadeDias", label: "Validade (dias)", tipo: "inteiro" },
      { key: "exigeAssinatura", label: "Pede assinatura", tipo: "booleano" },
    ],
    colunas: [
      { key: "nome", label: "Modelo", ordenar: "nome" },
      // `larga`: os rótulos dos tipos são frases ("Advertência / suspensão"), e nos 140px fixos
      // das colunas comuns eles saíam cortados com a gaveta inteira vazia à direita
      { key: "tipo", label: "Tipo", ordenar: "tipo", larga: true },
    ],
    ...schemas({
      nome: nome.max(80),
      tipo: z.enum(TIPOS_DOCUMENTO),
      texto: z.preprocess((v) => (v == null ? "" : v), z.string().max(20_000)),
      categoria: textoOpcional(60),
      temItens: z.boolean(),
      validadeDias: z.preprocess((v) => (vazio(v) ? null : Number(v)), z.number().int().min(1).max(3650).nullable()),
      exigeAssinatura: z.boolean(),
    }, { categoria: null, temItens: false, validadeDias: null, exigeAssinatura: true }),
  },

  feriados: {
    entidade: "feriados", modelo: "feriado", singular: "feriado", plural: "feriados",
    // Ler: qualquer usuário logado; gravar: Configurações › gerenciar. Data repetida e feriado nacional: regras em especificos.ts
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/feriados",
    busca: ["nome"], ordem: [{ data: "asc" }, { nome: "asc" }],
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex.: Aniversário da cidade" },
      { key: "data", label: "Data", tipo: "data", obrigatorio: true },
      { key: "todoAno", label: "Repete todo ano", tipo: "booleano", ajuda: "Sem repetir, vale só nesta data, como o Carnaval." },
    ],
    colunas: [
      { key: "nome", label: "Nome", ordenar: "nome" },
      { key: "data", label: "Data", formato: "data", ordenar: "data", largura: 120 },
      { key: "todoAno", label: "Repete todo ano", rotulos: { true: "Sim", false: "Não" }, ordenar: "todoAno", largura: 150 },
    ],
    ...schemas({
      nome: nome.max(80),
      data: z.string({ required_error: "Informe a data." }).trim().min(1, "Informe a data.")
        .refine((v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), "Data inválida. Confira o dia, o mês e o ano.")
        .transform((v) => new Date(`${v}T00:00:00Z`)),
      todoAno: booleano,
    }, { todoAno: false }),
  },

  "motivos-pausa": {
    entidade: "motivos-pausa", modelo: "motivoPausa", massa: true, singular: "motivo de pausa", plural: "motivos de pausa",
    // O técnico escolhe ao pausar a atividade no app. Impedimento avisa o escritório e permite encerrar a visita como
    // "Não concluída"; intervalo (almoço) só para o relógio. Ler: qualquer usuário logado; gravar: Configurações › gerenciar
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/motivos-pausa",
    busca: ["nome"], ordem: [{ ordem: "asc" }, { nome: "asc" }],
    campos: [
      { key: "nome", label: "Motivo", obrigatorio: true, placeholder: "Ex: Falta de peça, Cliente ausente" },
      { key: "tipo", label: "Tipo", tipo: "select", obrigatorio: true, opcoes: [{ value: "IMPEDIMENTO", label: "Impedimento (avisa o escritório)" }, { value: "INTERVALO", label: "Intervalo (almoço, pausa)" }],
        ajuda: "Impedimento avisa o escritório e permite encerrar a visita sem concluir. Intervalo só para o relógio." },
      { key: "pedeTexto", label: "O técnico escreve o motivo", tipo: "booleano", ajuda: "Para o “Outro”: o técnico precisa escrever o que aconteceu." },
      { key: "ordem", label: "Ordem na lista", tipo: "inteiro", placeholder: "1" },
    ],
    colunas: [
      { key: "nome", label: "Motivo", ordenar: "nome" },
      { key: "tipo", label: "Tipo", rotulos: { IMPEDIMENTO: "Impedimento", INTERVALO: "Intervalo" } },
      { key: "ordem", label: "Ordem", ordenar: "ordem" },
    ],
    ...schemas({
      nome: nome.max(80),
      tipo: z.enum(["IMPEDIMENTO", "INTERVALO"]),
      pedeTexto: booleano,
      ordem: z.preprocess((v) => (vazio(v) ? 0 : Number(v)), z.number().int().min(0).max(999)),
    }, { pedeTexto: false, ordem: 0 }),
  },

  "tipos-problema": {
    entidade: "tipos-problema", modelo: "tipoProblema", singular: "tipo de problema", plural: "tipos de problema",
    // O que o cliente escolhe ao abrir um chamado pelo portal. Ler: qualquer usuário logado; gravar: Configurações › gerenciar
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/portal",
    busca: ["nome"], ordem: [{ ordem: "asc" }, { nome: "asc" }],
    // Portal rodada 2 (B): cada tipo pode sugerir a urgência (marcada no formulário do portal; o cliente troca) e o tipo
    // de OS (entra no aceite do chamado). A lista padrão de climatização nasce na 1ª leitura de quem não tem nenhum.
    incluir: { tipoOs: { select: { id: true, nome: true, cor: true } } },
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Não gela / gela pouco" },
      {
        key: "urgenciaSugerida", label: "Urgência sugerida", tipo: "select", opcoes: [{ value: "", label: "Sem sugestão" }, ...OPCOES_URGENCIA],
        ajuda: "Vem marcada no formulário do portal quando o cliente escolhe este tipo. O cliente pode trocar.",
      },
      {
        key: "tipoOsId", label: "Tipo de OS sugerido", tipo: "cadastro", cadastro: "tipos-os", relacao: "tipoOs",
        ajuda: "Entra no aceite do chamado (pode ser trocado na hora de agendar).",
      },
      { key: "ordem", label: "Ordem na lista", tipo: "inteiro", placeholder: "1" },
    ],
    colunas: [
      { key: "nome", label: "Tipo de problema", ordenar: "nome" },
      { key: "urgenciaSugerida", label: "Urgência", rotulos: ROTULO_URGENCIA },
      { key: "tipoOs", label: "Tipo de OS", ordenar: (dir) => ({ tipoOs: { nome: dir } }) },
      { key: "ordem", label: "Ordem", ordenar: "ordem" },
    ],
    ...schemas({
      nome: nome.max(100),
      urgenciaSugerida: z.preprocess((v) => (vazio(v) ? null : v), z.enum(["NORMAL", "URGENTE", "CRITICO"]).nullable()),
      tipoOsId: textoOpcional(40),
      ordem: z.preprocess((v) => (vazio(v) ? 0 : Number(v)), z.number().int().min(0).max(999)),
    }, { urgenciaSugerida: null, tipoOsId: null, ordem: 0 }),
  },

  "os-marcadores": {
    entidade: "os-marcadores", modelo: "osMarcador", massa: true, singular: "marcador", plural: "marcadores",
    // As etiquetas da OS (Dados da OS › Marcadores; o filtro "Marcador" da lista). Também nascem na própria OS
    // ("+ Adicionar"). Ler: qualquer usuário logado; gravar: Configurações › gerenciar. Sem uso, dá para excluir.
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/marcadores",
    busca: ["nome"], ordem: [{ nome: "asc" }], excluivel: true,
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Garantia, Cliente VIP" },
      { key: "cor", label: "Cor", tipo: "cor" },
    ],
    colunas: [{ key: "nome", label: "Marcador", formato: "cor-nome", ordenar: "nome" }],
    ...schemas({ nome: nome.max(40), cor }, { cor: corDado.azul }),
  },

  "classificacoes-atividade": {
    entidade: "classificacoes-atividade", modelo: "classificacaoAtividade", massa: true, singular: "classificação", plural: "classificações", feminino: true,
    // A classificação da atividade (Dados da atividade › Classificação). Também nasce na própria OS ("+ Nova
    // classificação"). Ler: qualquer usuário logado; gravar: Configurações › gerenciar. Sem uso, dá para excluir.
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/classificacoes",
    busca: ["nome"], ordem: [{ nome: "asc" }], excluivel: true,
    campos: [{ key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex: Preventiva mensal, Chamado do cliente" }],
    colunas: [{ key: "nome", label: "Classificação", ordenar: "nome" }],
    ...schemas({ nome: nome.max(60) }, {}),
  },

  // NF-e de produto (PR1): a natureza da nota, com o CFOP para dentro e para fora do estado. As padrão nascem na 1ª
  // leitura (lib/nfe/fiscal-produto-server › garantirNaturezas). Ler: qualquer usuário logado (a emissão escolhe);
  // gravar: Financeiro › Fiscal. Não se exclui: a nota emitida guarda a natureza.
  "naturezas-operacao": {
    entidade: "naturezas-operacao", modelo: "naturezaOperacao", singular: "natureza de operação", plural: "naturezas de operação", feminino: true,
    modulo: "financeiro", permissoes: PERMISSOES_FISCAL, chave: "id", rota: "/configuracoes/nfe-produto",
    busca: ["nome", "cfopDentroEstado", "cfopForaEstado"], ordem: [{ ordem: "asc" }, { nome: "asc" }], excluivel: true,
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex.: Venda a contribuinte" },
      { key: "tipo", label: "Tipo", tipo: "select", obrigatorio: true, opcoes: TIPOS_NATUREZA.map((t) => ({ value: t, label: ROTULO_TIPO_NATUREZA[t] })),
        ajuda: "Devolução não aparece na emissão. A nota de devolução sai em Notas fiscais, no menu da nota emitida." },
      { key: "destinatario", label: "Destinatário", tipo: "select", opcoes: [{ value: "", label: "Qualquer destinatário" }, ...DESTINATARIOS.map((d) => ({ value: d, label: ROTULO_DESTINATARIO[d] }))] },
      { key: "cfopDentroEstado", label: "CFOP dentro do estado", obrigatorio: true, placeholder: "Ex.: 5102" },
      { key: "cfopForaEstado", label: "CFOP para outro estado", obrigatorio: true, placeholder: "Ex.: 6102" },
      { key: "consumidorFinal", label: "Consumidor final", tipo: "booleano",
        rotulosBooleano: { sim: "Sim: a nota sai para consumidor final", nao: "Não: o cliente revende ou industrializa" } },
      { key: "informacoesComplementares", label: "Informações complementares", tipo: "textarea", placeholder: "Opcional",
        ajuda: "Texto que entra na nota sempre que esta natureza for usada." },
      { key: "ordem", label: "Ordem na lista", tipo: "inteiro", placeholder: "1" },
    ],
    colunas: [
      { key: "nome", label: "Natureza", ordenar: "nome" },
      { key: "tipo", label: "Tipo", rotulos: ROTULO_TIPO_NATUREZA, ordenar: "tipo" },
      { key: "cfopDentroEstado", label: "CFOP no estado", ordenar: "cfopDentroEstado" },
      { key: "cfopForaEstado", label: "CFOP fora", ordenar: "cfopForaEstado" },
    ],
    ...schemas({
      nome: nome.max(80),
      tipo: z.enum(TIPOS_NATUREZA, { errorMap: () => ({ message: "Tipo inválido: Venda, Remessa ou Devolução." }) }),
      destinatario: opcaoDe(DESTINATARIOS, "Destinatário inválido. Escolha outro."),
      cfopDentroEstado: cfopSaida, cfopForaEstado: cfopSaida,
      consumidorFinal: booleano, informacoesComplementares: textoOpcional(2000),
      ordem: z.preprocess((v) => (vazio(v) ? 0 : Number(v)), z.number().int().min(0).max(999)),
    }, { destinatario: null, consumidorFinal: false, informacoesComplementares: null, ordem: 0 }),
  },

  // NF-e de produto (PR1): a tributação de saída para um produto, um NCM (o começo dele) ou todos, numa natureza ou
  // em todas. Vale a de maior prioridade; no empate, a mais específica (lib/nfe/fiscal-produto › regraQueVale).
  // Sem histórico próprio (a nota guarda o que saiu): dá para excluir.
  "regras-fiscais": {
    clonavel: true, entidade: "regras-fiscais", modelo: "regraFiscalProduto", singular: "regra fiscal", plural: "regras fiscais", feminino: true,
    modulo: "financeiro", permissoes: PERMISSOES_FISCAL, chave: "id", rota: "/configuracoes/nfe-produto",
    busca: ["nome", "ncm", "cfop", "csosn"], ordem: [{ prioridade: "desc" }, { nome: "asc" }], excluivel: true,
    incluir: { natureza: { select: { id: true, nome: true, ativo: true } }, produto: { select: { id: true, nome: true, ativo: true, ncm: true } } },
    campos: [
      { key: "nome", label: "Nome", obrigatorio: true, placeholder: "Ex.: Ar-condicionado e peças" },
      { key: "naturezaId", label: "Natureza de operação", tipo: "cadastro", cadastro: "naturezas-operacao", relacao: "natureza", vazio: "Todas as naturezas" },
      { key: "produtoId", label: "Produto", tipo: "cadastro", cadastro: "produtos", relacao: "produto", vazio: "Qualquer produto",
        ajuda: "Escolha um produto ou um NCM. Sem os dois, a regra vale para todos." },
      { key: "ncm", label: "NCM (começo)", placeholder: "Ex.: 8415 ou 8415.10.11", formatar: formatarNcm,
        ajuda: "De 2 a 8 dígitos: 84 vale para o capítulo todo, 8415 para a posição." },
      { key: "prioridade", label: "Prioridade", tipo: "inteiro", placeholder: "0",
        ajuda: "Quando mais de uma regra serve, vale a de maior número. No empate, a mais específica." },
      { key: "csosn", label: "CSOSN (Simples Nacional)", tipo: "select", obrigatorio: true, opcoes: CSOSNS.map((c) => ({ value: c.codigo, label: `${c.codigo} – ${c.nome}` })) },
      { key: "aliquotaCreditoSn", label: "Alíquota do crédito de ICMS (%)", tipo: "numero", placeholder: "Ex.: 1,25",
        ajuda: "Só no CSOSN 101: a alíquota do Simples que o cliente pode aproveitar." },
      { key: "cfop", label: "CFOP", placeholder: "Em branco: o da natureza",
        ajuda: "Ex.: 5405. Com 5 ou 6 na frente, vira 5 no estado e 6 fora." },
      { key: "cstPis", label: "CST do PIS", tipo: "select", opcoes: CSTS_PIS_COFINS.map((c) => ({ value: c.codigo, label: `${c.codigo} – ${c.nome}` })) },
      { key: "cstCofins", label: "CST da COFINS", tipo: "select", opcoes: CSTS_PIS_COFINS.map((c) => ({ value: c.codigo, label: `${c.codigo} – ${c.nome}` })) },
      // Reforma tributária: o mesmo padrão do serviço da NFS-e (vazio = o padrão da empresa, em Dados fiscais)
      { key: "ibscbsClassTrib", label: "Classificação tributária do IBS/CBS", tipo: "select",
        opcoes: [{ value: "", label: "Padrão da empresa" }, ...CCLASSTRIB_NFSE.map((c) => ({ value: c.codigo, label: rotuloClassTrib(c.codigo) }))] },
      { key: "observacao", label: "Observação na nota", tipo: "textarea", placeholder: "Opcional",
        ajuda: "Texto que entra nas informações complementares quando esta regra vale." },
    ],
    colunas: [
      { key: "nome", label: "Regra", ordenar: "nome" },
      { key: "produto", label: "Vale para" },
      { key: "natureza", label: "Natureza" },
      { key: "csosn", label: "CSOSN", ordenar: "csosn" },
      // O CFOP fica no formulário e na visualização (a lista cabe na gaveta)
      { key: "prioridade", label: "Prioridade", ordenar: "prioridade" },
    ],
    ...schemas({
      nome: nome.max(80),
      naturezaId: textoOpcional(40), produtoId: textoOpcional(40),
      ncm: normalizado(normalizarNcmRegra),
      prioridade: z.preprocess((v) => (vazio(v) ? 0 : Number(v)), z.number({ invalid_type_error: "Prioridade: um número inteiro." }).int("Prioridade: um número inteiro.").min(-999).max(999)),
      csosn: z.preprocess((v) => (vazio(v) ? undefined : v), z.string().refine((c) => CODIGOS_CSOSN.includes(c), "CSOSN inválido. Escolha outro.")),
      aliquotaCreditoSn: aliquota("crédito de ICMS"),
      cfop: z.preprocess((v) => (vazio(v) ? null : String(v).replace(/\D/g, "")), z.string().refine(cfopSaidaValido, "CFOP de saída: 4 dígitos, começando por 5, 6 ou 7.").nullable()),
      cstPis: cstPisCofins("PIS"), cstCofins: cstPisCofins("COFINS"),
      ibscbsClassTrib: classTribIbsCbs, observacao: textoOpcional(2000),
    }, { naturezaId: null, produtoId: null, ncm: null, prioridade: 0, csosn: "102", aliquotaCreditoSn: null, cfop: null, cstPis: "49", cstCofins: "49", ibscbsClassTrib: null, observacao: null }),
  },

  // NF-e de produto (PR2): a série da NF-e e o próximo número dela. Só a homologação (teste) por enquanto: o
  // ambiente não é campo, o servidor grava HOMOLOGACAO (lib/cadastros/especificos › seriesNfe). Não se exclui: o
  // número já usado não pode voltar; a série que não serve mais fica inativa.
  "series-nfe": {
    entidade: "series-nfe", modelo: "nfeSerie", singular: "série", plural: "séries", feminino: true,
    modulo: "financeiro", permissoes: PERMISSOES_FISCAL, chave: "id", rota: "/configuracoes/nfe-produto",
    busca: ["nome"], buscaNumero: ["serie", "proximoNumero"], ordem: [{ padrao: "desc" }, { serie: "asc" }], excluivel: true,
    campos: [
      { key: "serie", label: "Série", tipo: "inteiro", obrigatorio: true, placeholder: "Ex.: 1",
        ajuda: "De 0 a 889. Use a mesma série que o contador indicar." },
      { key: "proximoNumero", label: "Próximo número", tipo: "inteiro", obrigatorio: true, placeholder: "1",
        ajuda: "O número que a próxima NF-e desta série vai receber." },
      { key: "padrao", label: "Série padrão", tipo: "booleano",
        rotulosBooleano: { sim: "Sim: a emissão usa esta série", nao: "Não" } },
    ],
    colunas: [
      { key: "nome", label: "Série", ordenar: "serie" },
      { key: "proximoNumero", label: "Próximo número", ordenar: "proximoNumero" },
      { key: "ambiente", label: "Ambiente" },
      { key: "padrao", label: "Padrão" },
    ],
    ...schemas({
      serie: z.preprocess((v) => (vazio(v) ? undefined : Number(v)),
        z.number({ required_error: "Informe a série.", invalid_type_error: MENSAGEM_SERIE }).int(MENSAGEM_SERIE).min(SERIE_MINIMA, MENSAGEM_SERIE).max(SERIE_MAXIMA, MENSAGEM_SERIE)),
      proximoNumero: z.preprocess((v) => (vazio(v) ? undefined : Number(v)),
        z.number({ required_error: "Informe o próximo número.", invalid_type_error: MENSAGEM_NUMERO }).int(MENSAGEM_NUMERO).min(1, MENSAGEM_NUMERO).max(NUMERO_NFE_MAXIMO, MENSAGEM_NUMERO)),
      padrao: booleano,
    }, { padrao: false }),
  },

  "motivos-urgencia": {
    entidade: "motivos-urgencia", modelo: "motivoUrgencia", singular: "motivo de urgência", plural: "motivos de urgência",
    // Portal rodada 2 (C): o cliente marca um (um toque) ao escolher Urgente ou Crítico no chamado; não trava o envio.
    // Ler: qualquer usuário logado; gravar: Configurações › gerenciar. Os padrões nascem na 1ª leitura.
    modulo: "configuracoes", permissoes: PERMISSOES_CONFIG, chave: "id", rota: "/configuracoes/portal",
    busca: ["nome"], ordem: [{ nivel: "desc" }, { ordem: "asc" }, { nome: "asc" }],
    campos: [
      { key: "nome", label: "Motivo", obrigatorio: true, placeholder: "Ex: CPD / sala de servidores" },
      {
        key: "nivel", label: "Aparece em", tipo: "select", obrigatorio: true,
        opcoes: [{ value: "URGENTE", label: "Urgente" }, { value: "CRITICO", label: "Crítico" }],
      },
      { key: "ordem", label: "Ordem na lista", tipo: "inteiro", placeholder: "1" },
    ],
    colunas: [
      { key: "nome", label: "Motivo", ordenar: "nome" },
      { key: "nivel", label: "Aparece em", rotulos: ROTULO_URGENCIA, ordenar: "nivel" },
      { key: "ordem", label: "Ordem", ordenar: "ordem" },
    ],
    ...schemas({
      nome: nome.max(80),
      nivel: z.enum(["URGENTE", "CRITICO"]),
      ordem: z.preprocess((v) => (vazio(v) ? 0 : Number(v)), z.number().int().min(0).max(999)),
    }, { ordem: 0 }),
  },
};

/**
 * Excluir de vez, como no Conta Azul (Ações: Editar, Excluir, Inativar): o cadastro digitado errado, que nada usa, sai
 * da lista. Em uso, a rota recusa e diz onde (lib/cadastros/vinculos). O usuário, só o que nunca entrou no sistema
 * (lib/cadastros/especificos). Fora: contas financeiras (têm histórico próprio) e categorias
 * financeiras (o plano delas decide). Fornecedores, centros de custo e modelos de encargos também se excluem, pelo
 * ExcluirSemUso da tela: aqui, a lixeira sairia repetida na linha.
 */
/** "Salvar e criar outro" (como no Conta Azul) nos cadastros curtos, que se preenchem em sequência */
for (const e of ["feriados", "cargos", "categorias-produto", "marcas", "unidades-medida", "locais-estoque", "tipos-problema", "motivos-pausa", "motivos-urgencia"] as const) CADASTROS[e].criarOutro = true;

const EXCLUIVEIS: EntidadeCadastro[] = [
  "produtos", "servicos", "cargos", "perfis-acesso", "tipos-equipamento", "tabelas-preco", "termos-referencia", "modelos-prazo", "feriados",
  "categorias-produto", "marcas", "unidades-medida", "locais-estoque", "kits-material", "tipos-os", "tipos-problema", "motivos-pausa", "motivos-urgencia", "modelos-documento", "usuarios",
];
for (const e of EXCLUIVEIS) CADASTROS[e].excluivel = true;

/** Listas de Configurações: nome com o detalhe embaixo, Editar e Excluir na linha; o resto (Clonar, Inativar) no menu */
export const LISTAS_DE_CONFIGURACAO: EntidadeCadastro[] = [
  "cargos", "perfis-acesso", "tipos-equipamento", "termos-referencia", "modelos-prazo", "feriados", "categorias-produto", "marcas", "unidades-medida",
  "locais-estoque", "tipos-os", "tipos-problema", "motivos-pausa", "motivos-urgencia", "modelos-documento", "os-marcadores", "classificacoes-atividade",
  "naturezas-operacao", "regras-fiscais", "series-nfe",
];
for (const e of LISTAS_DE_CONFIGURACAO) CADASTROS[e].acoesComNome = true;
// Locais de estoque fica de fora: no Conta Azul, a Descrição é coluna
for (const e of ["cargos", "perfis-acesso", "tipos-equipamento", "termos-referencia", "tipos-os"] as const) CADASTROS[e].detalhe = "descricao";

export function ehEntidadeCadastro(v: string): v is EntidadeCadastro {
  return (ENTIDADES_CADASTRO as readonly string[]).includes(v);
}

/** Filtro de status da lista: sim = ativos (padrão), nao = inativos, todos. */
export type FiltroAtivo = "sim" | "nao" | "todos";
export function lerFiltroAtivo(v: string | null | undefined, padrao: FiltroAtivo = "sim"): FiltroAtivo {
  return v === "sim" || v === "nao" || v === "todos" ? v : padrao;
}

/** where da lista (empresa + status + busca) — o mesmo da tela, do "selecionar todos do filtro" e da exportação. */
/** Lista branca de ordenação da tela (coluna → orderBy). */
export function mapaOrdemCadastro(def: DefCadastro): MapaOrdem {
  return Object.fromEntries(def.colunas.filter((c) => c.ordenar).map((c) => [c.key,
    typeof c.ordenar === "string" ? (dir: Direcao) => ({ [c.ordenar as string]: dir }) : (c.ordenar as (d: Direcao) => unknown)]));
}

export function whereCadastro(def: DefCadastro, empresaId: string, f: { ativo: FiltroAtivo; q?: string | null; filtros?: Record<string, string | null | undefined> }) {
  const q = f.q?.trim();
  // Filtros por vínculo (?categoria=id | sem): só os declarados no registro, nunca um campo qualquer da URL
  const valido = (fl: FiltroCadastro) => {
    const v = f.filtros?.[fl.param]?.trim();
    // Opções fixas: valor fora da lista não filtra (nunca vai cru para o banco); "sem" vale quando o filtro tem semValor
    return v && !(fl.opcoes && !(v === "sem" && fl.semValor) && !fl.opcoes.some((o) => o.valor === v)) ? v : null;
  };
  const vinculos = Object.fromEntries((def.filtros ?? []).filter((fl) => !fl.where).flatMap((fl) => {
    const v = valido(fl);
    return !v ? [] : [[fl.campo, v === "sem" ? null : v]];
  }));
  // Filtros calculados: cada um entra num AND (não se misturam com a busca nem com os vínculos)
  const calculados = (def.filtros ?? []).flatMap((fl) => { const v = fl.where && fl.opcoes ? valido(fl) : null; return v ? [fl.where!(v)] : []; });
  return {
    empresaId, ...vinculos, ...(calculados.length ? { AND: calculados } : {}),
    ...(f.ativo === "sim" ? { ativo: true } : f.ativo === "nao" ? { ativo: false } : {}),
    ...(q ? { OR: [
      ...def.busca.map((k) => ({ [k]: { contains: q, mode: "insensitive" as const } })),
      // Só o número digitado: acha também pelo código numérico (produto 15)
      ...(/^\d{1,9}$/.test(q) ? (def.buscaNumero ?? []).map((k) => ({ [k]: Number(q) })) : []),
      // "11.222.333/0001-81" acha o CNPJ gravado como 11222333000181 (varredura 16/12, 2.9)
      ...(def.buscaDocumento ?? []).flatMap((k) => variantesDocumento(q).map((v) => ({ [k]: { contains: v } }))),
    ] } : {}),
  };
}

/** Mesmo valor para fins de permissão (Decimal do Prisma × número do formulário; null × ausente). */
export const mesmoValor = (a: unknown, b: unknown) => (a ?? null) === (b ?? null) || (a != null && b != null && String(a) === String(b));

/**
 * Campos com `permissao` própria que o ator está tentando MUDAR sem ter essa permissão.
 * Criar: conta qualquer valor preenchido (null/false/"" = o padrão). Editar: conta só o que difere do gravado.
 * Vazio = pode gravar.
 */
export function camposSemPermissao(
  def: DefCadastro, permitido: (modulo: string, acao: Acao) => boolean,
  dados: Record<string, unknown>, existente?: Record<string, unknown> | null,
): CampoCadastro[] {
  return def.campos
    .filter((c) => c.permissao && !permitido(...c.permissao) && dados[c.key] !== undefined)
    .filter((c) => (existente ? !mesmoValor(dados[c.key], existente[c.key]) : dados[c.key] != null && dados[c.key] !== false && dados[c.key] !== ""));
}

/**
 * ERRO NO CAMPO: cada erro de validação no campo do cadastro a que pertence (a 1ª mensagem de cada um), com a chave
 * do registro (`c.key`, o mesmo `name` do FormField da gaveta). Campo fora do registro (ou campo desconhecido) não
 * entra: fica só na mensagem geral (`mensagemValidacao`).
 */
export function camposValidacao(e: z.ZodError, def: DefCadastro): Record<string, string> {
  const r: Record<string, string> = {};
  for (const i of e.issues) {
    const k = i.path[0];
    if (typeof k !== "string" || r[k] || !def.campos.some((c) => c.key === k)) continue;
    r[k] = i.message;
  }
  return r;
}

/** Mensagem legível do erro de validação (campo desconhecido incluso). */
export function mensagemValidacao(e: z.ZodError, def: DefCadastro): string {
  const i = e.issues[0];
  if (!i) return "Dados inválidos. Confira os campos e tente de novo.";
  if (i.code === "unrecognized_keys") return `Campo não permitido: ${i.keys.join(", ")}.`;
  const campo = def.campos.find((c) => c.key === i.path[0])?.label;
  return campo ? `${campo}: ${i.message}` : i.message;
}
