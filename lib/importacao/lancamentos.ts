/**
 * Importar receitas e despesas numa planilha só, como no Conta Azul: entrada com valor positivo, saída com o sinal de
 * menos. As regras puras: as colunas do modelo, de que lado é cada linha, o que a planilha cita e ainda não existe
 * (categoria, centro de custo, cliente, fornecedor) e a leitura da linha, que passa pelas mesmas regras das planilhas
 * de receitas e de despesas (lib/importacao/entidades), sem repetir nenhuma.
 */
import { APELIDOS_EMISSAO, mensalidadePeloVencimento } from "@/lib/importacao/competencia-emissao";
import type { Celula } from "@/lib/folha/planilha";
import { tipoDocumento } from "@/lib/documento";
import { clienteSemDocumentoPeloNome } from "@/lib/clientes/sem-documento";
import { IMPORTACOES } from "@/lib/importacao/entidades";
import { chaveNome, normalizar, numero, opcao, texto, type Analise, type ContextoImportacao, type DefImportacao, type LinhaAnalisada, type OpcaoRef } from "@/lib/importacao/motor";
import { AJUDA_CONTRATO_RECEITA, MAX_CODIGO_REFERENCIA, MAX_DESCRICAO_RECEITA, MAX_NSU_RECEITA, MAX_OBSERVACAO_RECEITA, OPCOES_FORMA_RECEITA } from "@/lib/importacao/receitas";
import { tipoDoFornecedor } from "@/lib/importacao/despesas";
import { APELIDOS_VALOR_ORIGINAL, COLUNAS_PARCELA_ANTERIOR, lerParcela, PARCELA_CANCELADA } from "@/lib/importacao/parcela-anterior";
import type { BaixaSemSaldo } from "@/lib/importacao/ja-lancada";
import { LOTE_LANCAMENTOS } from "@/lib/importacao/lotes-regras";

/** O lote e as rotas da planilha única */
export const ENTIDADE_LANCAMENTOS = LOTE_LANCAMENTOS;
export const NOME_LANCAMENTOS = "receitas e despesas";

export const NOTA_DESFAZER_LANCAMENTOS =
  "Desfazer exclui cada receita e cada despesa como o Excluir da linha: saem da lista e dos totais, e o histórico fica. A baixa da planilha é estornada antes. " +
  "Fica o que teve movimento depois. Categorias, centros, clientes e fornecedores criados na importação também ficam.";

export type TipoLancamento = "RECEITA" | "DESPESA";
/** Como ler o valor: pelo sinal (o normal) ou a planilha inteira de um lado só (a de outro sistema, sem o sinal) */
export const LEITURAS = ["SINAL", "RECEITAS", "DESPESAS"] as const;
export type Leitura = (typeof LEITURAS)[number];
export const ROTULO_LEITURA: Record<Leitura, string> = {
  SINAL: "Receitas e despesas, pelo sinal do valor", RECEITAS: "Só receitas", DESPESAS: "Só despesas",
};
export const lerLeitura = (v: unknown): Leitura | null => (LEITURAS as readonly unknown[]).includes(v) ? (v as Leitura) : null;

export function tipoDaLinha(valor: Celula, leitura: Leitura): TipoLancamento {
  if (leitura === "RECEITAS") return "RECEITA";
  if (leitura === "DESPESAS") return "DESPESA";
  return (numero(valor) ?? 0) < 0 ? "DESPESA" : "RECEITA";
}

/** Colunas que só a planilha de despesas tinha: com elas e sem nenhum valor negativo, a planilha é só de despesas */
const SO_DE_DESPESAS = new Set(["fornecedor", "nome_do_fornecedor", "favorecido", "cnpj_fornecedor", "cnpj_do_fornecedor", "cpf_cnpj_do_fornecedor", "cnpj_cpf_do_fornecedor", "fornecedor_cnpj", "conta_de_pagamento", "conta_pagamento", "data_do_pagamento", "valor_da_despesa", "descricao_da_despesa"]);
export function leituraSugerida(cabecalho: Celula[], valores: Celula[]): Leitura {
  const deDespesa = cabecalho.some((c) => c != null && SO_DE_DESPESAS.has(normalizar(String(c))));
  return deDespesa && !valores.some((v) => (numero(v) ?? 0) < 0) ? "DESPESAS" : "SINAL";
}

