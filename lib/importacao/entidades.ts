/**
 * Importação por planilha — configuração de cada cadastro (colunas, dedup, validação). Puro.
 * Produtos, serviços e fornecedores validam pelos MESMOS schemas do cadastro padronizado
 * (lib/cadastros/registro.ts): o que a tela recusa, a planilha também recusa.
 */
import { chaveSigla, rotuloUnidade } from "@/lib/estoque/unidades-medida";
import { limparSku } from "@/lib/produtos/codigo";
import { LABEL_TIPO_SERVICO } from "@/lib/servicos/tipo";
import { avisoMarcarTipo, PREFIXO_CADASTRO_CLIENTE, PREFIXO_SO_FORNECEDOR } from "@/lib/clientes/escolha";
import type { Celula } from "@/lib/folha/planilha";
import { CADASTROS, camposSemPermissao, mensagemValidacao, type DefCadastro, type Requisito } from "@/lib/cadastros/registro";
import { rotuloPermissao, type Acao } from "@/lib/permissoes";
import { digitos, formatarDocumento, tipoDocumento } from "@/lib/documento";
import { PASSO_COBRANCA_MAX, repeticaoDoPasso, rotuloPeriodicidade } from "@/lib/financeiro/contrato-previsao";
import { formatarMoeda, LABELS_ORIGEM, LABELS_PERIODICIDADE, LABELS_SEGMENTO, LABELS_TIPO_CONTATO, LABELS_TIPO_CONTRATO, LABELS_TIPO_EQUIPAMENTO } from "@/lib/utils";
import { normalizarCodigoProduto, normalizarCodigoServico } from "@/lib/cadastros/codigos";
import { formatarNcm, ORIGEM_MERCADORIA } from "@/lib/compras/rotulos";
import { formatarCest, normalizarGtin } from "@/lib/nfe/fiscal-produto";
import {
  chaveNome, mesmoValor, numero, opcao, texto, tipoChave, type ColunaImportacao, type ContextoImportacao, type DefImportacao, type LinhaAnalisada, type OpcaoRef, type ResultadoLinha,
} from "@/lib/importacao/motor";
import { dataAmericana } from "@/lib/importacao/formato-coluna";
import { padronizarNome, padronizarEndereco, padronizarEmail, apararTextoLivre } from "@/lib/texto/normalizar";
import { cpfValido } from "@/lib/documento";
import { arred } from "@/lib/estoque/regras";
import { chaveDoClienteNaPlanilha, clienteSemDocumentoPeloNome } from "@/lib/clientes/sem-documento";
import { podeVerCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { LABELS_FUNCAO } from "@/lib/colaborador-listagem";
import { gravarFuncao, MSG_RT_SEM_CREA, type TipoEquipe } from "@/lib/colaborador/funcao";
import { especialidadesSchema } from "@/lib/validations";
import {
  AJUDA_CONTRATO_RECEITA, baixaFutura, chaveCobrancaDoMes, CHAVE_RECEITA, chaveReceita, contratoDaLinha, dataBR, lerValorReceita, refDaReceita, MAX_CODIGO_REFERENCIA, MAX_DESCRICAO_RECEITA, MAX_NSU_RECEITA, MAX_OBSERVACAO_RECEITA, msgBaixaFutura,
  lerForma, OPCOES_FORMA_RECEITA,
} from "@/lib/importacao/receitas";
import { APELIDOS_VALOR_ORIGINAL, avisoDeMensalidade, COLUNAS_PARCELA_ANTERIOR, lerParcela, PARCELA_CANCELADA } from "@/lib/importacao/parcela-anterior";
import { anoBR, chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { avisoDaJaLancada, avisosDeParecidas, chavesDaLinha, type Chave, type LinhaLida } from "@/lib/importacao/ja-lancada";
import { planosForaDoContratoDoCliente, planosForaDosContratos } from "@/lib/importacao/locais-fora";
import { conferirIguais, type ContaDaLinha, type LinhaComConta } from "@/lib/importacao/contas-iguais";
import { comNomesDeFora } from "@/lib/importacao/nomes-de-fora";
import { APELIDOS_EMISSAO, mensalidadePeloVencimento } from "@/lib/importacao/competencia-emissao";
import { telefonesDaCelula } from "@/lib/importacao/telefones";
import { diferencasDoContrato, msgContratoIgual, msgContratoMudou, msgMudouNaPlanilha, type ContratoNoFrivo } from "@/lib/importacao/comparar";
import { CHAVE_DESPESA, chaveDespesa, MAX_DESCRICAO_DESPESA, MAX_OBSERVACAO_DESPESA, tipoDoFornecedor } from "@/lib/importacao/despesas";

/** Padroniza um texto opcional da planilha; mantém undefined quando ausente. */
const pNome = (s: string | undefined) => (s ? padronizarNome(s) : s);
/** Endereço e cidade: só apara espaços, maiúsculas e minúsculas como vieram na planilha */
const pEnd = (s: string | undefined) => (s ? padronizarEndereco(s) : s);
const pLivre = (s: string | undefined) => (s ? apararTextoLivre(s) : s);

export const ENTIDADES_IMPORTACAO = ["clientes", "unidades", "contatos", "equipamentos", "fornecedores", "servicos", "produtos", "estoque", "colaboradores", "veiculos", "contratos", "pmocs", "receitas", "despesas", "categorias-financeiras", "centros-custo", "contas-bancarias"] as const;
export type EntidadeImportacao = (typeof ENTIDADES_IMPORTACAO)[number];
export const ehEntidadeImportacao = (v: string): v is EntidadeImportacao => (ENTIDADES_IMPORTACAO as readonly string[]).includes(v);
/**
 * As planilhas da IMPLANTAÇÃO (os cadastros que vão também no pacote de exportação). As receitas (Contas a receber,
 * PR 9) usam o mesmo motor, mas entram pela lista de Contas a receber (Importar ▾), não pela Implantação.
 */
export const ENTIDADES_DA_IMPLANTACAO = ENTIDADES_IMPORTACAO.filter((e) => e !== "receitas" && e !== "despesas");

/**
 * Planilhas da mesma família, ligadas pelo CNPJ/CPF do cliente — importadas nesta ordem
 * (clientes → unidades → contatos). O botão "Importar planilha" de Clientes deixa escolher qual.
 */
export const FAMILIAS_IMPORTACAO: Partial<Record<EntidadeImportacao, EntidadeImportacao[]>> = {
  clientes: ["clientes", "unidades", "contatos", "equipamentos"],
};

/** Planilhas de um MÓDULO de produto: com o módulo desligado na empresa, nem aparecem nem importam. */
export const MODULO_DA_IMPORTACAO: Partial<Record<EntidadeImportacao, string>> = { equipamentos: "equipamentos", estoque: "estoque", veiculos: "veiculos", contratos: "contratos", pmocs: "pmoc", receitas: "financeiro", despesas: "financeiro", "contas-bancarias": "financeiro" };
export const familiaDe = (e: EntidadeImportacao): EntidadeImportacao[] => FAMILIAS_IMPORTACAO[e] ?? [e];

/**
 * Unidade e contato são parte do cadastro do cliente: a tela exige "Clientes › Editar" para criá-los
 * (e a importação também). Aqui, e não no servidor, para a tela esconder a opção de quem não pode.
 */
export const REQUISITO_FAMILIA: Partial<Record<EntidadeImportacao, Requisito>> = {
  unidades: [["clientes", "editar"]],
  contatos: [["clientes", "editar"]],
  equipamentos: [["equipamentos", "criar"]],
};

/* ───────── Peças ───────── */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOMES_UF: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão",
  MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro",
  RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};
const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
const OPCOES_UF: OpcaoRef[] = UFS.map((u) => ({ valor: u, rotulo: u, aceitos: [NOMES_UF[u]] }));
/** O CEP no formato do cadastro. A célula numérica do Excel perde o zero da frente, que só existe em São Paulo (01000 a 09999) */
function lerCep(v: Celula, uf: string | undefined, erros: string[]): string | undefined {
  const t = texto(v);
  if (!t) return undefined;
  const d = /^\d{7}$/.test(t) && (!uf || uf === "SP") ? `0${t}` : digitos(t);
  if (d.length !== 8) { erros.push(`cep: “${t}” precisa ter 8 dígitos.`); return undefined; }
  return d.replace(/(\d{5})(\d{3})/, "$1-$2");
}
/** Um e-mail por cadastro: a célula com dois ou mais ("a@x.com; b@x.com") fica com o primeiro, e os outros voltam à parte */
function lerEmails(v: Celula, erros: string[]): { email?: string; outros: string[] } {
  const t = texto(v);
  if (!t) return { outros: [] };
  const [email, ...outros] = t.split(/[;,\s]+|\/(?=\S+@)/).filter(Boolean);
  if (!email || ![email, ...outros].every((e) => EMAIL.test(e))) { erros.push(`email: “${t}” não é um e-mail válido.`); return { outros: [] }; }
  return { email, outros };
}
/** "41 98877-1006 / 41 98877-1007" na mesma célula são dois telefones; um só, ou o que não é telefone, volta inteiro */
function lerFones(v: Celula): string[] {
  const t = texto(v);
  if (!t) return [];
  const partes = t.split(/\s*[/;|]\s*|\s+(?:e|ou)\s+/i).filter(Boolean);
  return partes.length > 1 && partes.every((p) => { const n = digitos(p).length; return n >= 8 && n <= 13; }) ? partes : [t];
}
/** Celular e telefone do cadastro: o segundo número da célula ocupa o campo vazio; o que sobrar vai para as observações */
function separarFones(cel: Celula, tel: Celula): { celular?: string; telefone?: string; outros: string[] } {
  const [celular, ...sobraCel] = lerFones(cel);
  const [telefone, ...sobraTel] = lerFones(tel);
  // Fixo não ocupa o campo do celular (é o do WhatsApp)
  const i = celular ? -1 : sobraTel.findIndex((f) => /9\d{8}$/.test(digitos(f)));
  const movel = i < 0 ? undefined : sobraTel.splice(i, 1)[0];
  const outros = [...sobraCel, ...sobraTel];
  return { celular: celular ?? movel, telefone: telefone ?? outros.shift(), outros };
}
/** Os outros e-mails da célula: nas observações do cadastro novo (o que já existe não muda) e no aviso da linha */
function guardarOutrosEmails(outros: string[], existe: boolean, observacoes: string | undefined, avisos: string[]): string | undefined {
  if (!outros.length) return observacoes;
  avisos.push(`email: fica o primeiro. ${existe ? "Fora do cadastro" : "Nas observações"}: ${outros.join(", ")}.`);
  return existe ? observacoes : [observacoes, `Outros e-mails: ${outros.join(", ")}`].filter(Boolean).join("\n");
}
/** A coluna "Situação" do sistema anterior: o cliente inativo entra inativo; o resto entra ativo. A linha avisa */
const COLUNA_SITUACAO: ColunaImportacao = { chave: "situacao", titulo: "situacao", exemplo: "", apelidos: ["status"], ajuda: "Situação no sistema anterior" };
const AVISO_INATIVO = "Inativo no sistema anterior: entra ativo. Inative no cadastro ou retire a linha.";
export const AVISO_CLIENTE_INATIVO = "Inativo no sistema anterior: entra inativo.";
const inativoNaOrigem = (v: Record<string, Celula>) => /^(inativ[oa]|desativad[oa]|bloquead[oa])$/.test(chaveNome(texto(v.situacao) ?? ""));
const opcoesDeLabels = (m: Record<string, string>): OpcaoRef[] => Object.entries(m).map(([valor, rotulo]) => ({ valor, rotulo }));
/** Apelidos de unidade que as pessoas digitam */
const APELIDOS_UNIDADE: Record<string, string[]> = {
  un: ["und", "unid", "unidade"], pc: ["peca", "peça", "pç"], kg: ["quilo", "quilograma", "kilo"],
  m: ["metro", "metro linear", "mt"], m2: ["m²", "metro quadrado"], hora: ["h", "horas", "hr"],
  br: ["barra"], cx: ["caixa"], cil: ["cilindro"], cj: ["conjunto", "conj"], gl: ["galão", "galao"], g: ["grama", "gr"], lt: ["lata"],
  l: ["litro", "litros", "lts"], m3: ["m³", "metro cubico", "metro cúbico"], ml: ["mililitro"], pct: ["pacote"], rl: ["rolo"], sc: ["saco"], tb: ["tubo"],
};
const unidadesDe = (def: DefCadastro): OpcaoRef[] =>
  (def.campos.find((c) => c.key === "unidade")?.opcoes ?? []).map((o) => ({ valor: o.value, rotulo: o.label, aceitos: APELIDOS_UNIDADE[o.value] ?? [] }));
export const UNIDADES_PRODUTO = unidadesDe(CADASTROS.produtos);
/** As unidades de medida da empresa como opções da planilha: a sigla, o nome e os apelidos de cada uma */
export const refsDeUnidades = (unidades: readonly { sigla: string; nome: string }[]): OpcaoRef[] =>
  unidades.map((u) => ({ valor: u.sigla, rotulo: rotuloUnidade(u), aceitos: [u.nome, ...(APELIDOS_UNIDADE[chaveSigla(u.sigla)] ?? [])] }));
export const UNIDADES_SERVICO = unidadesDe(CADASTROS.servicos);

/** Número de uma coluna: vazio = não informado; texto que não é número = erro (nunca vira zero). */
function lerNumero(v: Celula, campo: string, erros: string[], o: { inteiro?: boolean } = {}) {
  const n = numero(v);
  if (n === undefined) return undefined;
  if (Number.isNaN(n)) { erros.push(`${campo}: “${String(v).trim()}” não é um número. Escreva como 1250,00.`); return undefined; }
  if (o.inteiro && !Number.isInteger(n)) { erros.push(`${campo}: use um número inteiro (veio ${n}).`); return undefined; }
  return n;
}

/**
 * Valida os campos INFORMADOS pelo schema de edição do cadastro (sem padrões: vazio continua vazio,
 * e ao atualizar não apaga nada). Os padrões de criação são aplicados só na hora de criar.
 */
function validarPeloCadastro(
  def: DefCadastro, dados: Record<string, unknown>, erros: string[], rotulo: string, chaves: string[], ctx: ContextoImportacao,
): ResultadoLinha {
  const informados = Object.fromEntries(Object.entries(dados).filter(([, v]) => v !== undefined));
  const r = def.schemaEditar.safeParse(informados);
  if (!r.success) erros.push(mensagemValidacao(r.error, def));
  // Campo com permissão própria (ex.: dados fiscais da NFS-e): preenchido sem ela = erro na linha (sem contexto = sem permissão)
  const travados = camposSemPermissao(def, ctx.permitido ?? (() => false), informados);
  if (travados.length)
    erros.push(`${travados.map((c) => c.label).join(", ")}: exige a permissão ${rotuloPermissao(travados[0].permissao!)}. Deixe essas colunas vazias ou peça a quem tem a permissão.`);
  return erros.length ? { ok: false, erros, rotulo } : { ok: true, dados: r.success ? r.data : informados, chaves, rotulo };
}

/** Documento opcional/obrigatório: só dígitos e com dígitos verificadores válidos. */
function lerDocumento(v: Celula, erros: string[], obrig: boolean) {
  const t = texto(v);
  if (!t) { if (obrig) erros.push("cnpj_cpf: obrigatório."); return undefined; }
  if (tipoDocumento(t)) return digitos(t);
  // O Excel come o zero da frente do número: com ele de volta e o dígito verificador certo, é o documento
  if (/^\d{9,13}$/.test(t)) for (const n of t.length < 11 ? [11] : [14]) if (tipoDocumento(t.padStart(n, "0"))) return t.padStart(n, "0");
  const n = digitos(t).length;
  if (/^\d+([.,]\d+)?E\+?\d+$/i.test(t)) erros.push(`cnpj_cpf: o Excel cortou o número (“${t}”). Formate a coluna como Texto e digite o documento de novo.`);
  else if (n === 11 || n === 14) erros.push(`cnpj_cpf: “${t}” não é um ${n === 11 ? "CPF" : "CNPJ"} válido, o dígito verificador não confere. Corrija o número.`);
  else erros.push(`cnpj_cpf: “${t}” não é um CNPJ (14 dígitos) nem um CPF (11 dígitos). Corrija o número ou confira se a coluna é a certa.`);
  return undefined;
}
/** O nome que é um documento, um telefone ou um e-mail veio da coluna errada ("101" é nome de unidade e passa) */
function conferirNome(nome: string, erros: string[]) {
  if ((/^[\d.\-/\s()]+$/.test(nome) && digitos(nome).length >= 8) || EMAIL.test(nome)) erros.push(`nome: “${nome}” não parece um nome. Confira se a coluna é a certa.`);
}

/* ───────── Chave da planilha exportada (round-trip) ───────── */
/**
 * id_sistema: o id do registro, que vem na planilha EXPORTADA. É a 1ª chave do reupload — a linha
 * ATUALIZA esse registro mesmo que o nome, o código ou o documento tenham mudado. Precisa ser de um
 * registro DESTA empresa (senão, erro: nunca vira um cadastro novo nem toca em outra empresa).
 */
const COLUNA_ID: ColunaImportacao = {
  // Só "id_sistema"/"id_interno": uma coluna "id" de outro sistema não pode virar chave por engano
  chave: "id_sistema", titulo: "id_sistema", exemplo: "", apelidos: ["id_interno"],
  ajuda: "Vem na planilha exportada: identifica o registro. Não altere: é por ela que a linha atualiza em vez de repetir. Linha nova: deixe vazia.",
};
function lerId(v: Celula, erros: string[]) {
  const t = texto(v);
  if (!t) return undefined;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(t)) { erros.push(`id_sistema: “${t}” não é um identificador do sistema. Não altere essa coluna (linha nova: deixe vazia).`); return undefined; }
  return t;
}
const chaveIdQueExiste = (singular: string, feminino = false) => ({
  prefixo: "id:", erro: (id: string) => `id_sistema “${id}” não é de ${feminino ? "nenhuma" : "nenhum"} ${singular} desta empresa. Não altere essa coluna; para cadastrar ${feminino ? "uma nova" : "um novo"}, deixe-a vazia.`,
});
const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v));
/** Número para a planilha no formato BR, que a importação lê de volta ("1250,5" / "250,00") */
const num = (v: unknown, casas?: number) => {
  if (v === null || v === undefined || v === "") return "";
  const n = Number(v);
  return Number.isFinite(n) ? (casas === undefined ? String(n) : n.toFixed(casas)).replace(".", ",") : "";
};
/** O nome do cadastro ligado (tabela de preços, cargo, tipo): vem do registro, porque o inativo não está nas opções */
const nomeLigado = (v: unknown) => txt((v as { nome?: string } | null | undefined)?.nome);
const rotuloDe = (opcoes: OpcaoRef[], valor: unknown) => opcoes.find((o) => o.valor === valor)?.rotulo ?? txt(valor);

/* ───────── Clientes (dedup por id_sistema, depois CNPJ/CPF) ───────── */
/** O preço de venda como os outros sistemas chamam ("Valor de venda (R$)", "Preço unitário"…) */
const APELIDOS_PRECO_VENDA = ["valor_de_venda", "valor_de_venda_r", "valor_venda", "preco_de_venda", "preco_de_venda_r", "preco_venda", "valor_unitario", "preco_unitario", "valor_r", "preco_r"];

/* ───────── Perfil da pessoa (cliente, fornecedor ou os dois) ───────── */
/**
 * O sistema anterior (Conta Azul e parecidos) exporta clientes e fornecedores numa planilha só de pessoas, com uma
 * coluna que diz o papel de cada uma. A importação usa essa coluna para que QUEM É SÓ FORNECEDOR NÃO VIRE CLIENTE (e
 * quem é só cliente não vire fornecedor): a linha "fica de fora", com o motivo, sem ir para a planilha de erros.
 * Vale a coluna `perfil` (e os apelidos) ou a coluna "Tipo" quando ela traz o papel em vez de Física/Jurídica.
 */
export type PerfilPessoa = "CLIENTE" | "FORNECEDOR" | "AMBOS" | "OUTRO";
const APELIDOS_PERFIL = ["perfil", "perfil_do_cadastro", "tipo_de_cadastro", "tipo_cadastro", "tipo_de_contato", "tipo_contato", "tipo_do_contato", "tipo_de_relacionamento", "relacionamento", "papel", "cliente_fornecedor", "cliente_ou_fornecedor", "cliente_e_ou_fornecedor"];
const OUTROS_PAPEIS = ["transportadora", "funcionario", "colaborador", "vendedor", "socio", "outro", "outros", "contador"];
/** "Cliente", "Fornecedor", "Cliente e fornecedor", "Cliente/Fornecedor", "Ambos"… (sem acento e maiúsculas); null = não é um papel */
export function lerPerfil(t: string | undefined): PerfilPessoa | null {
  if (!t) return null;
  const k = chaveNome(t);
  const cli = /\bclientes?\b/.test(k), forn = /\bfornecedor(es)?\b/.test(k);
  if ((cli && forn) || /^(ambos|os dois|todos)$/.test(k)) return "AMBOS";
  if (forn) return "FORNECEDOR";
  if (cli) return "CLIENTE";
  return OUTROS_PAPEIS.includes(k) ? "OUTRO" : null;
}
const OPCOES_PERFIL = ["Cliente", "Fornecedor", "Cliente e fornecedor"];
/** O papel da linha: a coluna perfil; sem ela, a coluna "Tipo" que trouxe um papel (e não Física/Jurídica) */
function perfilDaLinha(v: Record<string, Celula>, erros: string[], tipo?: Celula): PerfilPessoa | undefined {
  const t = texto(v.perfil);
  if (t) {
    const p = lerPerfil(t);
    if (!p) erros.push(`perfil: “${t}” não é um papel conhecido. Use ${OPCOES_PERFIL.join(", ")}.`);
    return p ?? undefined;
  }
  return lerPerfil(texto(tipo ?? null)) ?? undefined;
}
const COLUNA_PERFIL = (quem: "cliente" | "fornecedor"): ColunaImportacao => ({
  chave: "perfil", titulo: "perfil", exemplo: quem === "cliente" ? "Cliente" : "Fornecedor", opcoes: OPCOES_PERFIL, apelidos: APELIDOS_PERFIL,
  ajuda: quem === "cliente"
    ? "Opcional. Para a planilha de pessoas do sistema anterior: quem é só Fornecedor fica de fora (não vira cliente). Vazio = cliente"
    : "Opcional. Para a planilha de pessoas do sistema anterior: quem é só Cliente fica de fora (não vira fornecedor). Vazio = fornecedor",
});

/** Com "Nome" e "Razão social" na mesma planilha, o nome do cadastro é a razão social (é ela que sai na nota), e o "Nome" é o fantasia */
const COLUNA_RAZAO_SOCIAL: ColunaImportacao = { chave: "razao_social", titulo: "razao_social", exemplo: "", ajuda: "Razão social, quando a planilha também tem o nome fantasia em “Nome”" };

