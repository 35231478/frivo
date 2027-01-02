/**
 * Ordenação das listas renderizadas no servidor: LISTA BRANCA coluna → orderBy (o resto da URL é
 * ignorado). `ordemPrisma` (lib/listagem.ts) acrescenta o `id` de desempate.
 */
import type { MapaOrdem } from "@/lib/listagem";

export const ORDEM_CLIENTES: MapaOrdem = {
  nome: (d) => ({ nome: d }),
  documento: (d) => ({ cpfCnpj: d }),
  email: (d) => ({ email: { sort: d, nulls: "last" } }),
  situacao: (d) => ({ ativo: d }),
  // O telefone da lista vem do contato principal ou do cadastro: a página ordena pelo que aparece (lib/clientes/lista)
  telefone: () => ({ nome: "asc" }),
  segmento: (d) => ({ segmento: { sort: d, nulls: "last" } }),
  unidades: (d) => ({ unidades: { _count: d } }),
  os: (d) => ({ ordensServico: { _count: d } }),
  // As colunas de visita (como no Field) são calculadas: a página ordena depois de contar (lib/clientes/visitas);
  // aqui ficam só para o endereço aceitar a coluna, com o nome no desempate
  primeiraVisita: () => ({ nome: "asc" }),
  ultimaVisita: () => ({ nome: "asc" }),
  visitas: () => ({ nome: "asc" }),
  satisfacao: () => ({ nome: "asc" }),
};
export const ORDEM_PADRAO_CLIENTES = [{ nome: "asc" }];

export const ORDEM_ORCAMENTOS: MapaOrdem = {
  codigo: (d) => ({ codigo: d }),
  nome: (d) => ({ nome: d }),
  cliente: (d) => ({ cliente: { nome: d } }),
  valor: (d) => ({ totalGeral: d }),
  status: (d) => ({ status: d }),
  criado: (d) => ({ criadoEm: d }),
  // Data vazia = registro de antes da coluna: fica do lado dos mais antigos, na ordem da criação
  data: (d) => [{ dataOrcamento: { sort: d, nulls: d === "asc" ? "first" : "last" } }, { criadoEm: d }],
};
/** Nos retornos, o mais atrasado primeiro */
export const ORDEM_RETORNOS = [{ retornoEm: "asc" }, { enviadoEm: "asc" }];
/** A data primeiro (a que a lista mostra); no mesmo dia, o criado por último em cima */
export const ORDEM_PADRAO_ORCAMENTOS = [{ dataOrcamento: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }];

/** Faturas (lista de medições): a referência é o mês da fatura (ano e mês juntos) */
export const ORDEM_FATURAS: MapaOrdem = {
  // Caçada FA-4: MED-9, MED-10 é texto sem zeros à esquerda; a ordem de criação é a do número (como nos projetos)
  numero: (d) => ({ criadoEm: d }),
  cliente: (d) => ({ cliente: { nome: d } }),
  tipo: (d) => ({ tipo: d }),
  referencia: (d) => [{ ano: { sort: d, nulls: "last" } }, { mes: { sort: d, nulls: "last" } }],
  status: (d) => ({ status: d }),
  valor: (d) => ({ valorLiquido: d }),
  criado: (d) => ({ criadoEm: d }),
};
export const ORDEM_PADRAO_FATURAS = [{ criadoEm: "desc" }];

export const ORDEM_EQUIPES: MapaOrdem = {
  nome: (d) => ({ nome: d }),
  membros: (d) => ({ membros: { _count: d } }),
};
export const ORDEM_COLABORADORES_EQUIPE: MapaOrdem = {
  nome: (d) => ({ nome: d }),
  cargo: (d) => ({ cargo: { nome: d } }),
};

export const ORDEM_PMOC: MapaOrdem = {
  nome: (d) => ({ nome: d }),
  cliente: (d) => ({ cliente: { nome: d } }),
  local: (d) => ({ unidade: { nome: d } }),
  equipamentos: (d) => ({ equipamentos: { _count: d } }),
  inicio: (d) => ({ dataInicio: d }),
  validade: (d) => ({ dataExpiracao: d }),
};
/** Inativados no fim; depois o que vence primeiro. */
export const ORDEM_PADRAO_PMOC = [{ ativo: "desc" }, { dataExpiracao: "asc" }];

/** Projetos / obras (O-1) */
export const ORDEM_PROJETOS: MapaOrdem = {
  numero: (d) => ({ criadoEm: d }),
  titulo: (d) => ({ titulo: d }),
  cliente: (d) => ({ cliente: { nome: d } }),
  responsavel: (d) => ({ responsavel: { nome: d } }),
  situacao: (d) => ({ situacao: d }),
  prazo: (d) => ({ dataFim: { sort: d, nulls: "last" } }),
};
/** Inativados no fim; depois o que termina primeiro; sem prazo por último */
export const ORDEM_PADRAO_PROJETOS = [{ ativo: "desc" }, { dataFim: { sort: "asc", nulls: "last" } }, { criadoEm: "desc" }];