export const COLUNAS_LANCAMENTOS: DefImportacao["colunas"] = [
  { chave: "data_de_competencia", titulo: "data_de_competencia", tipo: "data", ajuda: "O mês a que o lançamento pertence (dd/mm/aaaa). Sem a coluna, vale a data de emissão; com contrato, o vencimento. Vazio = o vencimento", exemplo: "01/01/2027", apelidos: ["competencia", "data_competencia", ...APELIDOS_EMISSAO] },
  { chave: "vencimento", titulo: "vencimento", tipo: "data", obrig: true, ajuda: "Data de vencimento (dd/mm/aaaa)", exemplo: "10/01/2027", apelidos: ["data_vencimento", "data_de_vencimento", "vencto", "venc"] },
  { chave: "data_da_baixa", titulo: "data_da_baixa", tipo: "data", ajuda: "Só para o que já foi recebido ou pago (dd/mm/aaaa): entra com a baixa do valor inteiro, na conta financeira", exemplo: "", apelidos: ["data_do_recebimento", "data_recebimento", "data_de_recebimento", "recebido_em", "data_do_pagamento", "data_pagamento", "data_de_pagamento", "pago_em"] },
  { chave: "valor", titulo: "valor", tipo: "valor", obrig: true, ajuda: "Em reais, com até duas casas. Entrada: 1.250,00. Saída, com o sinal de menos: -154,00", exemplo: "1.250,00", apelidos: ["valor_total", "valor_r", "valor_bruto", "valor_da_receita", "valor_da_despesa", "valor_da_conta", "valor_conta", "valor_da_parcela", "valor_do_documento", ...APELIDOS_VALOR_ORIGINAL] },
  { chave: "categoria", titulo: "categoria", obrig: true, ajuda: "Nome da categoria. A que não existir pode ser criada antes de importar", exemplo: "Receitas de Serviços", apelidos: ["categoria_financeira", "plano_de_contas", "categoria_1"] },
  { chave: "descricao", titulo: "descricao", obrig: true, ajuda: `Descrição do lançamento (até ${MAX_DESCRICAO_RECEITA} caracteres)`, exemplo: "Manutenção preventiva de janeiro", apelidos: ["historico", "descricao_da_receita", "descricao_da_despesa"] },
  { chave: "cliente_ou_fornecedor", titulo: "cliente_ou_fornecedor", ajuda: "Nome do cliente (receita) ou do fornecedor (despesa). Na despesa é opcional", exemplo: "Clínica Modelo", apelidos: ["cliente_fornecedor", "nome_do_cliente_ou_fornecedor", "nome_do_cliente_fornecedor", "cliente", "nome_do_cliente", "nome_cliente", "razao_social", "fornecedor", "nome_do_fornecedor", "favorecido"] },
  { chave: "cnpj_cpf", titulo: "cnpj_cpf", ajuda: "CNPJ ou CPF do cliente ou do fornecedor. Com ele, o nome não precisa ser igual ao do cadastro", exemplo: "11.222.333/0001-81", apelidos: ["cnpj", "cpf", "cpf_cnpj", "documento", "cliente_cnpj", "cnpj_cliente", "cnpj_fornecedor", "cnpj_do_fornecedor", "cpf_cnpj_do_fornecedor", "cnpj_cpf_do_fornecedor", "fornecedor_cnpj", "cpf_cnpj_cliente", "documento_cliente", "cnpj_cpf_cliente_fornecedor", "cpf_cnpj_do_cliente", "cnpj_cpf_do_cliente", "cnpj_do_cliente", "cpf_do_cliente", "documento_do_cliente"] },
  { chave: "centro_de_custo", titulo: "centro_de_custo", ajuda: "Nome do centro de custo (opcional). O que não existir pode ser criado antes de importar", exemplo: "", apelidos: ["centro_custo", "centro", "centro_de_custo_1"] },
  { chave: "conta_financeira", titulo: "conta_financeira", ajuda: "Opcional: vazia, vale a conta escolhida na tela para a planilha inteira", exemplo: "", apelidos: ["conta", "conta_bancaria", "banco", "conta_de_recebimento", "conta_recebimento", "conta_de_pagamento", "conta_pagamento"] },
  { chave: "forma_de_pagamento", titulo: "forma_de_pagamento", ajuda: "Forma de pagamento (opcional)", exemplo: "PIX", opcoes: OPCOES_FORMA_RECEITA.map((o) => o.rotulo), apelidos: ["forma_pagamento", "forma", "forma_de_recebimento", "meio_de_pagamento"] },
  { chave: "codigo_de_referencia", titulo: "codigo_de_referencia", ajuda: `Pedido de compra ou número da nota (até ${MAX_CODIGO_REFERENCIA} caracteres). Separa dois lançamentos iguais da mesma pessoa`, exemplo: "PED-4521", apelidos: ["codigo_referencia", "referencia", "pedido", "pedido_de_compra", "nota", "numero_da_nota"] },
  { chave: "nsu", titulo: "nsu", ajuda: `NSU da maquininha, só na receita (até ${MAX_NSU_RECEITA} caracteres)`, exemplo: "", apelidos: ["nsu_cartao"] },
  { chave: "observacao", titulo: "observacao", ajuda: `Observações (até ${MAX_OBSERVACAO_RECEITA} caracteres)`, exemplo: "", apelidos: ["observacoes", "obs"] },
  { chave: "contrato", titulo: "contrato", ajuda: AJUDA_CONTRATO_RECEITA, exemplo: "", apelidos: ["numero_contrato", "numero_do_contrato", "n_contrato", "no_contrato", "contrato_numero"] },
];
/** Tudo o que a leitura entende: as do modelo e as do relatório de parcelas do sistema anterior */
export const COLUNAS_LIDAS_LANCAMENTOS = [...COLUNAS_LANCAMENTOS, ...COLUNAS_PARCELA_ANTERIOR];