const clientes: DefImportacao = {
  entidade: "clientes", singular: "cliente", plural: "clientes", chaveDescricao: "CNPJ/CPF ou, sem documento, nome",
  avisoPrevia: "Cada cliente sem local ganha o local “Principal”, com o endereço dele. Outros locais e os contatos têm planilha própria.",
  colunas: [
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Razão social ou nome completo", exemplo: "Hospital Santa Clara Ltda", apelidos: ["razao_social", "nome_razao_social", "cliente", "nome_do_cliente", "nome_cliente"] },
    { chave: "cnpj_cpf", titulo: "cnpj_cpf", ajuda: "CNPJ ou CPF, com ou sem pontuação. Chave para não duplicar; sem ele, vale o nome.", exemplo: "11.222.333/0001-81", apelidos: ["cnpj", "cpf", "cpf_cnpj", "documento"] },
    { chave: "nome_fantasia", titulo: "nome_fantasia", ajuda: "Nome fantasia", exemplo: "Hospital Santa Clara", apelidos: ["fantasia"] },
    { chave: "tipo_pessoa", titulo: "tipo_pessoa", ajuda: "Vazio = pelo documento (CPF = física, CNPJ = jurídica). Estrangeira: documento, cep e estado livres", exemplo: "Jurídica", opcoes: ["Física", "Jurídica", "Estrangeira"], apelidos: ["tipo", "pessoa", "tipo_de_pessoa", "pessoa_fisica_juridica"] },
    { chave: "inscricao_estadual", titulo: "inscricao_estadual", ajuda: "Inscrição estadual", exemplo: "", apelidos: ["ie"] },
    { chave: "email", titulo: "email", ajuda: "E-mail principal", exemplo: "financeiro@santaclara.com.br", apelidos: ["e_mail"] },
    { chave: "telefone", titulo: "telefone", ajuda: "Telefone fixo", exemplo: "(31) 3333-4444", apelidos: ["fone", "telefone_comercial", "telefone_fixo", "telefone_1", "tel"] },
    { chave: "celular", titulo: "celular", ajuda: "Celular / WhatsApp", exemplo: "(31) 99999-0000", apelidos: ["whatsapp", "telefone_celular", "celular_1", "telefone_2", "whats", "whats_app", "zap", "cel", "numero_do_whatsapp", "celular_whatsapp"] },
    { chave: "contato", titulo: "contato", ajuda: "Pessoa de contato", exemplo: "Maria (compras)", apelidos: ["responsavel"] },
    { chave: "cep", titulo: "cep", ajuda: "CEP (8 dígitos)", exemplo: "30140-000" },
    { chave: "endereco", titulo: "endereco", ajuda: "Rua / avenida", exemplo: "Av. Afonso Pena", apelidos: ["logradouro", "rua"] },
    { chave: "numero", titulo: "numero", ajuda: "Número", exemplo: "1500", apelidos: ["n", "num"] },
    { chave: "complemento", titulo: "complemento", ajuda: "Complemento", exemplo: "Bloco B" },
    { chave: "bairro", titulo: "bairro", ajuda: "Bairro", exemplo: "Centro" },
    { chave: "cidade", titulo: "cidade", ajuda: "Cidade", exemplo: "Belo Horizonte", apelidos: ["municipio"] },
    { chave: "estado", titulo: "estado", ajuda: "UF (sigla)", exemplo: "MG", opcoes: UFS, apelidos: ["uf"] },
    { chave: "pais", titulo: "pais", ajuda: "Só no cadastro estrangeiro", exemplo: "" },
    { chave: "segmento", titulo: "segmento", ajuda: "Segmento do cliente", exemplo: "Saúde", opcoes: Object.values(LABELS_SEGMENTO) },
    { chave: "origem", titulo: "origem", ajuda: "Como o cliente chegou", exemplo: "Indicação", opcoes: Object.values(LABELS_ORIGEM) },
    { chave: "tabela_preco", titulo: "tabela_preco", ajuda: "Nome de uma tabela de preços ATIVA (vazio = Padrão)", exemplo: "", apelidos: ["tabela", "tabela_de_precos"] },
    { chave: "observacoes", titulo: "observacoes", ajuda: "Observações", exemplo: "", apelidos: ["obs", "observacao"] },
    COLUNA_ID,
  ],
  colunasLidas: [COLUNA_PERFIL("cliente"), COLUNA_SITUACAO, COLUNA_RAZAO_SOCIAL],
  linhaIgualFora: true,
  chavesQueExistem: [chaveIdQueExiste("cliente")],
  msgRepetida: (n) => `Repete a linha ${n} (mesmo CNPJ/CPF): no Frivo é um cliente só. Se é outra filial ou outro local dele, importe como local desse cliente (planilha de locais).`,
  exportar: (c, refs) => ({
    nome: txt(c.nome), cnpj_cpf: c.tipoPessoa === "ESTRANGEIRA" ? txt(c.cpfCnpj) : formatarDocumento(txt(c.cpfCnpj)), nome_fantasia: txt(c.nomeFantasia),
    tipo_pessoa: c.tipoPessoa === "FISICA" ? "Física" : c.tipoPessoa === "JURIDICA" ? "Jurídica" : c.tipoPessoa === "ESTRANGEIRA" ? "Estrangeira" : "",
    inscricao_estadual: txt(c.inscricaoEstadual), email: txt(c.email), telefone: txt(c.telefone), celular: txt(c.celular), contato: txt(c.contato),
    cep: txt(c.cep), endereco: txt(c.endereco), numero: txt(c.numero), complemento: txt(c.complemento), bairro: txt(c.bairro),
    cidade: txt(c.cidade), estado: txt(c.estado), pais: txt(c.pais),
    segmento: c.segmento ? LABELS_SEGMENTO[c.segmento as string] ?? txt(c.segmento) : "", origem: c.origem ? LABELS_ORIGEM[c.origem as string] ?? txt(c.origem) : "",
    tabela_preco: nomeLigado(c.tabelaPreco) || (c.tabelaPrecoId ? rotuloDe(refs.tabela_preco ?? [], c.tabelaPrecoId) : ""),
    observacoes: txt(c.observacoes), id_sistema: txt(c.id),
  }),
  validar(v, ctx, atual) {
    const erros: string[] = [];
    // Sem documento não há nota a emitir: fica o nome de sempre, que é o que as outras planilhas trazem
    const fantasia = texto(v.nome);
    const razao = texto(v.cnpj_cpf) && chaveNome(texto(v.razao_social) ?? "") !== chaveNome(fantasia ?? "") ? texto(v.razao_social) : undefined;
    const rotulo = razao ?? fantasia ?? "";
    if (!rotulo) erros.push("nome: obrigatório.");
    else conferirNome(rotulo, erros);
    const id = lerId(v.id_sistema, erros);
    // O documento que já é o do cadastro não é conferido de novo (cadastro antigo com documento inválido também volta)
    const docIgual = mesmoValor(v.cnpj_cpf, atual?.cnpj_cpf) || (!!digitos(texto(v.cnpj_cpf)) && digitos(texto(v.cnpj_cpf)) === digitos(atual?.cnpj_cpf));
    // Estrangeira: passaporte ou identificação fiscal, sem dígito verificador; a linha é achada pelo id_sistema ou pelo nome
    const deFora = /^estrangeir[oa]$|^pessoa estrangeira$/.test(chaveNome(texto(v.tipo_pessoa) ?? ""));
    const docDeFora = deFora && !docIgual ? texto(v.cnpj_cpf) : undefined;
    if (docDeFora && (docDeFora.length < 3 || docDeFora.length > 40)) erros.push("cnpj_cpf: informe de 3 a 40 caracteres no documento do cadastro estrangeiro.");
    const doc = docIgual || deFora ? undefined : lerDocumento(v.cnpj_cpf, erros, false);
    const semDoc = !id && (deFora || !texto(v.cnpj_cpf));
    const kNome = `nome:${chaveNome(rotulo)}`;
    if (semDoc && rotulo && ctx.mapas?.ambiguas?.has(kNome))
      erros.push(`nome: há ${ctx.mapas.ambiguas.get(kNome)} clientes com o nome “${rotulo}”. Informe o cnpj_cpf ou o id_sistema.`);
    const tipoDoc = doc ? (doc.length === 11 ? "FISICA" : "JURIDICA") : undefined;
    // A coluna "Tipo" do sistema anterior às vezes traz o papel (Cliente, Fornecedor): é o perfil, não Física/Jurídica
    const tipoEhPerfil = !texto(v.perfil) && lerPerfil(texto(v.tipo_pessoa)) !== null;
    const perfil = perfilDaLinha(v, erros, v.tipo_pessoa);
    if (perfil === "FORNECEDOR") return { ok: false, rotulo, erros: ["A coluna perfil diz Fornecedor: não entra como cliente. Importe a mesma planilha em Fornecedores."], fora: true };
    if (perfil === "OUTRO") return { ok: false, rotulo, erros: [`Não é cliente (perfil “${texto(v.perfil) ?? texto(v.tipo_pessoa)}”): não entra como cliente.`], fora: true };
    // Sem o perfil, o documento de um fornecedor que ainda não é cliente não vira cliente sem a pessoa dizer
    const fornecedor = doc && !id && !ctx.existentes.has(`doc:${doc}`) ? ctx.mapas?.fornecedoresPorDoc?.get(doc) : undefined;
    if (fornecedor && perfil !== "AMBOS")
      erros.push(`cnpj_cpf: é do fornecedor “${fornecedor}”, que não é cliente. Se ele também é cliente, acrescente a coluna perfil com “Cliente e fornecedor”.`);
    const tipo = tipoEhPerfil ? {} as { valor?: string; erro?: string } : opcao(v.tipo_pessoa, [{ valor: "FISICA", rotulo: "Física", aceitos: ["pf", "fisica", "pessoa fisica"] }, { valor: "JURIDICA", rotulo: "Jurídica", aceitos: ["pj", "juridica", "pessoa juridica"] }, { valor: "ESTRANGEIRA", rotulo: "Estrangeira", aceitos: ["estrangeiro", "pessoa estrangeira"] }], "tipo_pessoa");
    if (tipo.erro) erros.push(tipo.erro);
    if (!tipoEhPerfil && tipo.valor && tipoDoc && tipo.valor !== tipoDoc) erros.push(`tipo_pessoa: “${texto(v.tipo_pessoa)}” não combina com o documento (${tipoDoc === "FISICA" ? "CPF = pessoa física" : "CNPJ = pessoa jurídica"}).`);
    const { email, outros } = lerEmails(v.email, erros);
    const uf = deFora ? { valor: texto(v.estado) } as { valor?: string; erro?: string } : opcao(v.estado, OPCOES_UF, "estado");
    const cep = deFora ? texto(v.cep) : lerCep(v.cep, uf.valor, erros);
    const pais = texto(v.pais);
    if (pais && !deFora) erros.push("pais: só com tipo_pessoa Estrangeira.");
    const seg = opcao(v.segmento, opcoesDeLabels(LABELS_SEGMENTO), "segmento");
    const ori = opcao(v.origem, opcoesDeLabels(LABELS_ORIGEM), "origem");
    const tab = opcao(v.tabela_preco, ctx.refs.tabela_preco ?? [], "tabela_preco");
    for (const r of [uf, seg, ori, tab]) if (r.erro) erros.push(r.erro);
    if (erros.length) return { ok: false, erros, rotulo };
    // Cliente novo com o nome de um que já está no Frivo com outro documento: o CPF/CNPJ foi corrigido no sistema anterior?
    const homonimo = !id && doc && !ctx.existentes.has(`doc:${doc}`) ? ctx.mapas?.clientesPorNome?.get(chaveNome(rotulo)) : undefined;
    const chaves = [...(id ? [`id:${id}`] : []), ...(doc ? [`doc:${doc}`] : []), ...(semDoc ? [kNome] : [])];
    const existe = chaves.some((k) => ctx.existentes.has(k));
    const avisos = homonimo
      ? [`Já existe o cliente “${homonimo.split("|")[0]}” com outro CNPJ/CPF (${homonimo.split("|")[1]}). Se é o mesmo, corrija o documento na tela do cliente antes de importar; senão, ficam dois.`]
      : [];
    const comEmails = guardarOutrosEmails(outros, existe, pLivre(texto(v.observacoes)), avisos);
    const fones = separarFones(v.celular, v.telefone);
    if (fones.outros.length) avisos.push(`celular: ficam dois números. ${existe ? "Fora do cadastro" : "Nas observações"}: ${fones.outros.join(", ")}.`);
    const observacoes = fones.outros.length && !existe ? [comEmails, `Outros telefones: ${fones.outros.join(", ")}`].filter(Boolean).join("\n") : comEmails;
    // O que já está no Frivo fica com a situação daqui
    const inativo = !existe && inativoNaOrigem(v);
    if (inativo) avisos.push(AVISO_CLIENTE_INATIVO);
    return {
      ok: true, rotulo, chaves,
      ...(avisos.length && { avisos }),
      dados: {
        ...(fornecedor && { jaFornecedor: true }), ...(inativo && { inativo: true }),
        nome: padronizarNome(rotulo), cpfCnpj: docDeFora ?? (doc ? formatarDocumento(doc) : undefined), tipoPessoa: tipo.valor ?? tipoDoc, pais: deFora ? pais : undefined,
        nomeFantasia: pNome(texto(v.nome_fantasia)), inscricaoEstadual: texto(v.inscricao_estadual),
        email: email ? padronizarEmail(email) : undefined, telefone: fones.telefone, celular: fones.celular, contato: pNome(texto(v.contato)),
        cep,
        endereco: pEnd(texto(v.endereco)), numero: texto(v.numero), complemento: pEnd(texto(v.complemento)), bairro: pEnd(texto(v.bairro)),
        cidade: pEnd(texto(v.cidade)), estado: uf.valor, segmento: seg.valor, origem: ori.valor, tabelaPrecoId: tab.valor,
        ...(razao && !texto(v.nome_fantasia) && { nomeFantasia: pNome(fantasia) }),
        observacoes,
      },
    };
  },
};

/** Quantos clientes da planilha entram inativos, para a conferência dizer antes de gravar */
export function notaClientesInativos(linhas: Pick<LinhaAnalisada, "status" | "dados">[]): string | undefined {
  const n = linhas.filter((l) => l.status === "criar" && l.dados?.inativo === true).length;
  return n ? `${n === 1 ? "1 cliente entra inativo" : `${n} clientes entram inativos`}, como no sistema anterior.` : undefined;
}

/* ───────── Unidades e contatos: ligados ao cliente pelo CNPJ/CPF ───────── */
const SIM_NAO: OpcaoRef[] = [{ valor: "sim", rotulo: "Sim", aceitos: ["s", "x", "1", "true", "verdadeiro", "principal"] }, { valor: "nao", rotulo: "Não", aceitos: ["n", "0", "false", "falso"] }];
/**
 * Como os outros sistemas chamam o documento do cliente nas planilhas ligadas a ele ("CPF/CNPJ do cliente", "CNPJ do
 * cliente"…): o cabeçalho normalizado (sem acento, minúsculas, "_" no lugar de espaço e símbolo).
 */
const APELIDOS_DOC_CLIENTE = ["cpf_cnpj_do_cliente", "cnpj_cpf_do_cliente", "cnpj_do_cliente", "cpf_do_cliente", "documento_do_cliente"];
/** A planilha do sistema anterior traz muitas vezes só o nome do cliente: a linha o acha pelo nome do cadastro */
const APELIDOS_NOME_CLIENTE = ["nome_do_cliente", "nome_cliente", "cliente", "razao_social"];
const COLUNA_CLIENTE: ColunaImportacao = {
  chave: "cnpj_cpf", titulo: "cnpj_cpf", obrig: true, ajuda: "CNPJ ou CPF de um cliente já cadastrado (importe os clientes primeiro). Sem documento: o nome do cliente.",
  exemplo: "11.222.333/0001-81", apelidos: ["cnpj", "cpf", "cpf_cnpj", "documento", "cnpj_cliente", "cpf_cnpj_cliente", "documento_cliente", ...APELIDOS_DOC_CLIENTE, ...APELIDOS_NOME_CLIENTE],
};
/** O documento sem cliente é de quem é só fornecedor? Então a mensagem diz isso (o fornecedor não vira cliente). */
function msgSoFornecedor(doc: string, ctx: ContextoImportacao): string | undefined {
  const f = ctx.mapas?.fornecedoresPorDoc?.get(doc);
  return f ? `cnpj_cpf: ${formatarDocumento(doc)} é do fornecedor “${f}”, não de um cliente.` : undefined;
}
const COLUNA_NOME_CLIENTE: ColunaImportacao = { chave: "nome_do_cliente", titulo: "nome_do_cliente", exemplo: "", apelidos: APELIDOS_NOME_CLIENTE.slice(1), ajuda: "Nome do cliente, como está no cadastro, para a linha sem CNPJ/CPF" };
/** O CNPJ/CPF da linha ou, sem ele, o do cliente com aquele nome (o nome de um cliente só). O cliente sem documento volta pelo nome */
function documentoDoClientePeloNome(v: Record<string, Celula>, ctx: ContextoImportacao, erros: string[]): string | undefined {
  const t = texto(v.cnpj_cpf) ?? texto(v.nome_do_cliente);
  if (!t || !/\p{L}{2}/u.test(t) || /^[\d.,]+E\+?\d+$/i.test(t)) return t;
  const k = chaveNome(t);
  if (ctx.mapas?.clientesNomeAmbiguos?.has(k)) { erros.push(`cnpj_cpf: há mais de um cliente com o nome “${t}”. Preencha o CNPJ ou CPF.`); return undefined; }
  if (clienteSemDocumentoPeloNome(t, ctx.mapas?.clientes)) return t;
  const doc = ctx.mapas?.clientesNome?.get(k);
  if (!doc) erros.push(`cnpj_cpf: nenhum cliente com o nome “${t}”. Importe os clientes antes ou preencha o CNPJ ou CPF.`);
  return doc;
}
/** O cliente da linha, pelo documento ou, sem ele, pelo nome (só da empresa da sessão). */
function lerCliente(linha: Record<string, Celula>, erros: string[], ctx: ContextoImportacao) {
  const antes = erros.length;
  const v = documentoDoClientePeloNome(linha, ctx, erros) ?? null;
  if (erros.length > antes) return undefined;
  // O documento de um cliente cadastrado vale como está gravado (também o antigo, com dígito que não confere)
  const cadastrado = ctx.mapas?.clientes?.get(digitos(texto(v) ?? "") || "-");
  if (cadastrado) return cadastrado;
  const semDocumento = clienteSemDocumentoPeloNome(texto(v), ctx.mapas?.clientes);
  if (semDocumento) return semDocumento;
  const doc = lerDocumento(v, erros, true);
  if (!doc) return undefined;
  const id = ctx.mapas?.clientes?.get(doc);
  if (!id) erros.push(msgSoFornecedor(doc, ctx) ?? `cnpj_cpf: nenhum cliente com o ${doc.length === 11 ? "CPF" : "CNPJ"} ${formatarDocumento(doc)} nesta empresa. Importe a planilha de clientes primeiro.`);
  return id;
}
/** O cliente da linha como a prévia mostra: o nome que a planilha traz ou, sem ele, o documento */
function clienteNaPrevia(v: Record<string, Celula>): string | undefined {
  const t = texto(v.nome_do_cliente) ?? texto(v.cnpj_cpf);
  const d = digitos(t ?? "");
  return t && !/\p{L}{2}/u.test(t) && (d.length === 11 || d.length === 14) ? formatarDocumento(d) : t;
}
/** "principal": Sim / Não / vazio (não muda). */
function lerPrincipal(v: Celula, erros: string[]) {
  const r = opcao(v, SIM_NAO, "principal");
  if (r.erro) erros.push(r.erro);
  return r.valor === undefined ? undefined : r.valor === "sim";
}
/** Duas linhas marcando "principal" para o MESMO cliente: só a 1ª vale (a outra vira erro). */
function umPrincipalPorCliente(rotulo: string) {
  return (linhas: LinhaAnalisada[]) => {
    const vistos = new Map<string, number>();
    const erros = new Map<number, string>();
    for (const l of linhas) {
      if (l.dados?.principal !== true) continue;
      const c = String(l.dados.clienteId);
      if (vistos.has(c)) erros.set(l.linha, `principal: a linha ${vistos.get(c)} já marca ${rotulo} principal deste cliente (só pode haver um).`);
      else vistos.set(c, l.linha);
    }
    return erros;
  };
}

const unidades: DefImportacao = {
  entidade: "unidades", singular: "local", plural: "locais", chaveDescricao: "nome do local no mesmo cliente",
  avisoPrevia: "Marcar um local como principal tira a marcação do anterior do mesmo cliente.",
  colunas: [
    COLUNA_CLIENTE,
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Nome do local. Mesmo nome no mesmo cliente = atualiza. O local criado junto com o cliente se chama “Principal”.", exemplo: "Bloco Cirúrgico", apelidos: ["unidade", "nome_unidade", "local", "filial", "nome_do_local"] },
    { chave: "principal", titulo: "principal", ajuda: "Sim = vira o endereço principal do cliente (só um por cliente). Não ou vazio = não muda.", exemplo: "Não", opcoes: SIM_NAO.map((o) => o.rotulo), apelidos: ["e_principal", "endereco_principal"] },
    { chave: "cep", titulo: "cep", ajuda: "CEP (8 dígitos)", exemplo: "30140-000" },
    { chave: "endereco", titulo: "endereco", ajuda: "Rua / avenida", exemplo: "Rua das Acácias", apelidos: ["logradouro", "rua"] },
    { chave: "numero", titulo: "numero", ajuda: "Número", exemplo: "140", apelidos: ["n", "num"] },
    { chave: "complemento", titulo: "complemento", ajuda: "Complemento", exemplo: "Térreo" },
    { chave: "bairro", titulo: "bairro", ajuda: "Bairro", exemplo: "Centro" },
    { chave: "cidade", titulo: "cidade", ajuda: "Cidade", exemplo: "Belo Horizonte", apelidos: ["municipio"] },
    { chave: "estado", titulo: "estado", ajuda: "UF (sigla)", exemplo: "MG", opcoes: UFS, apelidos: ["uf"] },
    { chave: "telefone", titulo: "telefone", ajuda: "Telefone do local", exemplo: "(31) 3222-1000", apelidos: ["fone"] },
    { chave: "observacoes", titulo: "observacoes", ajuda: "Observações (acesso, portaria, horário…)", exemplo: "", apelidos: ["obs", "observacao"] },
    COLUNA_ID,
  ],
  colunasLidas: [COLUNA_NOME_CLIENTE],
  linhaIgualFora: true,
  chavesQueExistem: [chaveIdQueExiste("local")],
  conferirPlanilha: umPrincipalPorCliente("o local"),
  exportar: (u) => ({
    cnpj_cpf: chaveDoClienteNaPlanilha(u.cliente as { cpfCnpj?: string; nome?: string } | undefined), nome: txt(u.nome), principal: u.principal ? "Sim" : "Não",
    cep: txt(u.cep), endereco: txt(u.logradouro), numero: txt(u.numero), complemento: txt(u.complemento), bairro: txt(u.bairro),
    cidade: txt(u.cidade), estado: txt(u.estado), telefone: txt(u.telefone), observacoes: txt(u.observacoes), id_sistema: txt(u.id),
  }),
  validar(v, ctx, atual) {
    const erros: string[] = [];
    const rotulo = texto(v.nome) ?? "";
    if (!rotulo) erros.push("nome: obrigatório.");
    else conferirNome(rotulo, erros);
    const id = lerId(v.id_sistema, erros);
    const clienteId = lerCliente(v, erros, ctx);
    // id_sistema de uma unidade de OUTRO cliente: não move unidade de cliente
    if (id && clienteId && ctx.mapas?.unidadeDoCliente?.has(id) && ctx.mapas.unidadeDoCliente.get(id) !== clienteId)
      erros.push(`id_sistema “${id}” é de um local de outro cliente. O local não muda de cliente pela planilha.`);
    const principal = lerPrincipal(v.principal, erros);
    const uf = opcao(v.estado, OPCOES_UF, "estado");
    const cep = lerCep(v.cep, uf.valor, erros);
    if (uf.erro) erros.push(uf.erro);
    // O mesmo nome ("Matriz") se repete de cliente para cliente: a prévia diz de quem é
    const naPrevia = [rotulo, clienteNaPrevia(v)].filter(Boolean).join(" — ");
    if (erros.length) return { ok: false, erros, rotulo: naPrevia };
    return {
      ok: true, rotulo: naPrevia, // Com o id_sistema e o nome de sempre, quem decide é o id (duas unidades podem ter o mesmo nome)
      chaves: [...(id ? [`id:${id}`] : []), ...(mesmoValor(v.nome, atual?.nome) ? [] : [`un:${clienteId}|${chaveNome(rotulo)}`])],
      dados: {
        clienteId, nome: padronizarEndereco(rotulo), principal,
        cep,
        logradouro: pEnd(texto(v.endereco)), numero: texto(v.numero), complemento: pEnd(texto(v.complemento)), bairro: pEnd(texto(v.bairro)),
        cidade: pEnd(texto(v.cidade)), estado: uf.valor, telefone: texto(v.telefone), observacoes: pLivre(texto(v.observacoes)),
      },
    };
  },
};

const TIPOS_CONTATO: OpcaoRef[] = Object.entries(LABELS_TIPO_CONTATO).map(([valor, rotulo]) => ({
  valor, rotulo, aceitos: valor === "OPERACIONAL" ? ["chamados", "operacao"] : valor === "DIRETORIA" ? ["diretor", "diretora", "dono", "socio"] : [],
}));
const contatos: DefImportacao = {
  entidade: "contatos", singular: "contato", plural: "contatos", chaveDescricao: "id_sistema, e-mail ou nome no mesmo cliente",
  avisoPrevia: "Marcar um contato como principal tira a marcação do principal anterior do mesmo cliente. O acesso ao portal não é criado pela planilha.",
  colunas: [
    COLUNA_CLIENTE,
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Nome da pessoa de contato", exemplo: "Marta Soares", apelidos: ["contato", "nome_contato", "responsavel"] },
    { chave: "cargo", titulo: "cargo", ajuda: "Cargo / função", exemplo: "Engenharia clínica", apelidos: ["funcao", "setor"] },
    { chave: "tipo", titulo: "tipo", ajuda: "Para que serve o contato (vazio = Outro)", exemplo: "Técnico", opcoes: TIPOS_CONTATO.map((t) => t.rotulo), apelidos: ["tipo_contato", "departamento"] },
    { chave: "email", titulo: "email", ajuda: "E-mail. Mesmo e-mail no mesmo cliente = atualiza esse contato.", exemplo: "marta@cliente.com.br", apelidos: ["e_mail"] },
    { chave: "telefone", titulo: "telefone", ajuda: "Telefone", exemplo: "(31) 3222-1000", apelidos: ["fone"] },
    { chave: "whatsapp", titulo: "whatsapp", ajuda: "WhatsApp / celular", exemplo: "(31) 99888-1000", apelidos: ["celular", "zap"] },
    { chave: "principal", titulo: "principal", ajuda: "Sim = contato principal do cliente (só um por cliente). Vazio = não muda.", exemplo: "Sim", opcoes: SIM_NAO.map((o) => o.rotulo), apelidos: ["contato_principal"] },
    COLUNA_ID,
  ],
  colunasLidas: [COLUNA_NOME_CLIENTE],
  linhaIgualFora: true,
  chavesQueExistem: [chaveIdQueExiste("contato")],
  conferirPlanilha: juntarConferencias(umPrincipalPorCliente("o contato"), emailRepetidoNaPlanilha),
  exportar: (c) => ({
    cnpj_cpf: chaveDoClienteNaPlanilha(c.cliente as { cpfCnpj?: string; nome?: string } | undefined), nome: txt(c.nome), cargo: txt(c.cargo),
    tipo: c.tipo ? LABELS_TIPO_CONTATO[c.tipo as string] ?? txt(c.tipo) : "", email: txt(c.email), telefone: txt(c.telefone),
    whatsapp: txt(c.whatsapp), principal: c.principal ? "Sim" : "Não", id_sistema: txt(c.id),
  }),
  validar(v, ctx) {
    const erros: string[] = [];
    const rotulo = texto(v.nome) ?? "";
    if (!rotulo) erros.push("nome: obrigatório.");
    else if (rotulo.length < 2) erros.push("nome: use pelo menos 2 letras.");
    else conferirNome(rotulo, erros);
    const id = lerId(v.id_sistema, erros);
    const clienteId = lerCliente(v, erros, ctx);
    if (id && clienteId && ctx.mapas?.contatoDoCliente?.has(id) && ctx.mapas.contatoDoCliente.get(id) !== clienteId)
      erros.push(`id_sistema “${id}” é de um contato de outro cliente. Um contato não muda de cliente pela planilha.`);
    const tipo = opcao(v.tipo, TIPOS_CONTATO, "tipo");
    if (tipo.erro) erros.push(tipo.erro);
    const email = texto(v.email);
    if (email && !EMAIL.test(email)) erros.push(`email: “${email}” não é um e-mail válido.`);
    const principal = lerPrincipal(v.principal, erros);
    if (erros.length) return { ok: false, erros, rotulo };
    const emailP = email ? padronizarEmail(email) : undefined;
    return {
      ok: true, rotulo,
      chaves: [...(id ? [`id:${id}`] : []), ...(emailP ? [`ctmail:${clienteId}|${emailP}`] : []), ...(id ? [] : [`ctnome:${clienteId}|${chaveNome(rotulo)}`])],
      dados: {
        clienteId, nome: padronizarNome(rotulo), cargo: pNome(texto(v.cargo)), tipo: tipo.valor, email: emailP,
        telefone: texto(v.telefone), whatsapp: texto(v.whatsapp), principal,
      },
    };
  },
};

/* ───────── Equipamentos: cliente pelo CNPJ/CPF, unidade pelo nome (vazia = a principal) ───────── */
/** Apelidos que as pessoas (e outros sistemas) usam para os tipos do Frivo */
export const APELIDOS_TIPO_EQUIPAMENTO: Record<string, string[]> = {
  AR_CONDICIONADO_SPLIT: ["split", "hi wall", "hi-wall", "hiwall", "split hi wall", "split hi-wall", "parede", "split parede", "split inverter", "hi wall inverter", "split hi wall inverter"],
  AR_CONDICIONADO_JANELA: ["janela", "acj", "ar de janela", "ar condicionado de janela", "ar-condicionado de janela", "ar condicionado janela", "ar-condicionado janela"],
  AR_CONDICIONADO_CENTRAL: ["central", "ar central"],
  AR_CONDICIONADO_PORTATIL: ["portatil", "portátil"],
  CASSETE: ["cassete", "cassette", "k7", "split cassete", "split cassette", "split k7", "cassete inverter"],
  PISO_TETO: ["piso teto", "piso-teto", "pisoteto", "piso/teto", "split piso teto", "split piso-teto", "split piso/teto"],
  VRF: ["vrf", "vrv", "vrf/vrv"],
  FANCOIL: ["fancoil", "fan coil", "fan-coil"],
  SELF_CONTAINED: ["self", "self contained", "self-contained"],
  CONDENSADORA: ["condensadora", "unidade externa", "condensador"],
  EVAPORADORA: ["evaporadora", "unidade interna", "evaporador"],
  CHILLER: ["chiller"],
  TORRE_RESFRIAMENTO: ["torre", "torre de resfriamento"],
  CAMARA_FRIA: ["camara fria", "câmara fria"],
  CAMARA_CLIMATIZADA: ["camara climatizada", "câmara climatizada"],
  REFRIGERADOR_COMERCIAL: ["refrigerador", "geladeira", "expositor"],
  CONGELADOR_COMERCIAL: ["congelador", "freezer"],
  OUTRO: ["outro", "outros"],
};
/** Gases conhecidos (o resto fica como veio): "r-410a", "410A" → "R410A" */
const FLUIDOS_CONHECIDOS = ["R22", "R410A", "R32", "R407C", "R404A", "R134a", "R290", "R600a", "R507A", "R417A", "R438A", "R454B"];
export function normalizarFluido(t: string | undefined): string | undefined {
  if (!t) return undefined;
  const k = t.replace(/[\s-]/g, "").toUpperCase().replace(/^(\d)/, "R$1");
  return FLUIDOS_CONHECIDOS.find((f) => f.toUpperCase() === k) ?? t.trim();
}
/** "220", "220v", "220 V" → "220V"; o resto (ex.: "220/380") fica como veio */
export function normalizarTensao(t: string | undefined): string | undefined {
  if (!t) return undefined;
  const m = t.trim().match(/^(\d{2,3})\s*v?$/i);
  return m ? `${m[1]}V` : t.trim();
}
const formatarBtu = (n: number) => `${Math.round(n).toLocaleString("pt-BR")} BTU/h`;
const formatarTr = (n: number) => `${String(Math.round(n * 100) / 100).replace(".", ",")} TR`;
/**
 * Capacidade no formato do cadastro ("12.000 BTU/h", "5 TR", "10 HP", "28 kW"): "12000", "12.000 btu", "36.000 BTUs",
 * "5 TR", "7,5 tr". Número sem unidade: de 1.000 para cima é BTU/h; abaixo, não dá para saber → erro.
 */
