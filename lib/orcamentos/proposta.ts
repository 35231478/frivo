/**
 * Proposta corporativa — regras puras do documento do orçamento (servidor, tela e documento usam
 * as mesmas): número formal, normas atendidas, "Não incluso", garantias, RT/ART, timbre da empresa
 * e o bloco "Para:" do cliente. Campo vazio = o bloco/linha não aparece (orçamento antigo fica igual).
 */
import { formatarCep } from "@/lib/cep";

const t = (v: string | null | undefined) => (v ?? "").trim();

// ───────────────────────── Número formal ─────────────────────────

/** O "Orçamento Nº" do documento: "ORC-3358" → "3358" (formato novo); "ORC-2026-0147" → "2026-0147" (antigo). Fora do padrão sai como está. */
export function numeroFormalOrcamento(codigo: string): string {
  const m = /^ORC-((?:\d{4}-)?\d+)$/.exec(codigo.trim());
  return m ? m[1] : codigo;
}

/**
 * PC2-20: o número como o CLIENTE vê, um formato só (documento, página, portal, e-mails): "Nº 3358".
 * O código interno (ORC-3358) continua nas telas do escritório.
 */
export const numeroDoOrcamentoParaOCliente = (codigo: string) => `Nº ${numeroFormalOrcamento(codigo)}`;

/** "Orçamento Nº 3358" ou, na proposta de contrato, "Proposta Nº 3358" */
export const tituloDoOrcamentoParaOCliente = (o: { codigo: string; proposta?: boolean }) =>
  `${o.proposta ? "Proposta" : "Orçamento"} ${numeroDoOrcamentoParaOCliente(o.codigo)}`;

// ───────────────────────── Normas ─────────────────────────

export interface Norma { codigo: string; titulo: string; descricao: string }

/** Normas que a proposta pode declarar atendidas (ligáveis por orçamento; padrão em Configurações). */
export const NORMAS: readonly Norma[] = [
  { codigo: "NBR_16401", titulo: "ABNT NBR 16401", descricao: "Instalações de ar-condicionado — sistemas centrais e unitários (projeto, conforto térmico e qualidade do ar interior)" },
  { codigo: "NBR_13971", titulo: "ABNT NBR 13971", descricao: "Sistemas de refrigeração, condicionamento de ar, ventilação e aquecimento — manutenção programada" },
  { codigo: "PMOC", titulo: "PMOC — Lei nº 13.589/2018", descricao: "Plano de Manutenção, Operação e Controle dos sistemas de climatização" },
];

/** Mantém só códigos conhecidos, sem repetir, na ordem da lista NORMAS. */
export function normasValidas(codigos: readonly string[] | null | undefined): string[] {
  const pedidos = new Set(codigos ?? []);
  return NORMAS.filter((n) => pedidos.has(n.codigo)).map((n) => n.codigo);
}

export function normasDoDocumento(codigos: readonly string[] | null | undefined): Norma[] {
  const validas = new Set(normasValidas(codigos));
  return NORMAS.filter((n) => validas.has(n.codigo));
}

// ───────────────────────── Não incluso ─────────────────────────

/**
 * Sugestões rápidas do "Não incluso" (o campo é texto livre, uma exclusão por linha; a sugestão
 * entra como linha nova e dá para editar depois — ex.: trocar os "3 metros"). As primeiras
 * NAO_INCLUSO_VISIVEIS aparecem sempre; o resto, em "mais sugestões".
 */
export const NAO_INCLUSO_SUGESTOES = [
  "Obra civil (alvenaria, forro, pintura e acabamentos)",
  "Infraestrutura elétrica além do ponto de força",
  "Tubulação frigorígena além de 3 metros",
  "Dreno além de 3 metros",
  "Remoção e descarte do equipamento antigo",
  "Andaimes, plataforma elevatória ou equipamento de acesso",
  "Suportes e mão-francesa",
  "Bomba de dreno",
  "Furação em concreto ou alvenaria",
  "Projeto e ART (quando cobrados à parte)",
  "Içamento ou guindaste",
  "Trabalho noturno, em fim de semana ou feriado",
  "Materiais de acabamento",
  "Pintura",
  "Limpeza pós-obra",
  "Remoção de entulho e descarte",
  "Deslocamento fora da região de atendimento",
  "Taxas de acesso, liberação ou integração no local",
] as const;

export const NAO_INCLUSO_VISIVEIS = 8;