/** A segunda linha de exemplo do modelo: uma saída, com o sinal de menos */
export const EXEMPLO_DESPESA: Record<string, string> = {
  data_de_competencia: "01/01/2027", vencimento: "15/01/2027", valor: "-154,00", categoria: "Combustível", descricao: "Combustível da equipe", cliente_ou_fornecedor: "Posto Modelo", forma_de_pagamento: "PIX",
};

/** Os contextos de cada lado: o que falta é o lado que a pessoa não pode lançar */
export interface ContextosLancamentos { receitas?: ContextoImportacao; despesas?: ContextoImportacao }
export const semPermissaoDoLado = (t: TipoLancamento) => `Seu perfil não lança ${t === "RECEITA" ? "contas a receber" : "contas a pagar"}: esta linha fica de fora.`;

/* ───────────────────────── A pessoa da linha ───────────────────────── */

const soDigitos = (s: string) => s.replace(/\D/g, "");
/** Nome e documento da linha. O documento escrito na coluna do nome (a planilha antiga de despesas) conta como documento */
export function pessoaDaLinha(nomeCel: Celula, docCel: Celula): { nome?: string; doc?: string; docInvalido?: string } {
  let nome = texto(nomeCel);
  const d = texto(docCel);
  let doc = d && tipoDocumento(d) ? soDigitos(d) : undefined;
  if (nome && !d) { const t = tipoDoFornecedor(nome); if ("doc" in t) { doc = t.doc; nome = undefined; } }
  return { ...(nome && { nome }), ...(doc && { doc }), ...(d && !doc && { docInvalido: d }) };
}