export function lerCapacidade(v: Celula): { valor?: string; erro?: string } {
  if (v == null || (typeof v === "string" && !v.trim())) return {};
  if (typeof v === "number") return v >= 1000 ? { valor: formatarBtu(v) } : { erro: `capacidade: “${v}” sem unidade. Escreva BTU, TR, HP ou kW (ex.: 12.000 BTU, 5 TR, 10 HP).` };
  const t = String(v).trim();
  const m = t.match(/^([\d.,\s]+?)\s*(btu\/?h?|btus|tr|ton|toneladas?|hp|kw)?\.?$/i);
  const n = m ? numero(m[1].replace(/\s/g, "")) : undefined;
  if (!m || n === undefined || Number.isNaN(n) || n <= 0) return { erro: `capacidade: “${t}” não é uma capacidade (ex.: 12.000 BTU, 5 TR, 10 HP).` };
  const un = (m[2] ?? "").toLowerCase();
  if (un.startsWith("btu")) return { valor: formatarBtu(n) };
  // VRF: a etiqueta traz HP ou kW, e o cadastro guarda como veio (não há conversão única para BTU)
  if (un === "hp" || un === "kw") return { valor: `${String(n).replace(".", ",")} ${un === "hp" ? "HP" : "kW"}` };
  if (un) return { valor: formatarTr(n) };
  return n >= 1000 ? { valor: formatarBtu(n) } : { erro: `capacidade: “${t}” sem unidade. Escreva BTU, TR, HP ou kW (ex.: 12.000 BTU, 5 TR, 10 HP).` };
}
/** Série e patrimônio/TAG comparados sem espaços, hífens, pontos, barras e maiúsculas ("LGX-0001" = "lgx 0001") */
export const chaveCodigo = (t: string) => t.replace(/[\s\-./_]+/g, "").toUpperCase();
/** "Mesmo equipamento?" quando não há série nem patrimônio: cliente + unidade + marca + modelo + capacidade */
export const chaveParecido = (clienteId: string, unidadeId: string, marca: string, modelo: string, capacidade?: string | null) =>
  `${clienteId}|${unidadeId}|${chaveNome(marca)}|${chaveNome(modelo)}|${chaveNome(capacidade ?? "")}`;
/** Na planilha de produtos: a categoria que a importação vai criar */
const avisoCategoriaNova = (nome: string) => `categoria “${nome}” não existe: será criada.`;
/** A categoria nova avisa só na primeira linha dela: em 300 produtos, 11 avisos e não 300. Na gravação, sai de todas: o resultado já lista as criadas */
export function umAvisoPorCategoria(linhas: LinhaAnalisada[], sobra = 1) {
  const vistas = new Map<string, number>();
  for (const l of linhas) {
    const nova = l.dados?.categoriaNova as string | undefined;
    if (!nova) continue;
    const n = (vistas.get(chaveNome(nova)) ?? 0) + 1;
    vistas.set(chaveNome(nova), n);
    if (n <= sobra) continue;
    const outros = l.avisos?.filter((a) => a !== avisoCategoriaNova(nova)) ?? [];
    l.avisos = outros.length ? outros : undefined;
  }
}
const livre = (v: Celula) => { const t = texto(v); return t ? apararTextoLivre(t) : undefined; };

/** A data do cadastro como a planilha a mostra e a lê de volta: dd/mm/aaaa */
const diaBR = (v: unknown) => (v ? new Date(v as string | Date).toISOString().slice(0, 10).split("-").reverse().join("/") : "");

const equipamentos: DefImportacao = {
  entidade: "equipamentos", singular: "equipamento", plural: "equipamentos", chaveDescricao: "id_sistema, nº de série ou patrimônio/TAG",
  avisoPrevia: "Sem nº de série nem patrimônio/TAG, a linha entra com aviso: reimportar a mesma planilha criaria de novo. Os possíveis duplicados (mesmo cliente, local, marca, modelo e capacidade) aparecem para revisão.",
  colunas: [
    COLUNA_CLIENTE,
    { chave: "unidade", titulo: "unidade", ajuda: "Nome do local do cliente. Vazio = o local principal no equipamento novo; no que já existe, não muda. Precisa já existir (importe os locais antes).", exemplo: "", apelidos: ["nome_unidade", "local_de_atendimento", "filial", "nome_do_local", "local"] },
    { chave: "tipo", titulo: "tipo", ajuda: "Tipo do equipamento (split, cassete, piso-teto, VRF…). Vazio = Outro, ao criar.", exemplo: "Split Hi-Wall (parede)", apelidos: ["tipo_equipamento", "categoria", "tipo_de_equipamento", "tipo_do_equipamento"] },
    { chave: "marca", titulo: "marca", ajuda: "Marca / fabricante. Vazia no equipamento novo: completar na visita", exemplo: "LG", apelidos: ["fabricante"] },
    { chave: "modelo", titulo: "modelo", ajuda: "Modelo. Vazio no equipamento novo: completar na visita", exemplo: "S4-Q12JA3WF" },
    { chave: "capacidade", titulo: "capacidade", ajuda: "Com a unidade: 12.000 BTU, 5 TR, 10 HP ou 28 kW (só o número, de 1.000 para cima, é BTU)", exemplo: "12.000 BTU", apelidos: ["btu", "btus", "capacidade_btu", "potencia_btu", "tr"] },
    { chave: "fluido", titulo: "fluido", ajuda: "Fluido refrigerante (R410A, R32, R22…)", exemplo: "R410A", apelidos: ["gas", "gas_refrigerante", "refrigerante"] },
    { chave: "tensao", titulo: "tensao", ajuda: "Tensão (127V, 220V, 380V…)", exemplo: "220V", apelidos: ["voltagem", "tensao_v"] },
    { chave: "ambiente", titulo: "ambiente", ajuda: "Onde fica: sala, recepção, CPD…", exemplo: "Recepção", apelidos: ["sala", "localizacao", "local", "ambiente_local"] },
    { chave: "setor", titulo: "setor", ajuda: "Andar, bloco, setor", exemplo: "Térreo", apelidos: ["andar", "bloco", "pavimento"] },
    { chave: "numero_serie", titulo: "numero_serie", ajuda: "Nº de série (chave para não duplicar)", exemplo: "LGX-0001", apelidos: ["serie", "n_serie", "no_de_serie", "n_de_serie", "numero_de_serie", "serial"] },
    { chave: "patrimonio", titulo: "patrimonio", ajuda: "Patrimônio ou TAG / etiqueta do cliente (chave quando não há nº de série)", exemplo: "", apelidos: ["tag", "etiqueta", "patrimonio_tag", "codigo_patrimonio", "tag_patrimonio"] },
    { chave: "data_instalacao", tipo: "data", titulo: "data_instalacao", ajuda: "Data da instalação (dd/mm/aaaa)", exemplo: "10/03/2025", apelidos: ["instalacao", "data_de_instalacao", "data_da_instalacao", "instalado_em"] },
    { chave: "garantia_inicio", tipo: "data", titulo: "garantia_inicio", ajuda: "Início da garantia (dd/mm/aaaa)", exemplo: "10/03/2025", apelidos: ["inicio_da_garantia", "inicio_garantia", "garantia_de"] },
    { chave: "garantia_fim", tipo: "data", titulo: "garantia_fim", ajuda: "Fim da garantia (dd/mm/aaaa)", exemplo: "10/03/2026", apelidos: ["fim_da_garantia", "fim_garantia", "garantia_ate", "garantia", "validade_da_garantia", "vencimento_da_garantia"] },
    { chave: "nome", titulo: "nome", ajuda: "Apelido do equipamento (opcional)", exemplo: "", apelidos: ["identificacao", "descricao"] },
    { chave: "observacoes", titulo: "observacoes", ajuda: "Observações", exemplo: "", apelidos: ["obs", "observacao"] },
    COLUNA_ID,
  ],
  colunasLidas: [COLUNA_NOME_CLIENTE],
  linhaIgualFora: true,
  chavesQueExistem: [chaveIdQueExiste("equipamento")],
  avisarPlanilha(linhas) {
    // Duas linhas SEM chave e iguais: pode ser o mesmo equipamento duas vezes (ou dois iguais na sala)
    const vistos = new Map<string, number>();
    const avisos = new Map<number, string>();
    for (const l of linhas) {
      const d = l.dados;
      if (!d || d.semChave !== true) continue;
      const k = chaveParecido(String(d.clienteId), String(d.unidadeId), String(d.marca ?? ""), String(d.modelo ?? ""), d.capacidade as string | undefined);
      if (vistos.has(k)) avisos.set(l.linha, `Igual à linha ${vistos.get(k)} (mesmo cliente, local, marca, modelo e capacidade): confira se não é o mesmo equipamento.`);
      else vistos.set(k, l.linha);
    }
    return avisos;
  },
  exportar: (e, refs) => {
    const u = e.unidade as { nome?: string; principal?: boolean; cliente?: { cpfCnpj?: string; nome?: string } } | undefined;
    return {
      cnpj_cpf: chaveDoClienteNaPlanilha(u?.cliente), unidade: u?.principal ? "" : txt(u?.nome),
      tipo: nomeLigado(e.tipoEquipamento) || (e.tipoEquipamentoId ? rotuloDe(refs.tipo ?? [], `c:${e.tipoEquipamentoId}`) : undefined) || (LABELS_TIPO_EQUIPAMENTO[e.tipo as string] ?? txt(e.tipo)),
      marca: txt(e.marca), modelo: txt(e.modelo), capacidade: txt(e.capacidade), fluido: txt(e.fluido), tensao: txt(e.tensao),
      ambiente: txt(e.localizacao), setor: txt(e.setor), numero_serie: txt(e.numeroSerie), patrimonio: txt(e.patrimonio),
      data_instalacao: diaBR(e.dataInstalacao), garantia_inicio: diaBR(e.garantiaInicio), garantia_fim: diaBR(e.garantiaAte),
      nome: txt(e.nome), observacoes: txt(e.observacoes), id_sistema: txt(e.id),
    };
  },
  validar(v, ctx) {
    const erros: string[] = [];
    const avisos: string[] = [];
    const marca = livre(v.marca);
    const modelo = livre(v.modelo);
    const ambiente = livre(v.ambiente);
    const rotulo = [marca, modelo].filter(Boolean).join(" ") + (ambiente ? ` — ${ambiente}` : "") || texto(v.tipo) || "";
    const id = lerId(v.id_sistema, erros);
    const clienteId = lerCliente(v, erros, ctx);
    const serie = texto(v.numero_serie);
    const patrimonio = texto(v.patrimonio);
    const jaCadastrado = [id && `id:${id}`, serie && `serie:${chaveCodigo(serie)}`, patrimonio && `pat:${chaveCodigo(patrimonio)}`]
      .map((k) => (k ? ctx.existentes.get(k) : undefined)).find(Boolean);
    // Unidade pelo nome no cliente; vazia = a principal no equipamento novo, e a unidade dele no que já existe (vazio não muda)
    const nomeUnidade = texto(v.unidade);
    let unidadeId = !nomeUnidade && jaCadastrado && ctx.mapas?.equipamentoDoCliente?.get(jaCadastrado) === clienteId ? ctx.mapas?.unidadeDoEquipamento?.get(jaCadastrado) : undefined;
    if (clienteId && !unidadeId) {
      unidadeId = ctx.mapas?.unidades?.get(nomeUnidade ? `${clienteId}|${chaveNome(nomeUnidade)}` : `${clienteId}|*principal`);
      if (!unidadeId)
        erros.push(nomeUnidade
          ? `unidade: “${nomeUnidade}” não existe neste cliente. Importe a planilha de locais antes (ou deixe vazio para o local principal).`
          : "unidade: este cliente não tem local principal. Informe o nome do local.");
    }
    const tipo = opcao(v.tipo, ctx.refs.tipo ?? [], "tipo");
    if (tipo.erro) erros.push(`${tipo.erro} Outro tipo se cadastra em Configurações › Tipos de equipamento.`);
    const cap = lerCapacidade(v.capacidade);
    if (cap.erro) erros.push(cap.erro);
    // "03/2020": o sistema anterior guardava só o mês. Vale o dia 1, com aviso
    const soMes = mesEAno(v.data_instalacao);
    if (soMes) avisos.push(`Instalação em ${texto(v.data_instalacao)}, sem o dia: entra como ${diaBR(soMes)}.`);
    const dataInstalacao = soMes ?? lerData(v.data_instalacao, "data_instalacao", erros);
    const garantiaInicio = lerData(v.garantia_inicio, "garantia_inicio", erros);
    const garantiaAte = lerData(v.garantia_fim, "garantia_fim", erros);
    if (garantiaInicio && garantiaAte && garantiaInicio > garantiaAte) erros.push("garantia_inicio: deve ser anterior ao fim da garantia.");
    // Cada chave com o que a pessoa DIGITOU (as mensagens mostram o valor dela, não o normalizado)
    const digitado: [string, string][] = [...(id ? [[`id:${id}`, id] as [string, string]] : []), ...(serie ? [[`serie:${chaveCodigo(serie)}`, serie] as [string, string]] : []), ...(patrimonio ? [[`pat:${chaveCodigo(patrimonio)}`, patrimonio] as [string, string]] : [])];
    // Série/patrimônio que já está em MAIS de um equipamento: não dá para saber qual atualizar
    // (com o id_sistema na linha, é ele que decide)
    if (!id)
      for (const [k, valor] of digitado) {
        const n = ctx.mapas?.ambiguas?.get(k);
        if (n) erros.push(`${k.startsWith("serie:") ? "numero_serie" : "patrimonio"}: “${valor}” já está em ${n} equipamentos desta empresa. Baixe a planilha de equipamentos e use o id_sistema.`);
      }
    // Casou com um equipamento de OUTRO cliente: um equipamento não muda de cliente pela planilha
    if (clienteId)
      for (const [k, valor] of digitado) {
        const eq = ctx.existentes.get(k);
        const dono = eq ? ctx.mapas?.equipamentoDoCliente?.get(eq) : undefined;
        if (dono && dono !== clienteId) {
          erros.push(`${tipoChave(k)} “${valor}” é de um equipamento de outro cliente. Um equipamento não muda de cliente pela planilha.`);
          break;
        }
      }
    if (erros.length) return { ok: false, erros, rotulo };
    // Com o id_sistema, série/TAG que já é repetida no cadastro não serve de chave (nem para "repete a linha")
    const chaves = digitado.filter(([k]) => !(id && ctx.mapas?.ambiguas?.has(k))).map(([k]) => k);
    const semChave = chaves.length === 0;
    if (!texto(v.tipo) && !jaCadastrado) avisos.push("tipo vazio: se o equipamento for novo, entra como “Outro”.");
    const incompleto = [!marca && "marca", !modelo && "modelo"].filter(Boolean).join(" e ");
    if (incompleto && !jaCadastrado) avisos.push(`Sem ${incompleto}: completar na visita.`);
    if (semChave) {
      avisos.push("Sem nº de série nem patrimônio/TAG: reimportar esta linha cria outro equipamento.");
      const parecidos = ctx.mapas?.parecidos?.get(chaveParecido(clienteId!, unidadeId!, marca ?? "", modelo ?? "", cap.valor));
      if (parecidos) avisos.push(`Possível repetido, já cadastrado neste local: ${parecidos}.`);
    }
    return {
      ok: true, rotulo, chaves, avisos,
      dados: {
        clienteId, unidadeId, semChave, tipoRef: tipo.valor, marca, modelo, capacidade: cap.valor,
        fluido: normalizarFluido(texto(v.fluido)), tensao: normalizarTensao(texto(v.tensao)),
        localizacao: ambiente, setor: livre(v.setor), numeroSerie: serie, patrimonio, nome: livre(v.nome), observacoes: pLivre(texto(v.observacoes)),
        dataInstalacao, garantiaInicio, garantiaAte,
      },
    };
  },
};

/** O que o cadastro do fornecedor guarda além do formulário curto (lib/cadastros/registro): a gravação copia só estes */
export const CAMPOS_FISCAIS_FORNECEDOR = ["razaoSocial", "inscricaoEstadual", "cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado"] as const;

/* ───────── Fornecedores (dedup por id_sistema, CNPJ/CPF; sem nenhum dos dois, pelo nome) ───────── */
const fornecedores: DefImportacao = {
  entidade: "fornecedores", singular: "fornecedor", plural: "fornecedores", chaveDescricao: "id_sistema ou CNPJ/CPF; sem documento, o nome",
  colunas: [
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Nome / razão social", exemplo: "Frigelar Distribuidora", apelidos: ["fornecedor", "nome_do_fornecedor", "nome_fornecedor", "nome_razao_social", "razao_social"] },
    { chave: "cnpj_cpf", titulo: "cnpj_cpf", ajuda: "CNPJ ou CPF (chave para não duplicar; sem ele, vale o nome)", exemplo: "11.444.777/0001-61", apelidos: ["cnpj", "cpf", "cpf_cnpj", "documento"] },
    { chave: "telefone", titulo: "telefone", ajuda: "Telefone", exemplo: "(11) 3333-4444", apelidos: ["fone", "telefone_comercial", "telefone_fixo", "telefone_1", "celular", "telefone_celular"] },
    { chave: "email", titulo: "email", ajuda: "E-mail", exemplo: "vendas@frigelar.com.br", apelidos: ["e_mail"] },
    { chave: "razao_social", titulo: "razao_social", ajuda: "Razão social, quando é diferente do nome. Vazio = não muda.", exemplo: "" },
    { chave: "inscricao_estadual", titulo: "inscricao_estadual", ajuda: "Inscrição estadual", exemplo: "", apelidos: ["ie"] },
    { chave: "cep", titulo: "cep", ajuda: "CEP (8 dígitos)", exemplo: "01310-100" },
    { chave: "endereco", titulo: "endereco", ajuda: "Rua / avenida", exemplo: "Avenida das Indústrias", apelidos: ["logradouro", "rua"] },
    { chave: "numero", titulo: "numero", ajuda: "Número", exemplo: "500", apelidos: ["n", "num"] },
    { chave: "complemento", titulo: "complemento", ajuda: "Complemento", exemplo: "" },
    { chave: "bairro", titulo: "bairro", ajuda: "Bairro", exemplo: "Centro" },
    { chave: "cidade", titulo: "cidade", ajuda: "Cidade", exemplo: "São Paulo", apelidos: ["municipio"] },
    { chave: "estado", titulo: "estado", ajuda: "UF (sigla)", exemplo: "SP", opcoes: UFS, apelidos: ["uf"] },
    { chave: "observacoes", titulo: "observacoes", ajuda: "Observações", exemplo: "Fluido refrigerante e peças", apelidos: ["obs", "observacao"] },
    COLUNA_ID,
  ],
  colunasLidas: [COLUNA_PERFIL("fornecedor"), COLUNA_SITUACAO],
  linhaIgualFora: true,
  chavesQueExistem: [chaveIdQueExiste("fornecedor")],
  exportar: (f) => ({
    nome: txt(f.nome), cnpj_cpf: f.documento ? formatarDocumento(String(f.documento)) : "", telefone: txt(f.telefone), email: txt(f.email),
    razao_social: txt(f.razaoSocial), inscricao_estadual: txt(f.inscricaoEstadual), cep: txt(f.cep), endereco: txt(f.endereco), numero: txt(f.numero),
    complemento: txt(f.complemento), bairro: txt(f.bairro), cidade: txt(f.cidade), estado: txt(f.estado), observacoes: txt(f.observacoes), id_sistema: txt(f.id),
  }),
  validar(v, ctx) {
    const erros: string[] = [];
    const rotulo = texto(v.nome) ?? "";
    const perfil = perfilDaLinha(v, erros);
    if (perfil === "CLIENTE") return { ok: false, rotulo, erros: ["A coluna perfil diz Cliente: não entra como fornecedor."], fora: true };
    if (perfil === "OUTRO") return { ok: false, rotulo, erros: [`Não é fornecedor (perfil “${texto(v.perfil)}”): não entra como fornecedor.`], fora: true };
    if (!rotulo) erros.push("nome: obrigatório.");
    else conferirNome(rotulo, erros);
    const id = lerId(v.id_sistema, erros);
    const doc = lerDocumento(v.cnpj_cpf, erros, false);
    const { email, outros } = lerEmails(v.email, erros);
    const uf = opcao(v.estado, OPCOES_UF, "estado");
    const cep = lerCep(v.cep, uf.valor, erros);
    if (uf.erro) erros.push(uf.erro);
    // Sem id nem documento, o nome é a chave (como sempre foi)
    const chaves = [...(id ? [`id:${id}`] : []), ...(doc ? [`doc:${doc}`] : []), ...(!id && !doc ? [`nome:${chaveNome(rotulo)}`] : [])];
    const existe = chaves.some((k) => ctx.existentes.has(k));
    const avisos: string[] = [];
    const comEmails = guardarOutrosEmails(outros, existe, texto(v.observacoes), avisos);
    const [telefone, ...fones] = telefonesDaCelula(texto(v.telefone));
    if (fones.length) avisos.push(`telefone: fica o primeiro número. ${existe ? "Fora do cadastro" : "Nas observações"}: ${fones.join(", ")}.`);
    const observacoes = fones.length && !existe ? [comEmails, `Outros telefones: ${fones.join(", ")}`].filter(Boolean).join("\n") : comEmails;
    if (!existe && inativoNaOrigem(v)) avisos.push(AVISO_INATIVO);
    const r = validarPeloCadastro(CADASTROS.fornecedores, {
      nome: rotulo || undefined, documento: doc, telefone, email: email?.toLowerCase(), observacoes,
    }, erros, rotulo, chaves, ctx);
    if (!r.ok) return r;
    // O mesmo CNPJ/CPF já é cliente: fica um cadastro só, com as duas etiquetas
    const clienteId = !existe && doc ? ctx.mapas?.clientesPorDoc?.get(doc) : undefined;
    if (clienteId) avisos.push(`Já é o cliente “${ctx.mapas?.nomesPorCliente?.get(clienteId)}”: fica um cadastro só, como Cliente e fornecedor.`);
    const razao = texto(v.razao_social);
    // Igual ao nome não é outra informação: a razão social fica vazia, como na tela
    const endereco = {
      razaoSocial: razao && chaveNome(razao) !== chaveNome(rotulo) ? padronizarNome(razao) : undefined, inscricaoEstadual: texto(v.inscricao_estadual), cep, endereco: pEnd(texto(v.endereco)),
      numero: texto(v.numero), complemento: pEnd(texto(v.complemento)), bairro: pEnd(texto(v.bairro)), cidade: pEnd(texto(v.cidade)), estado: uf.valor,
    };
    return { ...r, dados: { ...r.dados, ...endereco, clienteId }, ...(avisos.length > 0 && { avisos }) };
  },
};

/* ───────── Serviços e produtos (dedup por id_sistema, código; sem nenhum dos dois, pelo nome) ───────── */
/**
 * Código como chave: com ele (ou o id_sistema), editar o NOME na planilha atualiza o mesmo cadastro —
 * pelo nome, a linha viraria um cadastro novo. Sem código e sem id, vale o nome (como sempre foi).
 */
function chavesItem(id: string | undefined, cod: string | number | null | undefined, rotulo: string) {
  return [...(id ? [`id:${id}`] : []), ...(cod != null ? [`cod:${cod}`] : []), ...(!id && cod == null ? [`nome:${chaveNome(rotulo)}`] : [])];
}

/** A coluna de custo só existe na planilha de quem vê o custo de compra */
const veCusto = (permitido: (m: string, a: Acao) => boolean, papel?: string) => papel !== "TECNICO" && podeVerCustoDeCompra(permitido);

/** O Tipo do serviço na planilha, com os nomes que o Conta Azul e outras planilhas usam */
export const OPCOES_TIPO_SERVICO: OpcaoRef[] = [
  { valor: "PRESTADO", rotulo: LABEL_TIPO_SERVICO.PRESTADO, aceitos: ["prestados", "servico prestado", "venda"] },
  { valor: "TOMADO", rotulo: LABEL_TIPO_SERVICO.TOMADO, aceitos: ["tomados", "servico tomado", "contratado", "terceiros"] },
  { valor: "AMBOS", rotulo: LABEL_TIPO_SERVICO.AMBOS, aceitos: ["ambos", "os dois", "prestados e tomados", "prestado/tomado"] },
];

