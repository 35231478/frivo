import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { idsPorTelefone } from "@/lib/clientes/busca-telefone-server";

/**
 * Pesquisa que ignora acento ("manutencao" acha "Manutenção"). O `contains` do Prisma ignora só maiúsculas, e a
 * extensão unaccent não existe no banco; a conta é feita com uma expressão regular em que cada letra que leva acento
 * aceita as formas dela (`padraoSemAcento`), com um terço do tempo do `translate` em cada linha (velocidade, 24/12).
 * Devolve os ids da empresa que batem; quem lista soma ao OR de sempre. Só leitura.
 */
const COM = "áàâãäéèêëíìîïóòôõöúùûüçñ";
const SEM = "aaaaaeeeeiiiiooooouuuucn";
/** Acima disto (a lista inteira de uma empresa grande) não cabe mandar id por id, com até três listas na consulta; o `contains` de sempre continua valendo */
const MAX_IDS = 10_000;

export const tirarAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const escaparLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Cada letra que leva acento, com as formas dela: "a" → "[aáàâãä]" */
const FORMAS_DA_LETRA = new Map([...new Set(SEM)].map((letra) => [letra, `[${letra}${[...COM].filter((_, i) => SEM[i] === letra).join("")}]`]));
/** O texto sem acento como expressão regular do PostgreSQL, para comparar com a coluna em minúsculas */
export const padraoSemAcento = (alvo: string) => [...alvo].map((c) => FORMAS_DA_LETRA.get(c) ?? c.replace(/[\\^$.|?*+()[\]{}]/, "\\$&")).join("");

/** O modelo e os campos escalares que existem mesmo nele (nome de tabela e coluna saem daqui, nunca da URL) */
function tabelaDe(modelo: string, campos: readonly string[]) {
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name.toLowerCase() === modelo.toLowerCase());
  if (!m) return null;
  const coluna = (campo: string) => { const f = m.fields.find((x) => x.name === campo && x.kind === "scalar"); return f ? f.dbName ?? f.name : null; };
  const colunas = campos.map(coluna).filter((c): c is string => !!c);
  const empresa = coluna("empresaId");
  return empresa && colunas.length ? { tabela: m.dbName ?? m.name, empresa, colunas } : null;
}
const id = (nome: string) => Prisma.raw(`"${nome.replace(/"/g, "")}"`);

/** Ids do modelo (na empresa) em que algum dos campos contém o texto, sem diferença de acento nem de maiúsculas */
export async function idsSemAcento(modelo: string, campos: readonly string[], empresaId: string, q: string | null | undefined): Promise<string[]> {
  const alvo = tirarAcento(q ?? "");
  // Sem letra que leve acento, o `contains` já basta
  if (!/[aeioucn]/.test(alvo)) return [];
  const t = tabelaDe(modelo, campos);
  if (!t) return [];
  const padrao = padraoSemAcento(alvo);
  const condicoes = t.colunas.map((c) => Prisma.sql`lower(${id(c)}::text) ~ ${padrao}`);
  const linhas = await prisma.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT "id" FROM ${id(t.tabela)} WHERE ${id(t.empresa)} = ${empresaId} AND (${Prisma.join(condicoes, " OR ")}) LIMIT ${MAX_IDS + 1}`);
  return linhas.length > MAX_IDS ? [] : linhas.map((l) => l.id);
}

/**
 * O filtro de NOME REPETIDO: igual sem diferença de acento nem de maiúsculas ("Eletrica" é a mesma "Elétrica"). Vai
 * dentro do `where` de quem confere, junto da empresa e do que mais precisar ser igual. Só leitura.
 */
export async function mesmoNome(modelo: string, empresaId: string, nome: string, db: Pick<typeof prisma, "$queryRaw"> = prisma): Promise<{ OR: any[] }> {
  const igual = { nome: { equals: nome.trim(), mode: "insensitive" as const } };
  const alvo = tirarAcento(nome), t = /[aeioucn]/.test(alvo) ? tabelaDe(modelo, ["nome"]) : null;
  if (!t) return { OR: [igual] };
  const linhas = await db.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT "id" FROM ${id(t.tabela)} WHERE ${id(t.empresa)} = ${empresaId} AND translate(lower(trim(${id(t.colunas[0])}::text)), ${COM}, ${SEM}) = ${alvo} LIMIT 50`);
  return { OR: [igual, { id: { in: linhas.map((l) => l.id) } }] };
}

