/**
 * ISS por município (anotações 01/12, B) — regras puras. A empresa cadastra a regra fiscal de cada cidade onde presta
 * serviço (alíquota de ISS, ISS retido e as retenções federais que valem lá), no modelo do Conta Azul. A nota e as
 * retenções do faturamento usam a regra da cidade do LOCAL DE PRESTAÇÃO; sem a cidade na tabela, vale o cadastro do
 * serviço — o padrão, como sempre foi. Um jeito só: toda tela/rotina passa por `servicoNoMunicipio`.
 *
 * 17/12, item 2 (correção do Edione): o ISS é devido no MUNICÍPIO DO PRESTADOR (regra geral da LC 116, art. 3º, que vale
 * para manutenção e instalação de climatização). Exceção, quando a lei do serviço exige: a cidade marcada "ISS devido no
 * local" na tabela, ou o serviço marcado no cadastro — aí o ISS é devido no local da prestação. A regra de ISS que vale
 * (alíquota e ISS retido) é a da cidade de INCIDÊNCIA; o local da prestação vai na nota só como informação.
 * Antes (até 17/12) a regra usada era sempre a da cidade do local, o que dava o ISS da cidade do cliente.
 *
 * O que a regra da cidade troca no serviço (quando existe):
 *  - alíquota de ISS: a da cidade; vazia = a do serviço (e, sem ela, a da empresa, como já era);
 *  - ISS retido e "reter" IR/PIS/COFINS/CSLL/INSS: os da cidade (a regra da cidade é completa);
 *  - a ALÍQUOTA das federais continua a do serviço (é federal, não muda de cidade);
 *  - código LC 116, código municipal, CNAE e tributação continuam os do serviço.
 */
import { normalizarNome } from "@/lib/nfse/municipio";
import { erroAliquota } from "@/lib/nfse/servico";
import { ufValida } from "@/lib/admissao/admissao";

/** A âncora da seção nos Dados fiscais (o atalho do cadastro de serviço abre a tela já nela) */
export const ANCORA_ISS_MUNICIPIOS = "iss-municipios";

/** As retenções federais que a cidade marca (a alíquota vem do serviço) */
export const RETENCOES_FEDERAIS_MUNICIPIO = [
  { campo: "retIr", rotulo: "IR" },
  { campo: "retPis", rotulo: "PIS" },
  { campo: "retCofins", rotulo: "COFINS" },
  { campo: "retCsll", rotulo: "CSLL" },
  { campo: "retInss", rotulo: "INSS" },
] as const;
export type CampoFederalMunicipio = (typeof RETENCOES_FEDERAIS_MUNICIPIO)[number]["campo"];

export interface RegraIssMunicipio extends Record<CampoFederalMunicipio, boolean> {
  id?: string;
  uf: string;
  cidade: string;
  codigoIbge?: string | null;
  aliquotaISS: number | null;
  issRetido: boolean;
  /** Exceção da LC 116, art. 3º: o ISS é devido nesta cidade quando ela é o local da prestação */
  issDevidoNoLocal?: boolean;
  observacao?: string | null;
}

export interface LocalPrestacao { cidade: string; uf: string; chave: string }
type Endereco = { cidade?: string | null; estado?: string | null } | null | undefined;

/** "SP|sao jose dos campos" — a mesma cidade com ou sem acento/maiúscula; inválida = null */
export function chaveMunicipio(cidade: string | null | undefined, uf: string | null | undefined): string | null {
  const u = (uf ?? "").trim().toUpperCase();
  const c = normalizarNome(cidade ?? "");
  return /^[A-Z]{2}$/.test(u) && c ? `${u}|${c}` : null;
}

export const rotuloMunicipio = (r: { cidade: string; uf: string }) => `${r.cidade.trim()}/${r.uf.trim().toUpperCase()}`;

/**
 * O local de prestação: o primeiro endereço com cidade e UF válidas, na ordem que quem chama passa
 * (local da OS → local do orçamento → local único do contrato → cidade do cliente).
 */