/** Como outros sistemas chamam a unidade do serviço cobrado por vez */
const UNIDADES_POR_VEZ = /^(mes|mensal|servicos?|serv|srv|sv|visitas?|diarias?|dia|verba|vb|global|gl)\.?$/;
const servicos: DefImportacao = {
  entidade: "servicos", singular: "serviço", plural: "serviços", chaveDescricao: "id_sistema ou código; sem código, o nome",
  colunas: [
    { chave: "codigo", titulo: "codigo", ajuda: "Código do serviço (letras e números, ex.: LIMP01). Já existe = atualiza esse serviço; novo = cria com ele; vazio = gerado pelo nome.", exemplo: "", apelidos: ["cod", "codigo_servico_interno"] },
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Nome do serviço", exemplo: "Manutenção preventiva split", apelidos: ["servico", "descricao_do_servico", "nome_do_servico", "nome_servico"] },
    { chave: "descricao", titulo: "descricao", ajuda: "Descrição", exemplo: "Limpeza de filtros e serpentina" },
    { chave: "unidade", titulo: "unidade", ajuda: "Unidade de cobrança (vazio = un)", exemplo: "un", opcoes: UNIDADES_SERVICO.map((u) => u.rotulo), apelidos: ["un", "und"] },
    { chave: "valor_padrao", tipo: "valor", titulo: "valor_padrao", ajuda: "Valor em R$ (ex.: 250,00)", exemplo: "250,00", apelidos: ["valor", "preco", "preco_padrao", ...APELIDOS_PRECO_VENDA] },
    { chave: "tipo", titulo: "tipo", ajuda: "Prestado (vendido pela empresa), Tomado (contratado de terceiros) ou Prestado e tomado. Vazio = Prestado no serviço novo.", exemplo: "Prestado", opcoes: OPCOES_TIPO_SERVICO.map((o) => o.rotulo), apelidos: ["tipo_do_servico", "tipo_servico"] },
    { chave: "valor_custo", tipo: "valor", titulo: "valor_custo", ajuda: "Opcional: valor de custo em R$ (ex.: 120,00)", exemplo: "120,00", apelidos: ["custo", "custo_r", "preco_custo", "preco_de_custo", "valor_de_custo", "valor_de_custo_r"], restrita: veCusto },
    { chave: "codigo_municipal", titulo: "codigo_municipal", ajuda: "Código de tributação na prefeitura (NFS-e). Dado fiscal: exige a permissão Financeiro › Fiscal (NFS-e)", exemplo: "", apelidos: ["codigo_servico", "codigo_do_servico_municipal", "codigo_de_servico_municipal"] },
    { chave: "codigo_lc116", titulo: "codigo_lc116", ajuda: "Item da LC 116 (ex.: 14.01). Dado fiscal: exige a permissão Financeiro › Fiscal (NFS-e)", exemplo: "14.01", apelidos: ["lc116", "item_lc116"] },
    { chave: "aliquota_iss", titulo: "aliquota_iss", ajuda: "Alíquota de ISS em % (0 a 100). Dado fiscal: exige a permissão Financeiro › Fiscal (NFS-e)", exemplo: "5", apelidos: ["iss"] },
    COLUNA_ID,
  ],
  colunasLidas: [COLUNA_SITUACAO],
  linhaIgualFora: true,
  chavesQueExistem: [chaveIdQueExiste("serviço")],
  exportar: (s) => ({
    codigo: txt(s.codigo), nome: txt(s.nome), descricao: txt(s.descricao), unidade: rotuloDe(UNIDADES_SERVICO, s.unidade),
    valor_padrao: num(s.valorPadrao, 2), tipo: rotuloDe(OPCOES_TIPO_SERVICO, s.tipo), valor_custo: num(s.valorCusto, 2), codigo_municipal: txt(s.codigoMunicipal), codigo_lc116: txt(s.codigoLc116),
    aliquota_iss: num(s.aliquotaISS), id_sistema: txt(s.id),
  }),
  validar(v, ctx) {
    const erros: string[] = [];
    const rotulo = texto(v.nome) ?? "";
    if (!rotulo) erros.push("nome: obrigatório.");
    else conferirNome(rotulo, erros);
    const id = lerId(v.id_sistema, erros);
    const cod = normalizarCodigoServico(texto(v.codigo));
    if (cod.erro) erros.push(`codigo: ${cod.erro}`);
    const un = opcao(v.unidade, UNIDADES_SERVICO, "unidade");
    // "Mês", "Serviço", "Visita": o serviço vendido por vez. O Frivo tem Unidade para isso, e a linha avisa
    const porVez = !!un.erro && UNIDADES_POR_VEZ.test(chaveNome(texto(v.unidade)!));
    if (un.erro && !porVez) erros.push(un.erro);
    const tipo = opcao(v.tipo, OPCOES_TIPO_SERVICO, "tipo");
    if (tipo.erro) erros.push(tipo.erro);
    const valor = lerNumero(v.valor_padrao, "valor_padrao", erros);
    const custo = lerNumero(v.valor_custo, "valor_custo", erros);
    const iss = lerNumero(v.aliquota_iss, "aliquota_iss", erros);
    const chaves = chavesItem(id, cod.codigo, rotulo);
    const r = validarPeloCadastro(CADASTROS.servicos, {
      codigo: cod.codigo ?? undefined, nome: rotulo || undefined, descricao: texto(v.descricao), unidade: porVez ? "un" : un.valor, valorPadrao: valor, tipo: tipo.valor, valorCusto: custo,
      codigoMunicipal: texto(v.codigo_municipal), codigoLc116: texto(v.codigo_lc116), aliquotaISS: iss,
    }, erros, rotulo, chaves, ctx);
    const avisos = [
      ...(porVez ? [`Unidade “${texto(v.unidade)}” entra como Unidade (un).`] : []),
      ...(inativoNaOrigem(v) && !chaves.some((k) => ctx.existentes.has(k)) ? [AVISO_INATIVO] : []),
    ];
    return r.ok && avisos.length ? { ...r, avisos } : r;
  },
};

/** "Orçamento E": o Uso do produto na planilha (Material | Peça), com os nomes que a gente encontra por aí */
export const OPCOES_USO_PRODUTO: OpcaoRef[] = [
  { valor: "MATERIAL", rotulo: "Material", aceitos: ["consumo", "material de consumo", "incluso", "incluso no servico", "insumo", "material de instalacao"] },
  { valor: "PECA", rotulo: "Peça", aceitos: ["peca", "pecas", "peca de reposicao", "venda a parte", "vendida a parte", "produto", "revenda"] },
];

/** NF-e de produto (PR6): as colunas fiscais da planilha de produtos. Alterar exige Financeiro › Fiscal, como na tela. */
const FISCAL_PLANILHA = "Dado fiscal: exige a permissão Financeiro › Fiscal (NFS-e).";
export const COLUNAS_FISCAIS_PRODUTO: ColunaImportacao[] = [
  { chave: "ncm", titulo: "ncm", ajuda: `NCM com 8 dígitos (com ou sem pontos). Sem ele o produto não sai na NF-e. ${FISCAL_PLANILHA}`, exemplo: "8415.10.11", apelidos: ["codigo_ncm", "ncm_sh", "classificacao_fiscal"] },
  { chave: "cest", titulo: "cest", ajuda: `CEST com 7 dígitos, só para mercadoria com substituição tributária. ${FISCAL_PLANILHA}`, exemplo: "", apelidos: ["codigo_cest"] },
  { chave: "origem", titulo: "origem", ajuda: `Origem da mercadoria, de 0 a 8 (0 = Nacional; aceita também "0 - Nacional"). Vazio na NF-e = 0. ${FISCAL_PLANILHA}`, exemplo: "0", apelidos: ["origem_mercadoria", "origem_da_mercadoria", "procedencia"] },
  { chave: "unidade_tributavel", titulo: "unidade_tributavel", ajuda: `Unidade tributável (ex.: UN, KG). Vazio na NF-e = a unidade do produto. ${FISCAL_PLANILHA}`, exemplo: "UN", apelidos: ["unidade_tributaria", "un_tributavel", "utrib"] },
  { chave: "ean", titulo: "ean", ajuda: `Código de barras (EAN/GTIN), opcional. Vazio na NF-e = SEM GTIN.`, exemplo: "", apelidos: ["gtin", "codigo_barras", "codigo_de_barras", "ean13", "codigo_ean", "ean_gtin", "codigo_de_barras_ean"] },
];

/** "0", "0 - Nacional", "0 – Nacional" ou "Nacional" → "0"; vazio = não muda */
export function lerOrigemMercadoria(v: Celula): { valor?: string; erro?: string } {
  const t = texto(v);
  if (!t) return {};
  const m = /^\s*(\d)(?:\s*[-–—.:)]|\s|$)/.exec(t);
  if (m && ORIGEM_MERCADORIA[m[1]]) return { valor: m[1] };
  const porNome = Object.entries(ORIGEM_MERCADORIA).find(([, nome]) => chaveNome(nome) === chaveNome(t));
  return porNome ? { valor: porNome[0] } : { erro: `origem: “${t}” não é uma origem da mercadoria (de 0 a 8).` };
}

const produtos: DefImportacao = {
  entidade: "produtos", singular: "produto", plural: "produtos", chaveDescricao: "id_sistema ou código; sem código, o nome",
  colunas: [
    { chave: "codigo", titulo: "codigo", ajuda: "Código do produto (número). Vazio = produto novo, o sistema gera o código. Preenchido = atualiza o produto com esse código.", exemplo: "", apelidos: ["cod", "codigo_produto"] },
    { chave: "sku", titulo: "sku", ajuda: "Código (SKU) da empresa para o produto, com letras ou números. Um só por produto. Vazio = não muda.", exemplo: "GAS-R410A", apelidos: ["codigo_sku", "referencia", "ref", "codigo_do_produto"] },
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Nome do produto", exemplo: "Fluido R410A cilindro 11 kg", apelidos: ["produto", "nome_do_produto", "nome_produto", "descricao", "descricao_do_produto"] },
    { chave: "descricao", titulo: "descricao", ajuda: "Descrição", exemplo: "Fluido refrigerante" },
    { chave: "unidade", titulo: "unidade", ajuda: "Unidade (vazio = un)", exemplo: "kg", opcoes: UNIDADES_PRODUTO.map((u) => u.rotulo), apelidos: ["un", "und", "unid", "unidade_de_medida", "unidade_medida"] },
    { chave: "valor_padrao", tipo: "valor", titulo: "valor_padrao", ajuda: "Valor em R$ (ex.: 1.250,00)", exemplo: "890,00", apelidos: ["valor", "preco", "preco_padrao", ...APELIDOS_PRECO_VENDA] },
    // "Estoque" sozinho, na planilha do sistema anterior, é o SALDO (vai na planilha de estoque), não o mínimo
    { chave: "estoque_minimo", titulo: "estoque_minimo", ajuda: "Estoque mínimo (número inteiro)", exemplo: "5", apelidos: ["minimo", "estoque_min", "qtd_minima", "quantidade_minima"] },
    { chave: "estoque_maximo", titulo: "estoque_maximo", ajuda: "Estoque máximo (número inteiro): a sugestão de compra completa até ele. Vazio = não muda.", exemplo: "20", apelidos: ["maximo", "estoque_max", "qtd_maxima", "quantidade_maxima"] },
    { chave: "uso", titulo: "uso", ajuda: "Material (consumo do serviço; a cobrança segue Configurações › Orçamento) ou Peça (vendida à parte). Vazio: produto novo vira Material; o que já existe não muda.", exemplo: "Material", opcoes: OPCOES_USO_PRODUTO.map((o) => o.rotulo), apelidos: ["tipo_uso", "uso_produto", "classificacao", "aplicacao"] },
    { chave: "categoria", titulo: "categoria", ajuda: "Categoria de produto (Estoque › Categorias de produto). Se não existir, é criada e aparece no resultado para revisar. Vazio = não muda.", exemplo: "Fluidos refrigerantes", apelidos: ["categoria_do_produto", "categoria_produto", "categoria_de_produto"] },
    // ANOTAÇÕES 02/12 (Estoque): texto livre; vazio = não muda o que já está no cadastro
    { chave: "local_estoque", titulo: "local_estoque", ajuda: "Onde o produto fica guardado (ex.: Almoxarifado · prateleira B3). Vazio = não muda.", exemplo: "Almoxarifado · prateleira B3", apelidos: ["local", "local_no_estoque", "localizacao", "localizacao_estoque", "endereco_estoque"] },
    { chave: "codigo_origem", titulo: "codigo_origem", ajuda: "O código do produto no sistema anterior (ex.: o Cód. Field), só para consulta e busca. Não é o código do Frivo. Vazio = não muda.", exemplo: "004512", apelidos: ["cod_origem", "cod_field", "codigo_field", "codigo_externo", "cod_externo", "codigo_sistema_anterior", "codigo_antigo", "cod_antigo"] },
    // NF-e de produto (PR6): os dados fiscais do produto (os do Conta Azul entram direto). Vazio = não muda.
    ...COLUNAS_FISCAIS_PRODUTO,
    COLUNA_ID,
  ],
  colunasLidas: [COLUNA_SITUACAO],
  linhaIgualFora: true,
  // O código do produto é sempre do sistema: informado e inexistente = erro (não inventa número)
  chavesQueExistem: [chaveIdQueExiste("produto"), {
    prefixo: "cod:", erro: (c) => `codigo: não há produto com o código ${c} nesta empresa. Para um produto novo, deixe o código vazio (o sistema gera).`,
  }],
  exportar: (p, refs) => ({
    codigo: txt(p.codigo), sku: txt(p.sku), nome: txt(p.nome), descricao: txt(p.descricao), unidade: rotuloDe(refs.unidade ?? UNIDADES_PRODUTO, p.unidade),
    valor_padrao: num(p.valorPadrao, 2), estoque_minimo: num(p.estoqueMinimo), estoque_maximo: num(p.estoqueMaximo), uso: rotuloDe(OPCOES_USO_PRODUTO, p.uso), categoria: nomeLigado(p.categoriaProduto),
    local_estoque: txt(p.localEstoque), codigo_origem: txt(p.codigoOrigem),
    ncm: txt(formatarNcm(p.ncm as string | null)), cest: txt(formatarCest(p.cest as string | null)), origem: txt(p.origemMercadoria),
    unidade_tributavel: txt(p.unidadeTributavel), ean: txt(p.gtin), id_sistema: txt(p.id),
  }),
  validar(v, ctx) {
    const erros: string[] = [];
    const rotulo = texto(v.nome) ?? "";
    if (!rotulo) erros.push("nome: obrigatório.");
    else conferirNome(rotulo, erros);
    const id = lerId(v.id_sistema, erros);
    // O código do Frivo é um número. O código com letras (P0001, FLT-12) só pode ser do sistema anterior: vai para
    // codigo_origem (consulta e busca) e o Frivo dá o número; com codigo_origem preenchido, continua erro
    const codTxt = texto(v.codigo);
    const doSistemaAnterior = !!codTxt && !texto(v.codigo_origem) && normalizarCodigoProduto(codTxt).erro !== undefined && /[a-z]/i.test(codTxt);
    const cod = doSistemaAnterior ? { codigo: null } : normalizarCodigoProduto(codTxt);
    if (cod.erro) erros.push(`codigo: ${cod.erro}`);
    const origem = doSistemaAnterior ? codTxt : texto(v.codigo_origem);
    const avisos = doSistemaAnterior && !ctx.existentes.has(`orig:${chaveNome(codTxt)}`) ? [`codigo: “${codTxt}” é do sistema anterior: fica como código de origem, e o Frivo dá o número.`] : [];
    const un = opcao(v.unidade, ctx.refs.unidade ?? UNIDADES_PRODUTO, "unidade");
    if (un.erro) erros.push(un.erro);
    const valor = lerNumero(v.valor_padrao, "valor_padrao", erros);
    const estoque = lerNumero(v.estoque_minimo, "estoque_minimo", erros, { inteiro: true });
    const maximo = lerNumero(v.estoque_maximo, "estoque_maximo", erros, { inteiro: true });
    if (typeof estoque === "number" && typeof maximo === "number" && maximo < estoque) erros.push("estoque_maximo: precisa ser igual ou maior que o estoque_minimo.");
    const uso = opcao(v.uso, OPCOES_USO_PRODUTO, "uso");
    if (uso.erro) erros.push(uso.erro);
    // Categoria: uma ativa da empresa; a que não existe é CRIADA na gravação (como o cargo do colaborador); a inativa não volta
    const nomeCategoria = livre(v.categoria);
    const categoria = opcao(v.categoria, ctx.refs.categoriaProduto ?? [], "categoria");
    let categoriaNova: string | undefined;
    if (categoria.erro && nomeCategoria) {
      if (ctx.mapas?.categoriasInativas?.has(chaveNome(nomeCategoria))) avisos.push(`categoria “${nomeCategoria}” está inativa e fica de fora. Reative em Estoque › Categorias de produto.`);
      else if (nomeCategoria.length > 100) erros.push("categoria: no máximo 100 letras.");
      else { categoriaNova = nomeCategoria; avisos.push(avisoCategoriaNova(nomeCategoria)); }
    }
    const mercadoria = lerOrigemMercadoria(v.origem);
    if (mercadoria.erro) erros.push(mercadoria.erro);
    // O código de origem também acha o produto na 2ª importação da mesma planilha (antes do nome)
    const chaves = chavesItem(id, cod.codigo, rotulo);
    if (origem && !id && cod.codigo == null) chaves.unshift(`orig:${chaveNome(origem)}`);
    // O Código (SKU) também acha o produto; com o código ou o id preenchidos, ele não pode ser o de outro
    const sku = limparSku(texto(v.sku))?.toLowerCase();
    if (sku) {
      const alvo = chaves.map((k) => ctx.existentes.get(k)).find(Boolean);
      const dono = ctx.mapas?.skus?.get(sku);
      if (!id && cod.codigo == null && ctx.existentes.has(`sku:${sku}`)) chaves.unshift(`sku:${sku}`);
      else if (dono && dono !== alvo) erros.push(`sku: o código “${texto(v.sku)}” já é de outro produto.`);
    }
    // O código de barras é opcional: o que não confere fica de fora com aviso, e não barra o produto
    const ean = normalizarGtin(texto(v.ean));
    if (ean.erro) avisos.push(`ean: “${texto(v.ean)}” não é um código de barras válido e fica de fora.`);
    const r = validarPeloCadastro(CADASTROS.produtos, {
      nome: rotulo || undefined, descricao: texto(v.descricao), unidade: un.valor, valorPadrao: valor, estoqueMinimo: estoque, estoqueMaximo: maximo, uso: uso.valor, categoriaProdutoId: categoria.valor,
      sku: texto(v.sku), localEstoque: texto(v.local_estoque), codigoOrigem: origem,
      ncm: texto(v.ncm), cest: texto(v.cest), origemMercadoria: mercadoria.valor, unidadeTributavel: texto(v.unidade_tributavel), gtin: ean.valor ?? undefined,
    }, erros, rotulo, chaves, ctx);
    if (inativoNaOrigem(v) && !chaves.some((k) => ctx.existentes.has(k))) avisos.push(AVISO_INATIVO);
    return r.ok ? { ...r, ...(avisos.length && { avisos }), ...(categoriaNova && { dados: { ...r.dados, categoriaNova } }) } : r;
  },
};

/* ───────── Estoque inicial (o saldo de um produto JÁ cadastrado: código → id_sistema → nome) ───────── */
const fmtQtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
/** O custo da planilha só entra no produto com saldo que ainda não tem custo médio. Zero não é custo: travaria o verdadeiro depois */
export const custoEntra = (custo: number | null | undefined, quantidade: number, temCusto: boolean) => custo != null && custo > 0 && quantidade > 0 && !temCusto;
/** No alto da prévia: quantos custos entram, e que ficam com o nome de quem importa */
export function notaSaldoInicial(linhas: readonly { status: string; muda?: string }[], quem: string): string | undefined {
  const n = linhas.filter((l) => l.status === "atualizar" && l.muda).length;
  return n ? `${n === 1 ? "1 custo entra" : `${n} custos entram`} como Saldo inicial, com o nome de ${quem} e a data e a hora da importação.` : undefined;
}
/** Ver custo (último custo de compra): a coluna de custo só existe para quem tem a permissão — e nunca para o papel TECNICO (usuarioVeCustoDeCompra). */

const estoque: DefImportacao = {
  entidade: "estoque", singular: "produto", plural: "saldos de estoque", chaveDescricao: "código, id_sistema ou nome do produto",
  baixar: "Baixar o estoque atual (para conferir e ajustar)",
  avisoPrevia: "Cada linha leva o saldo do produto à quantidade informada: lança só a diferença (subindo, uma entrada de inventário; descendo, um ajuste). O produto precisa estar cadastrado e controlar estoque.",
  colunas: [
    { chave: "codigo", titulo: "codigo", ajuda: "Código do produto no Frivo (o mais seguro para casar) ou o do sistema anterior, que a planilha de produtos guardou como código de origem. Vazio = pelo nome.", exemplo: "12", apelidos: ["cod", "codigo_produto"] },
    // Nem código nem nome são obrigatórios sozinhos: a planilha de outro sistema pode trazer só um dos dois (a linha exige um)
    { chave: "produto", titulo: "produto", ajuda: "Nome do produto, como está cadastrado (obrigatório quando não há código)", exemplo: "Fluido R410A cilindro 11 kg", apelidos: ["nome", "nome_produto", "descricao", "item", "nome_do_produto", "descricao_do_produto"] },
    { chave: "quantidade", titulo: "quantidade", obrig: true, ajuda: "Saldo contado, na unidade do produto (ex.: 3 ou 2,5). É o saldo FINAL, não o que entra.", exemplo: "3", apelidos: ["saldo", "qtd", "qtde", "estoque", "quantidade_em_estoque", "saldo_atual", "estoque_disponivel", "estoque_atual", "saldo_em_estoque"] },
    { chave: "custo_unitario", tipo: "valor", titulo: "custo_unitario", ajuda: "Opcional: custo de compra por unidade, em R$. Só entra no produto que ainda não tem custo médio, como Saldo inicial. Quem já tem não muda.", exemplo: "389,90", apelidos: ["custo", "custo_unit", "preco_custo", "valor_custo", "custo_medio", "custo_medio_r", "custo_r", "valor_de_custo"], restrita: veCusto },
    COLUNA_ID,
  ],
  // As planilhas de produtos e de estoque do sistema anterior trazem o saldo e o "Código (SKU)" ou "Código do produto", que
  // não é o código do Frivo: a planilha de produtos o guardou como SKU ou como código de origem
  colunasLidas: [{ chave: "sku", titulo: "sku", exemplo: "", apelidos: ["codigo_sku", "codigo_do_produto"], ajuda: "Código (SKU) da empresa para o produto" },
    { chave: "estoque_reservado", titulo: "estoque_reservado", exemplo: "", apelidos: ["reservado", "quantidade_reservada"], ajuda: "Quantidade reservada no sistema anterior, só para o aviso da prévia" }],
  linhaIgualFora: true,
  chavesQueExistem: [
    { prefixo: "id:", erro: (id) => `id_sistema “${id}” não é de nenhum produto desta empresa. Não altere essa coluna.` },
    { prefixo: "cod:", erro: (c) => `codigo: não há produto com o código ${c} nesta empresa. Confira o código ou deixe vazio para casar pelo nome.` },
    { prefixo: "nome:", erro: (n) => `produto “${n}” não está cadastrado. Importe a planilha de produtos antes (Configurações › Produtos).` },
  ],
  exportar: (p) => ({
    codigo: txt(p.codigo), produto: txt(p.nome), quantidade: num(p.saldo), custo_unitario: num(p.ultimoCusto), id_sistema: txt(p.id),
  }),
  validar(v, ctx) {
    const erros: string[] = [];
    const avisos: string[] = [];
    const nome = texto(v.produto);
    const id = lerId(v.id_sistema, erros);
    const codTxt = texto(v.codigo);
    const cod = normalizarCodigoProduto(codTxt);
    // Virada: a planilha do sistema anterior traz o código de lá ("P0001"), que a de produtos guardou como código de origem
    const chaveOrigem = cod.erro && codTxt ? `orig:${chaveNome(codTxt)}` : undefined;
    const sku = !codTxt && !id ? limparSku(texto(v.sku))?.toLowerCase() : undefined;
    const chaveSku = sku ? [`sku:${sku}`, `orig:${chaveNome(sku)}`].find((k) => ctx.existentes.has(k)) : undefined;
    const chaveAchada = chaveOrigem && ctx.existentes.has(chaveOrigem) ? chaveOrigem : chaveSku;
    const porOrigem = !!chaveAchada;
    if (cod.erro && !porOrigem) erros.push(`codigo: ${cod.erro} Também não é o código de origem (do sistema anterior) de nenhum produto.`);
    const rotulo = nome ?? (cod.codigo != null ? `código ${cod.codigo}` : porOrigem || sku ? `código ${codTxt ?? texto(v.sku)}` : "");
    if (!nome && cod.codigo == null && !id && !porOrigem)
      erros.push(sku ? `codigo: nenhum produto com o código “${texto(v.sku)}”. Importe a planilha de produtos antes.` : "produto: informe o nome ou o código do produto.");
    const qtd = lerNumero(v.quantidade, "quantidade", erros);
    if (qtd === undefined && !erros.some((e) => e.startsWith("quantidade"))) erros.push("quantidade: obrigatória (o saldo contado; 0 se não há nenhum).");
    if (qtd !== undefined && qtd < 0) erros.push("quantidade: o saldo não pode ser negativo.");
    const custo = lerNumero(v.custo_unitario, "custo_unitario", erros);
    if (custo !== undefined && custo < 0) erros.push("custo_unitario: o custo não pode ser negativo.");
    if (custo !== undefined && !veCusto(ctx.permitido ?? (() => false))) erros.push("custo_unitario: exige a permissão de ver o custo dos produtos. Deixe a coluna vazia.");
    const reservado = numero(texto(v.estoque_reservado) ?? "") ?? 0;
    if (reservado > 0) avisos.push(`Há ${fmtQtd(reservado)} em estoque reservado no sistema anterior: conferir se faz parte do saldo.`);
    // Nome repetido em mais de um produto: não dá para saber qual (use o código)
    const kNome = nome ? `nome:${chaveNome(nome)}` : undefined;
    if (!id && cod.codigo == null && !porOrigem && kNome && ctx.mapas?.ambiguas?.has(kNome))
      erros.push(`produto: há ${ctx.mapas.ambiguas.get(kNome)} produtos com o nome “${nome}”. Use o código do produto.`);
    const chaves = porOrigem && !id ? [chaveAchada!] : chavesItem(id, cod.codigo, nome ?? "");
    const produtoId = chaves.map((k) => ctx.existentes.get(k)).find(Boolean);
    // Pelo nome e não achou: a mensagem mostra o nome como a pessoa digitou (o motor só teria o normalizado)
    if (!produtoId && !id && cod.codigo == null && !porOrigem && nome && !ctx.mapas?.ambiguas?.has(kNome!))
      erros.push(`produto “${nome}” não está cadastrado. Importe a planilha de produtos antes (Configurações › Produtos).`);
    if (produtoId && ctx.mapas?.semControle?.has(produtoId))
      erros.push("produto: este produto não controla estoque. Marque “Controla estoque” no cadastro dele antes.");
    if (produtoId && ctx.mapas?.inativos?.has(produtoId))
      erros.push("produto: este produto está inativo. Reative-o no cadastro antes de lançar o saldo.");
    if (erros.length) return { ok: false, erros, rotulo };
    const quantidade = arred(qtd!);
    let muda: string | undefined;
    if (produtoId) {
      const atual = Number(ctx.mapas?.saldos?.get(produtoId) ?? 0);
      const entra = custoEntra(custo, quantidade, !!ctx.mapas?.comCusto?.has(produtoId));
      if (entra) muda = `Saldo inicial: custo médio de R$ ${custo!.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}.${quantidade === atual ? " A quantidade não muda." : ""}`;
      if (quantidade === atual && !entra) avisos.push(`O saldo já é ${fmtQtd(atual)}: nada a lançar.`);
      else if (quantidade < atual) avisos.push(`O saldo cai de ${fmtQtd(atual)} para ${fmtQtd(quantidade)} (ajuste de inventário).`);
      else if (quantidade > atual && ctx.mapas?.comMovimento?.has(produtoId)) avisos.push(`Este produto já tem movimentações: entra só a diferença (+${fmtQtd(arred(quantidade - atual))}).`);
      if (custo !== undefined && !entra) avisos.push(ctx.mapas?.comCusto?.get(produtoId) || (quantidade > 0 ? "Custo zero não entra." : "Sem saldo, o custo não entra."));
    }
    return { ok: true, rotulo, chaves, avisos, muda, dados: { quantidade, custoUnitario: custo } };
  },
};

/* ───────── Colaboradores (id_sistema → CPF). Só o cadastro operacional: nunca salário, acesso ou dados bancários ───────── */
const OPCOES_FUNCAO: OpcaoRef[] = Object.entries(LABELS_FUNCAO).map(([valor, rotulo]) => ({
  valor, rotulo, aceitos: ({ TECNICO_CAMPO: ["tecnico", "técnico", "tecnico de refrigeracao", "campo", "auxiliar", "auxiliar tecnico", "ajudante", "instalador", "mecanico de refrigeracao",
    "tecnica", "tecnica de campo", "tecnica de refrigeracao", "instaladora", "mecanico", "mecanica", "refrigerista"], RESPONSAVEL_TECNICO: ["rt", "responsavel"], ADMINISTRATIVO: ["adm", "escritorio", "financeiro", "comercial", "atendimento",
    "administrativa", "administrador", "administradora", "assistente administrativo", "assistente administrativa", "auxiliar administrativo", "auxiliar administrativa", "atendente", "comprador", "compradora", "diretor", "diretora",
    "dono", "dona", "gerente", "proprietario", "proprietaria", "recepcao", "recepcionista", "secretario", "secretaria", "socio", "socia", "vendas", "vendedor", "vendedora"], MOTORISTA: [], OUTRO: [] } as Record<string, string[]>)[valor] ?? [],
}));
const OPCOES_TIPO_EQUIPE: OpcaoRef[] = [{ valor: "CAMPO", rotulo: "Campo", aceitos: ["externo"] }, { valor: "ADMINISTRATIVO", rotulo: "Administrativo", aceitos: ["interno", "escritorio", "adm"] }];
/**
 * PJ4.2 (item 7) — função e equipe pela MESMA regra da ficha (lib/colaborador/funcao): Técnico de campo é da equipe
 * Campo e Administrativo da Administrativa; responsável técnico, motorista e outro cabem em qualquer equipe. As duas
 * colunas são lidas juntas (com o que a ficha já tem, ao atualizar) e gravadas sempre coerentes.
 */