/** Uma exclusão por linha: sem vazias, sem marcador ("-", "•", "*") e sem repetir. */
export function linhasNaoIncluso(texto: string | null | undefined): string[] {
  const vistas = new Set<string>();
  const saida: string[] = [];
  for (const bruta of (texto ?? "").split(/\r?\n/)) {
    const l = bruta.replace(/^\s*[-•*–]\s*/, "").trim();
    const chave = l.toLocaleLowerCase("pt-BR");
    if (!l || vistas.has(chave)) continue;
    vistas.add(chave);
    saida.push(l);
  }
  return saida;
}

/** Acrescenta uma sugestão ao texto (uma por linha), sem duplicar. */
export function adicionarNaoIncluso(texto: string, item: string): string {
  const linhas = linhasNaoIncluso(texto);
  if (linhas.some((l) => l.toLocaleLowerCase("pt-BR") === item.toLocaleLowerCase("pt-BR"))) return texto;
  return [...(texto.trim() ? [texto.replace(/\s+$/, "")] : []), item].join("\n");
}

// ───────────────────────── Tabela de itens ─────────────────────────

const casasDecimais = (n: number) => {
  const s = String(n);
  const i = s.indexOf(".");
  return i < 0 || /e/i.test(s) ? 0 : s.length - i - 1;
};

/**
 * Quantidades de um grupo alinhadas pela vírgula (coluna à direita): se alguma tem casas decimais,
 * todas saem com o mesmo número de casas (até 3) — "1,00 / 2,50"; tudo inteiro fica "1 / 3".
 */
export function quantidadesAlinhadas(qtds: readonly number[]): string[] {
  const casas = Math.min(3, Math.max(0, ...qtds.map((q) => casasDecimais(Number(q) || 0))));
  return qtds.map((q) => (Number(q) || 0).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas }));
}

// Um formatador só: montar um a cada valor custava ~290 ms por letra digitada na busca do Extrato, no celular simples
const DUAS_CASAS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Valor em reais sem o "R$" (a coluna diz "(R$)"), sempre com 2 casas: alinha pela vírgula. */
export const valorSemMoeda = (v: number) =>
  DUAS_CASAS.format(Math.abs(Number(v) || 0) < 0.005 ? 0 : Number(v));

// ───────────────────────── Item do documento ─────────────────────────

/** Separador que o construtor põe entre o nome do catálogo e a descrição cadastrada: "Nome — descrição" */
export const SEPARADOR_DESCRICAO_ITEM = " — ";

/**
 * ANOTAÇÕES 03/12 ("tirar o código dos produtos, fica muito amontoado"): a importação do sistema anterior gravou na
 * DESCRIÇÃO do produto o código de origem e a categoria ("Cód. Field: PRD-DIV-090 · Peças de reposição e Materiais…").
 * Isso não é descrição: na linha do item (orçamento novo/editar/ver, documento e PDF) essa linha sai. O código continua
 * no cadastro e na busca (que procura na descrição e no código de origem). Só sai a linha que é EXATAMENTE essa marca
 * ("Cód. <sistema>: <código>", com ou sem " · <categoria>"); o resto da descrição fica.
 */
const MARCA_IMPORTACAO = /^\s*C[óo]d(?:igo|\.)?\s+[^\s:·—][^:·—\n]{0,40}:\s*[^\s·—]+(?:\s*·\s*[^\n]*)?\s*$/i;
export function semMarcaDeImportacao(detalhe: string | null | undefined): string | null {
  if (detalhe == null) return null;
  const linhas = detalhe.split("\n");
  const restantes = linhas.filter((l) => !MARCA_IMPORTACAO.test(l));
  if (restantes.length === linhas.length) return detalhe; // sem marca: intocado (inclusive o espaço que se digita)
  const limpo = restantes.join("\n").trim();
  return limpo ? limpo : null;
}

/** O texto do item como o construtor grava ao escolher do catálogo (o documento separa de volta) */
export const descricaoDoCatalogo = (nome: string, descricao?: string | null) => {
  const d = t(semMarcaDeImportacao(descricao));
  return d ? `${nome}${SEPARADOR_DESCRICAO_ITEM}${d}` : nome;
};

/**
 * Anotações 01/12 — as mesmas partes para EDITAR (construtor do orçamento): nome no campo da linha e a descrição
 * cadastrada na linha própria, embaixo. Sem aparar nada (o espaço digitado no fim não some no meio da digitação).
 * Só para item do catálogo; o texto gravado continua um só ("Nome — descrição").
 */
