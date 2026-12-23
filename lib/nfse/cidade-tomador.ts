/**
 * Código IBGE da cidade do tomador (o cliente da nota), nesta ordem:
 *  1. o código gravado no cadastro do cliente, quando bate com a UF do endereço (é gravado ao salvar o endereço);
 *  2. a mesma cidade do emitente: o código dos Dados fiscais;
 *  3. a lista de municípios do próprio sistema (UF + nome da cidade);
 *  4. a busca de fora (CEP e lista da BrasilAPI), como último recurso.
 * Antes ia direto ao passo 4: sem a busca de fora, a nota pedia o código de um cliente que já o tinha gravado.
 */
import { ehCodigoIbge } from "@/lib/nfse/regras";
import { normalizarNome } from "@/lib/nfse/municipio";

/** Os 2 primeiros dígitos do código IBGE são o estado */
const UF_DO_CODIGO: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO",
  "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA",
  "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR", "42": "SC", "43": "RS",
  "50": "MS", "51": "MT", "52": "GO", "53": "DF",
};

export const ufDoCodigoIbge = (codigo: string | null | undefined): string | null =>
  ehCodigoIbge(codigo) ? UF_DO_CODIGO[codigo!.slice(0, 2)] ?? null : null;

export interface EnderecoTomador { cep?: string | null; cidade?: string | null; estado?: string | null; codigoIbge?: string | null }
export interface FiscalEmitente { codigoMunicipio: string | null; municipioNome: string | null; municipioUf: string | null }
export interface BuscasMunicipio {
  /** Lista do sistema: o código da cidade na UF, ou null */
  daLista: (cidade: string, uf: string) => Promise<string | null>;
  /** Busca de fora (CEP, BrasilAPI): o código, ou null */
  deFora: (p: { cep?: string | null; cidade: string; uf: string }) => Promise<string | null>;
}

export async function codigoCidadeTomador(c: EnderecoTomador, fiscal: FiscalEmitente | null, buscas: BuscasMunicipio): Promise<string | null> {
  const cidade = c.cidade?.trim() ?? "";
  const uf = c.estado?.trim().toUpperCase() ?? "";
  if (!/^[A-Z]{2}$/.test(uf)) return null;
  // 1. O código já gravado no cliente (só se for da mesma UF: um endereço trocado sem regravar não leva o código velho)
  if (ehCodigoIbge(c.codigoIbge) && ufDoCodigoIbge(c.codigoIbge) === uf) return c.codigoIbge!;
  if (!cidade) return null;
  // 2. Mesma cidade do emitente (o caso mais comum): o código já está nos Dados fiscais
  if (fiscal?.codigoMunicipio && fiscal.municipioUf?.toUpperCase() === uf && normalizarNome(fiscal.municipioNome ?? "") === normalizarNome(cidade)) {
    return fiscal.codigoMunicipio;
  }
  // 3. A lista de municípios do sistema
  const daLista = await buscas.daLista(cidade, uf);
  if (ehCodigoIbge(daLista)) return daLista;
  // 4. Busca de fora
  return buscas.deFora({ cep: c.cep, cidade, uf });
}