export const MSG_FUNCAO_EQUIPE = "funcao e equipe não combinam: Técnico de campo é da equipe Campo e Administrativo é da Administrativo (responsável técnico, motorista e outro cabem em qualquer uma). Corrija uma das duas.";
export function funcaoDaPlanilha(
  p: { funcao?: string; equipe?: string },
  atual?: { tipo?: string | null; tipoEquipe?: string | null },
): { erro: string } | { tipo?: string; tipoEquipe?: string } {
  const { funcao, equipe } = p;
  if (funcao === "TECNICO_CAMPO" && equipe === "ADMINISTRATIVO") return { erro: MSG_FUNCAO_EQUIPE };
  if (funcao === "ADMINISTRATIVO" && equipe === "CAMPO") return { erro: MSG_FUNCAO_EQUIPE };
  // Atualizar sem nenhuma das duas: nada muda
  if (atual && funcao === undefined && equipe === undefined) return {};
  const tipoAtual = funcao ?? atual?.tipo ?? undefined;
  // Sem a coluna equipe: Técnico de campo e Administrativo decidem; os outros ficam na equipe de hoje (ou Campo,
  // ao cadastrar — como o cadastro rápido da tela)
  const campo = equipe !== undefined ? equipe === "CAMPO"
    : funcao === "TECNICO_CAMPO" ? true : funcao === "ADMINISTRATIVO" ? false
    : (atual?.tipoEquipe ?? "CAMPO") === "CAMPO";
  return gravarFuncao({ campo, rt: tipoAtual === "RESPONSAVEL_TECNICO" }, tipoAtual);
}

/** A coluna `especialidades` (separadas por ";"), pela regra da ficha. Vazia = undefined (não apaga a lista). */
export function lerEspecialidades(v: Celula, erros: string[]): string[] | undefined {
  const t = texto(v);
  if (!t) return undefined;
  const r = especialidadesSchema.safeParse(t.split(";"));
  if (!r.success) { erros.push(`especialidades: ${(r.error.issues[0]?.message ?? "inválidas").replace(/\.$/, "")}.`); return undefined; }
  return r.data.length ? r.data : undefined;
}

/** Os tipos de OS que o colaborador executa (as Habilidades da ficha): nomes separados por ponto e vírgula, ou "Todos" */
export function lerTiposOs(v: Celula, tipos: OpcaoRef[], erros: string[]): string[] | undefined {
  const t = texto(v);
  if (!t) return undefined;
  if (["todos", "todas"].includes(chaveNome(t))) {
    if (!tipos.length) erros.push("tipos_os: nenhum tipo de OS ativo. Cadastre em Configurações › Tipos de OS.");
    return tipos.length ? tipos.map((o) => o.valor) : undefined;
  }
  const ids = new Set<string>();
  for (const nome of t.split(";").map((n) => n.trim()).filter(Boolean)) {
    const o = opcao(nome, tipos, "tipos_os");
    if (o.erro) erros.push(o.erro);
    else if (o.valor) ids.add(o.valor);
  }
  return ids.size ? [...ids] : undefined;
}

/**
 * PJ4.2 (item 15) — o mesmo e-mail em duas linhas da planilha: a 2ª (e as seguintes) viram erro. O e-mail é login
 * (colaborador com acesso ao app; contato com acesso ao portal), e o login procura um só.
 */
export function emailRepetidoNaPlanilha(linhas: LinhaAnalisada[], ctx?: ContextoImportacao): Map<number, string> {
  const vistos = new Map<string, number>();
  const erros = new Map<number, string>();
  // O e-mail que já é o do cadastro não veio como mudança: ele não é erro, mas o de outra linha não pode repetir
  for (const l of linhas) {
    const e = !l.dados?.email && l.existenteId ? ctx?.atuais?.get(l.existenteId)?.email?.trim().toLowerCase() : "";
    if (e && !vistos.has(e)) vistos.set(e, l.linha);
  }
  for (const l of linhas) {
    const e = typeof l.dados?.email === "string" ? l.dados.email.trim().toLowerCase() : "";
    if (!e) continue;
    if (vistos.has(e)) erros.set(l.linha, `email: o mesmo e-mail da linha ${vistos.get(e)}. O e-mail é login (app ou portal) e não pode repetir.`);
    else vistos.set(e, l.linha);
  }
  return erros;
}
/** Várias conferências entre linhas numa só (o 1º erro de cada linha vale) */
function juntarConferencias(...fs: ((l: LinhaAnalisada[], ctx?: ContextoImportacao) => Map<number, string>)[]) {
  return (linhas: LinhaAnalisada[], ctx?: ContextoImportacao) => {
    const erros = new Map<number, string>();
    for (const f of fs) for (const [k, v] of f(linhas, ctx)) if (!erros.has(k)) erros.set(k, v);
    return erros;
  };
}
const formatarCpf = (d: string) => d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
const minimoDigitos = (t: string, n: number) => t.replace(/\D/g, "").length >= n;

/** Desligado no sistema anterior (pela situação ou pela data de demissão que já passou): não é da equipe de hoje */
const desligadoNaOrigem = (v: Record<string, Celula>): boolean => {
  if (inativoNaOrigem(v) || /^(demitid[oa]|desligad[oa]|dispensad[oa])$/.test(chaveNome(texto(v.situacao) ?? ""))) return true;
  const d = lerData(v.demissao, "demissao", []);
  return !!d && d <= chaveHojeBR();
};
const colaboradores: DefImportacao = {
  entidade: "colaboradores", singular: "colaborador", plural: "colaboradores", chaveDescricao: "id_sistema ou CPF",
  baixar: "Baixar colaboradores já cadastrados (para editar em massa)",
  avisoPrevia: "Só o cadastro operacional. Salário, acesso ao app, perfil e dados bancários não entram por aqui (salário e benefícios: Financeiro › Custo de pessoal).",
  colunas: [
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Nome completo", exemplo: "Rafael Teixeira", apelidos: ["nome_completo", "colaborador", "funcionario", "tecnico"] },
    { chave: "cpf", titulo: "cpf", obrig: true, ajuda: "CPF, com ou sem pontuação (chave para não duplicar)", exemplo: "529.982.247-25", apelidos: ["documento", "cpf_colaborador", "n_cpf"] },
    { chave: "telefone", titulo: "telefone", ajuda: "Telefone ou celular (o app e o WhatsApp precisam dele; vazio entra com aviso)", exemplo: "(31) 98888-0101", apelidos: ["celular", "fone", "whatsapp", "telefone_celular"] },
    { chave: "email", titulo: "email", ajuda: "E-mail", exemplo: "rafael@empresa.com.br", apelidos: ["e_mail"] },
    { chave: "funcao", titulo: "funcao", ajuda: "Função no Frivo (vazio = Técnico de campo, ao cadastrar)", exemplo: "Técnico de campo", opcoes: Object.values(LABELS_FUNCAO), apelidos: ["tipo", "funcao_no_sistema"] },
    { chave: "equipe", titulo: "equipe", ajuda: "Campo ou Administrativo (vazio = pela função)", exemplo: "Campo", opcoes: OPCOES_TIPO_EQUIPE.map((o) => o.rotulo), apelidos: ["tipo_equipe", "lotacao"] },
    { chave: "cargo", titulo: "cargo", ajuda: "Cargo (Configurações › Cargos). Se não existir, é criado e aparece no resultado para revisar.", exemplo: "Técnico de refrigeração", apelidos: ["funcao_cargo", "cargo_funcao"] },
    { chave: "crea", titulo: "crea", ajuda: "CREA/CFT (obrigatório para o responsável técnico)", exemplo: "", apelidos: ["cft", "registro_profissional"] },
    { chave: "tipos_os", titulo: "tipos_os", ajuda: "Tipos de OS que executa, separados por ponto e vírgula, ou Todos. Sem eles, o colaborador não entra em OS. Vazio = não muda.", exemplo: "Todos", apelidos: ["tipo_os", "tipos_de_os", "habilidades", "habilidade"] },
    { chave: "especialidades", titulo: "especialidades", ajuda: "Separadas por ponto e vírgula (até 20). Vazio = não muda.", exemplo: "VRF; Chiller", apelidos: ["especialidade", "competencias_tecnicas"] },
    { chave: "endereco", titulo: "endereco", ajuda: "Rua / avenida", exemplo: "", apelidos: ["logradouro", "rua"] },
    { chave: "numero", titulo: "numero", ajuda: "Número", exemplo: "" },
    { chave: "complemento", titulo: "complemento", ajuda: "Complemento", exemplo: "" },
    { chave: "bairro", titulo: "bairro", ajuda: "Bairro", exemplo: "" },
    { chave: "cidade", titulo: "cidade", ajuda: "Cidade", exemplo: "Belo Horizonte", apelidos: ["municipio"] },
    { chave: "estado", titulo: "estado", ajuda: "UF (2 letras)", exemplo: "MG", apelidos: ["uf"] },
    { chave: "cep", titulo: "cep", ajuda: "CEP", exemplo: "" },
    { chave: "observacoes", titulo: "observacoes", ajuda: "Observações", exemplo: "", apelidos: ["obs", "observacao"] },
    COLUNA_ID,
  ],
  colunasLidas: [COLUNA_SITUACAO, { chave: "demissao", titulo: "demissao", tipo: "data", exemplo: "", apelidos: ["data_de_demissao", "data_demissao", "desligamento", "data_de_desligamento"], ajuda: "Data da demissão no sistema anterior: quem já saiu fica de fora" }],
  linhaIgualFora: true,
  chavesQueExistem: [chaveIdQueExiste("colaborador")],
  conferirPlanilha: emailRepetidoNaPlanilha,
  exportar: (t, refs) => ({
    nome: txt(t.nome), cpf: formatarDocumento(txt(t.cpf)), telefone: txt(t.telefone), email: txt(t.email), funcao: LABELS_FUNCAO[t.tipo as string] ?? txt(t.tipo),
    equipe: rotuloDe(OPCOES_TIPO_EQUIPE, t.tipoEquipe), cargo: nomeLigado(t.cargo) || (t.cargoId ? rotuloDe(refs.cargo ?? [], t.cargoId) : ""), crea: txt(t.crea),
    tipos_os: ((t.competencias ?? []) as { nome: string }[]).map((c) => c.nome).join("; "),
    especialidades: Array.isArray(t.especialidades) ? (t.especialidades as string[]).join("; ") : "",
    endereco: txt(t.endereco), numero: txt(t.numero), complemento: txt(t.complemento), bairro: txt(t.bairro), cidade: txt(t.cidade),
    estado: txt(t.estado), cep: txt(t.cep), observacoes: txt(t.observacoes), id_sistema: txt(t.id),
  }),
  validar(v, ctx, atualExportado) {
    const erros: string[] = [];
    const nome = texto(v.nome);
    const rotulo = nome ?? "";
    if (!nome) erros.push("nome: obrigatório.");
    const id = lerId(v.id_sistema, erros);
    const cpfTxt = texto(v.cpf);
    const cpf = cpfTxt ? digitos(cpfTxt) : undefined;
    if (!cpfTxt) erros.push("cpf: obrigatório.");
    else if (cpf!.length !== 11 && !mesmoValor(v.cpf, atualExportado?.cpf)) erros.push(`cpf: “${cpfTxt}” não tem 11 dígitos.`);
    const kCpf = cpf?.length === 11 ? `cpf:${cpf}` : undefined;
    const doCpf = kCpf ? ctx.existentes.get(kCpf) : undefined;
    const doId = id ? ctx.existentes.get(`id:${id}`) : undefined;
    // CPF que já está em 2 ou mais colaboradores (escrito de jeitos diferentes): sem o id_sistema, não dá
    // para saber qual; com ele, é o id que decide e o CPF não serve de chave
    const ambiguo = !!kCpf && !!ctx.mapas?.ambiguas?.has(kCpf);
    if (ambiguo && !id)
      erros.push(`cpf: “${cpfTxt}” está em ${ctx.mapas!.ambiguas!.get(kCpf!)} colaboradores desta empresa. Baixe a planilha de colaboradores e use o id_sistema.`);
    // CPF novo precisa ser válido (os dígitos verificadores); o que já está no cadastro casa como está
    if (kCpf && !doCpf && !ambiguo && !cpfValido(cpf!)) erros.push(`cpf: “${cpfTxt}” não é um CPF válido (confira os dígitos).`);
    // O CPF é a identidade do colaborador: não muda pela planilha
    if (doId && kCpf && !doCpf && !ambiguo) erros.push("cpf: diferente do CPF deste colaborador. O CPF não muda pela planilha: corrija na ficha do colaborador.");
    const novo = !doId && !doCpf;
    // Quem já saiu entraria ativo, podendo ser escalado e contando no limite do plano
    if (desligadoNaOrigem(v) && novo && !ambiguo) return { ok: false, rotulo, erros: ["Desligado no sistema anterior: não entra na equipe."], fora: true };
    const avisos: string[] = [];
    const telefone = texto(v.telefone);
    if (telefone && !minimoDigitos(telefone, 8)) erros.push(`telefone: “${telefone}” está incompleto.`);
    // Sem telefone o colaborador entra (não trava a implantação), mas o app e o WhatsApp precisam dele
    else if (!telefone && novo) avisos.push("Sem telefone: o colaborador entra, mas o app e o WhatsApp precisam do telefone. Complete na ficha.");
    const email = texto(v.email);
    if (email && !EMAIL.test(email)) erros.push(`email: “${email}” não é um e-mail válido.`);
    const funcao = opcao(v.funcao, OPCOES_FUNCAO, "funcao");
    if (funcao.erro) erros.push(funcao.erro);
    const equipe = opcao(v.equipe, OPCOES_TIPO_EQUIPE, "equipe");
    if (equipe.erro) erros.push(equipe.erro);
    // Função e equipe juntas, pela regra da ficha (ao atualizar, com o que o cadastro já tem)
    const idAtual = doId ?? doCpf;
    const atual = idAtual ? { tipo: ctx.mapas?.tipoColaborador?.get(idAtual), tipoEquipe: ctx.mapas?.equipeColaborador?.get(idAtual) } : undefined;
    const fn = funcao.erro || equipe.erro ? {} : funcaoDaPlanilha({ funcao: funcao.valor, equipe: equipe.valor }, atual);
    if ("erro" in fn) erros.push(fn.erro);
    const crea = livre(v.crea);
    // Responsável técnico sem CREA: recusado (o CREA vai no PMOC, na ART e no orçamento), como na ficha
    const tipoFinal = ("tipo" in fn && fn.tipo) || atual?.tipo;
    if (tipoFinal === "RESPONSAVEL_TECNICO" && !crea && !(idAtual && ctx.mapas?.creaColaborador?.has(idAtual)))
      erros.push(`crea: ${MSG_RT_SEM_CREA}`);
    const especialidades = lerEspecialidades(v.especialidades, erros);
    const tipoOsIds = lerTiposOs(v.tipos_os, ctx.refs.tipoOs ?? [], erros);
    // Quem é de campo e entra sem tipo de OS não aparece para escalar (a trava da execução): avisa já na prévia
    if (novo && !tipoOsIds && ("tipoEquipe" in fn ? fn.tipoEquipe ?? "CAMPO" : "CAMPO") === "CAMPO" && !texto(v.tipos_os))
      avisos.push("Sem tipos de OS: o colaborador não pode ser escalado em OS. Preencha a coluna (ou Todos) ou marque as Habilidades na ficha.");
    // Cargo: um ativo da empresa; o que não existe é CRIADO na gravação (como na planilha da folha) e listado no
    // resultado para o gestor revisar; o inativo não é recriado nem reativado
    const nomeCargo = livre(v.cargo);
    const cargo = opcao(v.cargo, ctx.refs.cargo ?? [], "cargo");
    let cargoNovo: string | undefined;
    if (cargo.erro && nomeCargo) {
      if (ctx.mapas?.cargosInativos?.has(chaveNome(nomeCargo))) erros.push(`cargo “${nomeCargo}” está inativo. Reative em Configurações › Cargos (ou use outro).`);
      else if (nomeCargo.length > 100) erros.push("cargo: no máximo 100 letras.");
      else { cargoNovo = nomeCargo; avisos.push(`cargo “${nomeCargo}” não existe: será criado em Configurações › Cargos.`); }
    }
    const uf = texto(v.estado)?.toUpperCase();
    if (uf && !UFS.includes(uf)) erros.push(`estado: “${texto(v.estado)}” não é uma UF.`);
    if (erros.length) return { ok: false, erros, rotulo };
    const chaves = [...(id ? [`id:${id}`] : []), ...(kCpf && !ambiguo ? [kCpf] : [])];
    return {
      ok: true, rotulo, chaves, avisos,
      dados: {
        nome: pNome(nome), cpf: formatarCpf(cpf!), telefone, email: email ? padronizarEmail(email) : undefined,
        ...("tipo" in fn ? { tipo: fn.tipo, tipoEquipe: fn.tipoEquipe as TipoEquipe | undefined } : {}),
        cargoId: cargo.valor, cargoNovo, crea, tipoOsIds, especialidades,
        endereco: pEnd(texto(v.endereco)), numero: texto(v.numero), complemento: livre(v.complemento), bairro: pEnd(texto(v.bairro)),
        cidade: pEnd(texto(v.cidade)), estado: uf, cep: texto(v.cep), observacoes: pLivre(texto(v.observacoes)),
      },
    };
  },
};

/* ───────── Veículos (id_sistema → placa) ───────── */
const OPCOES_TIPO_VEICULO: OpcaoRef[] = [
  { valor: "CARRO", rotulo: "Carro", aceitos: ["automovel", "passeio", "utilitario"] }, { valor: "VAN", rotulo: "Van", aceitos: ["furgao", "furgão"] },
  { valor: "MOTO", rotulo: "Moto", aceitos: ["motocicleta"] }, { valor: "CAMINHAO", rotulo: "Caminhão", aceitos: ["caminhonete"] }, { valor: "OUTRO", rotulo: "Outro" },
];
/** Placa sem espaço, hífen ou ponto, em maiúsculas: "frv-9a11" = "FRV9A11" */
export const chavePlaca = (t: string) => t.replace(/[\s\-.]+/g, "").toUpperCase();
/** Antiga (ABC1234) ou Mercosul (ABC1D23) */
export const placaValida = (p: string) => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p);
const anoMaximo = () => anoBR() + 1;
function lerAno(v: Celula, campo: string, erros: string[]) {
  const t = texto(v);
  if (!t) return undefined;
  const n = Number(t);
  if (!/^\d{4}$/.test(t) || n < 1950 || n > anoMaximo()) { erros.push(`${campo}: “${t}” não é um ano (ex.: 2022).`); return undefined; }
  return t;
}

const veiculos: DefImportacao = {
  entidade: "veiculos", singular: "veículo", plural: "veículos", chaveDescricao: "id_sistema ou placa",
  baixar: "Baixar veículos já cadastrados (para editar em massa)",
  colunas: [
    { chave: "placa", titulo: "placa", obrig: true, ajuda: "Placa antiga (ABC-1234) ou Mercosul (ABC1D23): identifica o veículo", exemplo: "FRV1A23", apelidos: ["placa_veiculo"] },
    { chave: "modelo", titulo: "modelo", obrig: true, ajuda: "Modelo", exemplo: "Fiorino", apelidos: ["veiculo", "descricao"] },
    { chave: "marca", titulo: "marca", ajuda: "Marca", exemplo: "Fiat", apelidos: ["fabricante", "montadora"] },
    { chave: "ano", titulo: "ano", ajuda: "Ano de fabricação", exemplo: "2022", apelidos: ["ano_fabricacao", "ano_fab"] },
    { chave: "ano_modelo", titulo: "ano_modelo", ajuda: "Ano do modelo", exemplo: "2023", apelidos: ["ano_mod"] },
    { chave: "tipo", titulo: "tipo", ajuda: "Carro, Van, Moto, Caminhão ou Outro (vazio = Carro, ao cadastrar)", exemplo: "Van", opcoes: OPCOES_TIPO_VEICULO.map((o) => o.rotulo), apelidos: ["tipo_veiculo", "categoria"] },
    { chave: "combustivel", titulo: "combustivel", ajuda: "Combustível", exemplo: "Flex", apelidos: ["combustível"] },
    { chave: "cor", titulo: "cor", ajuda: "Cor", exemplo: "Branca" },
    { chave: "chassi", titulo: "chassi", ajuda: "Chassi", exemplo: "" },
    { chave: "renavam", titulo: "renavam", ajuda: "Renavam", exemplo: "" },
    { chave: "quilometragem", titulo: "quilometragem", ajuda: "Quilometragem atual (número inteiro)", exemplo: "45300", apelidos: ["km", "km_atual", "hodometro", "odometro", "quilometragem_atual"] },
    { chave: "responsavel_cpf", titulo: "responsavel_cpf", ajuda: "CPF do colaborador responsável (já cadastrado)", exemplo: "", apelidos: ["cpf_responsavel", "responsavel", "motorista_cpf", "cpf_motorista"] },
    { chave: "observacoes", titulo: "observacoes", ajuda: "Observações", exemplo: "", apelidos: ["obs", "observacao"] },
    COLUNA_ID,
  ],
  linhaIgualFora: true,
  chavesQueExistem: [chaveIdQueExiste("veículo")],
  exportar: (x) => {
    const r = x.responsavel as { cpf?: string } | null | undefined;
    return {
      placa: txt(x.placa), modelo: txt(x.modelo), marca: txt(x.marca), ano: txt(x.ano), ano_modelo: txt(x.anoModelo),
      tipo: rotuloDe(OPCOES_TIPO_VEICULO, x.tipo), combustivel: txt(x.combustivel), cor: txt(x.cor), chassi: txt(x.chassi), renavam: txt(x.renavam),
      quilometragem: num(x.quilometragemAtual), responsavel_cpf: formatarDocumento(txt(r?.cpf)), observacoes: txt(x.observacoes), id_sistema: txt(x.id),
    };
  },
  validar(v, ctx, atual) {
    const erros: string[] = [];
    const placaTxt = texto(v.placa);
    const placa = placaTxt ? chavePlaca(placaTxt) : undefined;
    const modelo = livre(v.modelo);
    const rotulo = [placa, modelo].filter(Boolean).join(" — ");
    if (!placaTxt) erros.push("placa: obrigatória.");
    else if (!placaValida(placa!) && !mesmoValor(v.placa, atual?.placa)) erros.push(`placa: “${placaTxt}” não é uma placa (ex.: ABC-1234 ou ABC1D23).`);
    if (!modelo) erros.push("modelo: obrigatório.");
    const id = lerId(v.id_sistema, erros);
    const kPlaca = placa && placaValida(placa) ? `placa:${placa}` : undefined;
    const doPlaca = kPlaca ? ctx.existentes.get(kPlaca) : undefined;
    const doId = id ? ctx.existentes.get(`id:${id}`) : undefined;
    const placaAmbigua = !!kPlaca && !!ctx.mapas?.ambiguas?.has(kPlaca);
    if (placaAmbigua && !id)
      erros.push(`placa: “${placaTxt}” está em ${ctx.mapas!.ambiguas!.get(kPlaca!)} veículos desta empresa (escrita de jeitos diferentes). Use o id_sistema.`);
    if (doId && kPlaca && !doPlaca && !placaAmbigua) erros.push("placa: diferente da placa deste veículo. A placa não muda pela planilha: corrija na ficha do veículo.");
    const ano = lerAno(v.ano, "ano", erros);
    const anoModelo = lerAno(v.ano_modelo, "ano_modelo", erros);
    const tipo = opcao(v.tipo, OPCOES_TIPO_VEICULO, "tipo");
    if (tipo.erro) erros.push(tipo.erro);
    const km = lerNumero(v.quilometragem, "quilometragem", erros, { inteiro: true });
    if (km !== undefined && km < 0) erros.push("quilometragem: não pode ser negativa.");
    const combustivel = livre(v.combustivel);
    if (combustivel && combustivel.length > 30) erros.push("combustivel: no máximo 30 letras.");
    // Responsável: um colaborador DESTA empresa, pelo CPF
    const respTxt = texto(v.responsavel_cpf);
    let responsavelId: string | undefined;
    if (respTxt) {
      const d = digitos(respTxt);
      const k = `cpf:${d}`;
      if (d.length !== 11) erros.push(`responsavel_cpf: “${respTxt}” não tem 11 dígitos.`);
      else if (ctx.mapas?.colaboradoresAmbiguos?.has(k)) erros.push(`responsavel_cpf: “${respTxt}” está em mais de um colaborador. Corrija o cadastro dos colaboradores.`);
      else if (!(responsavelId = ctx.mapas?.colaboradores?.get(k))) erros.push(`responsavel_cpf: nenhum colaborador com o CPF ${respTxt} nesta empresa. Importe os colaboradores antes.`);
    }
    if (erros.length) return { ok: false, erros, rotulo };
    const novo = !doId && !doPlaca;
    return {
      ok: true, rotulo, chaves: [...(id ? [`id:${id}`] : []), ...(placaAmbigua || !kPlaca ? [] : [kPlaca])],
      dados: {
        placa, modelo, marca: livre(v.marca), ano, anoModelo, tipo: tipo.valor ?? (novo ? "CARRO" : undefined), combustivel, cor: livre(v.cor),
        chassi: texto(v.chassi)?.toUpperCase(), renavam: texto(v.renavam), quilometragemAtual: km, responsavelId, observacoes: pLivre(texto(v.observacoes)),
      },
    };
  },
};


