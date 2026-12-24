/**
 * O ENDEREÇO NO MAPA (Nominatim, o serviço gratuito do OpenStreetMap). Regras do serviço: uma consulta por segundo e nada
 * repetido. Por isso as consultas saem em fila e a resposta de cada endereço fica guardada enquanto a página está aberta
 * (o formulário e o mapa dele perguntam o mesmo endereço).
 * Só vale a posição na cidade digitada: "Rua das Flores" existe em centenas de cidades.
 */
export interface CoordsResult {
  lat: number;
  lng: number;
}

export interface EnderecoParaMapa { logradouro: string; numero?: string; cidade: string; estado: string }

/** Por que não há posição: não achou, só achou em outra cidade, ou o serviço não respondeu */
export type SemPosicaoNoMapa = { status: "NAO_ACHOU" } | { status: "OUTRA_CIDADE"; achou: string } | { status: "FALHOU" };
export type RespostaEndereco = ({ status: "ACHOU" } & CoordsResult) | SemPosicaoNoMapa;

export const TEXTO_SEM_POSICAO: Record<SemPosicaoNoMapa["status"], string> = {
  NAO_ACHOU: "Endereço não encontrado no mapa. Conferir o logradouro e a cidade.",
  OUTRA_CIDADE: "Endereço encontrado só em outra cidade",
  FALHOU: "O serviço de mapas não respondeu. O endereço fica sem posição.",
};
export const textoSemPosicao = (r: SemPosicaoNoMapa) => (r.status === "OUTRA_CIDADE" ? `${TEXTO_SEM_POSICAO.OUTRA_CIDADE}: ${r.achou}.` : TEXTO_SEM_POSICAO[r.status]);

export const UF_MAP: Record<string, string> = {
  "Acre": "AC", "Alagoas": "AL", "Amapá": "AP", "Amazonas": "AM",
  "Bahia": "BA", "Ceará": "CE", "Distrito Federal": "DF", "Espírito Santo": "ES",
  "Goiás": "GO", "Maranhão": "MA", "Mato Grosso": "MT", "Mato Grosso do Sul": "MS",
  "Minas Gerais": "MG", "Pará": "PA", "Paraíba": "PB", "Paraná": "PR",
  "Pernambuco": "PE", "Piauí": "PI", "Rio de Janeiro": "RJ",
  "Rio Grande do Norte": "RN", "Rio Grande do Sul": "RS", "Rondônia": "RO",
  "Roraima": "RR", "Santa Catarina": "SC", "São Paulo": "SP", "Sergipe": "SE",
  "Tocantins": "TO",
};

interface Achado { lat: string; lon: string; display_name?: string; address?: Record<string, string | undefined> }

const limpo = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, " ").trim().toLowerCase();
const CAMPOS_CIDADE = ["city", "town", "village", "municipality", "county"] as const;

export const chaveDoEndereco = (e: EnderecoParaMapa) => [e.logradouro, e.numero, e.cidade, e.estado].map(limpo).join("|");

/** Dos resultados, o primeiro na cidade e na UF digitadas; nenhum: onde ele foi achado */
export function escolherResultado(e: Pick<EnderecoParaMapa, "cidade" | "estado">, achados: Achado[]): RespostaEndereco {
  const cidade = limpo(e.cidade), uf = e.estado.trim().toUpperCase();
  const serve = (a: Achado) => {
    const estado = a.address?.state;
    return (!estado || (UF_MAP[estado] ?? estado).toUpperCase() === uf) && CAMPOS_CIDADE.some((c) => limpo(a.address?.[c]) === cidade);
  };
  const certo = achados.find(serve);
  if (certo) return { status: "ACHOU", lat: parseFloat(certo.lat), lng: parseFloat(certo.lon) };
  const outro = achados[0]?.address;
  if (!outro) return { status: "NAO_ACHOU" };
  const nome = CAMPOS_CIDADE.map((c) => outro[c]).find(Boolean) ?? "cidade não informada";
  return { status: "OUTRA_CIDADE", achou: `${nome}${outro.state ? `/${UF_MAP[outro.state] ?? outro.state}` : ""}` };
}

const INTERVALO_MS = 1100;
const guardadas = new Map<string, Promise<RespostaEndereco>>();
let fila: Promise<unknown> = Promise.resolve();
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A posição do endereço na cidade digitada. O mesmo endereço não é consultado duas vezes; a falha pode ser tentada de novo. */
export function buscarEndereco(e: EnderecoParaMapa): Promise<RespostaEndereco> {
  const chave = chaveDoEndereco(e);
  const pronta = guardadas.get(chave);
  if (pronta) return pronta;
  const minha = fila.then(() => consultar(e));
  fila = minha.then(() => esperar(INTERVALO_MS));
  guardadas.set(chave, minha);
  void minha.then((r) => { if (r.status === "FALHOU") guardadas.delete(chave); });
  return minha;
}

async function consultar(e: EnderecoParaMapa): Promise<RespostaEndereco> {
  const q = [[e.logradouro, e.numero].filter(Boolean).join(", "), e.cidade, e.estado, "Brasil"].join(", ");
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=5&q=${encodeURIComponent(q)}`, { headers: { "Accept-Language": "pt-BR" } });
    if (!res.ok) return { status: "FALHOU" };
    const lista = await res.json();
    return Array.isArray(lista) ? escolherResultado(e, lista) : { status: "FALHOU" };
  } catch {
    return { status: "FALHOU" };
  }
}