/** Quem é a pessoa da linha no cadastro: o documento (como a planilha de cada lado procura) ou "não existe" */
function acharCliente(p: { nome?: string; doc?: string }, m: Record<string, Map<string, string>>): { doc: string } | { erro: string } | null {
  if (p.doc && m.clientes?.has(p.doc)) return { doc: p.doc };
  // O cadastro com o mesmo nome e sem documento é o mesmo cliente (o documento da planilha não muda o cadastro). A
  // planilha de receitas o acha pelo nome escrito no lugar do documento (lib/clientes/sem-documento)
  if (p.nome && clienteSemDocumentoPeloNome(p.nome, m.clientes) && !m.clientesNomeAmbiguos?.has(chaveNome(p.nome))) return { doc: p.nome };
  if (p.doc) return null;
  const k = chaveNome(p.nome!);
  if (m.clientesNomeAmbiguos?.has(k)) return { erro: `cliente_ou_fornecedor: há mais de um cliente com o nome “${p.nome}”. Preencha o cnpj_cpf.` };
  const doc = m.clientesNome?.get(k);
  return doc ? { doc } : null;
}
function acharFornecedor(p: { nome?: string; doc?: string }, m: Record<string, Map<string, string>>): { busca: string } | null {
  const existe = (k: string, mapas: string[]) => mapas.some((x) => m[x]?.has(k));
  if (p.doc && existe(p.doc, ["fornecedoresDoc", "fornecedoresDocAmbiguos", "fornecedoresInativos"])) return { busca: p.doc };
  // O cadastro com o mesmo nome e sem documento é o mesmo fornecedor (o documento da planilha não muda o cadastro)
  if (p.nome) {
    const k = chaveNome(p.nome);
    if (existe(k, p.doc ? ["fornecedoresSemDoc"] : ["fornecedoresNome", "fornecedoresNomeAmbiguos", "fornecedoresInativos"])) return { busca: p.nome };
  }
  return null;
}

/* ───────────────────────── O que a planilha cita e não existe ───────────────────────── */

export interface NovaCategoria { chave: string; tipo: TipoLancamento; nome: string; linhas: number }
export interface NovoCentro { chave: string; nome: string; linhas: number }
export interface NovaPessoa { chave: string; tipo: TipoLancamento; nome: string | null; documento: string | null; linhas: number }
export interface Inexistentes { categorias: NovaCategoria[]; centros: NovoCentro[]; pessoas: NovaPessoa[] }
export const SEM_INEXISTENTES: Inexistentes = { categorias: [], centros: [], pessoas: [] };
export const nenhumInexistente = (i: Inexistentes) => !i.categorias.length && !i.centros.length && !i.pessoas.length;

const valorDe = (l: Pick<LinhaAnalisada, "valores">, chave: string): string => l.valores[COLUNAS_LANCAMENTOS.find((c) => c.chave === chave)!.titulo] ?? "";
export const tipoDaLinhaLida = (l: Pick<LinhaAnalisada, "valores">, leitura: Leitura) => tipoDaLinha(valorDe(l, "valor"), leitura);

/** O nome não está nas opções. O que existe e não serve (inativo, grupo, repetido) é erro na linha, não cadastro novo */
function nomeNovo(nome: string, opcoes: OpcaoRef[], mapas: Record<string, Map<string, string>> | undefined, mapa: string): boolean {
  if (opcao(nome, opcoes, "").valor) return false;
  const k = chaveNome(nome);
  if (mapas?.[`${mapa}Ambiguas`]?.has(k)) return false;
  const recusa = mapas?.[`${mapa}Recusadas`]?.get(k);
  // Do outro lado há uma com o mesmo nome: deste lado ela ainda não existe
  return !recusa || recusa.startsWith("é uma categoria de ");
}