/* ───────── Datas (contratos e PMOC) ───────── */
const doisDig = (n: number) => String(n).padStart(2, "0");
/** Data de calendário válida (sem virar o mês: 31/02 é erro) → "AAAA-MM-DD" */
function dataValida(a: number, m: number, d: number): string | undefined {
  if (a < 1990 || a > 2100 || m < 1 || m > 12 || d < 1) return undefined;
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${a}-${doisDig(m)}-${doisDig(d)}` : undefined;
}
/**
 * Data da planilha: "dd/mm/aaaa" (ou com "-" e "."), "aaaa-mm-dd" ou o número de série do Excel.
 * Vazio = não informado; o que não é data = erro (nunca vira "hoje").
 */
export function lerData(v: Celula, campo: string, erros: string[]): string | undefined {
  if (v === null || v === undefined || String(v).trim() === "") return undefined;
  if (typeof v === "number" || /^\d{5}$/.test(String(v).trim())) {
    const n = Number(v);
    // A fração é a hora (a célula de data e hora do Excel): vale o dia
    if (n > 30000 && n < 80000) {
      const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
      return dataValida(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    }
  }
  const t = String(v).trim();
  let r: string | undefined;
  // A hora junto da data (exportação do Omie e do Field) não atrapalha: "25/12/2026 00:00:00"
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[T ,].*)?$/.exec(t);
  const curto = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2})$/.exec(t);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(t);
  if (br) r = dataValida(+br[3], +br[2], +br[1]);
  else if (iso) r = dataValida(+iso[1], +iso[2], +iso[3]);
  // O ano com dois algarismos é a data curta do Excel ("15/02/27"). Longe de hoje, o século fica em dúvida e é erro
  else if (curto && 2000 + +curto[3] <= anoBR(new Date()) + 10) r = dataValida(2000 + +curto[3], +curto[2], +curto[1]);
  if (r) return r;
  const certa = dataAmericana(v);
  if (certa) erros.push(`${campo}: “${t}” está em mês/dia/ano. Escreva ${certa}.`);
  else if (curto && dataValida(2000 + +curto[3], +curto[2], +curto[1])) erros.push(`${campo}: “${t}” está sem o ano completo. Escreva ${doisDig(+curto[1])}/${doisDig(+curto[2])}/20${curto[3]}.`);
  else if (br || curto) erros.push(`${campo}: “${t}” não existe no calendário. Corrija a data (dd/mm/aaaa).`);
  else erros.push(`${campo}: “${t}” não é uma data (use dd/mm/aaaa).`);
  return r;
}
/** "03/2020" → "2020-03-01" (mês e ano, sem o dia); o resto = undefined */
export function mesEAno(v: Celula): string | undefined {
  const m = /^(\d{1,2})[/.-](\d{4})$/.exec(texto(v) ?? "");
  return m ? dataValida(+m[2], +m[1], 1) : undefined;
}
/** Soma meses a "AAAA-MM-DD" (fim de mês ajustado: 31/01 + 1 mês = 28 ou 29/02) */
export function somarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  return `${alvo.getUTCFullYear()}-${doisDig(alvo.getUTCMonth() + 1)}-${doisDig(Math.min(d, ultimo))}`;
}
/** Lista "a; b; c" (também com "," ou quebra de linha) → itens sem repetir */
const lista = (v: Celula) => [...new Set((texto(v) ?? "").split(/[;\n,]+/).map((x) => x.trim()).filter(Boolean))];

/** "dia 20", "todo dia 20" → "20" */
const semPalavraDia = (v: Celula): Celula => (typeof v === "string" ? v.replace(/^\s*(todo\s+)?dia\s+(?=\d)/i, "") : v);

/* ───────── Contratos ───────── */
/**
 * Contratos (Implantação, leva 6). A planilha SÓ CADASTRA contrato novo: alterar um contrato mexe na cobrança,
 * e isso é feito pela tela. Tudo que move dinheiro ou agenda nasce DESLIGADO (faturamento automático, aprovação
 * automática, NFS-e, boleto, recorrência de OS, renovação automática, reajuste) e o contrato "ativo" da planilha
 * entra SUSPENSO — só contrato ATIVO gera previsão de contas a receber, entra nas medições do mês e gera OS
 * (regra CO2). Quem revisa ativa pela tela, e só então a cobrança começa.
 */
export const OPCOES_TIPO_CONTRATO: OpcaoRef[] = Object.entries(LABELS_TIPO_CONTRATO).map(([valor, rotulo]) => ({
  valor, rotulo,
  aceitos: ({
    MANUTENCAO_PREVENTIVA: ["preventiva", "pmoc", "manutencao preventiva"], MANUTENCAO_CORRETIVA: ["corretiva"],
    MANUTENCAO_COMPLETA: ["completa", "preventiva e corretiva", "manutencao"], INSTALACAO: ["instalacao"], LOCACAO: ["locacao", "aluguel"],
    ASSISTENCIA_TECNICA: ["assistencia", "assistencia tecnica"],
  } as Record<string, string[]>)[valor] ?? [],
}));
/** Situação na planilha: ativo (entra Suspenso até a revisão), encerrado ou cancelado (histórico) */
export const OPCOES_SITUACAO_CONTRATO: OpcaoRef[] = [
  { valor: "ATIVO", rotulo: "Ativo", aceitos: ["vigente", "em vigor", "ativo"] },
  { valor: "ENCERRADO", rotulo: "Encerrado", aceitos: ["finalizado", "concluido", "vencido", "encerrado"] },
  { valor: "CANCELADO", rotulo: "Cancelado", aceitos: ["rescindido", "cancelado"] },
];
const OPCOES_PERIODICIDADE: OpcaoRef[] = opcoesDeLabels(LABELS_PERIODICIDADE);
/** "Trimestral", "A cada 4 meses", "18 meses", "2 anos": o nome próprio ou o número com a unidade, como na tela (de 1 mês a 5 anos) */
export function lerPeriodicidade(v: Parameters<typeof opcao>[0]): { valor?: { periodicidade: string; intervaloMeses: number | null }; erro?: string } {
  const o = opcao(v, OPCOES_PERIODICIDADE, "periodicidade");
  if (o.valor) return { valor: { periodicidade: o.valor, intervaloMeses: null } };
  if (!o.erro) return {};
  const m = /^(?:a cada )?(\d{1,3}) (mes|meses|ano|anos)$/.exec(chaveNome(texto(v)!));
  const meses = m ? Number(m[1]) * (m[2].startsWith("ano") ? 12 : 1) : 0;
  if (meses >= 1 && meses <= PASSO_COBRANCA_MAX) return { valor: repeticaoDoPasso(meses) };
  return { erro: m ? "periodicidade: de 1 a 60 meses ou de 1 a 5 anos." : `${o.erro} Ou o intervalo: “a cada 4 meses”, “a cada 2 anos”.` };
}
/** O status que o contrato GRAVA: o "ativo" da planilha entra Suspenso até alguém revisar */
export const statusImportado = (situacao: string) => (situacao === "ATIVO" ? "SUSPENSO" : situacao);
export const AVISO_CONTRATO_SUSPENSO =
  "Contrato ativo entra SUSPENSO, com faturamento automático, NFS-e, boleto, recorrência de OS, renovação automática e reajuste DESLIGADOS. " +
  "Nada é cobrado nem agendado até alguém revisar o contrato e ativá-lo pela tela.";
const chaveNumeroContrato = (t: string) => `num:${t.trim().toUpperCase()}`;

/** Situação do contrato nas três opções da planilha (o "ativo" entra Suspenso ao importar) */
export function situacaoContratoImportacao(status: string): string {
  if (status === "CANCELADO") return "Cancelado";
  if (status === "ENCERRADO" || status === "VENCIDO") return "Encerrado";
  return "Ativo";
}
const rotuloOpcao = (opcoes: OpcaoRef[], v: unknown) => opcoes.find((o) => o.valor === v)?.rotulo ?? (v == null ? "" : String(v));
/** Data gravada → "dd/mm/aaaa", o formato que a planilha lê */
const diaExportado = (v: unknown) => (v instanceof Date ? chaveDiaCivil(v).split("-").reverse().join("/") : "");
const valorExportado = (v: unknown) => (v == null ? "" : Number(v).toFixed(2).replace(".", ","));

const contratos: DefImportacao = {
  entidade: "contratos", singular: "contrato", plural: "contratos", chaveDescricao: "número do contrato",
  soCadastra: "A planilha só cadastra contratos novos. O que já existe (mesmo número) fica de fora se está igual; se mudou, a prévia diz o quê, e a alteração se faz na tela do contrato.",
  avisoPrevia: `${AVISO_CONTRATO_SUSPENSO} A planilha só cadastra contratos novos: o que já existe fica de fora se está igual e, se mudou, se ajusta na tela do contrato.`,
  colunas: [
    { chave: "numero", titulo: "numero", ajuda: "Número do contrato (vazio = o próximo da numeração da empresa)", exemplo: "CT-2026-001", apelidos: ["numero_contrato", "contrato", "n_contrato", "nº_contrato", "numero_do_contrato", "n_do_contrato"] },
    { chave: "cnpj_cpf", titulo: "cnpj_cpf", obrig: true, ajuda: "CNPJ/CPF do cliente (já cadastrado)", exemplo: "11.222.333/0001-81", apelidos: ["cnpj", "cpf", "cpf_cnpj", "documento", "cliente_cnpj", "cnpj_cliente", "cpf_cnpj_cliente", ...APELIDOS_DOC_CLIENTE, ...APELIDOS_NOME_CLIENTE] },
    { chave: "tipo", titulo: "tipo", obrig: true, ajuda: "Manutenção Preventiva, Corretiva, Completa, Instalação, Locação ou Assistência Técnica", exemplo: "Manutenção Preventiva", opcoes: OPCOES_TIPO_CONTRATO.map((o) => o.rotulo), apelidos: ["tipo_contrato", "modalidade", "tipo_de_contrato", "tipo_do_contrato"] },
    { chave: "situacao", titulo: "situacao", ajuda: "Ativo (entra Suspenso até a revisão), Encerrado ou Cancelado. Vazio = Ativo", exemplo: "Ativo", opcoes: OPCOES_SITUACAO_CONTRATO.map((o) => o.rotulo), apelidos: ["status", "situação"] },
    { chave: "data_inicio", tipo: "data", titulo: "data_inicio", obrig: true, ajuda: "Data de início (dd/mm/aaaa)", exemplo: "01/02/2026", apelidos: ["inicio", "data_de_inicio", "vigencia_inicio", "início", "inicio_da_vigencia", "inicio_vigencia", "data_inicio_vigencia", "data_de_inicio_da_vigencia"] },
    { chave: "data_fim", tipo: "data", titulo: "data_fim", ajuda: "Data de término (dd/mm/aaaa). Vazio = sem data de fim", exemplo: "31/01/2027", apelidos: ["fim", "termino", "data_termino", "vigencia_fim", "vencimento_contrato", "fim_da_vigencia", "fim_vigencia", "data_fim_vigencia", "data_de_fim", "data_de_termino"] },
    { chave: "valor_mensal", tipo: "valor", titulo: "valor_mensal", ajuda: "Valor mensal (fica gravado; a cobrança só começa quando o contrato for ativado)", exemplo: "1.250,00", apelidos: ["valor", "mensalidade", "valor_contrato"] },
    { chave: "periodicidade", titulo: "periodicidade", ajuda: "Mensal, Bimestral, Trimestral, Semestral, Anual ou o intervalo (a cada 4 meses, a cada 2 anos). Vazio = Mensal", exemplo: "Mensal", opcoes: OPCOES_PERIODICIDADE.map((o) => o.rotulo), apelidos: ["periodicidade_cobranca", "frequencia_cobranca"] },
    { chave: "dia_vencimento", titulo: "dia_vencimento", ajuda: "Dia do vencimento da mensalidade (1 a 31)", exemplo: "10", apelidos: ["vencimento", "dia_pagamento", "dia_de_vencimento", "dia_do_vencimento", "dia_de_pagamento"] },
    { chave: "dia_geracao", titulo: "dia_geracao", ajuda: "Dia em que a cobrança é gerada (1 a 31; 31 = último dia do mês). Vazio = o dia do vencimento", exemplo: "1", apelidos: ["dia_da_geracao", "dia_de_geracao", "dia_da_geracao_das_vendas", "dia_faturamento", "dia_de_faturamento", "dia_do_faturamento"] },
    { chave: "servico", titulo: "servico", ajuda: "Serviço do catálogo que sai na nota, pelo código ou nome (já cadastrado)", exemplo: "", apelidos: ["servico_da_nota", "servico_do_catalogo", "codigo_do_servico"] },
    { chave: "forma_pagamento", titulo: "forma_pagamento", ajuda: "Boleto, PIX, Transferência, Dinheiro, Cartão ou Cheque", exemplo: "Boleto", opcoes: OPCOES_FORMA_RECEITA.map((o) => o.rotulo), apelidos: ["forma_de_pagamento", "forma_de_recebimento"] },
    { chave: "unidades", titulo: "unidades", ajuda: "Locais do cliente cobertos, separados por ; (vazio = o local Principal)", exemplo: "Principal", apelidos: ["locais", "unidade", "local"] },
    { chave: "descricao_servicos", titulo: "descricao_servicos", ajuda: "O que o contrato cobre", exemplo: "Manutenção preventiva mensal dos aparelhos", apelidos: ["escopo", "servicos", "descricao"] },
    { chave: "art_numero", titulo: "art_numero", ajuda: "Número da ART do contrato", exemplo: "", apelidos: ["art"] },
    { chave: "observacoes", titulo: "observacoes", ajuda: "Observações", exemplo: "", apelidos: ["obs", "observacao"] },
  ],
  colunasLidas: [COLUNA_NOME_CLIENTE],
  exportar: (c) => ({
    numero: txt(c.numero), cnpj_cpf: chaveDoClienteNaPlanilha(c.cliente as { cpfCnpj?: string; nome?: string }), tipo: rotuloOpcao(OPCOES_TIPO_CONTRATO, c.tipo),
    situacao: situacaoContratoImportacao(String(c.status)), data_inicio: diaExportado(c.dataInicio), data_fim: diaExportado(c.dataFim), valor_mensal: valorExportado(c.valorMensal),
    periodicidade: rotuloPeriodicidade(c as unknown as Parameters<typeof rotuloPeriodicidade>[0]), dia_vencimento: txt(c.diaVencimento), dia_geracao: txt(c.diaFaturamento),
    servico: txt((c.servico as { nome?: string } | null)?.nome), forma_pagamento: rotuloOpcao(OPCOES_FORMA_RECEITA, c.formaPagamento),
    unidades: ((c.unidades ?? []) as { unidade: { nome: string } }[]).map((u) => u.unidade.nome).join("; "),
    descricao_servicos: txt(c.descricaoServicos), art_numero: txt(c.artNumero), observacoes: txt(c.observacoes),
  }),
  chaveExportada: (v) => { const n = texto(v.numero); return n ? chaveNumeroContrato(n) : undefined; },
  avisarPlanilha: (linhas, _todas, ctx) => planosForaDosContratos(linhas, ctx.mapas?.locaisComPlano),
  validar(v, ctx, _atual, mudou) {
    const erros: string[] = [];
    const numeroTxt = texto(v.numero);
    const quem = documentoDoClientePeloNome(v, ctx, erros);
    const semDocumento = clienteSemDocumentoPeloNome(quem, ctx.mapas?.clientes);
    const doc = semDocumento || erros.length ? undefined : lerDocumento(quem ?? null, erros, true);
    const clienteId = semDocumento ?? (doc ? ctx.mapas?.clientes?.get(doc) : undefined);
    const rotulo = [numeroTxt ?? "(número automático)", clienteNaPrevia(v)].filter(Boolean).join(" — ");
    if (doc && !clienteId) erros.push(msgSoFornecedor(doc, ctx) ?? `cnpj_cpf: nenhum cliente com o documento ${formatarDocumento(doc)} nesta empresa. Importe os clientes antes.`);
    if (numeroTxt && numeroTxt.length > 40) erros.push("numero: no máximo 40 caracteres.");
    const noFrivo = numeroTxt && numeroTxt.length <= 40 ? ctx.mapas?.contratosNoFrivo?.get(chaveNumeroContrato(numeroTxt)) : undefined;
    if (numeroTxt && !noFrivo && ctx.existentes.has(chaveNumeroContrato(numeroTxt)))
      erros.push(`numero: o contrato ${numeroTxt} já existe. A planilha só cadastra contratos novos. Para alterar, use a tela do contrato.`);
    const tipo = opcao(v.tipo, OPCOES_TIPO_CONTRATO, "tipo");
    if (tipo.erro) erros.push(tipo.erro);
    else if (!tipo.valor) erros.push("tipo: obrigatório.");
    const situacao = opcao(v.situacao, OPCOES_SITUACAO_CONTRATO, "situacao");
    if (situacao.erro) erros.push(situacao.erro);
    const inicio = lerData(v.data_inicio, "data_inicio", erros);
    if (!texto(v.data_inicio)) erros.push("data_inicio: obrigatória.");
    // "Indeterminado" no término é o contrato sem data de fim
    const semFim = /^(prazo )?indeterminad[oa]$|^sem (prazo|termino|fim|data)$/.test(chaveNome(texto(v.data_fim) ?? ""));
    const fim = semFim ? undefined : lerData(v.data_fim, "data_fim", erros);
    if (inicio && fim && fim < inicio) erros.push("data_fim: antes da data de início.");
    const valor = lerNumero(v.valor_mensal, "valor_mensal", erros);
    if (valor !== undefined && valor < 0) erros.push("valor_mensal: não pode ser negativo.");
    const periodicidade = lerPeriodicidade(v.periodicidade);
    if (periodicidade.erro) erros.push(periodicidade.erro);
    const dia = lerNumero(semPalavraDia(v.dia_vencimento), "dia_vencimento", erros, { inteiro: true });
    if (dia !== undefined && (dia < 1 || dia > 31)) erros.push("dia_vencimento: de 1 a 31.");
    const geracao = lerNumero(v.dia_geracao, "dia_geracao", erros, { inteiro: true });
    if (geracao !== undefined && (geracao < 1 || geracao > 31)) erros.push("dia_geracao: de 1 a 31.");
    const servico = opcao(v.servico, ctx.refs.servico ?? [], "servico");
    if (servico.erro) erros.push(servico.erro);
    const avisosForma: string[] = [];
    const formaPagamento = lerForma(v.forma_pagamento, "forma_pagamento", erros, avisosForma);
    // Unidades do cliente, pelo nome; vazio = a Principal (se o cliente tiver)
    const nomes = lista(v.unidades);
    const unidadeIds: string[] = [];
    if (clienteId) {
      for (const n of nomes) {
        const u = ctx.mapas?.unidades?.get(`${clienteId}|${chaveNome(n)}`);
        if (u) { if (!unidadeIds.includes(u)) unidadeIds.push(u); }
        // Linha exportada com um local inativado depois: não é erro da planilha
        else if (!mudou || mudou.includes("unidades")) erros.push(`unidades: “${n}” não é um local ativo deste cliente.`);
      }
      if (!nomes.length) { const pr = ctx.mapas?.unidades?.get(`${clienteId}|*principal`); if (pr) unidadeIds.push(pr); }
    }
    const descricao = livre(v.descricao_servicos);
    if (descricao && descricao.length > 2000) erros.push("descricao_servicos: no máximo 2000 caracteres.");
    if (noFrivo && !erros.length) {
      const f = JSON.parse(noFrivo) as ContratoNoFrivo;
      const ds = diferencasDoContrato(f, {
        clienteId, tipo: tipo.valor, situacao: situacao.valor, repeticao: periodicidade.valor, valorMensal: valor, dataInicio: inicio, dataFim: fim, diaVencimento: dia,
      }, {
        tipo: (x) => LABELS_TIPO_CONTRATO[x] ?? x, periodicidade: rotuloPeriodicidade,
        situacao: (x) => OPCOES_SITUACAO_CONTRATO.find((o) => o.valor === x)?.rotulo ?? (x === "SUSPENSO" ? "Suspenso" : x),
      });
      // Texto, locais, serviço e dias também contam: a mudança não some calada
      // As colunas já comparadas pelo valor não contam pela escrita ("Manutenção preventiva" é a mesma opção)
      const mesmoValor = new Set(["numero", "cnpj_cpf", "tipo", "situacao", "data_inicio", "data_fim", "valor_mensal", "periodicidade", "dia_vencimento",
        ...(formaPagamento === f.formaPagamento ? ["forma_pagamento"] : []), ...(servico.valor === f.servicoId ? ["servico"] : []),
        ...(unidadeIds.length === nomes.length && unidadeIds.length === f.unidadeIds?.length && unidadeIds.every((u) => f.unidadeIds!.includes(u)) ? ["unidades"] : [])]);
      const outras = mudou?.filter((c) => !mesmoValor.has(c)) ?? [];
      if (!ds.length && outras.length) return { ok: false, erros: [msgMudouNaPlanilha(`O contrato ${numeroTxt}`, outras, "do contrato")], rotulo };
      return ds.length ? { ok: false, erros: [msgContratoMudou(numeroTxt!, ds)], rotulo } : { ok: false, erros: [msgContratoIgual(numeroTxt!)], rotulo, fora: true };
    }
    if (erros.length) return { ok: false, erros, rotulo };
    // Sem número não há chave: a mesma planilha enviada de novo cadastraria o contrato outra vez
    const parecido = numeroTxt ? undefined : ctx.mapas?.contratosParecidos?.get(`${clienteId}|${tipo.valor}|${inicio}`);
    const avisos = [
      ...avisosForma,
      ...(parecido ? [`Possível duplicado: o contrato ${parecido} tem o mesmo cliente, tipo e início. Informe o número para não repetir.`] : []),
      ...(geracao && dia && dia < geracao ? [`Gera no dia ${geracao} e vence no dia ${dia} do mesmo mês: a cobrança já sai vencida. Confira os dias.`] : []),
    ];
    return {
      ok: true, rotulo, chaves: numeroTxt ? [chaveNumeroContrato(numeroTxt)] : [],
      ...(avisos.length > 0 && { avisos }),
      dados: {
        numero: numeroTxt, clienteId, tipo: tipo.valor, situacao: situacao.valor ?? "ATIVO", dataInicio: inicio, dataFim: fim,
        valorMensal: valor, periodicidade: periodicidade.valor?.periodicidade ?? "MENSAL", intervaloMeses: periodicidade.valor?.intervaloMeses ?? null, diaVencimento: dia, unidadeIds,
        diaFaturamento: geracao, servicoId: servico.valor, formaPagamento,
        descricaoServicos: descricao, artNumero: texto(v.art_numero), observacoes: pLivre(texto(v.observacoes)),
      },
    };
  },
};

/* ───────── PMOC ───────── */
/**
 * Planos PMOC (Implantação, leva 6). Cada linha cria um plano em RASCUNHO — rascunho não gera cronograma, OS
 * nem aviso ao cliente; quem revisa publica pela tela. Só cadastra (o mesmo nome na mesma unidade é erro).
 */
const pmocs: DefImportacao = {
  entidade: "pmocs", singular: "plano PMOC", plural: "planos PMOC", chaveDescricao: "nome do plano no local",
  soCadastra: "A planilha só cadastra planos novos. O que já existe (mesmo nome no mesmo local) fica de fora se está igual; se mudou, vira erro na prévia, e a alteração se faz na tela do PMOC.",
  avisoPrevia: "Cada plano entra como RASCUNHO: não gera cronograma, OS nem aviso ao cliente até alguém revisar e publicar pela tela.",
  colunas: [
    { chave: "cnpj_cpf", titulo: "cnpj_cpf", obrig: true, ajuda: "CNPJ/CPF do cliente (já cadastrado)", exemplo: "11.222.333/0001-81", apelidos: ["cnpj", "cpf", "cpf_cnpj", "documento", "cliente_cnpj", "cnpj_cliente", ...APELIDOS_DOC_CLIENTE, ...APELIDOS_NOME_CLIENTE] },
    { chave: "unidade", titulo: "unidade", ajuda: "Local do cliente (vazio = o Principal)", exemplo: "Principal", apelidos: ["local", "unidade_nome"] },
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Nome do plano", exemplo: "PMOC 2026 — Sede", apelidos: ["plano", "nome_plano", "pmoc"] },
    { chave: "data_inicio", tipo: "data", titulo: "data_inicio", obrig: true, ajuda: "Início (dd/mm/aaaa)", exemplo: "01/02/2026", apelidos: ["inicio", "início"] },
    { chave: "data_expiracao", tipo: "data", titulo: "data_expiracao", ajuda: "Validade (dd/mm/aaaa). Vazio = 12 meses depois do início", exemplo: "31/01/2027", apelidos: ["validade", "vencimento", "data_fim", "fim"] },
    { chave: "equipamentos", titulo: "equipamentos", ajuda: "Números de série dos equipamentos do cliente, separados por ;", exemplo: "SN-001; SN-002", apelidos: ["series", "numeros_serie", "equipamentos_serie"] },
    { chave: "rt_nome", titulo: "rt_nome", ajuda: "Responsável técnico (nome)", exemplo: "", apelidos: ["responsavel_tecnico", "rt"] },
    { chave: "rt_crea", titulo: "rt_crea", ajuda: "CREA/CFT do responsável técnico", exemplo: "", apelidos: ["crea", "registro_rt"] },
    { chave: "art_numero", titulo: "art_numero", ajuda: "Número da ART", exemplo: "", apelidos: ["art"] },
    { chave: "descricao", titulo: "descricao", ajuda: "Descrição do plano", exemplo: "", apelidos: ["observacoes", "obs"] },
  ],
  colunasLidas: [COLUNA_NOME_CLIENTE],
  exportar: (p) => {
    const u = p.unidade as { nome?: string; principal?: boolean } | null;
    return {
      cnpj_cpf: chaveDoClienteNaPlanilha(p.cliente as { cpfCnpj?: string; nome?: string }), unidade: u?.principal ? "" : txt(u?.nome), nome: txt(p.nome),
      data_inicio: diaExportado(p.dataInicio), data_expiracao: diaExportado(p.dataExpiracao),
      equipamentos: ((p.equipamentos ?? []) as { equipamento: { numeroSerie: string | null } }[]).map((e) => e.equipamento.numeroSerie?.trim()).filter(Boolean).join("; "),
      rt_nome: txt(p.rtNome), rt_crea: txt(p.rtCrea), art_numero: txt(p.artNumero), descricao: txt(p.descricao),
    };
  },
  chaveExportada: (v) => {
    const cliente = texto(v.cnpj_cpf), nome = texto(v.nome);
    return cliente && nome ? [digitos(cliente).length >= 11 ? digitos(cliente) : chaveNome(cliente), chaveNome(texto(v.unidade) ?? ""), chaveNome(nome)].join("|") : undefined;
  },
  validar(v, ctx, _atual, mudou) {
    const erros: string[] = [];
    const quem = documentoDoClientePeloNome(v, ctx, erros);
    const semDocumento = clienteSemDocumentoPeloNome(quem, ctx.mapas?.clientes);
    const doc = semDocumento || erros.length ? undefined : lerDocumento(quem ?? null, erros, true);
    const clienteId = semDocumento ?? (doc ? ctx.mapas?.clientes?.get(doc) : undefined);
    const nome = livre(v.nome);
    const rotulo = [nome, clienteNaPrevia(v)].filter(Boolean).join(" — ");
    if (doc && !clienteId) erros.push(msgSoFornecedor(doc, ctx) ?? `cnpj_cpf: nenhum cliente com o documento ${formatarDocumento(doc)} nesta empresa. Importe os clientes antes.`);
    if (!nome) erros.push("nome: obrigatório.");
    else if (nome.length > 200) erros.push("nome: no máximo 200 caracteres.");
    const unidadeTxt = livre(v.unidade);
    let unidadeId: string | undefined;
    if (clienteId) {
      unidadeId = ctx.mapas?.unidades?.get(unidadeTxt ? `${clienteId}|${chaveNome(unidadeTxt)}` : `${clienteId}|*principal`);
      if (!unidadeId) erros.push(unidadeTxt ? `unidade: “${unidadeTxt}” não é um local ativo deste cliente.` : "unidade: o cliente não tem local Principal; informe o local.");
    }
    if (unidadeId && nome && ctx.existentes.has(`pmoc:${unidadeId}|${chaveNome(nome)}`))
      erros.push(mudou?.length ? msgMudouNaPlanilha(`O plano “${nome}”`, mudou, "do PMOC") : `nome: já existe um plano “${nome}” neste local. A planilha só cadastra planos novos. Para alterar, use a tela do PMOC.`);
    const inicio = lerData(v.data_inicio, "data_inicio", erros);
    if (!texto(v.data_inicio)) erros.push("data_inicio: obrigatória.");
    const expiracaoInformada = lerData(v.data_expiracao, "data_expiracao", erros);
    const expiracao = expiracaoInformada ?? (inicio ? somarMeses(inicio, 12) : undefined);
    if (inicio && expiracaoInformada && expiracaoInformada <= inicio) erros.push("data_expiracao: precisa ser depois da data de início.");
    // Equipamentos pelo nº de série, do MESMO cliente e ativos (a regra da tela do PMOC)
    const equipamentoIds: string[] = [];
    if (clienteId) {
      for (const sn of lista(v.equipamentos)) {
        const k = `serie:${chaveCodigo(sn)}`;
        const id = ctx.mapas?.series?.get(`${clienteId}|${k}`);
        if (ctx.mapas?.seriesAmbiguas?.has(`${clienteId}|${k}`)) erros.push(`equipamentos: a série “${sn}” está em mais de um equipamento deste cliente. Vincule pela tela do PMOC.`);
        else if (!id) erros.push(`equipamentos: nenhum equipamento ativo deste cliente com a série “${sn}”.`);
        else if (!equipamentoIds.includes(id)) equipamentoIds.push(id);
      }
    }
    for (const [c, max] of [["rt_nome", 200], ["rt_crea", 50], ["art_numero", 50]] as const)
      if ((texto(v[c]) ?? "").length > max) erros.push(`${c}: no máximo ${max} caracteres.`);
    if (erros.length) return { ok: false, erros, rotulo };
    return {
      ok: true, rotulo, chaves: [],
      avisos: equipamentoIds.length ? undefined : ["Sem equipamentos: vincule-os na tela do PMOC antes de publicar."],
      dados: {
        clienteId, unidadeId, nome, dataInicio: inicio, dataExpiracao: expiracao, equipamentoIds,
        rtNome: livre(v.rt_nome), rtCrea: texto(v.rt_crea), artNumero: texto(v.art_numero), descricao: pLivre(texto(v.descricao)),
      },
    };
  },
  avisarPlanilha: (linhas, _todas, ctx) => planosForaDoContratoDoCliente(linhas, ctx.mapas?.contratosDoCliente),
  conferirPlanilha(linhas) {
    const vistos = new Map<string, number>();
    const r = new Map<number, string>();
    for (const l of linhas) {
      if (l.status === "erro" || !l.dados?.unidadeId) continue;
      const k = `${l.dados.unidadeId}|${chaveNome(String(l.dados.nome))}`;
      if (vistos.has(k)) r.set(l.linha, `nome: o mesmo plano no mesmo local já está na linha ${vistos.get(k)}.`);
      else vistos.set(k, l.linha);
    }
    return r;
  },
};

/* ───────── Receitas (Contas a receber, PR 9) ───────── */
/**
 * Importar ▾ › Por planilha manualmente, na lista de Contas a receber. Cada linha é uma receita à vista criada pelo
 * MESMO caminho da Nova receita (número CR- da empresa, evento "Criada", categoria de receita, conta padrão), com as
 * regras da Nova receita: cliente, descrição, valor, vencimento e categoria obrigatórios. Sem rateio, parcelamento
 * nem repetição. Com data do recebimento, a receita entra recebida pelo valor inteiro (a mesma função do "Informar
 * recebimento" da linha, com a conta de recebimento obrigatória). Só lança: a receita que já existe (a chave de
 * lib/importacao/receitas) fica de fora na prévia — importar a mesma planilha de novo não duplica nada.
 */
const SEM_RECEBIMENTO_SEM_CONTA = "conta_de_recebimento: a receita já recebida precisa da conta de recebimento (preencha a coluna ou marque uma conta padrão em Contas bancárias).";
/** Referência pelo nome (categoria, centro, conta): o motivo de recusar um nome que existe mas não serve */
function lerRefPorNome(v: Celula, campo: string, opcoes: OpcaoRef[], ctx: ContextoImportacao, mapa: string, erros: string[]): string | undefined {
  const t = texto(v);
  if (!t) return undefined;
  const k = chaveNome(t);
  const ambigua = ctx.mapas?.[`${mapa}Ambiguas`]?.get(k);
  if (ambigua) { erros.push(`${campo}: há mais de uma com o nome “${t}”. ${ambigua}`); return undefined; }
  const r = opcao(t, opcoes, campo);
  if (r.valor) return r.valor;
  const recusa = ctx.mapas?.[`${mapa}Recusadas`]?.get(k);
  erros.push(recusa ? `${campo}: “${t}” ${recusa}` : r.erro!);
  return undefined;
}

/** A conta do Frivo que é esta linha: a `dada` pela conferência da planilha inteira ou, na primeira leitura, a da chave */
const contaDaLinha = (c: ContaDaLinha, ctx: ContextoImportacao, chave: Chave, dada?: string | null) =>
  (dada === undefined ? chavesDaLinha(c, chave).map((k) => ctx.existentes.get(k)).find(Boolean) : dada) ?? undefined;
/** A linha que já está no Frivo: fica de fora com o número da conta e, se ela foi paga depois no sistema anterior, o que fazer */
function jaLancada(ctx: ContextoImportacao, id: string, chave: string, rotulo: string, linha: LinhaLida & ContaDaLinha): ResultadoLinha {
  const { lado } = linha;
  const c = ctx.contas?.porId.get(id), aviso = avisoDaJaLancada(c, linha, lado);
  const nome = lado === "receber" ? "receitas" : "despesas";
  return {
    ok: false, rotulo, fora: true, existenteId: id, conta: linha, ...(aviso && { avisos: [aviso] }),
    erros: [`Já lançada: ${c?.numero ?? `uma conta a ${lado}`}${c?.situacao === "cancelada" ? ", cancelada no Frivo" : ""} (mesmo ${tipoChave(chave)}). A planilha só lança ${nome} novas: para mudar essa, use Editar na lista.`],
  };
}
/** As linhas de um lado contra as contas do Frivo e entre elas (D-71) */
const iguaisDoLado = (lado: ContaDaLinha["lado"]): NonNullable<DefImportacao["conferirIguais"]> => (linhas: LinhaComConta[], ctx) => ({
  ...conferirIguais(linhas.filter((l) => l.conta.lado === lado), ctx.contas, lado === "receber" ? CHAVE_RECEITA : CHAVE_DESPESA),
  vistas: new Set(ctx.contas?.porId.keys()),
});
/** A planilha contra as contas do Frivo: a linha nova parecida com uma conta que ficou sem linha */
const avisarDoFrivo = (pessoa: "clienteId" | "fornecedorId"): NonNullable<DefImportacao["avisarPlanilha"]> => (linhas, todas, ctx) => {
  const novas = linhas.filter((l) => l.dados?.vencimento && (pessoa === "clienteId") === ("clienteId" in l.dados))
    .map((l) => ({ linha: l.linha, pessoa: (l.dados![pessoa] as string | undefined) ?? null, descricao: String(l.dados!.descricao), vencimento: String(l.dados!.vencimento), valor: Number(l.dados!.valor) }));
  return avisosDeParecidas(novas, new Set(todas.flatMap((l) => (l.status === "fora" && l.existenteId ? [l.existenteId] : []))), ctx.contas, chaveNome);
};

const receitas: DefImportacao = {
  entidade: "receitas", singular: "receita", plural: "receitas", feminino: true,
  chaveDescricao: "cliente e código de referência e vencimento; sem código, cliente, descrição, vencimento e valor",
  soCadastra: "A planilha só lança receitas novas. A que já existe (mesmo cliente, código de referência e vencimento; sem código, mesmo cliente, descrição, vencimento e valor) fica de fora na prévia (não é erro): importar a mesma planilha de novo não duplica nada. Para mudar uma receita, use Editar na lista.",
  avisoPrevia: "Cada linha é uma receita à vista, como na Nova receita: sem rateio, parcelamento ou repetição (faça esses pela Nova receita). Com data do recebimento, a receita entra recebida pelo valor inteiro, na conta de recebimento. A importação não emite boleto nem envia e-mail ao cliente.",
  conferirIguais: iguaisDoLado("receber"), avisarPlanilha: avisarDoFrivo("clienteId"),
  prepararLinha: (ligar) => mensalidadePeloVencimento(ligar, receitas.colunas),
  colunas: [
    { chave: "cnpj_cpf", titulo: "cnpj_cpf", obrig: true, ajuda: "CNPJ ou CPF do cliente, já cadastrado nesta empresa (cadastre o cliente antes)", exemplo: "11.222.333/0001-81", apelidos: ["cnpj", "cpf", "cpf_cnpj", "documento", "cliente_cnpj", "cnpj_cliente", "cpf_cnpj_cliente", "documento_cliente", "cnpj_cpf_cliente_fornecedor", ...APELIDOS_DOC_CLIENTE, ...APELIDOS_NOME_CLIENTE] },
    { chave: "descricao", titulo: "descricao", obrig: true, ajuda: `Descrição da receita (até ${MAX_DESCRICAO_RECEITA} caracteres)`, exemplo: "Manutenção preventiva de janeiro", apelidos: ["historico", "descricao_da_receita"] },
    { chave: "valor", tipo: "valor", titulo: "valor", obrig: true, ajuda: "Valor em reais, maior que zero, com até duas casas (1.250,00)", exemplo: "1.250,00", apelidos: ["valor_total", "valor_r", "valor_da_receita", "valor_bruto", "valor_da_conta", "valor_conta", "valor_da_parcela", "valor_do_documento", ...APELIDOS_VALOR_ORIGINAL] },
    { chave: "vencimento", tipo: "data", titulo: "vencimento", obrig: true, ajuda: "Data de vencimento (dd/mm/aaaa)", exemplo: "10/01/2027", apelidos: ["data_vencimento", "data_de_vencimento", "vencto", "venc"] },
    { chave: "data_de_competencia", tipo: "data", titulo: "data_de_competencia", ajuda: "Data de competência: o mês a que a receita pertence (dd/mm/aaaa). Sem a coluna, vale a data de emissão; com contrato, o vencimento. Vazio = o vencimento", exemplo: "01/01/2027", apelidos: ["competencia", "data_competencia", ...APELIDOS_EMISSAO] },
    { chave: "categoria", titulo: "categoria", obrig: true, ajuda: "Nome de uma categoria de receita ativa (Financeiro › Categorias). Obrigatória, como na Nova receita", exemplo: "Receitas de Serviços", apelidos: ["categoria_financeira", "plano_de_contas", "categoria_1"] },
    { chave: "centro_de_custo", titulo: "centro_de_custo", ajuda: "Nome de um centro de custo ativo (opcional)", exemplo: "", apelidos: ["centro_custo", "centro", "centro_de_custo_1"] },
    { chave: "conta_de_recebimento", titulo: "conta_de_recebimento", ajuda: "Nome de uma conta bancária ativa (Contas bancárias). Vazio = a conta padrão da empresa", exemplo: "", apelidos: ["conta", "conta_bancaria", "banco", "conta_recebimento"] },
    { chave: "forma_de_pagamento", titulo: "forma_de_pagamento", ajuda: "Forma de pagamento (opcional)", exemplo: "PIX", opcoes: OPCOES_FORMA_RECEITA.map((o) => o.rotulo), apelidos: ["forma_pagamento", "forma", "forma_de_recebimento", "meio_de_pagamento"] },
    { chave: "codigo_de_referencia", titulo: "codigo_de_referencia", ajuda: `Número que o cliente usa para identificar a cobrança, como o pedido de compra (até ${MAX_CODIGO_REFERENCIA} caracteres). É o que separa duas receitas iguais do mesmo cliente`, exemplo: "PED-4521", apelidos: ["codigo_referencia", "referencia", "pedido", "pedido_de_compra"] },
    { chave: "nsu", titulo: "nsu", ajuda: `NSU da maquininha (até ${MAX_NSU_RECEITA} caracteres)`, exemplo: "", apelidos: ["nsu_cartao"] },
    { chave: "observacao", titulo: "observacao", ajuda: `Observações (até ${MAX_OBSERVACAO_RECEITA} caracteres)`, exemplo: "", apelidos: ["observacoes", "obs"] },
    { chave: "data_do_recebimento", tipo: "data", titulo: "data_do_recebimento", ajuda: "Só para a receita já recebida (dd/mm/aaaa): registra o recebimento do valor inteiro, na conta de recebimento (obrigatória nesse caso)", exemplo: "", apelidos: ["data_recebimento", "recebido_em", "data_de_recebimento", "data_pagamento", "data_de_pagamento", "pago_em"] },
    { chave: "contrato", titulo: "contrato", ajuda: AJUDA_CONTRATO_RECEITA, exemplo: "", apelidos: ["numero_contrato", "numero_do_contrato", "n_contrato", "no_contrato", "contrato_numero"] },
  ],
  colunasLidas: [COLUNA_NOME_CLIENTE, ...COLUNAS_PARCELA_ANTERIOR],
  exportar: () => ({}),
  validar(v, ctx, _atual, _mudou, dada) {
    const erros: string[] = [];
    const parcela = lerParcela(v, v.data_do_recebimento, "data_do_recebimento");
    if (parcela.cancelada) return { ok: false, rotulo: texto(v.descricao) ?? "", erros: [PARCELA_CANCELADA], fora: true };
    erros.push(...parcela.erros);
    const quem = documentoDoClientePeloNome(v, ctx, erros);
    const semDocumento = clienteSemDocumentoPeloNome(quem, ctx.mapas?.clientes);
    const doc = semDocumento || (quem === undefined && erros.length > parcela.erros.length) ? undefined : lerDocumento(quem ?? null, erros, true);
    const clienteId = semDocumento ?? (doc ? ctx.mapas?.clientes?.get(doc) : undefined);
    const soFornecedor = doc && !clienteId ? msgSoFornecedor(doc, ctx) : undefined;
    if (soFornecedor) erros.push(`${soFornecedor} Receita é de cliente: confira a linha (ou lance como despesa).`);
    else if (doc && !clienteId) erros.push(`cnpj_cpf: nenhum cliente com o ${doc.length === 11 ? "CPF" : "CNPJ"} ${formatarDocumento(doc)} nesta empresa. Cadastre o cliente antes.`);
    const descricao = livre(v.descricao);
    if (!descricao) erros.push("descricao: obrigatória.");
    else if (descricao.length > MAX_DESCRICAO_RECEITA) erros.push(`descricao: no máximo ${MAX_DESCRICAO_RECEITA} caracteres.`);
    const valor = lerValorReceita(parcela.valor, erros);
    const vencimento = lerData(v.vencimento, "vencimento", erros);
    if (!texto(v.vencimento)) erros.push("vencimento: obrigatório.");
    // Competência vazia = o vencimento (o mesmo da repetição da Nova receita quando a competência não vem)
    const competencia = lerData(v.data_de_competencia, "data_de_competencia", erros) ?? vencimento;
    const categoriaId = lerRefPorNome(v.categoria, "categoria", ctx.refs.categoria ?? [], ctx, "categorias", erros);
    if (!texto(v.categoria)) erros.push("categoria: obrigatória (como na Nova receita).");
    const centroCustoId = lerRefPorNome(v.centro_de_custo, "centro_de_custo", ctx.refs.centro_de_custo ?? [], ctx, "centros", erros);
    const contaInformada = lerRefPorNome(v.conta_de_recebimento, "conta_de_recebimento", ctx.refs.conta_de_recebimento ?? [], ctx, "contas", erros);
    // Vazio = a conta padrão da empresa (a que a Nova receita já traz marcada)
    const contaBancariaId = texto(v.conta_de_recebimento) ? contaInformada : ctx.mapas?.padroes?.get("conta");
    const avisosForma: string[] = [];
    const formaPagamento = lerForma(v.forma_de_pagamento, "forma_de_pagamento", erros, avisosForma);
    const codigoReferencia = texto(v.codigo_de_referencia);
    if (codigoReferencia && codigoReferencia.length > MAX_CODIGO_REFERENCIA) erros.push(`codigo_de_referencia: no máximo ${MAX_CODIGO_REFERENCIA} caracteres.`);
    const nsu = texto(v.nsu);
    if (nsu && nsu.length > MAX_NSU_RECEITA) erros.push(`nsu: no máximo ${MAX_NSU_RECEITA} caracteres.`);
    const observacao = pLivre(texto(v.observacao));
    if (observacao && observacao.length > MAX_OBSERVACAO_RECEITA) erros.push(`observacao: no máximo ${MAX_OBSERVACAO_RECEITA} caracteres.`);
    const dataRecebimento = lerData(parcela.baixa, "data_do_recebimento", erros);
    if (baixaFutura(dataRecebimento, chaveHojeBR())) erros.push(msgBaixaFutura("data_do_recebimento"));
    if (dataRecebimento && !texto(v.conta_de_recebimento) && !contaBancariaId) erros.push(SEM_RECEBIMENTO_SEM_CONTA);
    // Virada: a mensalidade que o sistema antigo já cobrou entra ligada ao contrato e à competência (não cobra de novo)
    const contratoTxt = texto(v.contrato);
    const contratoId = contratoTxt ? contratoDaLinha(contratoTxt, ctx.mapas?.contratos) : undefined;
    if (contratoTxt && !contratoId) erros.push(`contrato: nenhum contrato “${contratoTxt}” nesta empresa. Importe os contratos antes das receitas.`);
    else if (contratoId && clienteId && ctx.mapas?.clienteDoContrato?.get(contratoId) !== clienteId)
      erros.push(`contrato: o ${ctx.mapas?.numeroDoContrato?.get(contratoId) ?? contratoTxt} é de outro cliente. Confira o CNPJ/CPF da linha ou o número do contrato.`);
    const ref = contratoId && competencia ? refDaReceita(competencia) : undefined;
    // A própria receita já lançada (a 2ª ida da mesma planilha) fica de fora logo abaixo: não é "mês já cobrado"
    const conta: ContaDaLinha | undefined = clienteId && descricao && vencimento && valor !== undefined
      ? { lado: "receber", pessoa: clienteId, codigoReferencia: codigoReferencia ?? null, descricao, vencimento, valor, parcela: parcela.parcela, baixa: dataRecebimento } : undefined;
    const propria = conta && contaDaLinha(conta, ctx, CHAVE_RECEITA, dada);
    const jaCobrada = ref && contratoId && !propria ? ctx.mapas?.cobrancaDoMes?.get(chaveCobrancaDoMes(contratoId, ref.refAno, ref.refMes)) : undefined;
    if (jaCobrada && ref)
      erros.push(`contrato: o ${ctx.mapas?.numeroDoContrato?.get(contratoId!) ?? contratoTxt} já tem a conta de ${String(ref.refMes).padStart(2, "0")}/${ref.refAno} (${jaCobrada}). Confira antes de importar: essa linha cobraria o mês duas vezes.`);

    const cliente = clienteId ? ctx.mapas?.nomesClientes?.get(clienteId) : undefined;
    const rotulo = [
      [descricao, cliente ?? (doc ? formatarDocumento(doc) : texto(v.cnpj_cpf))].filter(Boolean).join(" — "),
      valor !== undefined ? formatarMoeda(valor) : null,
      vencimento ? `vence ${dataBR(vencimento)}` : null,
      ref ? `${ctx.mapas?.numeroDoContrato?.get(contratoId!) ?? contratoTxt}, mensalidade de ${String(ref.refMes).padStart(2, "0")}/${ref.refAno}` : null,
    ].filter(Boolean).join(" · ");
    if (erros.length) return { ok: false, erros, rotulo };

    const chave = chaveReceita({ clienteId: clienteId!, codigoReferencia, descricao: descricao!, vencimento: vencimento!, valor: valor! });
    // Importar a mesma planilha de novo (ou o resto dela) não é erro: a que já entrou fica de fora, com o número dela
    if (propria) return jaLancada(ctx, propria, chave, rotulo, conta!);
    const tirada = ctx.contas?.tiradas.get(chave);
    const contratosDoCliente = [...(ctx.mapas?.clienteDoContrato ?? [])].filter(([, c]) => c === clienteId).map(([id]) => ctx.mapas?.numeroDoContrato?.get(id) ?? "").filter(Boolean);
    const mensalidade = dataRecebimento ? null : avisoDeMensalidade(v, descricao!, contratosDoCliente);
    const avisos = [
      ...avisosForma,
      // Cadastro único, fase 2: o CPF/CNPJ é de quem é só Fornecedor (o mesmo aviso dos campos de escolher)
      ...(clienteId!.startsWith(PREFIXO_SO_FORNECEDOR) ? [avisoMarcarTipo(cliente ?? "O cadastro", "cliente").mensagem] : []),
      ...parcela.avisos, ...(mensalidade ? [mensalidade] : []), ...(tirada ? [`A ${tirada}, igual, foi cancelada ou excluída no Frivo: importar lança de novo.`] : []),
    ];
    return {
      ok: true, rotulo, chaves: [chave], conta,
      ...(avisos.length && { avisos }),
      dados: {
        clienteId, descricao, valor, vencimento, competencia, categoriaId, centroCustoId, contaBancariaId,
        formaPagamento, codigoReferencia, nsu, observacao, dataRecebimento, ...(parcela.parcela && { parcela: parcela.parcela }),
        ...(contratoId && ref ? { contratoId, ...ref } : {}),
      },
    };
  },
  // Uma conta por contrato e mês: a 2ª linha que liga o mesmo contrato ao mesmo mês não entra
  conferirPlanilha(linhas) {
    const erros = new Map<number, string>();
    const primeira = new Map<string, number>();
    for (const l of linhas) {
      const d = l.dados as { contratoId?: string; refAno?: number; refMes?: number } | undefined;
      if (!d?.contratoId || !d.refAno || !d.refMes) continue;
      const k = chaveCobrancaDoMes(d.contratoId, d.refAno, d.refMes);
      const antes = primeira.get(k);
      if (antes) erros.set(l.linha, `contrato: a linha ${antes} já liga esse contrato a ${String(d.refMes).padStart(2, "0")}/${d.refAno} (uma conta por contrato e mês). Deixe a coluna contrato vazia nesta linha.`);
      else primeira.set(k, l.linha);
    }
    return erros;
  },
};

/* ───────── Despesas (Contas a pagar: Importar ▾ › Por planilha manualmente) ───────── */
/**
 * O molde é a planilha de receitas. Cada linha é uma despesa à vista criada pelo MESMO caminho da Nova despesa
 * (número CP- da empresa, categoria de despesa, conta padrão): descrição, valor, vencimento e categoria obrigatórios;
 * o fornecedor é opcional, como na Nova despesa (tarifa de banco, imposto). Sem rateio, parcelamento nem repetição.
 * Com data do pagamento, a despesa entra paga pelo valor inteiro (a mesma função do "Informar pagamento" da linha,
 * com a conta de pagamento obrigatória). Só lança: a despesa que já existe (a chave de lib/importacao/despesas) vira
 * erro na prévia — importar a mesma planilha de novo não duplica nada.
 */
const SEM_PAGAMENTO_SEM_CONTA = "conta_de_pagamento: a despesa já paga precisa da conta de pagamento (preencha a coluna ou marque uma conta padrão em Contas bancárias).";
/** O fornecedor da linha: o CNPJ/CPF ou o nome de um fornecedor ATIVO da empresa (o seletor da Nova despesa) */
function lerFornecedor(v: Celula, ctx: ContextoImportacao, erros: string[]): string | undefined {
  const t = texto(v);
  if (!t) return undefined;
  const tipo = tipoDoFornecedor(t);
  const k = "doc" in tipo ? tipo.doc : tipo.nome;
  const achado = ctx.mapas?.["doc" in tipo ? "fornecedoresDoc" : "fornecedoresNome"]?.get(k);
  if (achado) return achado;
  if (ctx.mapas?.["doc" in tipo ? "fornecedoresDocAmbiguos" : "fornecedoresNomeAmbiguos"]?.get(k))
    erros.push(`fornecedor: há mais de um fornecedor ${"doc" in tipo ? "com este CNPJ/CPF" : `com o nome “${t}”`}. ${"doc" in tipo ? "Use o nome" : "Use o CNPJ/CPF"} ou ajuste o cadastro.`);
  else if (ctx.mapas?.fornecedoresInativos?.get(k)) erros.push(`fornecedor: “${t}” está inativo. Reative em Cadastros › Fornecedores ou deixe vazio.`);
  else erros.push(`fornecedor: nenhum fornecedor ${"doc" in tipo ? `com o ${tipo.doc.length === 11 ? "CPF" : "CNPJ"} ${formatarDocumento(tipo.doc)}` : `com o nome “${t}”`} nesta empresa. Cadastre o fornecedor antes (ou deixe vazio).`);
  return undefined;
}

const despesas: DefImportacao = {
  entidade: "despesas", singular: "despesa", plural: "despesas", feminino: true,
  chaveDescricao: "fornecedor, código de referência e vencimento; sem código, fornecedor, descrição, vencimento e valor",
  soCadastra: "A planilha só lança despesas novas. A que já existe (mesmo fornecedor, código de referência e vencimento; sem código, mesmo fornecedor, descrição, vencimento e valor) fica de fora na prévia (não é erro): importar a mesma planilha de novo não duplica nada. Para mudar uma despesa, use Editar na lista.",
  avisoPrevia: "Cada linha é uma despesa à vista, como na Nova despesa: sem rateio, parcelamento ou repetição (faça esses pela Nova despesa). Com data do pagamento, a despesa entra paga pelo valor inteiro, na conta de pagamento.",
  conferirIguais: iguaisDoLado("pagar"), avisarPlanilha: avisarDoFrivo("fornecedorId"),
  colunas: [
    { chave: "fornecedor", titulo: "fornecedor", ajuda: "CNPJ, CPF ou nome de um fornecedor ativo já cadastrado nesta empresa. Opcional, como na Nova despesa (tarifa de banco, imposto)", exemplo: "11.222.333/0001-81", apelidos: ["cnpj_cpf", "cnpj", "cpf", "cpf_cnpj", "fornecedor_cnpj", "cnpj_fornecedor", "nome_do_fornecedor", "favorecido", "cnpj_cpf_cliente_fornecedor"] },
    { chave: "descricao", titulo: "descricao", obrig: true, ajuda: `Descrição da despesa (até ${MAX_DESCRICAO_DESPESA} caracteres)`, exemplo: "Compra de fluido refrigerante", apelidos: ["historico", "descricao_da_despesa"] },
    { chave: "valor", tipo: "valor", titulo: "valor", obrig: true, ajuda: "Valor em reais, maior que zero, com até duas casas (1.250,00). O sinal de menos da planilha do Conta Azul (-154,00) é aceito", exemplo: "1.250,00", apelidos: ["valor_total", "valor_r", "valor_da_despesa", "valor_bruto", "valor_da_conta", "valor_conta", "valor_da_parcela", "valor_do_documento", ...APELIDOS_VALOR_ORIGINAL] },
    { chave: "vencimento", tipo: "data", titulo: "vencimento", obrig: true, ajuda: "Data de vencimento (dd/mm/aaaa)", exemplo: "10/01/2027", apelidos: ["data_vencimento", "data_de_vencimento", "vencto", "venc"] },
    { chave: "data_de_competencia", tipo: "data", titulo: "data_de_competencia", ajuda: "Data de competência: o mês a que a despesa pertence (dd/mm/aaaa). Sem a coluna, vale a data de emissão. Vazio = o vencimento", exemplo: "01/01/2027", apelidos: ["competencia", "data_competencia", ...APELIDOS_EMISSAO] },
    { chave: "categoria", titulo: "categoria", obrig: true, ajuda: "Nome de uma categoria de despesa ativa (Financeiro › Categorias). Obrigatória, como na Nova despesa", exemplo: "Materiais Aplicados na Prestação de Serviços", apelidos: ["categoria_financeira", "plano_de_contas", "categoria_1"] },
    { chave: "centro_de_custo", titulo: "centro_de_custo", ajuda: "Nome de um centro de custo ativo (opcional)", exemplo: "", apelidos: ["centro_custo", "centro", "centro_de_custo_1"] },
    { chave: "conta_de_pagamento", titulo: "conta_de_pagamento", ajuda: "Nome de uma conta bancária ativa (Contas bancárias). Vazio = a conta padrão da empresa", exemplo: "", apelidos: ["conta", "conta_bancaria", "banco", "conta_pagamento"] },
    { chave: "forma_de_pagamento", titulo: "forma_de_pagamento", ajuda: "Forma de pagamento (opcional)", exemplo: "PIX", opcoes: OPCOES_FORMA_RECEITA.map((o) => o.rotulo), apelidos: ["forma_pagamento", "forma", "meio_de_pagamento"] },
    { chave: "codigo_de_referencia", titulo: "codigo_de_referencia", ajuda: `Número que identifica a despesa no fornecedor, como a nota ou o pedido (até ${MAX_CODIGO_REFERENCIA} caracteres). É o que separa duas despesas iguais do mesmo fornecedor`, exemplo: "NF 98477", apelidos: ["codigo_referencia", "referencia", "nota", "numero_da_nota"] },
    { chave: "observacao", titulo: "observacao", ajuda: `Observações (até ${MAX_OBSERVACAO_DESPESA} caracteres)`, exemplo: "", apelidos: ["observacoes", "obs"] },
    { chave: "data_do_pagamento", tipo: "data", titulo: "data_do_pagamento", ajuda: "Só para a despesa já paga (dd/mm/aaaa): registra o pagamento do valor inteiro, na conta de pagamento (obrigatória nesse caso)", exemplo: "", apelidos: ["data_pagamento", "pago_em", "data_de_pagamento"] },
  ],
  colunasLidas: COLUNAS_PARCELA_ANTERIOR.filter((c) => c.chave !== "origem_da_conta"),
  exportar: () => ({}),
  validar(v, ctx, _atual, _mudou, dada) {
    const erros: string[] = [];
    const parcela = lerParcela(v, v.data_do_pagamento, "data_do_pagamento");
    if (parcela.cancelada) return { ok: false, rotulo: texto(v.descricao) ?? "", erros: [PARCELA_CANCELADA], fora: true };
    erros.push(...parcela.erros);
    const fornecedorId = lerFornecedor(v.fornecedor, ctx, erros);
    const descricao = livre(v.descricao);
    if (!descricao) erros.push("descricao: obrigatória.");
    else if (descricao.length > MAX_DESCRICAO_DESPESA) erros.push(`descricao: no máximo ${MAX_DESCRICAO_DESPESA} caracteres.`);
    const valor = lerValorReceita(parcela.valor, erros, { saida: true });
    const vencimento = lerData(v.vencimento, "vencimento", erros);
    if (!texto(v.vencimento)) erros.push("vencimento: obrigatório.");
    const competencia = lerData(v.data_de_competencia, "data_de_competencia", erros) ?? vencimento;
    const categoriaId = lerRefPorNome(v.categoria, "categoria", ctx.refs.categoria ?? [], ctx, "categorias", erros);
    if (!texto(v.categoria)) erros.push("categoria: obrigatória (como na Nova despesa).");
    const centroCustoId = lerRefPorNome(v.centro_de_custo, "centro_de_custo", ctx.refs.centro_de_custo ?? [], ctx, "centros", erros);
    const contaInformada = lerRefPorNome(v.conta_de_pagamento, "conta_de_pagamento", ctx.refs.conta_de_pagamento ?? [], ctx, "contas", erros);
    // Vazio = a conta padrão da empresa (a que a Nova despesa já traz marcada)
    const contaBancariaId = texto(v.conta_de_pagamento) ? contaInformada : ctx.mapas?.padroes?.get("conta");
    const avisosForma: string[] = [];
    const formaPagamento = lerForma(v.forma_de_pagamento, "forma_de_pagamento", erros, avisosForma);
    const codigoReferencia = texto(v.codigo_de_referencia);
    if (codigoReferencia && codigoReferencia.length > MAX_CODIGO_REFERENCIA) erros.push(`codigo_de_referencia: no máximo ${MAX_CODIGO_REFERENCIA} caracteres.`);
    const observacao = pLivre(texto(v.observacao));
    if (observacao && observacao.length > MAX_OBSERVACAO_DESPESA) erros.push(`observacao: no máximo ${MAX_OBSERVACAO_DESPESA} caracteres.`);
    const dataPagamento = lerData(parcela.baixa, "data_do_pagamento", erros);
    if (baixaFutura(dataPagamento, chaveHojeBR())) erros.push(msgBaixaFutura("data_do_pagamento"));
    if (dataPagamento && !texto(v.conta_de_pagamento) && !contaBancariaId) erros.push(SEM_PAGAMENTO_SEM_CONTA);

    const fornecedor = fornecedorId ? ctx.mapas?.nomesFornecedores?.get(fornecedorId) : texto(v.fornecedor);
    const rotulo = [
      [descricao, fornecedor].filter(Boolean).join(" — "),
      valor !== undefined ? formatarMoeda(valor) : null,
      vencimento ? `vence ${dataBR(vencimento)}` : null,
    ].filter(Boolean).join(" · ");
    if (erros.length) return { ok: false, erros, rotulo };

    const chave = chaveDespesa({ fornecedorId, codigoReferencia, descricao: descricao!, vencimento: vencimento!, valor: valor! });
    const conta: ContaDaLinha = { lado: "pagar", pessoa: fornecedorId ?? null, codigoReferencia: codigoReferencia ?? null, descricao: descricao!, vencimento: vencimento!, valor: valor!, parcela: parcela.parcela, baixa: dataPagamento };
    const propria = contaDaLinha(conta, ctx, CHAVE_DESPESA, dada);
    if (propria) return jaLancada(ctx, propria, chave, rotulo, conta);
    const tirada = ctx.contas?.tiradas.get(chave);
    // Cadastro único, fase 2: o CPF/CNPJ é de quem é só Cliente (o mesmo aviso dos campos de escolher)
    const avisos = [...(fornecedorId?.startsWith(PREFIXO_CADASTRO_CLIENTE) ? [avisoMarcarTipo(fornecedor ?? "O cadastro", "fornecedor").mensagem] : []), ...parcela.avisos, ...avisosForma,
      ...(tirada ? [`A ${tirada}, igual, foi cancelada no Frivo: importar lança de novo.`] : [])];
    return {
      ok: true, rotulo, chaves: [chave], conta,
      ...(avisos.length && { avisos }),
      dados: {
        fornecedorId, descricao, valor, vencimento, competencia, categoriaId, centroCustoId, contaBancariaId,
        formaPagamento, codigoReferencia, observacao, dataPagamento, ...(parcela.parcela && { parcela: parcela.parcela }),
      },
    };
  },
};

/* ───────── Financeiro da implantação: categorias, centros de custo e contas financeiras (mudança de sistema) ───────── */
/**
 * O plano de categorias do sistema anterior. A empresa nova já nasce com o plano padrão (lib/financeiro/plano-categorias):
 * a categoria com o mesmo nome e tipo já existe e só é conferida; a que falta é criada no grupo informado (o grupo precisa
 * existir no plano: sem ele, a categoria entra fora de grupo, com aviso). "Transferência" não é categoria no Frivo.
 */
const OPCOES_TIPO_CATEGORIA: OpcaoRef[] = [
  { valor: "RECEITA", rotulo: "Receita", aceitos: ["receitas", "entrada", "entradas", "credito", "r"] },
  { valor: "DESPESA", rotulo: "Despesa", aceitos: ["despesas", "saida", "saidas", "debito", "d", "custo", "custos"] },
];
export const MAX_NOME_CATEGORIA = 120;
const categoriasFinanceiras: DefImportacao = {
  entidade: "categorias-financeiras", singular: "categoria", plural: "categorias", feminino: true, chaveDescricao: "tipo e nome",
  avisoPrevia: "A categoria que já existe no plano (mesmo nome e tipo) não muda de nome. Transferência entre contas não é categoria no Frivo.",
  colunas: [
    { chave: "tipo", titulo: "tipo", obrig: true, ajuda: "Receita ou Despesa", exemplo: "Receita", opcoes: ["Receita", "Despesa"], apelidos: ["tipo_da_categoria", "tipo_de_categoria", "natureza", "receita_despesa"] },
    { chave: "nome", titulo: "nome", obrig: true, ajuda: `Nome da categoria (até ${MAX_NOME_CATEGORIA} caracteres)`, exemplo: "Contratos de manutenção", apelidos: ["categoria", "nome_da_categoria", "nome_categoria", "descricao", "subcategoria"] },
    { chave: "grupo", titulo: "grupo", ajuda: "Nome de um grupo do plano, do mesmo tipo (Financeiro › Categorias). Vazio = fora de grupo; na DRE, fica em Outras não operacionais", exemplo: "Receitas de Vendas e de Serviços", apelidos: ["categoria_pai", "grupo_da_categoria", "categoria_mae", "pai", "grupo_de_categorias", "categoria_superior"] },
  ],
  exportar: (c) => ({ tipo: c.tipo === "RECEITA" ? "Receita" : c.tipo === "DESPESA" ? "Despesa" : "", nome: txt(c.nome), grupo: txt((c.grupoPai as { nome?: string } | null)?.nome) }),
  validar(v, ctx) {
    const erros: string[] = [];
    const nome = texto(v.nome);
    const tipoTxt = texto(v.tipo);
    const rotulo = nome ?? "";
    if (tipoTxt && /^transfer/.test(chaveNome(tipoTxt)))
      return { ok: false, rotulo: rotulo || tipoTxt, erros: ["Transferência entre contas não é categoria no Frivo: use Transferir entre contas, no extrato."], fora: true };
    // A categoria a classificar sai sem tipo na exportação: a linha intocada fica de fora e não barra as outras
    const semTipo = (lado: string) => !!nome && !!ctx.mapas?.categoriasSemTipo?.has(ctx.existentes.get(`cat:${lado}|${chaveNome(nome)}`) ?? "");
    if (!tipoTxt && (semTipo("RECEITA") || semTipo("DESPESA")))
      return { ok: false, rotulo, erros: ["A classificar no Frivo: preencha o tipo (Receita ou Despesa) na planilha ou classifique em Financeiro › Categorias."], fora: true };
    if (!nome) erros.push("nome: obrigatório.");
    else if (nome.length > MAX_NOME_CATEGORIA) erros.push(`nome: no máximo ${MAX_NOME_CATEGORIA} caracteres.`);
    if (!tipoTxt) erros.push("tipo: obrigatório (Receita ou Despesa).");
    const tipo = opcao(v.tipo, OPCOES_TIPO_CATEGORIA, "tipo");
    if (tipo.erro) erros.push(tipo.erro);
    const k = nome ? chaveNome(nome) : "";
    if (nome && tipo.valor) {
      // O mesmo nome do outro lado do plano: nunca vira categoria repetida em lados diferentes sem a pessoa ver
      const outro = ctx.mapas?.categoriasPorNome?.get(k);
      if (outro && outro !== tipo.valor && !ctx.existentes.has(`cat:${tipo.valor}|${k}`))
        erros.push(`nome: “${nome}” já existe como categoria de ${outro === "RECEITA" ? "receita" : "despesa"}. Renomeie uma delas.`);
      if (ctx.mapas?.gruposCategoria?.has(`${tipo.valor}|${k}`)) erros.push(`nome: “${nome}” é um grupo do plano, não uma categoria.`);
    }
    const grupoTxt = texto(v.grupo);
    const avisos: string[] = [];
    let grupoId: string | undefined;
    if (grupoTxt && tipo.valor) {
      grupoId = ctx.mapas?.gruposCategoria?.get(`${tipo.valor}|${chaveNome(grupoTxt)}`);
      if (!grupoId) avisos.push(`grupo “${grupoTxt}” não existe no plano de ${tipo.valor === "RECEITA" ? "receitas" : "despesas"}: a categoria entra fora de grupo e, na DRE, em Outras não operacionais. Organize em Financeiro › Categorias.`);
    }
    // Sem grupo, a DRE não sabe de que linha é: avisa antes de gravar (a que já existe fica como está)
    if (!grupoTxt && tipo.valor && k && !ctx.existentes.has(`cat:${tipo.valor}|${k}`))
      avisos.push("Sem grupo: na DRE, a categoria aparece em Outras não operacionais. Preencha a coluna grupo ou organize em Financeiro › Categorias.");
    if (erros.length) return { ok: false, erros, rotulo };
    const classificar = semTipo(tipo.valor!);
    if (classificar) avisos.push(`Estava a classificar: passa a ser categoria de ${tipo.valor === "RECEITA" ? "receita" : "despesa"}.`);
    return { ok: true, rotulo, chaves: [`cat:${tipo.valor}|${k}`], dados: { nome, tipo: tipo.valor, grupoId, ...(classificar && { classificar }) }, ...(avisos.length && { avisos }) };
  },
  // A mesma categoria a classificar nos dois lados: a planilha não decidiu
  conferirPlanilha(linhas) {
    const erros = new Map<number, string>();
    const vista = new Map<string, number>();
    for (const l of linhas) {
      if (!l.dados?.classificar) continue;
      const k = chaveNome(String(l.dados.nome));
      const antes = vista.get(k);
      if (antes) erros.set(l.linha, `tipo: a linha ${antes} já classifica “${l.dados.nome}” do outro lado. Deixe uma das duas.`);
      else vista.set(k, l.linha);
    }
    return erros;
  },
};

/** Centros de custo: pelo nome (sem acento e maiúsculas). O inativo no sistema anterior fica de fora. */
const centrosCusto: DefImportacao = {
  entidade: "centros-custo", singular: "centro de custo", plural: "centros de custo", chaveDescricao: "nome",
  colunas: [
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Nome do centro de custo (até 120 caracteres)", exemplo: "Manutenção", apelidos: ["centro_de_custo", "centro_custo", "centro", "nome_do_centro_de_custo", "descricao"] },
    { chave: "codigo", titulo: "codigo", ajuda: "Código do centro (até 20 caracteres, opcional). Vazio = não muda", exemplo: "10.01", apelidos: ["cod", "codigo_do_centro", "codigo_centro_de_custo"] },
    { chave: "ativo", titulo: "ativo", ajuda: "Sim ou Não (vazio = Sim). Não = fica de fora", exemplo: "Sim", opcoes: ["Sim", "Não"], apelidos: ["situacao", "status", "esta_ativo"] },
  ],
  exportar: (c) => ({ nome: txt(c.nome), codigo: txt(c.codigo), ativo: c.ativo === false ? "Não" : "Sim" }),
  validar(v, ctx) {
    const erros: string[] = [];
    const nome = texto(v.nome);
    const rotulo = nome ?? "";
    const ativo = opcao(v.ativo, [...SIM_NAO, { valor: "sim", rotulo: "Ativo", aceitos: ["ativa"] }, { valor: "nao", rotulo: "Inativo", aceitos: ["inativa"] }], "ativo");
    const noFrivo = nome ? ctx.existentes.get(`nome:${chaveNome(nome)}`) : undefined;
    const inativo = !!noFrivo && !!ctx.mapas?.centrosInativos?.has(noFrivo);
    if (ativo.valor === "nao" && noFrivo) return { ok: false, rotulo, fora: true, erros: [inativo ? "Já está inativo no Frivo: nada muda." : "A planilha não inativa. Para inativar, use a tela de Centros de custo."] };
    if (ativo.valor === "nao") return { ok: false, rotulo, erros: ["Inativo no sistema anterior: não entra. Se há lançamentos antigos com ele, mude para Sim e importe de novo."], fora: true };
    if (ativo.erro) erros.push(ativo.erro);
    if (!nome) erros.push("nome: obrigatório.");
    else if (nome.length > 120) erros.push("nome: no máximo 120 caracteres.");
    const codigo = texto(v.codigo);
    if (codigo && codigo.length > 20) erros.push("codigo: no máximo 20 caracteres.");
    // O código é único: trocar o nome na planilha criaria outro centro com o mesmo código
    const dono = codigo ? ctx.mapas?.centrosPorCodigo?.get(codigo) : undefined;
    if (dono && dono !== chaveNome(nome ?? "")) erros.push(`codigo: “${codigo}” já é de outro centro de custo. O nome é a chave da planilha: para renomear, use a tela de Centros de custo.`);
    if (erros.length) return { ok: false, erros, rotulo };
    // O inativo com "Sim" escrito na linha volta a ficar ativo
    const reativar = inativo && !!ativo.valor;
    return { ok: true, rotulo, chaves: [`nome:${chaveNome(nome!)}`], dados: { nome, ...(codigo && { codigo }), ...(reativar && { reativar }) }, ...(reativar && { avisos: ["Está inativo no Frivo: volta a ficar ativo."] }) };
  },
};

/**
 * Contas financeiras com o SALDO INICIAL (a data do saldo é o dia em que o saldo foi conferido no sistema anterior;
 * o extrato do Frivo começa dele). Pelo nome: a que já existe tem banco, agência, conta e saldo atualizados. Cartão de
 * crédito pede fechamento, vencimento e a conta que paga a fatura: esse se cadastra pela tela.
 */
/** Dias que um saldo inicial pode ter sem aviso (a virada usa o saldo da véspera) */
export const DIAS_SALDO_SEM_AVISO = 31;
/**
 * Virada: o saldo inicial antigo (o de quando a conta foi aberta no sistema anterior) só fecha com o extrato se TODOS os
 * recebimentos e pagamentos desde aquela data forem importados. Não barra; avisa e diz o que usar.
 */
export function avisoSaldoAntigo(dataSaldo: string, hoje: string): string | null {
  const dias = Math.round((Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${dataSaldo}T00:00:00Z`)) / 86_400_000);
  if (dias <= DIAS_SALDO_SEM_AVISO) return null;
  return `Saldo de ${dataBR(dataSaldo)}: o saldo de hoje só confere com o banco se todos os recebimentos e pagamentos desde essa data forem importados. Na mudança de sistema, use o saldo do extrato do último dia no sistema antigo, com a data do primeiro dia no Frivo.`;
}