export function localDePrestacao(candidatos: readonly Endereco[]): LocalPrestacao | null {
  for (const e of candidatos) {
    const chave = chaveMunicipio(e?.cidade, e?.estado);
    if (chave) return { cidade: e!.cidade!.trim(), uf: e!.estado!.trim().toUpperCase(), chave };
  }
  return null;
}

/** Os locais de um contrato contam como UM local só quando todos ficam na mesma cidade */
export function localUnico(locais: readonly Endereco[]): Endereco {
  const validos = locais.filter((l) => chaveMunicipio(l?.cidade, l?.estado));
  const chaves = new Set(validos.map((l) => chaveMunicipio(l?.cidade, l?.estado)));
  return chaves.size === 1 ? validos[0] : null;
}

/** O que o serviço diz sobre ISS e retenções (o formato do cadastro e dos selects) */
export interface FiscalDoServico {
  aliquotaISS?: unknown; issRetido?: boolean | null;
  /** Exceção da LC 116, art. 3º marcada no serviço: ISS devido no local da prestação */
  issDevidoNoLocal?: boolean | null;
  retIr?: boolean | null; retPis?: boolean | null; retCofins?: boolean | null; retCsll?: boolean | null; retInss?: boolean | null;
  /** Frente F, item 7: as cidades com regra própria deste serviço (lidas com SELECT_REGRA_SERVICO) */
  municipios?: readonly RegraServicoBruta[] | null;
}

/**
 * Impostos por cidade de prestação NO SERVIÇO (Frente F, item 7): a regra de UM serviço numa cidade. Ordem, para o ISS
 * do município de incidência: a regra do serviço na cidade → a cidade em ISS por município → o cadastro do serviço.
 * Alíquota vazia cai na regra de baixo; o ISS retido da regra do serviço vale como está (a regra é completa, como a da
 * cidade). Código municipal vazio = o do serviço. "ISS devido no local" na regra do serviço vale só para ele e só lá.
 * As retenções federais continuam as da cidade do local (ISS por município); só o INSS tem escolha também na regra do serviço.
 */
export interface RegraServicoMunicipio {
  id?: string;
  uf: string;
  cidade: string;
  chave: string;
  codigoIbge?: string | null;
  aliquotaISS: number | null;
  issRetido: boolean;
  issDevidoNoLocal: boolean;
  codigoMunicipal: string | null;
  /** Reter o INSS quando a cidade é o local da prestação; null = a cidade em ISS por município, senão o serviço */
  retInss?: boolean | null;
  observacao?: string | null;
}
/** Como vem do banco (alíquota Decimal) */
export type RegraServicoBruta = Omit<RegraServicoMunicipio, "aliquotaISS"> & { aliquotaISS: unknown };

/** O que ler da regra do serviço junto com o serviço (`municipios: { select: SELECT_REGRA_SERVICO }`) */
export const SELECT_REGRA_SERVICO = {
  id: true, uf: true, cidade: true, chave: true, codigoIbge: true, aliquotaISS: true, issRetido: true, issDevidoNoLocal: true,
  codigoMunicipal: true, retInss: true, observacao: true,
} as const;

const numeroOuNulo = (v: unknown): number | null => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

/** Banco → regra do serviço */
export const regraServicoDoBanco = (r: RegraServicoBruta): RegraServicoMunicipio => ({
  id: r.id, uf: r.uf, cidade: r.cidade, chave: r.chave, codigoIbge: r.codigoIbge ?? null, aliquotaISS: numeroOuNulo(r.aliquotaISS),
  issRetido: !!r.issRetido, issDevidoNoLocal: !!r.issDevidoNoLocal, codigoMunicipal: r.codigoMunicipal ?? null, retInss: r.retInss ?? null, observacao: r.observacao ?? null,
});

/** A regra deste serviço na cidade (null = o serviço não tem regra própria lá) */
export function regraDoServicoNa(servico: Pick<FiscalDoServico, "municipios">, chave: string | null | undefined): RegraServicoBruta | null {
  if (!chave || !servico.municipios?.length) return null;
  return servico.municipios.find((r) => r.chave === chave) ?? null;
}

