/**
 * Emissão de boleto no Inter (Cobrança v3), regra pura: o corpo da chamada, o que conferir antes de chamar o banco
 * e as recusas do banco em português. Sem rede e sem banco de dados (testável).
 *
 * Formato da v3 (changelog oficial do Inter de 18/05/2026): multa e mora são { codigo, taxa } e valem sempre a
 * partir do dia seguinte ao vencimento (sem data). Os nomes da v2 (codigoMulta, codigoMora, codigoDesconto) a v3
 * recusa. Valor mínimo do boleto: R$ 2,50 (central de ajuda do Inter).
 */

export const VALOR_MINIMO_BOLETO_INTER = 2.5;

/** Tamanhos máximos que conferimos antes de chamar o banco (o banco ainda confere tudo e a recusa dele aparece) */
const MAXIMOS = { nome: 100, endereco: 100, numero: 10, bairro: 60, cidade: 60, seuNumero: 15, mensagem: 78 } as const;

export interface PagadorInter {
  nome: string;
  cpfCnpj: string;
  tipoPessoa?: "FISICA" | "JURIDICA";
  cep?: string; endereco?: string; numero?: string; bairro?: string; cidade?: string; uf?: string;
}

export interface DadosCobrancaInter {
  seuNumero: string;
  valorNominal: number;
  /** yyyy-mm-dd */
  dataVencimento: string;
  mensagem?: string;
  descontoValor?: number;
  multaPercentual?: number;
  jurosPercentualMes?: number;
  pagador: PagadorInter;
}

const soDigitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const limpo = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const opcional = (s: string | null | undefined) => (limpo(s) ? limpo(s) : undefined);
const dinheiro = (n: number) => Math.round(n * 100) / 100;
const reais = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Pessoa física ou jurídica pelo documento (14 dígitos = CNPJ); o cadastro só decide quando o documento não diz */
export function tipoPessoaDoDocumento(cpfCnpj: string, doCadastro?: "FISICA" | "JURIDICA"): "FISICA" | "JURIDICA" {
  const n = soDigitos(cpfCnpj).length;
  if (n === 14) return "JURIDICA";
  if (n === 11) return "FISICA";
  return doCadastro ?? "JURIDICA";
}

/** O corpo do POST /cobranca/v3/cobrancas */
export function corpoCobrancaInter(d: DadosCobrancaInter): Record<string, unknown> {
  const p = d.pagador;
  const body: Record<string, any> = {
    seuNumero: limpo(d.seuNumero).slice(0, MAXIMOS.seuNumero),
    valorNominal: dinheiro(d.valorNominal),
    dataVencimento: d.dataVencimento,
    numDiasAgenda: 0,
    pagador: {
      cpfCnpj: soDigitos(p.cpfCnpj),
      tipoPessoa: tipoPessoaDoDocumento(p.cpfCnpj, p.tipoPessoa),
      nome: limpo(p.nome),
      endereco: limpo(p.endereco),
      numero: opcional(p.numero),
      bairro: opcional(p.bairro),
      cidade: limpo(p.cidade),
      uf: limpo(p.uf).toUpperCase(),
      cep: soDigitos(p.cep),
    },
  };
  // Campo vazio não vai (o JSON.stringify também tira undefined; aqui fica explícito)
  for (const k of Object.keys(body.pagador)) if (body.pagador[k] === undefined) delete body.pagador[k];
  const msg = limpo(d.mensagem);
  if (msg) body.mensagem = { linha1: msg.slice(0, MAXIMOS.mensagem) };
  if (d.descontoValor && d.descontoValor > 0) {
    body.desconto = { codigo: "VALORFIXODATAINFORMADA", valor: dinheiro(d.descontoValor), quantidadeDias: 0 };
  }
  if (d.multaPercentual && d.multaPercentual > 0) body.multa = { codigo: "PERCENTUAL", taxa: dinheiro(d.multaPercentual) };
  if (d.jurosPercentualMes && d.jurosPercentualMes > 0) body.mora = { codigo: "TAXAMENSAL", taxa: dinheiro(d.jurosPercentualMes) };
  return body;
}

/**
 * O que o banco recusaria, conferido antes da chamada: cada item diz o campo e o porquê (vazio = pode chamar).
 * `hoje` = yyyy-mm-dd no fuso do Brasil.
 */