const contasBancarias: DefImportacao = {
  entidade: "contas-bancarias", singular: "conta financeira", plural: "contas financeiras", feminino: true, chaveDescricao: "nome",
  avisoPrevia: "O saldo inicial é o saldo da conta no dia informado: o extrato do Frivo parte dele. Cartão de crédito se cadastra pela tela (pede fechamento, vencimento e a conta que paga a fatura).",
  colunas: [
    { chave: "nome", titulo: "nome", obrig: true, ajuda: "Nome da conta (até 120 caracteres)", exemplo: "Banrisul movimento", apelidos: ["conta_financeira", "nome_da_conta", "conta", "descricao", "conta_bancaria"] },
    { chave: "banco", titulo: "banco", ajuda: "Código do banco (3 dígitos, ex.: 041) ou o nome", exemplo: "041", apelidos: ["codigo_do_banco", "codigo_banco", "instituicao", "instituicao_financeira"] },
    { chave: "agencia", titulo: "agencia", ajuda: "Agência", exemplo: "0123", apelidos: ["ag"] },
    { chave: "numero_da_conta", titulo: "numero_da_conta", ajuda: "Conta com dígito", exemplo: "06.123456.0-7", apelidos: ["numero_conta", "conta_corrente", "conta_com_digito", "n_da_conta", "numero", "conta"] },
    { chave: "saldo_inicial", tipo: "valor", titulo: "saldo_inicial", ajuda: "Saldo no dia do saldo, em reais (negativo com o sinal de menos: -1.250,00)", exemplo: "15.320,45", apelidos: ["saldo", "saldo_inicial_r", "saldo_de_abertura", "saldo_atual"] },
    { chave: "data_do_saldo", tipo: "data", titulo: "data_do_saldo", ajuda: "Dia a partir do qual o saldo vale (dd/mm/aaaa); conta tudo desse dia em diante. Obrigatória com o saldo; não pode ser futura. Na mudança de sistema: o saldo do extrato no fim do último dia no sistema antigo, com a data do primeiro dia no Frivo", exemplo: "01/02/2027", apelidos: ["data_saldo", "data_do_saldo_inicial", "saldo_em", "data_saldo_inicial", "data_de_abertura"] },
    { chave: "padrao", titulo: "padrao", ajuda: "Sim = a conta padrão dos lançamentos (uma por empresa)", exemplo: "Não", opcoes: ["Sim", "Não"], apelidos: ["conta_padrao", "principal", "e_padrao"] },
  ],
  exportar: (c) => ({
    nome: txt(c.nome), banco: txt(c.codigoBanco ?? c.banco), agencia: txt(c.agencia), numero_da_conta: txt(c.conta),
    saldo_inicial: num(c.saldoInicial, 2), data_do_saldo: c.saldoInicialEm ? new Date(c.saldoInicialEm as string).toISOString().slice(0, 10).split("-").reverse().join("/") : "",
    padrao: c.padrao ? "Sim" : "Não",
  }),
  validar(v, ctx) {
    const erros: string[] = [];
    const nome = texto(v.nome);
    const rotulo = nome ?? "";
    if (!nome) erros.push("nome: obrigatório.");
    else if (nome.length > 120) erros.push("nome: no máximo 120 caracteres.");
    const bancoTxt = texto(v.banco);
    let codigoBanco: string | undefined, banco: string | undefined;
    if (bancoTxt && /^\d{1,3}$/.test(bancoTxt)) {
      codigoBanco = bancoTxt.padStart(3, "0");
      if (!ctx.mapas?.bancos?.has(codigoBanco)) erros.push(`banco: “${bancoTxt}” não é um código de banco do Banco Central.`);
    } else if (bancoTxt) {
      codigoBanco = ctx.mapas?.bancosPorNome?.get(chaveNome(bancoTxt));
      if (!codigoBanco) banco = bancoTxt.slice(0, 120);
    }
    const agencia = texto(v.agencia), conta = texto(v.numero_da_conta);
    if (agencia && agencia.length > 20) erros.push("agencia: no máximo 20 caracteres.");
    if (conta && conta.length > 30) erros.push("numero_da_conta: no máximo 30 caracteres.");
    const saldo = lerNumero(v.saldo_inicial, "saldo_inicial", erros);
    if (saldo !== undefined && Math.abs(saldo * 100 - Math.round(saldo * 100)) > 1e-6) erros.push("saldo_inicial: use no máximo duas casas decimais (centavos).");
    if (saldo !== undefined && Math.abs(saldo) > 9_999_999_999.99) erros.push("saldo_inicial: acima do limite de R$ 9.999.999.999,99.");
    const dataSaldo = lerData(v.data_do_saldo, "data_do_saldo", erros);
    if (saldo !== undefined && !texto(v.data_do_saldo)) erros.push("data_do_saldo: obrigatória com o saldo inicial (o dia em que esse era o saldo).");
    if (dataSaldo && dataSaldo > chaveHojeBR()) erros.push("data_do_saldo: não pode ser uma data futura.");
    const padrao = opcao(v.padrao, SIM_NAO, "padrao");
    if (padrao.erro) erros.push(padrao.erro);
    // Caçada U3: a conta que já existe segue a regra da tela (inativa, cartão e caixinha não são a padrão)
    const semPadrao = padrao.valor === "sim" && nome ? ctx.mapas?.contaSemPadrao?.get(ctx.existentes.get(`nome:${chaveNome(nome)}`) ?? "") : undefined;
    if (semPadrao) erros.push(`padrao: ${semPadrao}`);
    if (erros.length) return { ok: false, erros, rotulo };
    const avisos = dataSaldo && saldo !== undefined ? avisoSaldoAntigo(dataSaldo, chaveHojeBR()) : null;
    return {
      ok: true, rotulo, chaves: [`nome:${chaveNome(nome!)}`], ...(avisos ? { avisos: [avisos] } : {}),
      dados: {
        nome, codigoBanco, banco: codigoBanco ? ctx.mapas?.bancos?.get(codigoBanco) : banco, agencia, conta,
        saldoInicial: saldo === undefined ? undefined : Math.round(saldo * 100) / 100, saldoInicialEm: dataSaldo,
        ...(padrao.valor && { padrao: padrao.valor === "sim" }),
      },
    };
  },
  // Uma conta padrão por empresa: duas linhas com "Sim" é a planilha que não decidiu
  conferirPlanilha(linhas) {
    const erros = new Map<number, string>();
    const padroes = linhas.filter((l) => l.dados?.padrao === true);
    for (const l of padroes.slice(1)) erros.set(l.linha, `padrao: a linha ${padroes[0].linha} já é a conta padrão (uma por empresa).`);
    return erros;
  },
};