/**
 * O serviço como vale no local de prestação: sem regra = o próprio serviço (o padrão); com regra, a alíquota de ISS da
 * cidade (vazia = a do serviço), o ISS retido e o "reter" das federais da cidade, e `municipioIss` ("Cidade/UF") para a
 * nota mostrar de onde veio. Não muda o tipo dos outros campos.
 */
export function servicoNoMunicipio<T extends FiscalDoServico>(servico: T, regra: RegraIssMunicipio | null | undefined): T & { municipioIss?: string } {
  if (!regra) return servico;
  const federais = Object.fromEntries(RETENCOES_FEDERAIS_MUNICIPIO.map((d) => [d.campo, !!regra[d.campo]]));
  return {
    ...servico,
    aliquotaISS: regra.aliquotaISS ?? servico.aliquotaISS ?? null,
    issRetido: !!regra.issRetido,
    ...federais,
    municipioIss: rotuloMunicipio(regra),
  };
}

/** Os municípios de uma linha cobrada: o local da prestação, o do prestador e a regra de cada um (null = sem regra) */
export interface MunicipiosDaLinha {
  local: LocalPrestacao | null;
  prestador: (LocalPrestacao & { codigoIbge?: string | null }) | null;
  regraLocal: RegraIssMunicipio | null;
  regraPrestador: RegraIssMunicipio | null;
  /** Código IBGE do local (da lista nacional), para a nota quando o ISS é devido lá */
  codigoIbgeLocal?: string | null;
}
export const SEM_MUNICIPIOS: MunicipiosDaLinha = { local: null, prestador: null, regraLocal: null, regraPrestador: null };

export interface Incidencia {
  /** PRESTADOR = regra geral (LC 116, art. 3º); LOCAL = exceção marcada na cidade ou no serviço */
  tipo: "PRESTADOR" | "LOCAL";
  cidade: string;
  uf: string;
  chave: string;
  codigoIbge: string | null;
  /** Por que é no local: "servico" (marcado no cadastro) ou "cidade" (marcada na tabela) */
  motivo?: "servico" | "cidade";
}

/**
 * Onde o ISS é devido: no município do prestador, a menos que o serviço ou a cidade do local estejam marcados como
 * exceção ("ISS devido no local"). Sem o município do prestador (Dados fiscais/empresa sem cidade) não há como dizer:
 * null, e vale o cadastro do serviço.
 */
export function incidenciaDoIss(servico: Pick<FiscalDoServico, "issDevidoNoLocal" | "municipios">, m: MunicipiosDaLinha): Incidencia | null {
  const { local, prestador } = m;
  // Frente F, item 7: "ISS devido no local" também na regra do serviço para a cidade do local (só ele, só lá)
  const doServicoNoLocal = regraDoServicoNa(servico, local?.chave);
  const motivo = servico.issDevidoNoLocal || doServicoNoLocal?.issDevidoNoLocal ? "servico" as const : m.regraLocal?.issDevidoNoLocal ? "cidade" as const : null;
  if (local && motivo && local.chave !== prestador?.chave) {
    const codigoIbge = m.regraLocal?.codigoIbge || doServicoNoLocal?.codigoIbge || m.codigoIbgeLocal || null;
    return { tipo: "LOCAL", cidade: local.cidade, uf: local.uf, chave: local.chave, codigoIbge, motivo };
  }
  if (!prestador) return null;
  return { tipo: "PRESTADOR", cidade: prestador.cidade, uf: prestador.uf, chave: prestador.chave, codigoIbge: prestador.codigoIbge || m.regraPrestador?.codigoIbge || null };
}

/**
 * O serviço como vale nesta linha: o ISS (alíquota e retido) pela regra do município de INCIDÊNCIA; as retenções
 * federais pela regra da cidade do local (como antes: são federais e não dependem de onde o ISS é devido). Sem regra,
 * o próprio serviço. `incidencia` e `localPrestacao` vão para a nota.
 */
