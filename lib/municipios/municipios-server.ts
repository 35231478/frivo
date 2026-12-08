/**
 * Lista nacional de municípios (IBGE) no servidor: a lista de uma UF (para o campo de cidade) e o código IBGE de uma
 * cidade (para gravar com o endereço). A tabela é global; nada aqui depende de empresa.
 */
import { prisma } from "@/lib/prisma";
import { chaveCidade, ufDaBusca, type MunicipioIbge } from "@/lib/municipios/municipios";

type Db = Pick<typeof prisma, "municipio">;

/** Os municípios da UF, em ordem alfabética. A lista não muda: fica na memória, por UF, depois da primeira leitura */
const porUf = new Map<string, MunicipioIbge[]>();
export async function municipiosDaUf(uf: string | null | undefined, db: Db = prisma): Promise<MunicipioIbge[]> {
  const u = ufDaBusca(uf);
  if (!u) return [];
  const guardada = porUf.get(u);
  if (guardada) return guardada;
  const lista = await db.municipio.findMany({ where: { uf: u }, orderBy: { nomeBusca: "asc" }, select: { codigoIbge: true, nome: true, uf: true } });
  // Vazia = a carga ainda não rodou: não guarda, para achar a lista assim que ela entrar
  if (lista.length) porUf.set(u, lista);
  return lista;
}

/** Todos os municípios do Brasil, em ordem alfabética (o campo de cidade busca em todos quando não há UF) */
let todos: MunicipioIbge[] | null = null;
export async function todosOsMunicipios(db: Db = prisma): Promise<MunicipioIbge[]> {
  if (todos) return todos;
  const lista = await db.municipio.findMany({ orderBy: [{ nomeBusca: "asc" }, { uf: "asc" }], select: { codigoIbge: true, nome: true, uf: true } });
  if (lista.length) todos = lista;
  return lista;
}

/** O código IBGE da cidade na UF (null: a cidade não está na lista, falta a UF, ou a lista ainda não foi carregada) */
export async function codigoIbgeDaCidade(cidade: string | null | undefined, uf: string | null | undefined, db: Db = prisma): Promise<string | null> {
  const k = chaveCidade(cidade, uf);
  if (!k) return null;
  const m = await db.municipio.findUnique({ where: { uf_nomeBusca: k }, select: { codigoIbge: true } });
  return m?.codigoIbge ?? null;
}

/**
 * A cidade escolhida está na lista? Pelo código, quando vem; senão pela UF + nome. Achou = o município oficial (nome
 * como o IBGE escreve). Não achou com a lista da UF carregada = recusa. Lista ainda vazia (carga não rodou) = segue
 * com o digitado, como antes.
 */
export async function cidadeNaLista(p: { cidade: string; uf: string; codigoIbge?: string | null }, db: Db = prisma):
  Promise<{ ok: true; municipio: MunicipioIbge | null } | { ok: false; erro: string }> {
  const sel = { codigoIbge: true, nome: true, uf: true } as const;
  const k = chaveCidade(p.cidade, p.uf);
  const m = p.codigoIbge
    ? await db.municipio.findUnique({ where: { codigoIbge: p.codigoIbge }, select: sel })
    : k ? await db.municipio.findUnique({ where: { uf_nomeBusca: k }, select: sel }) : null;
  if (m && (!k || m.uf === k.uf)) return { ok: true, municipio: m };
  const listaCarregada = (await municipiosDaUf(p.uf, db)).length > 0;
  if (!listaCarregada) return { ok: true, municipio: null };
  return { ok: false, erro: `${p.cidade.trim()}/${p.uf.trim().toUpperCase()} não está na lista de municípios do IBGE: escolha a cidade na lista.` };
}

type ComEndereco = { cidade?: string | null; estado?: string | null };

/**
 * UM jeito de gravar endereço com o código IBGE: o que vai para o banco ganha `codigoIbge`, achado pela cidade e pela
 * UF. Só quando o endereço muda (os dados trazem cidade ou UF); o que falta vem do registro atual (edição parcial).
 * Cidade fora da lista = código vazio (o endereço grava do mesmo jeito).
 */
export async function comCodigoIbge<T extends ComEndereco>(dados: T, atual?: ComEndereco | null, db: Db = prisma): Promise<T & { codigoIbge?: string | null }> {
  const temCidade = Object.prototype.hasOwnProperty.call(dados, "cidade") && dados.cidade !== undefined;
  const temUf = Object.prototype.hasOwnProperty.call(dados, "estado") && dados.estado !== undefined;
  if (!temCidade && !temUf) return dados;
  const cidade = temCidade ? dados.cidade : atual?.cidade;
  const uf = temUf ? dados.estado : atual?.estado;
  return { ...dados, codigoIbge: await codigoIbgeDaCidade(cidade, uf, db) };
}