export function partesEditaveisDoItem(descricao: string, nomeCatalogo?: string | null): { nome: string; detalhe: string | null } {
  const nomeCat = t(nomeCatalogo);
  // Anotações 03/12: a marca da importação ("Cód. Field: … · categoria") não aparece na linha (ver semMarcaDeImportacao)
  if (nomeCat && descricao.startsWith(nomeCat + SEPARADOR_DESCRICAO_ITEM)) return { nome: nomeCat, detalhe: semMarcaDeImportacao(descricao.slice(nomeCat.length + SEPARADOR_DESCRICAO_ITEM.length)) };
  const i = descricao.indexOf(SEPARADOR_DESCRICAO_ITEM);
  if (i > 0) return { nome: descricao.slice(0, i), detalhe: semMarcaDeImportacao(descricao.slice(i + SEPARADOR_DESCRICAO_ITEM.length)) };
  return { nome: descricao, detalhe: null };
}

/** Junta de volta o que se editou: descrição vazia (só espaços) tira a descrição do item. */
export const juntarPartesDoItem = (nome: string, detalhe: string | null) =>
  (detalhe != null && detalhe.trim() ? `${nome}${SEPARADOR_DESCRICAO_ITEM}${detalhe}` : nome);

/**
 * Separa o nome do item (destaque) da descrição cadastrada (linha de baixo, discreta). Só separa o que
 * veio do catálogo: com o nome atual do serviço/produto, pelo prefixo "Nome — "; vinculado mas renomeado
 * depois, no 1º " — ". Item digitado à mão (sem vínculo) fica inteiro como nome — nada muda nele.
 */
export function partesItemDocumento(
  descricao: string, catalogo: { vinculado: boolean; nome?: string | null } = { vinculado: false },
): { nome: string; detalhe: string | null } {
  const texto = t(descricao);
  const nomeCat = t(catalogo.nome);
  // Anotações 03/12: a marca da importação ("Cód. Field: … · categoria") não vai para o documento (semMarcaDeImportacao)
  if (nomeCat && texto.startsWith(nomeCat + SEPARADOR_DESCRICAO_ITEM)) {
    return { nome: nomeCat, detalhe: t(semMarcaDeImportacao(texto.slice(nomeCat.length + SEPARADOR_DESCRICAO_ITEM.length))) || null };
  }
  // (o texto já vem aparado: o separador nunca está no início nem sobra descrição vazia depois dele)
  const i = catalogo.vinculado ? texto.indexOf(SEPARADOR_DESCRICAO_ITEM) : -1;
  if (i > 0) return { nome: texto.slice(0, i).trim(), detalhe: t(semMarcaDeImportacao(texto.slice(i + SEPARADOR_DESCRICAO_ITEM.length))) || null };
  return { nome: texto, detalhe: null };
}

// ───────────────────────── Nome do arquivo (PDF) ─────────────────────────

/** Tira o que não pode em nome de arquivo (/ \ : * ? " < > | e controles); espaços repetidos viram um */
export function limparNomeArquivo(v: string, max = 150): string {
  const limpo = v.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return limpo.slice(0, max).trim().replace(/[. ]+$/, "");
}

/**
 * Título da página do documento = nome sugerido ao salvar em PDF:
 * "Orçamento 2026-0015 - CENTRO DE ATIVIDADES SESI RIO VERDE" (sem cliente: só "Orçamento 2026-0015").
 */
export function tituloArquivoOrcamento(codigo: string, cliente?: string | null, venda = false): string {
  const base = `${venda ? "Venda" : "Orçamento"} ${numeroFormalOrcamento(codigo)}`;
  const c = t(cliente);
  return limparNomeArquivo(c ? `${base} - ${c}` : base);
}

// ───────────────────────── Condições ─────────────────────────

export interface CondicoesEntrada {
  prazoExecucao?: string | null;
  formaPagamento?: string | null;
  garantiaServico?: string | null;
  garantiaPecas?: string | null;
  validadeEm?: string | null; // já formatada (dd/MM/yyyy)
}