export function servicoNaIncidencia<T extends FiscalDoServico>(servico: T, m: MunicipiosDaLinha): T & { municipioIss?: string; codigoMunicipal?: string | null; incidencia: Incidencia | null; localPrestacao: string | null } {
  const incidencia = incidenciaDoIss(servico, m);
  const regraIss = incidencia ? (incidencia.tipo === "LOCAL" ? m.regraLocal : m.regraPrestador) : null;
  // Frente F, item 7: a regra do próprio serviço no município de incidência vale por cima da cidade
  const doServico = incidencia ? regraDoServicoNa(servico, incidencia.chave) : null;
  const federais = m.regraLocal ? Object.fromEntries(RETENCOES_FEDERAIS_MUNICIPIO.map((d) => [d.campo, !!m.regraLocal![d.campo]])) : {};
  // O INSS olha a cidade do local da prestação, como as outras federais
  const inssDoServico = regraDoServicoNa(servico, m.local?.chave)?.retInss;
  const iss = doServico
    ? {
        aliquotaISS: numeroOuNulo(doServico.aliquotaISS) ?? regraIss?.aliquotaISS ?? servico.aliquotaISS ?? null,
        issRetido: !!doServico.issRetido, municipioIss: rotuloMunicipio(doServico),
        ...(doServico.codigoMunicipal?.trim() ? { codigoMunicipal: doServico.codigoMunicipal.trim() } : {}),
      }
    : regraIss ? { aliquotaISS: regraIss.aliquotaISS ?? servico.aliquotaISS ?? null, issRetido: !!regraIss.issRetido, municipioIss: rotuloMunicipio(regraIss) } : {};
  return {
    ...servico,
    ...iss,
    ...federais,
    ...(inssDoServico != null && { retInss: inssDoServico }),
    incidencia,
    localPrestacao: m.local ? rotuloMunicipio(m.local) : null,
  };
}

/** "ISS devido em Senador Canedo/GO (município do prestador)" — a frase da tela */
export function fraseIncidencia(i: Pick<Incidencia, "tipo" | "cidade" | "uf" | "motivo">): string {
  const onde = `${i.cidade}/${i.uf}`;
  if (i.tipo === "PRESTADOR") return `ISS devido em ${onde} (município do prestador)`;
  return `ISS devido em ${onde} (local da prestação: exceção marcada ${i.motivo === "servico" ? "no serviço" : "na cidade"})`;
}

/** A regra do local (null = a cidade não está na tabela, ou o local é desconhecido) */
export const regraDoLocal = (regras: ReadonlyMap<string, RegraIssMunicipio>, local: LocalPrestacao | null) =>
  (local ? regras.get(local.chave) ?? null : null);

/** Banco (Decimal) → regra */
export function regraDoBanco(r: { id: string; uf: string; cidade: string; codigoIbge: string | null; aliquotaISS: unknown; issRetido: boolean; issDevidoNoLocal?: boolean; observacao: string | null } & Record<CampoFederalMunicipio, boolean>): RegraIssMunicipio {
  return {
    id: r.id, uf: r.uf, cidade: r.cidade, codigoIbge: r.codigoIbge, observacao: r.observacao,
    aliquotaISS: r.aliquotaISS != null ? Number(r.aliquotaISS) : null, issRetido: r.issRetido, issDevidoNoLocal: !!r.issDevidoNoLocal,
    retIr: r.retIr, retPis: r.retPis, retCofins: r.retCofins, retCsll: r.retCsll, retInss: r.retInss,
  };
}