/** O que cada linha cita e o cadastro não tem, sem repetir, com quantas linhas usam */
export function inexistentesDaPlanilha(linhas: Pick<LinhaAnalisada, "valores">[], leitura: Leitura, ctx: ContextosLancamentos): Inexistentes {
  const cat = new Map<string, NovaCategoria>(), cen = new Map<string, NovoCentro>(), pes = new Map<string, NovaPessoa>();
  const lidas = linhas.map((l) => ({ l, tipo: tipoDaLinhaLida(l, leitura), pessoa: pessoaDaLinha(valorDe(l, "cliente_ou_fornecedor"), valorDe(l, "cnpj_cpf")) }))
    .filter((x) => (x.tipo === "RECEITA" ? ctx.receitas : ctx.despesas));
  // A mesma pessoa numa linha com documento e noutra só com o nome é uma só
  const docDoNome = new Map<string, string>();
  for (const { tipo, pessoa } of lidas) if (pessoa.nome && pessoa.doc) docDoNome.set(`${tipo}|${chaveNome(pessoa.nome)}`, pessoa.doc);
  for (const { l, tipo, pessoa } of lidas) {
    const c = (tipo === "RECEITA" ? ctx.receitas : ctx.despesas)!;
    const categoria = texto(valorDe(l, "categoria")), centro = texto(valorDe(l, "centro_de_custo"));
    if (categoria && nomeNovo(categoria, c.refs.categoria ?? [], c.mapas, "categorias")) {
      const k = `${tipo}|${chaveNome(categoria)}`;
      cat.set(k, { chave: k, tipo, nome: cat.get(k)?.nome ?? categoria, linhas: (cat.get(k)?.linhas ?? 0) + 1 });
    }
    if (centro && nomeNovo(centro, c.refs.centro_de_custo ?? [], c.mapas, "centros")) {
      const k = chaveNome(centro);
      cen.set(k, { chave: k, nome: cen.get(k)?.nome ?? centro, linhas: (cen.get(k)?.linhas ?? 0) + 1 });
    }
    if (pessoa.docInvalido || (!pessoa.nome && !pessoa.doc)) continue;
    const doc = pessoa.doc ?? docDoNome.get(`${tipo}|${chaveNome(pessoa.nome!)}`);
    const p = { ...pessoa, ...(doc && { doc }) };
    // Achado pelo que a própria linha traz, ou pelo documento que outra linha deu
    if (tipo === "RECEITA" ? acharCliente(pessoa, c.mapas!) ?? acharCliente(p, c.mapas!) : acharFornecedor(pessoa, c.mapas!) ?? acharFornecedor(p, c.mapas!)) continue;
    const k = `${tipo}|${doc ?? chaveNome(pessoa.nome!)}`;
    const ja = pes.get(k);
    pes.set(k, { chave: k, tipo, nome: ja?.nome ?? pessoa.nome ?? null, documento: doc ?? null, linhas: (ja?.linhas ?? 0) + 1 });
  }
  const porNome = <T extends { nome: string | null }>(xs: Iterable<T>) => [...xs].sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR"));
  return { categorias: porNome(cat.values()), centros: porNome(cen.values()), pessoas: porNome(pes.values()) };
}

/* ───────────────────────── O que a pessoa marcou para criar ───────────────────────── */

export interface PessoaEscolhida { chave: string; nome?: string; documento?: string }
export interface Criar { categorias: string[]; centros: string[]; pessoas: PessoaEscolhida[] }
export const CRIAR_NADA: Criar = { categorias: [], centros: [], pessoas: [] };

/** O que veio da tela: só listas de textos curtos; o resto é ignorado (o servidor confere com o que falta de verdade) */
export function lerCriar(bruto: unknown): Criar {
  let v: any = bruto;
  if (typeof bruto === "string") { try { v = JSON.parse(bruto); } catch { return CRIAR_NADA; } }
  if (!v || typeof v !== "object") return CRIAR_NADA;
  const s = (x: unknown): x is string => typeof x === "string" && x.length <= 300;
  const lista = (x: unknown) => (Array.isArray(x) ? x.filter(s) : []);
  return {
    categorias: lista(v.categorias), centros: lista(v.centros),
    pessoas: (Array.isArray(v.pessoas) ? v.pessoas : []).filter((p: any) => p && s(p.chave))
      .map((p: any) => ({ chave: p.chave, ...(s(p.nome) && p.nome.trim() && { nome: p.nome.trim() }), ...(s(p.documento) && p.documento.trim() && { documento: p.documento.trim() }) })),
  };
}

export interface NovoCliente { idVirtual: string; tipo: TipoLancamento; nome: string; documento: string | null }
export interface CadastrosNovos {
  categorias: { idVirtual: string; tipo: TipoLancamento; nome: string }[];
  centros: { idVirtual: string; nome: string }[];
  pessoas: NovoCliente[];
}
/** O id de um cadastro que só nasce ao confirmar */
export const ehVirtual = (id: unknown): id is string => typeof id === "string" && id.startsWith("novo:");

/** O que falta para poder criar a pessoa. O cliente precisa do CNPJ ou CPF; o fornecedor, só do nome */
export function erroDaPessoa(tipo: TipoLancamento, nome: string | null | undefined, documento: string | null | undefined): string | null {
  if (!nome?.trim()) return "Falta o nome.";
  if (documento && !tipoDocumento(documento)) return "CNPJ ou CPF inválido: confira os dígitos.";
  if (tipo === "RECEITA" && !documento) return "Falta o CNPJ ou CPF.";
  return null;
}