/** As linhas do bloco "Condições" do documento, na ordem do comprador; só as preenchidas. */
export function linhasCondicoes(c: CondicoesEntrada): { chave: string; rotulo: string; valor: string }[] {
  const linhas = [
    { chave: "prazo-execucao", rotulo: "Prazo de execução dos serviços", valor: t(c.prazoExecucao) },
    { chave: "forma-pagamento", rotulo: "Forma de pagamento", valor: t(c.formaPagamento) },
    { chave: "garantia-servico", rotulo: "Garantia dos serviços", valor: t(c.garantiaServico) },
    { chave: "garantia-pecas", rotulo: "Garantia das peças", valor: t(c.garantiaPecas) },
    { chave: "validade", rotulo: "Validade da proposta", valor: t(c.validadeEm) },
  ];
  return linhas.filter((l) => l.valor);
}

// ───────────────────────── Responsável técnico / ART ─────────────────────────

export const NOTA_ART_APOS_APROVACAO = "ART emitida após aprovação";

/** "ART nº 123" quando já existe; senão a nota padrão. */
export function textoArt(artNumero: string | null | undefined): string {
  return t(artNumero) ? `ART nº ${t(artNumero)}` : NOTA_ART_APOS_APROVACAO;
}

/** Validade padrão em dias (Configurações): 1 a 365; fora disso ou inválido = 10. */
export function diasValidadeValidos(dias: unknown, padrao = 10): number {
  const n = Math.trunc(Number(dias));
  return Number.isFinite(n) && n >= 1 && n <= 365 ? n : padrao;
}

// ───────────────────────── Timbre e destinatário ─────────────────────────

export interface EnderecoPartes {
  endereco?: string | null; // logradouro
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  estado?: string | null;
  cep?: string | null;
}

/** "Rua X, 100 — Sala 2 — Centro — São Paulo/SP — CEP 01310-100" (só as partes preenchidas). */
export function enderecoEmLinha(e: EnderecoPartes): string {
  const partes: string[] = [];
  if (t(e.endereco)) partes.push(`${t(e.endereco)}${t(e.numero) ? `, ${t(e.numero)}` : ""}`);
  if (t(e.complemento)) partes.push(t(e.complemento));
  if (t(e.bairro)) partes.push(t(e.bairro));
  if (t(e.cidade)) partes.push(t(e.estado) ? `${t(e.cidade)}/${t(e.estado)}` : t(e.cidade));
  if (t(e.cep)) partes.push(`CEP ${formatarCep(t(e.cep))}`);
  return partes.join(" — ");
}

export interface EmpresaTimbre extends EnderecoPartes {
  nome: string;
  nomeFantasia?: string | null;
  cnpj: string;
  inscricaoEstadual?: string | null;
  inscricaoMunicipal?: string | null;
  /** "Minha empresa vende" (Dados da empresa): sem Produto, não sai a inscrição estadual; sem Serviço, a municipal */
  vendeProduto?: boolean;
  vendeServico?: boolean;
  telefone?: string | null;
  celular?: string | null;
  email?: string | null;
  site?: string | null;
}

export interface Timbre {
  /** Nome de destaque (fantasia, se houver) */
  titulo: string;
  /** Razão social (quando difere do título) */
  razaoSocial: string | null;
  /** "CNPJ … · IE … · IM …" */
  documentos: string;
  endereco: string;
  /** "Tel … · e-mail · site" */
  contato: string;
}

