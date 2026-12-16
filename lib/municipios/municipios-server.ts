/**
 * Lista nacional de municípios (IBGE) no servidor: a lista de uma UF (para o campo de cidade) e o código IBGE de uma
 * cidade (para gravar com o endereço). A lista é dado fixo de referência e vive no código (lista-ibge.json, gerado
 * por scripts/municipios/gerar-lista.cjs): a busca lê dali, nunca do banco, e nunca está vazia. Nada aqui depende
 * de empresa.
 *
 * A tabela "municipios" (a mesma lista no banco, para as consultas em SQL, como o preenchimento dos cadastros
 * antigos) o próprio sistema preenche: garantirTabelaMunicipios, idempotente, roda na rotina diária
 * (/api/cron/municipios) e no primeiro uso do campo de cidade. Sem carga manual.
 */
import { prisma } from "@/lib/prisma";
import { normalizarNome } from "@/lib/nfse/municipio";
import { chaveCidade, ufDaBusca, type MunicipioIbge } from "@/lib/municipios/municipios";
import LISTA_BRUTA from "@/lib/municipios/lista-ibge.json";

type Linha = MunicipioIbge & { nomeBusca: string };

/** A lista inteira, em ordem alfabética (nome sem acento, depois UF) */
const TODOS: Linha[] = (LISTA_BRUTA as [string, string, string][])
  .map(([codigoIbge, nome, uf]) => ({ codigoIbge, nome, uf, nomeBusca: normalizarNome(nome) }))
  .sort((a, b) => a.nomeBusca.localeCompare(b.nomeBusca) || a.uf.localeCompare(b.uf));
const PUBLICO = (m: Linha): MunicipioIbge => ({ codigoIbge: m.codigoIbge, nome: m.nome, uf: m.uf });
const LISTA: MunicipioIbge[] = TODOS.map(PUBLICO);
const POR_CODIGO = new Map(TODOS.map((m) => [m.codigoIbge, m]));
const POR_CHAVE = new Map(TODOS.map((m) => [`${m.uf}|${m.nomeBusca}`, m]));
const POR_UF = new Map<string, MunicipioIbge[]>();
for (const m of TODOS) POR_UF.set(m.uf, [...(POR_UF.get(m.uf) ?? []), PUBLICO(m)]);

/** Quantos municípios a lista tem (5.571) */
export const TOTAL_MUNICIPIOS = TODOS.length;

/** Os municípios da UF, em ordem alfabética */
export async function municipiosDaUf(uf: string | null | undefined): Promise<MunicipioIbge[]> {
  const u = ufDaBusca(uf);
  return u ? POR_UF.get(u) ?? [] : [];
}

/** Todos os municípios do Brasil, em ordem alfabética (o campo de cidade busca em todos quando não há UF) */
export async function todosOsMunicipios(): Promise<MunicipioIbge[]> {
  return LISTA;
}

/** O código IBGE da cidade na UF (null: a cidade não está na lista ou falta a UF) */
export async function codigoIbgeDaCidade(cidade: string | null | undefined, uf: string | null | undefined): Promise<string | null> {
  const k = chaveCidade(cidade, uf);
  return k ? POR_CHAVE.get(`${k.uf}|${k.nomeBusca}`)?.codigoIbge ?? null : null;
}

/**
 * A cidade escolhida está na lista? Pelo código, quando vem; senão pela UF + nome. Achou = o município oficial (nome
 * como o IBGE escreve). Não achou = recusa, dizendo o porquê.
 */
export async function cidadeNaLista(p: { cidade: string; uf: string; codigoIbge?: string | null }):
  Promise<{ ok: true; municipio: MunicipioIbge } | { ok: false; erro: string }> {
  const k = chaveCidade(p.cidade, p.uf);
  const m = p.codigoIbge ? POR_CODIGO.get(p.codigoIbge) : k ? POR_CHAVE.get(`${k.uf}|${k.nomeBusca}`) : undefined;
  if (m && (!k || m.uf === k.uf)) return { ok: true, municipio: PUBLICO(m) };
  return { ok: false, erro: `${p.cidade.trim()}/${p.uf.trim().toUpperCase()} não está na lista de municípios do IBGE: escolha a cidade na lista.` };
}

type ComEndereco = { cidade?: string | null; estado?: string | null };

/**
 * UM jeito de gravar endereço com o código IBGE: o que vai para o banco ganha `codigoIbge`, achado pela cidade e pela
 * UF. Só quando o endereço muda (os dados trazem cidade ou UF); o que falta vem do registro atual (edição parcial).
 * Cidade fora da lista = código vazio (o endereço grava do mesmo jeito).
 */
export async function comCodigoIbge<T extends ComEndereco>(dados: T, atual?: ComEndereco | null): Promise<T & { codigoIbge?: string | null }> {
  const temCidade = Object.prototype.hasOwnProperty.call(dados, "cidade") && dados.cidade !== undefined;
  const temUf = Object.prototype.hasOwnProperty.call(dados, "estado") && dados.estado !== undefined;
  if (!temCidade && !temUf) return dados;
  const cidade = temCidade ? dados.cidade : atual?.cidade;
  const uf = temUf ? dados.estado : atual?.estado;
  return { ...dados, codigoIbge: await codigoIbgeDaCidade(cidade, uf) };
}

type DbMunicipios = Pick<typeof prisma, "municipio">;

/**
 * Preenche a tabela "municipios" com a lista do código. Idempotente: só insere o que falta (código que já está lá
 * não muda), e com a tabela completa não escreve nada. Devolve quantos havia, quantos entraram e o total.
 */
export async function garantirTabelaMunicipios(db: DbMunicipios = prisma): Promise<{ antes: number; inseridos: number; total: number }> {
  const antes = await db.municipio.count();
  if (antes >= TODOS.length) return { antes, inseridos: 0, total: antes };
  let inseridos = 0;
  for (let i = 0; i < TODOS.length; i += 1000) {
    const r = await db.municipio.createMany({ data: TODOS.slice(i, i + 1000), skipDuplicates: true });
    inseridos += r.count;
  }
  return { antes, inseridos, total: antes + inseridos };
}

/** No primeiro uso do campo de cidade (uma vez por processo): a tabela fica completa sem esperar a rotina do dia */
let garantida: Promise<unknown> | null = null;
export function garantirTabelaUmaVez(): Promise<unknown> {
  garantida ??= garantirTabelaMunicipios().catch((e) => { garantida = null; console.error("[municipios] tabela", (e as Error)?.message); });
  return garantida;
}