const emIds = (ids: string[]) => (ids.length ? { id: { in: ids } } : null);
const juntar = (...c: (object | null)[]): any[] => c.filter(Boolean);

/** O que somar ao OR da pesquisa de cada lista própria (as do motor de cadastros usam `idsSemAcento` direto) */
export const BUSCA_SEM_ACENTO = {
  // Também pelo telefone, do cadastro ou de um contato: quem atende pesquisa o número que ligou
  /** `telefone: false`: para quem não vê o telefone dos clientes (a lista mínima de quem só cria OS) */
  clientes: async (empresaId: string, q?: string | null, { telefone = true } = {}) => {
    const [nomes, fones] = await Promise.all([idsSemAcento("Cliente", ["nome", "nomeFantasia"], empresaId, q), telefone ? idsPorTelefone(empresaId, q) : []]);
    return juntar(emIds(nomes), emIds(fones));
  },
  veiculos: async (empresaId: string, q?: string | null) => {
    const [proprios, pessoas, equipes] = await Promise.all([
      idsSemAcento("Veiculo", ["modelo", "marca"], empresaId, q), idsSemAcento("Tecnico", ["nome"], empresaId, q), idsSemAcento("Equipe", ["nome"], empresaId, q),
    ]);
    return juntar(emIds(proprios), pessoas.length ? { responsavelId: { in: pessoas } } : null, equipes.length ? { equipeId: { in: equipes } } : null);
  },
  colaboradores: async (empresaId: string, q?: string | null) => {
    const [proprios, cargos] = await Promise.all([idsSemAcento("Tecnico", ["nome"], empresaId, q), idsSemAcento("Cargo", ["nome"], empresaId, q)]);
    return juntar(emIds(proprios), cargos.length ? { cargoId: { in: cargos } } : null);
  },
  equipamentos: async (empresaId: string, q?: string | null) => {
    const [proprios, clientes, locais] = await Promise.all([
      idsSemAcento("Equipamento", ["nome", "modelo", "marca", "setor", "localizacao"], empresaId, q),
      idsSemAcento("Cliente", ["nome", "nomeFantasia"], empresaId, q), idsSemAcento("Unidade", ["nome"], empresaId, q),
    ]);
    return juntar(emIds(proprios), clientes.length ? { unidade: { clienteId: { in: clientes } } } : null, locais.length ? { unidadeId: { in: locais } } : null);
  },
};

/* ───────── O filtro inteiro de uma lista ───────── */

/** Campos de código, número e documento: nunca levam acento, então nem se pergunta ao banco */
const SEM_LETRA_ACENTUADA = new Set([
  "numero", "chamadoNumero", "codigo", "codigoOrigem", "codigoReferencia", "sku", "gtin", "ncm", "chave", "chaveAcesso", "cpfCnpj", "documento",
  "emitenteCnpj", "destCpfCnpj", "placa", "cep", "email", "telefone", "patrimonio", "cpf",
]);
/** As formas gravadas de um texto pesquisado são poucas ("manutenção", "manutençao"); o teto é só proteção */
const MAX_FORMAS = 40;

/** A tabela, a coluna e a condição da empresa; no item sem empresa própria (o da compra), a do documento dele */
function origemDe(modelo: string, campo: string, empresaId: string) {
  const direta = tabelaDe(modelo, [campo]);
  if (direta) return { tabela: Prisma.sql`${id(direta.tabela)} t`, coluna: direta.colunas[0], daEmpresa: Prisma.sql`t.${id(direta.empresa)} = ${empresaId}` };
  const m = Prisma.dmmf.datamodel.models.find((x) => x.name === modelo);
  const c = m?.fields.find((x) => x.name === campo && x.kind === "scalar");
  if (!m || !c) return null;
  for (const r of m.fields) {
    if (r.kind !== "object" || !r.isRequired || r.isList || r.relationFromFields?.length !== 1 || r.relationToFields?.[0] !== "id") continue;
    const pai = tabelaDe(r.type, ["id"]), fk = m.fields.find((x) => x.name === r.relationFromFields![0]);
    if (!pai || !fk) continue;
    return {
      tabela: Prisma.sql`${id(m.dbName ?? m.name)} t JOIN ${id(pai.tabela)} pai ON pai."id" = t.${id(fk.dbName ?? fk.name)}`,
      coluna: c.dbName ?? c.name, daEmpresa: Prisma.sql`pai.${id(pai.empresa)} = ${empresaId}`,
    };
  }
  return null;
}