export function problemasDaCobrancaInter(d: DadosCobrancaInter, hoje: string): string[] {
  const p = d.pagador;
  const f: string[] = [];
  if (!(d.valorNominal >= VALOR_MINIMO_BOLETO_INTER)) {
    f.push(`Valor: o boleto no Inter é de no mínimo ${reais(VALOR_MINIMO_BOLETO_INTER)} (esta conta tem ${reais(d.valorNominal || 0)}).`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dataVencimento)) f.push("Vencimento: data inválida.");
  else if (d.dataVencimento < hoje) f.push("Vencimento: a data já passou; escolha hoje ou depois.");
  if (!limpo(d.seuNumero)) f.push("Número da conta: vazio.");
  const doc = soDigitos(p.cpfCnpj);
  if (doc.length !== 11 && doc.length !== 14) f.push("CPF/CNPJ do cliente: precisa ter 11 (CPF) ou 14 (CNPJ) dígitos.");
  const tamanho = (rotulo: string, v: string | undefined, max: number, obrigatorio: boolean) => {
    const t = limpo(v);
    if (!t) { if (obrigatorio) f.push(`${rotulo} do cliente: vazio.`); return; }
    if (t.length > max) f.push(`${rotulo} do cliente: tem ${t.length} caracteres; o banco aceita até ${max}.`);
  };
  tamanho("Nome", p.nome, MAXIMOS.nome, true);
  tamanho("Endereço", p.endereco, MAXIMOS.endereco, true);
  tamanho("Número do endereço", p.numero, MAXIMOS.numero, false);
  tamanho("Bairro", p.bairro, MAXIMOS.bairro, false);
  tamanho("Cidade", p.cidade, MAXIMOS.cidade, true);
  if (!/^[A-Z]{2}$/.test(limpo(p.uf).toUpperCase())) f.push("UF do cliente: use a sigla do estado (ex.: GO).");
  if (soDigitos(p.cep).length !== 8) f.push("CEP do cliente: precisa ter 8 dígitos.");
  return f;
}

/** A frase única da recusa antes do banco */
export const textoProblemasDaCobranca = (f: string[]) => `O boleto não foi enviado ao banco. Corrija: ${f.join(" ")}`;

/** O nome do campo do Inter na tela (propriedade da violação → o que a pessoa reconhece) */
const ROTULOS: Record<string, string> = {
  seuNumero: "Número da conta",
  valorNominal: "Valor",
  dataVencimento: "Vencimento",
  numDiasAgenda: "Dias para baixa",
  formasRecebimento: "Formas de recebimento",
  "pagador.cpfCnpj": "CPF/CNPJ do cliente",
  "pagador.tipoPessoa": "Tipo de pessoa do cliente",
  "pagador.nome": "Nome do cliente",
  "pagador.endereco": "Endereço do cliente",
  "pagador.numero": "Número do endereço do cliente",
  "pagador.complemento": "Complemento do cliente",
  "pagador.bairro": "Bairro do cliente",
  "pagador.cidade": "Cidade do cliente",
  "pagador.uf": "UF do cliente",
  "pagador.cep": "CEP do cliente",
  "pagador.email": "E-mail do cliente",
  "pagador.ddd": "DDD do cliente",
  "pagador.telefone": "Telefone do cliente",
  multa: "Multa",
  mora: "Juros",
  desconto: "Desconto",
  mensagem: "Mensagem do boleto",
};

function rotuloDaPropriedade(prop: string): string {
  const p = prop.replace(/^\$?\.?/, "").replace(/\[\d+\]/g, "").replace(/^(body|request)\./i, "");
  if (ROTULOS[p]) return ROTULOS[p];
  const raiz = p.split(".")[0];
  if (ROTULOS[raiz]) return ROTULOS[raiz];
  return p || "Campo";
}

/**
 * A recusa do banco em português. A Cobrança v3 responde { title, detail, violacoes: [{ propriedade, razao, valor }] };
 * o detail sozinho é genérico ("Verifique se os dados informados..."): o que serve está nas violações.
 */
export function textoErroInter(json: unknown): string {
  if (json == null || json === "") return "o banco não disse o motivo";
  if (typeof json === "string") return json.slice(0, 300);
  const j = json as Record<string, any>;
  const violacoes: any[] = Array.isArray(j.violacoes) ? j.violacoes : Array.isArray(j.violations) ? j.violations : [];
  if (violacoes.length) {
    const itens = violacoes.slice(0, 8).map((v) => {
      const campo = rotuloDaPropriedade(String(v?.propriedade ?? v?.property ?? ""));
      const razao = String(v?.razao ?? v?.reason ?? v?.message ?? "recusado").trim();
      const valor = v?.valor ?? v?.value;
      const mostrado = valor === undefined || valor === null || valor === "" ? "" : ` (enviado: "${String(valor).slice(0, 60)}")`;
      return `${campo}: ${razao}${mostrado}`;
    });
    return itens.join("; ");
  }
  const texto = j.detail ?? j.title ?? j.message ?? j.error_description ?? j.error;
  return texto ? String(texto) : JSON.stringify(j).slice(0, 200);
}

/** Erro de conexão (TLS/rede) em português claro; null = não é um caso conhecido */
export function textoErroDeRede(mensagem: string | null | undefined): string | null {
  const m = String(mensagem ?? "").toLowerCase();
  if (/unknown ca|alert number 48|alert 48|certificate unknown|bad certificate|alert number 42|alert number 46/.test(m)) {
    return "O banco recusou o certificado: confira se ele é do mesmo ambiente escolhido (Sandbox ou Produção) e se é o par certo de certificado e chave.";
  }
  if (/self[- ]signed|unable to verify|unable to get local issuer/.test(m)) {
    return "Não foi possível confirmar o certificado do banco nesta conexão; tente de novo em alguns minutos.";
  }
  if (/econnrefused|enotfound|eai_again|econnreset|socket hang up/.test(m)) {
    return "Não foi possível falar com o banco agora (conexão recusada ou interrompida); tente de novo em alguns minutos.";
  }
  return null;
}

