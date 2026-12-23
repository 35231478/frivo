/**
 * Consulta do CNPJ na Receita (BrasilAPI e, se ela cair, ReceitaWS). Usada pela tela logada (/api/cnpj/[cnpj]) e pelo
 * cadastro público da empresa (/api/publico/cadastro/cnpj/[cnpj]), cada uma com a sua guarda.
 */
export type DadosCnpj = {
  nome: string; nomeFantasia: string; email: string; telefone: string; endereco: string; numero: string; complemento: string;
  bairro: string; cidade: string; estado: string; cep: string; optanteSimples: boolean | null;
  /** A situação cadastral na Receita ("ATIVA", "BAIXADA"…); vazia quando o provedor não diz. */
  situacao: string;
  /** 7 dígitos; vazio quando não veio. */
  cnae: string;
  /** AAAA-MM-DD; vazia quando não veio. */
  dataAbertura: string;
};

export type ResultadoCnpj = { ok: true; dados: DadosCnpj } | { ok: false; status: number; erro: string };

function formatarTelefone(ddd: string, numero: string): string {
  const limpo = (ddd + numero).replace(/\D/g, "");
  if (limpo.length >= 10) {
    return limpo.replace(/(\d{2})(\d{4,5})(\d{4})/, "($1) $2-$3");
  }
  return limpo || "";
}

function formatarCep(cep: string | null | undefined): string {
  if (!cep) return "";
  const limpo = cep.replace(/\D/g, "");
  if (limpo.length === 8) return limpo.replace(/(\d{5})(\d{3})/, "$1-$2");
  return limpo;
}

/** Normaliza o "optante pelo Simples" das APIs (boolean, "Sim"/"Não", ou ausente) para boolean|null. */
function optanteSimplesDe(v: unknown): boolean | null {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "sim" || s === "true") return true;
    if (s === "não" || s === "nao" || s === "false") return false;
  }
  return null;
}

/** CNAE da consulta (número ou "43.22-3-02") → 7 dígitos, com o zero da frente; "" = não veio */
function cnaeDe(v: unknown): string {
  const d = String(v ?? "").replace(/\D/g, "");
  return d.length >= 6 && d.length <= 7 && Number(d) > 0 ? d.padStart(7, "0") : "";
}

/** Data de abertura (AAAA-MM-DD ou DD/MM/AAAA) → AAAA-MM-DD; "" = não veio */
function diaDe(v: unknown): string {
  const t = String(v ?? "").trim();
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : "";
}

async function consultarBrasilApi(cnpj: string) {
  const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
    headers: {
      "Accept": "application/json",
      "User-Agent": "Frivo/1.0",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 404) return { notFound: true };
  if (!res.ok) return null;

  const data = await res.json();
  return {
    nome: data.razao_social ?? "",
    nomeFantasia: data.nome_fantasia ?? "",
    email: data.email ?? "",
    telefone: data.ddd_telefone_1
      ? formatarTelefone(data.ddd_telefone_1.substring(0, 2), data.ddd_telefone_1.substring(2))
      : "",
    endereco: data.logradouro ?? "",
    numero: data.numero ?? "",
    complemento: data.complemento ?? "",
    bairro: data.bairro ?? "",
    cidade: data.municipio ?? "",
    estado: data.uf ?? "",
    cep: formatarCep(data.cep),
    optanteSimples: optanteSimplesDe(data.opcao_pelo_simples),
    situacao: String(data.descricao_situacao_cadastral ?? ""),
    cnae: cnaeDe(data.cnae_fiscal),
    dataAbertura: diaDe(data.data_inicio_atividade),
  };
}

async function consultarReceitaWs(cnpj: string) {
  const res = await fetch(`https://receitaws.com.br/v1/cnpj/${cnpj}`, {
    headers: { "Accept": "application/json" },
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) return null;

  const data = await res.json();
  if (data.status === "ERROR") return { notFound: true };

  return {
    nome: data.nome ?? "",
    nomeFantasia: data.fantasia ?? "",
    email: data.email ?? "",
    telefone: data.telefone
      ? data.telefone.replace(/[^\d()-\s]/g, "").trim()
      : "",
    endereco: data.logradouro ?? "",
    numero: data.numero ?? "",
    complemento: data.complemento ?? "",
    bairro: data.bairro ?? "",
    cidade: data.municipio ?? "",
    estado: data.uf ?? "",
    cep: formatarCep(data.cep),
    optanteSimples: optanteSimplesDe(data.simples?.optante),
    situacao: String(data.situacao ?? ""),
    cnae: cnaeDe(data.atividade_principal?.[0]?.code),
    dataAbertura: diaDe(data.abertura),
  };
}

/** `cnpj`: só os 14 dígitos. */
export async function consultarCnpj(cnpj: string): Promise<ResultadoCnpj> {
  if (!/^\d{14}$/.test(cnpj)) return { ok: false, status: 400, erro: "CNPJ inválido: são 14 dígitos." };
  try {
    // Tenta BrasilAPI primeiro, fallback para ReceitaWS — também quando a BrasilAPI cai (rede/tempo esgotado)
    let resultado = await consultarBrasilApi(cnpj).catch(() => null);
    if (resultado === null) resultado = await consultarReceitaWs(cnpj);
    if (resultado === null) return { ok: false, status: 503, erro: "Não foi possível consultar o CNPJ. Tente de novo ou preencha à mão." };
    if ("notFound" in resultado) return { ok: false, status: 404, erro: "CNPJ não encontrado na Receita Federal. Verifique o número digitado." };
    return { ok: true, dados: resultado as DadosCnpj };
  } catch (err) {
    const msg = err instanceof Error ? `${err.name} ${err.message}` : "";
    if (msg.includes("TimeoutError") || msg.includes("abort")) return { ok: false, status: 504, erro: "A Receita Federal não respondeu. Tente de novo ou preencha à mão." };
    return { ok: false, status: 500, erro: "Não foi possível consultar o CNPJ. Tente de novo ou preencha à mão." };
  }
}