/**
 * Do que falta, o que a pessoa marcou e dá para criar. O nome e o documento que faltavam vêm da tela; o que a planilha
 * já trazia vale o da planilha.
 */
export function escolhidos(faltam: Inexistentes, criar: Criar): CadastrosNovos {
  const cat = new Set(criar.categorias), cen = new Set(criar.centros), pes = new Map(criar.pessoas.map((p) => [p.chave, p]));
  return {
    categorias: faltam.categorias.filter((c) => cat.has(c.chave)).map((c) => ({ idVirtual: `novo:cat:${c.chave}`, tipo: c.tipo, nome: c.nome })),
    centros: faltam.centros.filter((c) => cen.has(c.chave)).map((c) => ({ idVirtual: `novo:cen:${c.chave}`, nome: c.nome })),
    pessoas: faltam.pessoas.flatMap((p) => {
      const e = pes.get(p.chave);
      if (!e) return [];
      const nome = p.nome ?? e.nome ?? null, documento = p.documento ?? (e.documento ? soDigitos(e.documento) : null);
      return erroDaPessoa(p.tipo, nome, documento) ? [] : [{ idVirtual: `novo:pes:${p.chave}`, tipo: p.tipo, nome: nome!, documento }];
    }),
  };
}

/** Põe os cadastros novos no contexto (com o id que ainda não existe), para a conferência valer como se já existissem */
export function comNovos(ctx: ContextosLancamentos, novos: CadastrosNovos): ContextosLancamentos {
  const lado = (c: ContextoImportacao | undefined, tipo: TipoLancamento): ContextoImportacao | undefined => {
    if (!c) return undefined;
    const mapas = Object.fromEntries(Object.entries(c.mapas ?? {}).map(([k, m]) => [k, new Map(m)]));
    const por = (n: string) => (mapas[n] ??= new Map());
    for (const p of novos.pessoas.filter((x) => x.tipo === tipo)) {
      const k = chaveNome(p.nome);
      if (tipo === "RECEITA") {
        por("clientes").set(p.documento!, p.idVirtual); por("nomesClientes").set(p.idVirtual, p.nome);
        if (!mapas.clientesNome?.has(k)) por("clientesNome").set(k, p.documento!);
      } else {
        if (p.documento) por("fornecedoresDoc").set(p.documento, p.idVirtual);
        if (!mapas.fornecedoresNome?.has(k)) por("fornecedoresNome").set(k, p.idVirtual);
        por("nomesFornecedores").set(p.idVirtual, p.nome);
      }
    }
    return {
      ...c, mapas,
      refs: {
        ...c.refs,
        categoria: [...(c.refs.categoria ?? []), ...novos.categorias.filter((x) => x.tipo === tipo).map((x) => ({ valor: x.idVirtual, rotulo: x.nome }))],
        centro_de_custo: [...(c.refs.centro_de_custo ?? []), ...novos.centros.map((x) => ({ valor: x.idVirtual, rotulo: x.nome }))],
      },
    };
  };
  return { receitas: lado(ctx.receitas, "RECEITA"), despesas: lado(ctx.despesas, "DESPESA") };
}

/* ───────────────────────── A linha ───────────────────────── */

/** As mensagens das duas planilhas, com o nome das colunas desta */
const comNomeDaColuna = (e: string) => e
  .replace(/^conta_de_(recebimento|pagamento):/, "conta_financeira:").replace(/^data_do_(recebimento|pagamento):/, "data_da_baixa:")
  .replace("(preencha a coluna ou marque uma conta padrão em Contas bancárias)", "(escolha a conta na tela)")
  .replace(/^data_do_(recebimento|pagamento)/, "data_da_baixa");

/**
 * A planilha única para o motor comum: cada linha vira a linha da planilha de receitas ou da de despesas e passa pelas
 * regras dela. `contaId`: a conta escolhida na tela, que vale para toda linha sem conta escrita.
 */