/** A recusa da autenticação (token) em português claro */
export function textoErroAutenticacao(status: number, json: unknown): string {
  if (status === 401 || status === 403) {
    return "Client ID ou Client Secret não conferem, ou falta permissão na integração do Inter (escopos de boleto/cobrança).";
  }
  if (status === 400) {
    const j = (json ?? {}) as Record<string, any>;
    if (String(j.error ?? "").includes("invalid_client")) return "Client ID ou Client Secret não conferem, ou falta permissão na integração do Inter (escopos de boleto/cobrança).";
    if (String(j.error ?? "").includes("invalid_scope")) return "A integração no Inter não tem permissão de boleto/cobrança: marque os escopos de Cobrança na aplicação do Inter.";
  }
  return `O banco recusou a autenticação (${status}): ${textoErroInter(json)}`;
}

/**
 * O aviso de pagamento (webhook) é registrado POR APLICAÇÃO e POR AMBIENTE no Inter: trocar Sandbox por
 * Produção, o Client ID/Secret ou o certificado deixa o banco sem a URL. Por isso ele é registrado de novo
 * sempre que se grava a conexão (ou se gira o segredo) com a integração ligada. O registro é idempotente.
 */
const CAMPOS_DA_CONEXAO = ["ativo", "ambiente", "clientId", "clientSecret", "certificado", "chavePrivada"] as const;
export function deveRegistrarAvisoNoBanco(enviado: Record<string, unknown>, ativoDepois: boolean, regerouSegredo: boolean): boolean {
  if (regerouSegredo) return true;
  if (!ativoDepois) return false;
  return CAMPOS_DA_CONEXAO.some((c) => enviado[c] !== undefined && enviado[c] !== null && enviado[c] !== "");
}

/**
 * A chave do token em memória: empresa + ambiente + credencial. Só pela empresa, trocar Sandbox por Produção
 * (ou o Client Secret) reaproveitava o token antigo por até uma hora, e o banco recusava a chamada seguinte.
 * O segredo entra só como impressão curta (a chave não sai da memória do servidor).
 */
export function chaveDoTokenInter(empresaId: string, c: { ambiente: string; clientId: string; clientSecret: string }): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < c.clientSecret.length; i++) { h ^= c.clientSecret.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return [empresaId, c.ambiente, c.clientId, h.toString(16)].join("|");
}

/** Os códigos do boleto que a consulta devolve (o Pix e a linha digitável podem vir depois da emissão) */
export interface CodigosDoBoletoInter { nossoNumero: string | null; linhaDigitavel: string | null; codigoBarras: string | null; pixCopiaECola: string | null }
/** Esperas entre as consultas logo depois de emitir: a emissão da v3 é assíncrona (até ~10 s no total) */
export const ESPERAS_APOS_EMISSAO_MS = [0, 1500, 3000, 5000] as const;

/**
 * Consulta o boleto recém-emitido até vir a linha digitável E o Pix. A Cobrança v3 emite de forma assíncrona:
 * a consulta logo depois do POST pode vir sem o Pix (foi o que deixou o Pix vazio na conta, embora o PDF do
 * banco, gerado depois, o trouxesse). Junta o que cada consulta trouxe; falha de consulta não derruba a emissão.
 */
export async function codigosAposEmissao(
  consultar: () => Promise<CodigosDoBoletoInter>,
  esperar: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  esperas: readonly number[] = ESPERAS_APOS_EMISSAO_MS,
): Promise<CodigosDoBoletoInter> {
  const juntos: CodigosDoBoletoInter = { nossoNumero: null, linhaDigitavel: null, codigoBarras: null, pixCopiaECola: null };
  for (const ms of esperas) {
    if (ms > 0) await esperar(ms);
    try {
      const c = await consultar();
      for (const k of Object.keys(juntos) as (keyof CodigosDoBoletoInter)[]) juntos[k] ??= c[k] ?? null;
    } catch { /* tenta na próxima espera */ }
    if (juntos.linhaDigitavel && juntos.pixCopiaECola) break;
  }
  return juntos;
}

/** O que impede registrar o aviso no banco (vazio = pode chamar o banco) */
export function faltasParaRegistrarAviso(i: { ativo: boolean; clientId: string | null; temSecret: boolean; temCertificado: boolean; temChave: boolean }): string[] {
  const faltas: string[] = [];
  if (!i.ativo) faltas.push("a integração está desativada");
  if (!i.clientId || !i.temSecret) faltas.push("faltam o Client ID/Secret");
  if (!i.temCertificado || !i.temChave) faltas.push("falta o certificado (.crt/.key)");
  return faltas;
}

/** Conta corrente salva fora do formato (o navegador já pôs um e-mail aqui): o banco recusaria toda chamada */
export function problemaDaContaCorrente(conta: string | null | undefined): string | null {
  const c = (conta ?? "").trim();
  if (!c) return null;
  return /^\d+$/.test(c) ? null : "A conta corrente salva na Integração bancária não é um número de conta: corrija lá (só os números da conta PJ).";
}