export function timbreEmpresa(
  e: EmpresaTimbre,
  fmt: { doc?: (d: string) => string; tel?: (d: string) => string } = {},
): Timbre {
  const doc = fmt.doc ?? ((d: string) => d);
  const tel = fmt.tel ?? ((d: string) => d);
  const titulo = t(e.nomeFantasia) || e.nome;
  const docs = t(e.cnpj) ? [`CNPJ ${doc(e.cnpj)}`] : [];
  if (e.vendeProduto !== false && t(e.inscricaoEstadual)) docs.push(`IE ${t(e.inscricaoEstadual)}`);
  if (e.vendeServico !== false && t(e.inscricaoMunicipal)) docs.push(`IM ${t(e.inscricaoMunicipal)}`);
  const fones = [e.telefone, e.celular].map(t).filter(Boolean).map(tel);
  const contato = [fones.length ? `Tel. ${fones.join(" / ")}` : "", t(e.email), t(e.site).replace(/^https?:\/\//, "").replace(/\/$/, "")].filter(Boolean);
  return {
    titulo,
    razaoSocial: titulo !== e.nome ? e.nome : null,
    documentos: docs.join(" · "),
    endereco: enderecoEmLinha(e),
    contato: contato.join(" · "),
  };
}

export interface ClientePara extends EnderecoPartes {
  nome: string;
  nomeFantasia?: string | null;
  cpfCnpj: string | null;
  inscricaoEstadual?: string | null;
  contato?: string | null;
  telefone?: string | null;
  email?: string | null;
}
export interface UnidadePara {
  nome: string;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  estado?: string | null;
  cep?: string | null;
}
export interface ContatoPara { nome: string; cargo?: string | null; email?: string | null; telefone?: string | null; whatsapp?: string | null }

export interface Destinatario {
  razaoSocial: string;
  nomeFantasia: string | null;
  documentos: string;
  /** "A/C Fulana (Compras)" — o contato escolhido; sem ele, o "contato" do cadastro do cliente */
  aosCuidados: string | null;
  /** E-mail/telefone do contato A/C (ou do cliente) */
  contato: string;
  /** Unidade escolhida (nome), quando houver */
  unidade: string | null;
  /** Endereço da unidade; sem unidade (ou unidade sem endereço), o do cliente */
  endereco: string;
}

export function destinatarioOrcamento(
  c: ClientePara,
  unidade: UnidadePara | null | undefined,
  contato: ContatoPara | null | undefined,
  fmt: { doc?: (d: string) => string; tel?: (d: string) => string } = {},
): Destinatario {
  const doc = fmt.doc ?? ((d: string) => d);
  const tel = fmt.tel ?? ((d: string) => d);
  const pessoaJuridica = (c.cpfCnpj ?? "").replace(/\D/g, "").length > 11;
  // sem documento no cadastro, sem o rótulo sozinho ("CPF")
  const docs = t(c.cpfCnpj) ? [`${pessoaJuridica ? "CNPJ" : "CPF"} ${doc(c.cpfCnpj!)}`] : [];
  if (t(c.inscricaoEstadual)) docs.push(`IE ${t(c.inscricaoEstadual)}`);
  const ac = contato ? `${contato.nome}${t(contato.cargo) ? ` (${t(contato.cargo)})` : ""}` : t(c.contato) || null;
  const fone = contato ? t(contato.telefone) || t(contato.whatsapp) : t(c.telefone);
  const email = contato ? t(contato.email) : t(c.email);
  const endUnidade = unidade ? enderecoEmLinha({ ...unidade, endereco: unidade.logradouro }) : "";
  return {
    razaoSocial: c.nome,
    nomeFantasia: t(c.nomeFantasia) && t(c.nomeFantasia) !== c.nome ? t(c.nomeFantasia) : null,
    documentos: docs.join(" · "),
    aosCuidados: ac,
    contato: [fone ? tel(fone) : "", email].filter(Boolean).join(" · "),
    unidade: unidade ? unidade.nome : null,
    endereco: endUnidade || enderecoEmLinha(c),
  };
}

/** Uma OS vinculada ao orçamento (orcamento_ordens_servico), só o que o documento usa */
export interface OsVinculadaDoc {
  ordemServico: { numero: string; criadoEm?: Date | string | null; empresaId?: string | null } | null;
}

/**
 * Os números das OS vinculadas que o documento do cliente mostra ("OS: OS-753, OS-754"): só as da
 * MESMA empresa do orçamento (multiempresa), sem repetir, sem vazio, na ordem em que as OS foram
 * abertas (a mais antiga primeiro; empate pelo número). Sem nenhuma, a linha não aparece. Só o
 * número — o link clicável para o cliente fica para depois (exige link público da OS com token).
 */
export function numerosOsDoDocumento(vinculos: readonly OsVinculadaDoc[] | null | undefined, empresaId?: string | null): string[] {
  const ms = (d: Date | string | null | undefined) => { const t = d ? new Date(d).getTime() : NaN; return Number.isFinite(t) ? t : Infinity; };
  const vistos = new Set<string>();
  return (vinculos ?? [])
    .map((v) => v.ordemServico)
    .filter((os): os is NonNullable<OsVinculadaDoc["ordemServico"]> => !!os && !!os.numero?.trim() && (!empresaId || !os.empresaId || os.empresaId === empresaId))
    .sort((a, b) => ms(a.criadoEm) - ms(b.criadoEm) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }))
    .map((os) => os.numero.trim())
    .filter((n) => (vistos.has(n) ? false : (vistos.add(n), true)));
}