export function defLancamentos(leitura: Leitura, ctx: ContextosLancamentos, contaId?: string | null): DefImportacao {
  const comConta = (c: ContextoImportacao): ContextoImportacao =>
    ({ ...c, mapas: { ...c.mapas, padroes: contaId ? new Map([["conta", contaId]]) : c.mapas?.padroes ?? new Map() } });
  const receitas = ctx.receitas && comConta(ctx.receitas), despesas = ctx.despesas && comConta(ctx.despesas);
  return {
    entidade: ENTIDADE_LANCAMENTOS, singular: "lançamento", plural: "lançamentos",
    chaveDescricao: "cliente ou fornecedor, código de referência e vencimento; sem código, a pessoa, a descrição, o vencimento e o valor",
    soCadastra: "A planilha só lança o que é novo. O que já existe fica de fora: enviar a mesma planilha de novo não lança em dobro.",
    avisoPrevia: "Entrada com valor positivo e saída com o sinal de menos, na mesma planilha. Cada linha é um lançamento à vista, sem rateio, parcelamento ou repetição.",
    colunas: COLUNAS_LANCAMENTOS, colunasLidas: COLUNAS_PARCELA_ANTERIOR,
    exportar: () => ({}),
    // Uma conta por contrato e mês: a mesma conferência da planilha de receitas
    conferirPlanilha: IMPORTACOES.receitas.conferirPlanilha,
    conferirIguais(linhas) {
      const lados = [receitas && IMPORTACOES.receitas.conferirIguais!(linhas, receitas), despesas && IMPORTACOES.despesas.conferirIguais!(linhas, despesas)].filter((x) => !!x);
      const juntar = <V,>(ms: Map<number, V>[]) => new Map(ms.flatMap((m) => [...m]));
      return { destino: juntar(lados.map((x) => x.destino)), avisos: juntar(lados.map((x) => x.avisos)), erros: juntar(lados.map((x) => x.erros)), vistas: new Set(lados.flatMap((x) => [...x.vistas])) };
    },
    prepararLinha: (ligar) => mensalidadePeloVencimento(ligar, COLUNAS_LANCAMENTOS, (v) => tipoDaLinha(v.valor, leitura) === "RECEITA"),
    // Cada lado compara com as contas dele
    avisarPlanilha: (linhas, todas) => new Map([
      ...(receitas ? IMPORTACOES.receitas.avisarPlanilha!(linhas, todas, receitas) : []), ...(despesas ? IMPORTACOES.despesas.avisarPlanilha!(linhas, todas, despesas) : []),
    ]),
    validar(v, _ctx, _atual, _mudou, propria) {
      const tipo = tipoDaLinha(v.valor, leitura);
      const c = tipo === "RECEITA" ? receitas : despesas;
      const pessoa = pessoaDaLinha(v.cliente_ou_fornecedor, v.cnpj_cpf);
      if (!c) return { ok: false, rotulo: [texto(v.descricao), pessoa.nome].filter(Boolean).join(" — "), erros: [semPermissaoDoLado(tipo)] };
      const parcela = lerParcela(v, v.data_da_baixa, "data_da_baixa");
      if (parcela.cancelada) return { ok: false, rotulo: [texto(v.descricao), pessoa.nome].filter(Boolean).join(" — "), erros: [PARCELA_CANCELADA], fora: true };
      const comum = { descricao: v.descricao, valor: v.valor, vencimento: v.vencimento, data_de_competencia: v.data_de_competencia, categoria: v.categoria,
        valor_em_aberto: v.valor_em_aberto, ultimo_pagamento: v.ultimo_pagamento, situacao: v.situacao, centro_de_custo: v.centro_de_custo, forma_de_pagamento: v.forma_de_pagamento, codigo_de_referencia: v.codigo_de_referencia, observacao: v.observacao };
      const erros: string[] = [];
      let r;
      if (tipo === "RECEITA") {
        let doc: Celula = v.cnpj_cpf;
        if (!pessoa.docInvalido) {
          const achado = pessoa.nome || pessoa.doc ? acharCliente(pessoa, c.mapas!) : null;
          if (!pessoa.nome && !pessoa.doc) erros.push("cliente_ou_fornecedor: a receita precisa do cliente.");
          else if (achado && "erro" in achado) erros.push(achado.erro);
          else if (!achado && !pessoa.doc) erros.push(`cliente_ou_fornecedor: “${pessoa.nome}” não está cadastrado.`);
          doc = achado && "doc" in achado ? achado.doc : pessoa.doc ?? null;
        }
        r = IMPORTACOES.receitas.validar({ ...comum, cnpj_cpf: doc, nsu: v.nsu, conta_de_recebimento: v.conta_financeira, data_do_recebimento: v.data_da_baixa, contrato: v.contrato, origem_da_conta: v.origem_da_conta }, c, undefined, undefined, propria);
        // O cliente já tem a mensagem desta planilha: sai a da outra
        if (!r.ok) r = { ...r, erros: r.erros.filter((e) => !(erros.length && e === "cnpj_cpf: obrigatório.")) };
        if (r.rotulo && pessoa.nome && !r.rotulo.includes(" — ")) r = { ...r, rotulo: r.rotulo.replace(texto(v.descricao) ?? "", (d) => `${d} — ${pessoa.nome}`) };
      } else {
        if (pessoa.docInvalido) erros.push(`cnpj_cpf: “${pessoa.docInvalido}” não é um CNPJ nem um CPF válido.`);
        const achado = !pessoa.docInvalido && (pessoa.nome || pessoa.doc) ? acharFornecedor(pessoa, c.mapas!) : null;
        r = IMPORTACOES.despesas.validar({ ...comum, fornecedor: achado?.busca ?? pessoa.doc ?? pessoa.nome ?? null, conta_de_pagamento: v.conta_financeira, data_do_pagamento: v.data_da_baixa }, c, undefined, undefined, propria);
      }
      const todos = [...erros, ...(r.ok ? [] : r.erros.map(comNomeDaColuna))];
      // A que já está no Frivo fica de fora, como nas planilhas de um lado só: não é erro para corrigir
      if (!r.ok && r.fora && !erros.length) return r;
      if (todos.length || !r.ok) return { ok: false, rotulo: r.rotulo, erros: todos };
      return { ...r, dados: { ...r.dados, tipo } };
    },
  };
}