/**
 * Como o texto pesquisado está gravado neste campo da empresa: "manutencao" → ["manutenção"]: o trecho do texto gravado
 * que casa com a expressão, o primeiro de cada linha. As formas (e não os ids) servem a
 * qualquer volume: a lista de 50 mil contas com "Manutenção" na descrição vira um `contains` a mais.
 */
async function formasGravadas(modelo: string, campo: string, empresaId: string, texto: string): Promise<string[]> {
  const alvo = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!/[aeioucn]/.test(alvo)) return [];
  const de = origemDe(modelo, campo, empresaId);
  if (!de) return [];
  const gravado = Prisma.sql`lower(t.${id(de.coluna)}::text)`, padrao = padraoSemAcento(alvo);
  const linhas = await prisma.$queryRaw<{ forma: string }[]>(
    Prisma.sql`SELECT DISTINCT substring(${gravado} from ${padrao}::text) AS forma
      FROM ${de.tabela} WHERE ${de.daEmpresa} AND ${gravado} ~ ${padrao} LIMIT ${MAX_FORMAS}`);
  const digitado = texto.toLowerCase();
  return linhas.map((l) => l.forma).filter((f) => f && f !== digitado);
}

type No = Record<string, unknown>;
const ehNo = (v: unknown): v is No => !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
/** O `contains` de texto sem diferença de maiúsculas, e nada mais no mesmo filtro */
const pesquisaDeTexto = (v: unknown): string | null =>
  (ehNo(v) && typeof v.contains === "string" && v.mode === "insensitive" && Object.keys(v).length === 2 && v.contains.trim() ? v.contains : null);
const LISTAS_DE_FILTRO = ["AND", "OR", "NOT"];
const DA_RELACAO = ["is", "isNot", "some", "none", "every"];

/**
 * O mesmo filtro (`where` do Prisma), com cada pesquisa de texto dele ignorando acento, também a do cliente, do local
 * ou do fornecedor ligado. Filtro sem pesquisa volta igual, sem ir ao banco.
 *
 *   const where = await ignorarAcento("ContaReceber", empresaId, whereListaReceber(empresaId, sp, periodo));
 */
export async function ignorarAcento<T>(modelo: string, empresaId: string, where: T): Promise<T> {
  const pedidos = new Map<string, Promise<string[]>>();
  const formas = (m: string, campo: string, digitado: string) => {
    const texto = digitado.replace(/\\([\\%_])/g, "$1"); // veio escapado pela lista (literalNaBusca)
    const chave = `${m}.${campo}:${texto}`;
    if (!pedidos.has(chave)) pedidos.set(chave, formasGravadas(m, campo, empresaId, texto));
    return pedidos.get(chave)!;
  };
  const andar = async (m: string, no: unknown): Promise<unknown> => {
    if (Array.isArray(no)) return Promise.all(no.map((x) => andar(m, x)));
    if (!ehNo(no)) return no;
    const campos = Prisma.dmmf.datamodel.models.find((x) => x.name === m)?.fields ?? [];
    const saida: No = {}, extras: No[] = [];
    await Promise.all(Object.entries(no).map(async ([k, v]) => {
      saida[k] = v; // guarda a ordem das chaves
      if (LISTAS_DE_FILTRO.includes(k)) { saida[k] = await andar(m, v); return; }
      const campo = campos.find((c) => c.name === k);
      if (campo?.kind === "object" && ehNo(v)) {
        saida[k] = Object.keys(v).some((x) => DA_RELACAO.includes(x))
          ? Object.fromEntries(await Promise.all(Object.entries(v).map(async ([r, x]) => [r, await andar(campo.type, x)] as const)))
          : await andar(campo.type, v);
        return;
      }
      const texto = campo?.kind === "scalar" && campo.type === "String" && !SEM_LETRA_ACENTUADA.has(k) ? pesquisaDeTexto(v) : null;
      if (!texto) return;
      const outras = await formas(m, k, texto);
      if (!outras.length) return;
      delete saida[k];
      extras.push({ OR: [{ [k]: v }, ...outras.map((f) => ({ [k]: { contains: escaparLike(f), mode: "insensitive" } }))] });
    }));
    if (!extras.length) return saida;
    if (!Object.keys(saida).length && extras.length === 1) return extras[0];
    const e = saida.AND;
    return { ...saida, AND: [...(e === undefined ? [] : Array.isArray(e) ? e : [e]), ...extras] };
  };
  return (await andar(modelo, where)) as T;
}