const DEFINICOES: Record<EntidadeImportacao, DefImportacao> = {
  clientes, unidades, contatos, equipamentos, fornecedores, servicos, produtos, estoque, colaboradores, veiculos, contratos, pmocs, receitas, despesas,
  "categorias-financeiras": categoriasFinanceiras, "centros-custo": centrosCusto, "contas-bancarias": contasBancarias,
};
export const IMPORTACOES = Object.fromEntries(Object.entries(DEFINICOES).map(([e, d]) => [e, comNomesDeFora(d)])) as Record<EntidadeImportacao, DefImportacao>;

export { PERMISSOES_EXPORTACAO } from "@/lib/importacao/permissoes-exportacao";

/**
 * Criar = importar; editar = poder ATUALIZAR os duplicados. Mesmas permissões das telas. Aqui (puro), para
 * a tela de Implantação mostrar só os atalhos que a pessoa pode usar; o servidor usa a MESMA tabela.
 */
export const PERMISSOES_IMPORTACAO: Record<EntidadeImportacao, { criar: Requisito; editar: Requisito }> = {
  clientes: { criar: [["clientes", "criar"]], editar: [["clientes", "editar"]] },
  unidades: { criar: REQUISITO_FAMILIA.unidades!, editar: REQUISITO_FAMILIA.unidades! },
  contatos: { criar: REQUISITO_FAMILIA.contatos!, editar: REQUISITO_FAMILIA.contatos! },
  equipamentos: { criar: [["equipamentos", "criar"]], editar: [["equipamentos", "editar"]] },
  fornecedores: { criar: CADASTROS.fornecedores.permissoes.criar, editar: CADASTROS.fornecedores.permissoes.editar },
  servicos: { criar: CADASTROS.servicos.permissoes.criar, editar: CADASTROS.servicos.permissoes.editar },
  produtos: { criar: CADASTROS.produtos.permissoes.criar, editar: CADASTROS.produtos.permissoes.editar },
  // Estoque: toda linha ajusta o saldo de um produto que já existe — lançar estoque é "gerenciar"
  estoque: { criar: [["estoque", "gerenciar"]], editar: [["estoque", "gerenciar"]] },
  colaboradores: { criar: [["equipes", "gerenciar"]], editar: [["equipes", "gerenciar"]] },
  veiculos: { criar: [["veiculos", "gerenciar"]], editar: [["veiculos", "gerenciar"]] },
  // Só cadastram: "editar" = a mesma permissão (nunca há linha para atualizar)
  contratos: { criar: [["contratos", "criar"]], editar: [["contratos", "criar"]] },
  pmocs: { criar: [["pmoc", "criar"]], editar: [["pmoc", "criar"]] },
  // Receitas: a MESMA permissão do POST de criação (o botão Nova receita); a planilha só lança, nunca atualiza
  receitas: { criar: [["financeiro", "contasReceber"]], editar: [["financeiro", "contasReceber"]] },
  // Despesas: a MESMA permissão do POST de criação (o botão Nova despesa); a planilha só lança, nunca atualiza
  despesas: { criar: [["financeiro", "fluxoCaixa"]], editar: [["financeiro", "fluxoCaixa"]] },
  // As mesmas permissões de criar e editar pela tela de cada cadastro
  "categorias-financeiras": { criar: CADASTROS["categorias-financeiras"].permissoes.criar, editar: CADASTROS["categorias-financeiras"].permissoes.editar },
  "centros-custo": { criar: CADASTROS["centros-custo"].permissoes.criar, editar: CADASTROS["centros-custo"].permissoes.editar },
  "contas-bancarias": { criar: CADASTROS["contas-bancarias"].permissoes.criar, editar: CADASTROS["contas-bancarias"].permissoes.editar },
};

/**
 * O modelo DESTA pessoa: as colunas restritas (ex.: custo, para quem não vê custo) somem do modelo, da
 * exportação, do ligar colunas e da leitura — a planilha nem lê a coluna de quem não pode.
 */
export function defPara(entidade: EntidadeImportacao, permitido: (m: string, a: Acao) => boolean, papel?: string): DefImportacao {
  const def = IMPORTACOES[entidade];
  if (!def.colunas.some((c) => c.restrita)) return def;
  return { ...def, colunas: def.colunas.filter((c) => !c.restrita || c.restrita(permitido, papel)) };
}
export type { ContextoImportacao };