/* ───────────────────────── O resumo da conferência ───────────────────────── */

export interface TotalLado { quantidade: number; valor: number; baixados: number }
/** Quantas receitas e despesas entram, com o total de cada lado (em centavos por dentro) */
export function totaisDaPlanilha(linhas: Pick<LinhaAnalisada, "status" | "dados">[]): Record<TipoLancamento, TotalLado> {
  const t = { RECEITA: { quantidade: 0, valor: 0, baixados: 0 }, DESPESA: { quantidade: 0, valor: 0, baixados: 0 } };
  for (const l of linhas) {
    if (l.status !== "criar" || !l.dados) continue;
    const x = t[l.dados.tipo as TipoLancamento];
    x.quantidade++; x.valor += Math.round(Number(l.dados.valor) * 100);
    if (l.dados.dataRecebimento || l.dados.dataPagamento) x.baixados++;
  }
  return { RECEITA: { ...t.RECEITA, valor: t.RECEITA.valor / 100 }, DESPESA: { ...t.DESPESA, valor: t.DESPESA.valor / 100 } };
}

export type LinhaPreviaLancamento = Pick<LinhaAnalisada, "linha" | "status" | "rotulo" | "erros" | "avisos" | "valores"> & { tipo: TipoLancamento };
/** O motivo de cada cadastro não poder nascer daqui: a permissão, ou o que a empresa exige no cadastro do cliente */
export interface SemCriar { categorias: string | null; centros: string | null; clientes: string | null; fornecedores: string | null }
export interface PreviaLancamentos {
  leitura: Leitura;
  linhas: LinhaPreviaLancamento[];
  resumo: Analise["resumo"];
  totais: Record<TipoLancamento, TotalLado>;
  colunasIgnoradas: string[];
  colunas: Analise["colunas"];
  faltam: Inexistentes;
  /** Por que não dá para criar daqui (vazio = dá) */
  semCriar: SemCriar;
  contas: { id: string; nome: string; padrao: boolean }[];
  /** As contas sem saldo inicial em que a planilha dá baixa: nelas, a conta antiga muda o saldo */
  semSaldo: BaixaSemSaldo[];
  /** Alguma linha usa a conta escolhida na tela */
  precisaDeConta: boolean;
  /** Os meses fechados em que alguma linha entra ("AAAA-MM") */
  mesesFechados: string[];
}