/** O que chega da tela → o que grava (ou o motivo da recusa) */
export function validarRegraIss(e: Record<string, unknown>): { ok: true; dados: Omit<RegraIssMunicipio, "id"> & { chave: string } } | { ok: false; erro: string } {
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const cidade = texto(e.cidade).replace(/\s+/g, " ");
  const uf = texto(e.uf).toUpperCase();
  if (!cidade) return { ok: false, erro: "Informe a cidade." };
  if (cidade.length > 80) return { ok: false, erro: "Nome da cidade longo demais." };
  if (!ufValida(uf)) return { ok: false, erro: "Informe a UF (sigla do estado)." };
  const bruta = e.aliquotaISS;
  const aliquotaISS = bruta == null || bruta === "" ? null : Number(String(bruta).replace(",", "."));
  if (aliquotaISS != null && !Number.isFinite(aliquotaISS)) return { ok: false, erro: "Alíquota de ISS inválida. Confira o campo." };
  const erroIss = erroAliquota(aliquotaISS);
  if (erroIss) return { ok: false, erro: erroIss };
  const ibge = texto(e.codigoIbge).replace(/\D/g, "");
  if (ibge && !/^\d{7}$/.test(ibge)) return { ok: false, erro: "O código IBGE do município tem 7 dígitos." };
  const observacao = texto(e.observacao).slice(0, 300) || null;
  const federais = Object.fromEntries(RETENCOES_FEDERAIS_MUNICIPIO.map((d) => [d.campo, e[d.campo] === true])) as Record<CampoFederalMunicipio, boolean>;
  return {
    ok: true,
    dados: {
      cidade, uf, chave: chaveMunicipio(cidade, uf)!, codigoIbge: ibge || null, observacao,
      aliquotaISS: aliquotaISS != null ? Math.round(aliquotaISS * 100) / 100 : null, issRetido: e.issRetido === true,
      issDevidoNoLocal: e.issDevidoNoLocal === true, ...federais,
    },
  };
}

/** O que chega do cadastro do serviço → o que grava (ou o motivo da recusa). Mesma validação da cidade, sem as federais */
export function validarRegraServico(e: Record<string, unknown>): { ok: true; dados: Omit<RegraServicoMunicipio, "id"> } | { ok: false; erro: string } {
  const v = validarRegraIss(e);
  if (!v.ok) return v;
  const codigo = typeof e.codigoMunicipal === "string" ? e.codigoMunicipal.trim() : "";
  if (codigo.length > 20 || (codigo && !/^[\w.\-/]+$/.test(codigo))) return { ok: false, erro: "Código municipal inválido: até 20 letras, números, ponto, hífen ou barra." };
  const { cidade, uf, chave, codigoIbge, aliquotaISS, issRetido, issDevidoNoLocal, observacao } = v.dados;
  return { ok: true, dados: { cidade, uf, chave, codigoIbge, aliquotaISS, issRetido, issDevidoNoLocal: !!issDevidoNoLocal, codigoMunicipal: codigo || null, retInss: typeof e.retInss === "boolean" ? e.retInss : null, observacao: observacao ?? null } };
}

/** "ISS 2% retido · código 14.01 · ISS devido no local" — o resumo de uma cidade no cadastro do serviço */
export function resumoRegraServico(r: RegraServicoMunicipio): string {
  const iss = r.aliquotaISS != null ? `ISS ${String(r.aliquotaISS).replace(".", ",")}%` : "ISS da cidade ou do serviço";
  return [
    `${iss}${r.issRetido ? " retido" : ""}`,
    ...(r.retInss != null ? [r.retInss ? "retém INSS" : "não retém INSS"] : []),
    ...(r.codigoMunicipal ? [`código ${r.codigoMunicipal}`] : []),
    ...(r.issDevidoNoLocal ? ["ISS devido no local"] : []),
  ].join(" · ");
}

/** "ISS 3% retido · IR, CSLL" — o resumo de uma linha da tabela */
export function resumoRegra(r: RegraIssMunicipio): string {
  const iss = r.aliquotaISS != null ? `ISS ${String(r.aliquotaISS).replace(".", ",")}%` : "ISS do serviço";
  const fed = RETENCOES_FEDERAIS_MUNICIPIO.filter((d) => r[d.campo]).map((d) => d.rotulo);
  return [
    `${iss}${r.issRetido ? " retido" : ""}`, fed.length ? `retém ${fed.join(", ")}` : "sem retenção federal",
    ...(r.issDevidoNoLocal ? ["ISS devido no local"] : []),
  ].join(" · ");
}
