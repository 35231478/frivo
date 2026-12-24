/**
 * PMOC — Etapa 3: o DOCUMENTO do plano como DADO (regras puras: sem banco e sem PDF).
 *
 * `montarDocumento` recebe o que foi lido do cadastro e devolve o que o documento diz, seção por
 * seção: identificação, responsável técnico e ART, texto técnico, equipamentos cobertos, cronograma,
 * planejamento das atividades e ocorrências. Quem desenha o PDF (lib/pmoc-documento-pdf) só coloca
 * isto na página.
 *
 * CRONOGRAMA: é o do plano inteiro, da data de início à expiração, com as MESMAS regras que geram as
 * OS (lib/pmoc-cronograma): a substituição já aplicada — no mesmo equipamento e no mesmo mês só aparece
 * o serviço de maior intervalo, nunca os dois — e as datas já ajustadas pelo fim de semana. É o
 * plano, não a agenda: não depende de quais OS já foram geradas, mudadas à mão ou canceladas.
 */
import { responsavelDoLocal, type ContatoDoLocal } from "@/lib/localizacoes/responsavel";
import { formatarCep } from "@/lib/cep";
import { DESCRICAO_PADRAO_PMOC, LABELS_STATUS_PMOC, dataBR, situacaoPmoc, type ContratoDoPmoc, type StatusExibidoPmoc } from "@/lib/pmoc";
import {
  equipamentoNoItem, execucoesDesejadas, prevalece, rotuloFrequencia, type EstadoCronograma, type ItemCronograma,
} from "@/lib/pmoc-cronograma";
import { LABELS_GRAVIDADE, ROTULO_GERAL, contarOcorrencias, resumoDasOcorrencias, textoDaSituacao, type GravidadeOcorrencia } from "@/lib/pmoc-ocorrencias";
import { chaveDiaBR } from "@/lib/fuso";
import { LABEL_RESULTADO, LABEL_SITUACAO_LAUDO, linhasDosParametros, situacaoLaudo, textoSituacaoLaudo, type ParametrosLaudo, type ResultadoLaudo } from "@/lib/pmoc-laudos";
import { ROTULO_SITUACAO, cumprimentoDoPlano, motivoNaoRealizada, textoPercentual, resumoDoCumprimento, type ExecucaoClassificada, type SituacaoExecucao, textoDaExecucao } from "@/lib/pmoc-cumprimento";
import { LABELS_TIPO_EQUIPAMENTO, LABELS_TRATAMENTO_FIM_SEMANA, formatarCpfCnpj, formatarDataHora } from "@/lib/utils";
import { setorESala } from "@/lib/equipamento/rotulo-sala";
import type { EmpresaTimbre } from "@/lib/orcamentos/proposta";
import { registroCompletoRt } from "@/lib/rt/registro";
import { anterioresNoDocumento, type RtDoPlano, type TrocaDeRt } from "@/lib/pmoc-troca-rt";
import { equipamentosDoAmbiente, linhasDosAmbientes, textoArea, textoBtuh, totaisDosAmbientes, type AmbienteDados } from "@/lib/pmoc-ambientes";

/* ───────── o que entra ───────── */

export interface EmpresaDoDocumento {
  nome: string; cnpj?: string | null; telefone?: string | null; email?: string | null; site?: string | null;
  /** O endereço já escrito numa linha (rua, número, bairro, cidade/UF e CEP), como no timbre dos outros documentos */
  endereco?: string | null;
  /** Logo em data URL (só PNG ou JPG entram no PDF) */
  logo?: string | null;
  /** O cadastro da empresa para o timbre dos documentos (sem a logo, que já vai em `logo`) */
  cadastro?: EmpresaTimbre;
}
/** A empresa como sai no papel: as linhas do cabeçalho da tela e o cadastro para o timbre do PDF */
export interface EmpresaNoPapel { nome: string; linhas: string[]; logo: string | null; timbre: EmpresaTimbre }
export function empresaNoPapel(e: EmpresaDoDocumento): EmpresaNoPapel {
  return {
    nome: e.nome,
    linhas: [
      txt(e.cnpj) ? `CNPJ ${formatarCpfCnpj(txt(e.cnpj))}` : "",
      txt(e.endereco),
      [txt(e.telefone), txt(e.email), txt(e.site)].filter(Boolean).join(" · "),
    ].filter(Boolean),
    logo: e.logo ?? null,
    timbre: e.cadastro ?? { nome: e.nome, cnpj: txt(e.cnpj), telefone: e.telefone, email: e.email, site: e.site, endereco: e.endereco },
  };
}
export interface EquipamentoDoDocumento {
  id: string; ativo: boolean; patrimonio: string | null; nome: string | null; marca: string; modelo: string;
  /** Tipo antigo (enum) e o nome do tipo do cadastro novo, quando há */
  tipo: string; tipoEquipamentoId: string | null; tipoNome: string | null;
  capacidade: string | null; setor: string | null; localizacao: string | null;
  unidadeId: string; unidadeNome: string | null;
  /** T3 (17): a unidade externa em texto ("LG ABUW12, série 7A1234, telhado" ou a condensadora ligada); ausente/null = sem */
  unidadeExterna?: string | null;
}
/** O que o item do cronograma tem além das datas: os nomes para mostrar */
export interface ItemDoDocumento { id: string; tipoOsNome: string; tipoEquipamentoNome: string | null; equipamentoRotulo: string | null }
/** O que o técnico faz em cada tipo de equipamento: o checklist do tipo e os formulários por serviço */
export interface AtividadesDoTipo {
  tipoEquipamentoId: string; nome: string; chaveEnum: string | null;
  checklist: string[];
  formularios: { tipoOsId: string; nome: string; campos: string[] }[];
}
/** Uma ocorrência do plano (só as que estão valendo: a excluída não entra no documento) */
export interface OcorrenciaDoDocumento {
  /** "AAAA-MM-DD" */
  data: string; criadoEm?: string;
  /** null = geral da unidade */
  equipamento: (Pick<EquipamentoDoDocumento, "patrimonio" | "nome" | "marca" | "modelo"> & { unidadeId?: string }) | null;
  descricao: string; gravidade: string; situacao: string; resolvidaEm: string | null; resolucao: string | null;
  /** PMOC C4: o número da OS de origem (onde foi encontrada; sem ela, a OS corretiva). Ausente = registrada à mão */
  os?: string | null;
  /** O id dessa OS (para o link do relatório dela, em `linksOs`) */
  osId?: string | null;
}
/** O último laudo da qualidade do ar de um local do plano (null = nenhum registrado) */
export interface LaudoDoDocumento {
  local: string; unidadeId?: string;
  laudo: { dataColeta: string; laboratorio: string; validade: string; resultado: string; observacao: string | null; parametros?: ParametrosLaudo | null } | null;
}
/** O RT do plano no formato das trocas */
export const rtDoPmoc = (p: DadosDocumento["pmoc"]): RtDoPlano =>
  ({ tecnicoId: p.rtTecnicoId ?? null, nome: p.rtNome, crea: p.rtCrea, registroUf: p.rtRegistroUf ?? null, rnp: p.rtRnp ?? null, artId: null, artNumero: p.artNumero });
export interface DadosDocumento {
  empresa: EmpresaDoDocumento;
  pmoc: {
    nome: string; descricao: string | null; status: string; ativo: boolean; dataInicio: string; dataExpiracao: string;
    rtNome: string | null; rtCrea: string | null; artNumero: string | null; artArquivoNome: string | null;
    /** A UF do registro e o RNP do responsável técnico ligado ao plano (o cadastro dele; sem vínculo, nenhum) */
    rtRegistroUf?: string | null; rtRnp?: string | null; rtTecnicoId?: string | null;
    /** As trocas de RT na vigência: cada mês sai com o RT e a ART que valiam nele (lib/pmoc-troca-rt) */
    trocasRt?: TrocaDeRt[];
    /** Fiscalização: o telefone e o e-mail do RT (Portaria 3.523, Anexo I) */
    rtContato?: string | null;
    /** D4: o contrato ligado (suspenso pausa o plano; cancelado/encerrado o encerra) */
    contrato?: ContratoDoPmoc;
  };
  /** `endereco` (numa linha) e `contato` (telefone e e-mail): o proprietário, locatário ou preposto da Portaria 3.523, Anexo I, item 2 */
  cliente: { nome: string; nomeFantasia: string | null; cpfCnpj: string | null; endereco?: string | null; contato?: string | null };
  unidade: { id?: string; nome: string; telefone?: string | null; logradouro?: string | null; numero?: string | null; complemento?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null; contatoResponsavel?: ContatoDoLocal };
  /** Todos os locais cobertos, o do plano primeiro, com o endereço (ausente ou um só = vale `unidade`) */
  locais?: DadosDocumento["unidade"][];
  /** Só um dos locais do plano (lib/pmoc-local); ausente = o plano inteiro */
  recorte?: { local: string; n: number; total: number };
  equipamentos: EquipamentoDoDocumento[];
  /** O que saiu do plano e tem manutenção registrada nele: continua no registro com a TAG e o nome */
  retirados?: EquipamentoDoDocumento[];
  /** O mesmo estado que o cronograma usa para gerar as OS (itens, equipamentos, tipos) */
  estado: EstadoCronograma;
  itens: ItemDoDocumento[];
  atividades: AtividadesDoTipo[];
  /** Quem atendeu cada equipamento em cada OS do plano, e quando (ausente = o registro das execuções sai sem o nome) */
  atendimentos?: { osId: string; equipamentoId: string; feitoEm: string | null; tecnico: string | null }[];
  /** Os meses aprovados pelo RT no sistema; `alterada` = o registro do mês mudou depois. `em` = "AAAA-MM-DD" */
  aprovacoes?: { mes: string; rtNome: string; em: string; alterada: boolean }[];
  /** O livro de ocorrências do plano (ausente = nenhuma) */
  ocorrencias?: OcorrenciaDoDocumento[];
  /** O último laudo da qualidade do ar de cada local do plano (o do plano primeiro; ausente = a seção não sai) */
  laudos?: LaudoDoDocumento[];
  /**
   * O link (endereço completo) da VERSÃO DO CLIENTE do relatório de cada OS (id → url): só a OS concluída que tem o
   * relatório geral (lib/pmoc-documento › linkRelatorioCliente). Ausente = o documento sai sem links.
   */
  linksOs?: Record<string, string>;
  /** Antecedência do aviso do laudo (Configurações do PMOC) */
  diasAvisoLaudo?: number;
  /** A relação dos ambientes climatizados do plano (ausente ou vazia = a seção não sai) */
  ambientes?: AmbienteDados[];
  /** A última assinatura do cliente no sistema (ausente = nenhuma) */
  assinaturaCliente?: { situacao: "ASSINADO" | "ALTERADO"; nome: string; cpf: string; em: string; imagem: string | null } | null;
  /** Texto técnico padrão da EMPRESA (usado quando o plano não tem o seu) */
  textoPadrao?: string | null;
  geradoEm: Date;
}

/* ───────── o que sai ───────── */

export interface CampoDoc { rotulo: string; valor: string }
export interface ServicoDoc { tipoOsId: string; codigo: string; nome: string }
export interface LinhaServicoDoc { codigo: string; servico: string; aplicaSe: string; equipamentos: number; frequencia: string; dia: number; fimSemana: string; inicio: string }
export interface CelulaDoc { codigo: string; /** "dd/mm" */ data: string; /** "AAAA-MM-DD" */ iso: string }
/** Plano de mais de um local: o local da linha (a faixa da tabela) e, sem ele, o setor e o ambiente. Um local só: ausente */
export interface GrupoDoLocal { local: string; ambiente: string }
export interface LinhaCronogramaDoc { equipamentoId: string; tag: string; descricao: string; local: string; grupo?: GrupoDoLocal; celulas: (CelulaDoc | null)[] }
export interface LinhaEquipamentoDoc { tag: string; descricao: string; tipo: string; capacidade: string; local: string; grupo?: GrupoDoLocal }
export interface LinhaOcorrenciaDoc {
  data: string; equipamento: string; descricao: string; resolucao: string; gravidade: string; situacao: string;
  /** A OS de origem e o link do relatório dela (concluída). Ausentes = registrada à mão (a linha fica como antes) */
  os?: string; osHref?: string | null;
}
/** B4: a situação de um equipamento num mês (a pior, se houver mais de uma execução) */
export interface CelulaCumprimentoDoc {
  situacao: SituacaoExecucao; /** "OK" | "ATR" | "NÃO" | "CANC" | "PREV" */ sigla: string; /** "dd/mm" */ data: string;
  /** O relatório da OS daquela manutenção (só a concluída) */
  href?: string | null;
}
export interface LinhaCumprimentoDoc { tag: string; descricao: string; grupo?: GrupoDoLocal; celulas: (CelulaCumprimentoDoc | null)[]; /** "87%" | "—" */ percentual: string }
export interface PendenciaDoc { data: string; equipamento: string; servico: string; os: string; situacao: string; osHref: string | null }
/** Uma visita realizada: as colunas do Anexo I, item 5, da Portaria 3.523 (data de execução, executado por e aprovado por) */
export interface ExecucaoDoc { mes: string; data: string; os: string; osHref: string | null; servico: string; equipamentos: number; executadoPor: string; aprovadoPor: string }
export interface CumprimentoDoc {
  /** "dd/mm/aaaa": até quando foi medido (a data de emissão) */
  ate: string;
  resumo: string;
  /** "87%" | "—" */
  percentual: string;
  /** Competências medidas: do início do plano até o mês da emissão (só as que têm execução) */
  meses: string[];
  linhas: LinhaCumprimentoDoc[];
  /** O cumprido de cada mês ("—" = nada venceu no mês) */
  totalMes: string[];
  /** As visitas realizadas, em ordem de mês e de data */
  execucoes: ExecucaoDoc[];
  pendencias: PendenciaDoc[];
}
export interface LinhaLaudoDoc {
  local: string; coleta: string; laboratorio: string; validade: string; resultado: string; situacao: string; observacao: string;
  /** D-25: os valores medidos com o limite da RE 9 ("" = não informados) */
  valores?: string;
}
export interface LinhaAmbienteDoc {
  /** O nome e, na linha de baixo, o setor */
  ambiente: string; equipamentos: string; capacidade: string;
  /** Com "*" quando estimada */
  area: string; fixos: string; flutuantes: string; carga: string;
  /** Plano de mais de um local: o local dos equipamentos do ambiente */
  local?: string;
}
export interface AmbientesDoc {
  linhas: LinhaAmbienteDoc[];
  total: { area: string; fixos: string; flutuantes: string };
  /** Alguma área foi estimada (a nota sai) */
  estimada: boolean;
}
export interface PlanejamentoDoc { tipo: string; equipamentos: number; /** Os serviços do cronograma que valem para o tipo, com a periodicidade */ servicos: string[]; atividades: string[]; formularios: { servico: string; nome: string; campos: string[] }[] }

/** O que o documento diz da assinatura do cliente: quem, CPF e quando; plano alterado depois sai sem o desenho */
export function assinaturaNoDocumento(a: NonNullable<DadosDocumento["assinaturaCliente"]>): AssinaturaClienteDoc {
  if (a.situacao === "ALTERADO") return { linhas: [`Plano alterado depois da assinatura de ${formatarDataHora(a.em)}.`], imagem: null };
  return { linhas: [`${a.nome}${a.cpf ? ` · CPF ${a.cpf}` : ""}`, `Assinado no sistema em ${formatarDataHora(a.em)}`], imagem: a.imagem };
}

/** `linhas` descem abaixo do nome do cliente; `imagem` (PNG em data URL) só quando o plano não mudou depois da assinatura */
export interface AssinaturaClienteDoc { linhas: string[]; imagem: string | null }

export interface ModeloDocumento {
  nome: string;
  status: StatusExibidoPmoc | "INATIVO"; statusRotulo: string;
  vigencia: string;
  empresa: EmpresaNoPapel;
  identificacao: { grupo: string; campos: CampoDoc[] }[];
  rt: { nome: string; crea: string; registroUf?: string; rnp?: string }; art: { numero: string; arquivo: string | null };
  /** Parágrafos do texto técnico (cada um pode ter quebras de linha) */
  texto: string[];
  /** Fiscalização: recomendações aos ocupantes em falha do equipamento e em emergência (Portaria 3.523, Anexo I) */
  recomendacoes: string[];
  equipamentos: LinhaEquipamentoDoc[];
  /** Equipamentos do plano que estão inativos no cadastro (não entram no cronograma) */
  inativos: number;
  servicos: ServicoDoc[];
  itens: LinhaServicoDoc[];
  /** Competências "AAAA-MM" da tabela: do primeiro ao último mês com execução, dentro da vigência */
  meses: string[];
  cronograma: LinhaCronogramaDoc[];
  totalExecucoes: number;
  observacoes: string[];
  planejamento: PlanejamentoDoc[];
  /** O livro de ocorrências, da mais antiga para a mais nova, e a frase que resume a situação delas */
  ocorrencias: LinhaOcorrenciaDoc[];
  resumoOcorrencias: string;
  /** O último laudo da qualidade do ar de cada local (vazio = sem a seção) */
  laudos: LinhaLaudoDoc[];
  /** A relação dos ambientes climatizados (null = o plano não tem ambiente e a seção não sai) */
  ambientes: AmbientesDoc | null;
  /** B4: planejado × executado (null = o plano ainda não gerou nenhuma OS) */
  cumprimento: CumprimentoDoc | null;
  /** A assinatura do cliente no sistema (ausente = só a linha em branco para assinar no papel) */
  assinaturaCliente?: AssinaturaClienteDoc;
  /** O responsável pelo local, no documento de um local só */
  responsavelLocal?: string;
  geradoEm: string;
  nomeArquivo: string;
}

/* ───────── pedaços ───────── */

const txt = (v: string | null | undefined) => (v ?? "").trim();
const ordenar = (a: string, b: string) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });

/** "48000" → "48.000 BTU/h"; o que já vem com unidade ("120 TR", "36000 BTU/h") fica como foi digitado */
export function capacidadeDoc(valor: string | null | undefined): string {
  const v = txt(valor);
  if (!v) return "—";
  // só o número, ou o número seguido de BTU: mesma escrita para todos ("36000 BTU/h" → "36.000 BTU/h")
  const btu = /^(\d{4,7})(?:\s*btus?(?:\s*\/\s*h)?)?$/i.exec(v);
  if (btu) return `${Number(btu[1]).toLocaleString("pt-BR")} BTU/h`;
  return v;
}

/** Unidade · setor · ambiente (o que houver) */
export function localDoc(e: Pick<EquipamentoDoDocumento, "unidadeNome" | "setor" | "localizacao">): string {
  return [txt(e.unidadeNome), setorESala(e)].filter(Boolean).join(" · ") || "—";
}

/**
 * Quando todos os equipamentos do plano ficam no local que já está na capa, a coluna leva só o setor e o ambiente: o
 * nome comprido da unidade, repetido em cada linha, dobrava as folhas da relação e cortava a sala no cronograma.
 */
export function localNaTabela(ativos: Pick<EquipamentoDoDocumento, "unidadeNome">[], unidadeDoPlano: string | null | undefined) {
  const unico = !!txt(unidadeDoPlano) && ativos.every((e) => txt(e.unidadeNome) === txt(unidadeDoPlano));
  return (e: Pick<EquipamentoDoDocumento, "unidadeNome" | "setor" | "localizacao">) => (unico && setorESala(e)) || localDoc(e);
}

/** O local de cada linha quando o plano tem mais de um (null = um só: a capa já diz) */
export function grupoDoLocal(equipamentos: Pick<EquipamentoDoDocumento, "unidadeNome">[]) {
  if (new Set(equipamentos.map((e) => txt(e.unidadeNome))).size < 2) return null;
  return (e: Pick<EquipamentoDoDocumento, "unidadeNome" | "setor" | "localizacao">): GrupoDoLocal => ({ local: txt(e.unidadeNome) || "Sem local", ambiente: setorESala(e) || "—" });
}

/**
 * As pendências que só diferem no equipamento (mesma data, serviço, OS e situação) numa linha só, com as TAGs: num
 * plano de 200 equipamentos a lista repetia a mesma frase por dezenas de folhas. Nenhum equipamento fica de fora.
 */
export function agruparPendencias<T extends { data: string; equipamento: string; servico: string; os: string; situacao: string }>(lista: T[]): T[] {
  const grupos = new Map<string, T[]>();
  for (const p of lista) {
    const chave = JSON.stringify([p.data, p.servico, p.os, p.situacao]);
    grupos.set(chave, [...(grupos.get(chave) ?? []), p]);
  }
  return [...grupos.values()].map((g) => {
    if (g.length === 1) return g[0];
    // O mesmo equipamento com mais de uma visita pendente na linha: a TAG uma vez, com quantas são
    const vezes = new Map<string, number>();
    for (const p of g) { const tag = p.equipamento.split(" · ")[0]; vezes.set(tag, (vezes.get(tag) ?? 0) + 1); }
    const nomes = [...vezes].map(([tag, n]) => (n > 1 ? `${tag} (${n})` : tag)).join(", ");
    return { ...g[0], equipamento: `${g.length} ${vezes.size === g.length ? "equipamentos" : "manutenções"}: ${nomes}` };
  });
}

export const tipoDoc = (e: Pick<EquipamentoDoDocumento, "tipo" | "tipoNome">) => txt(e.tipoNome) || LABELS_TIPO_EQUIPAMENTO[e.tipo] || e.tipo;
export const descricaoEquipamento = (e: Pick<EquipamentoDoDocumento, "nome" | "marca" | "modelo">) => txt(e.nome) || [e.marca, e.modelo].map(txt).filter(Boolean).join(" ") || "Equipamento";
/** T3 (17): a descrição na lista "Equipamentos cobertos" — o equipamento e, quando há, a unidade externa dele */
export const descricaoComExterna = (e: Pick<EquipamentoDoDocumento, "nome" | "marca" | "modelo" | "unidadeExterna">) =>
  [descricaoEquipamento(e), txt(e.unidadeExterna) && `unidade externa: ${txt(e.unidadeExterna)}`].filter(Boolean).join(" · ");

/** Os equipamentos com registro no plano: os cobertos e os que já saíram dele */
export const equipamentosDoRegistro = (d: Pick<DadosDocumento, "equipamentos" | "retirados">) => [...d.equipamentos, ...(d.retirados ?? [])];

/**
 * O local e o endereço na identificação. O plano de vários locais diz todos eles, e o endereço de cada um quando não é
 * o mesmo.
 */
export function camposDoLocal(d: Pick<DadosDocumento, "unidade" | "locais">): CampoDoc[] {
  const locais = d.locais && d.locais.length > 1 ? d.locais : [d.unidade];
  const enderecos = locais.map((l) => ({ nome: txt(l.nome), endereco: enderecoDoc(l) })).filter((l) => l.endereco);
  const distintos = new Set(enderecos.map((l) => l.endereco));
  // O contato responsável de cada local; o mesmo em todos (ou um local só) sai uma vez, sem o nome do local
  const comResponsavel = locais.map((l) => ({ nome: txt(l.nome), quem: responsavelDoLocal(l.contatoResponsavel) })).filter((l) => l.quem);
  const umSo = comResponsavel.length === locais.length && new Set(comResponsavel.map((l) => l.quem)).size === 1;
  return [
    { rotulo: locais.length > 1 ? "Locais" : "Local", valor: locais.map((l) => txt(l.nome)).filter(Boolean).join(", ") || "—" },
    { rotulo: distintos.size > 1 ? "Endereços" : "Endereço", valor: (distintos.size > 1 ? enderecos.map((l) => `${l.nome}: ${l.endereco}`).join("\n") : [...distintos][0]) || "—" },
    ...(comResponsavel.length ? [{ rotulo: comResponsavel.length > 1 && !umSo ? "Contatos responsáveis" : "Contato responsável", valor: umSo ? comResponsavel[0].quem! : comResponsavel.map((l) => `${l.nome}: ${l.quem}`).join("\n") }] : []),
  ];
}

/** O endereço (quando não é o de um dos locais) e o contato do cliente: Portaria 3.523, Anexo I, item 2. Sem o dado, sem a linha */
export function camposDoCliente(d: Pick<DadosDocumento, "cliente" | "unidade" | "locais">): CampoDoc[] {
  const dosLocais = new Set([d.unidade, ...(d.locais ?? [])].map(enderecoDoc));
  const endereco = txt(d.cliente.endereco), contato = txt(d.cliente.contato);
  return [
    ...(endereco && !dosLocais.has(endereco) ? [{ rotulo: "Endereço do cliente", valor: endereco }] : []),
    ...(contato ? [{ rotulo: "Contato do cliente", valor: contato }] : []),
  ];
}

/** O telefone de cada local (Portaria 3.523, Anexo I, item 1). Sem telefone no cadastro, sem a linha */
export function telefoneDosLocais(d: Pick<DadosDocumento, "unidade" | "locais">): CampoDoc[] {
  const locais = d.locais && d.locais.length > 1 ? d.locais : [d.unidade];
  const comTelefone = locais.filter((l) => txt(l.telefone));
  if (!comTelefone.length) return [];
  return [{ rotulo: locais.length > 1 ? "Telefones dos locais" : "Telefone do local", valor: comTelefone.map((l) => (locais.length > 1 ? `${txt(l.nome)}: ${txt(l.telefone)}` : txt(l.telefone))).join("\n") }];
}

/** Endereço da unidade numa linha: "Rua X, 100 — Sala 2 — Centro — São Paulo/SP — CEP 01000-000" */
export function enderecoDoc(u: DadosDocumento["unidade"]): string {
  const rua = [txt(u.logradouro), txt(u.numero)].filter(Boolean).join(", ");
  const cidade = [txt(u.cidade), txt(u.estado)].filter(Boolean).join("/");
  return [rua, txt(u.complemento), txt(u.bairro), cidade, txt(u.cep) && `CEP ${formatarCep(txt(u.cep))}`].filter(Boolean).join(" — ");
}

/**
 * Código curto de cada serviço para caber na tabela do cronograma: as iniciais do nome do tipo de OS
 * ("Manutenção Preventiva" → MP, "Limpeza Química" → LQ, "Higienização" → HI). Repetiu? Ganha número.
 */
export function codigosDosServicos(servicos: { tipoOsId: string; nome: string }[]): ServicoDoc[] {
  const usados = new Set<string>();
  return servicos.map((s) => {
    const palavras = s.nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter((p) => p.length > 2 || /^\d+$/.test(p));
    const base = (palavras.length >= 2 ? palavras.slice(0, 3).map((p) => p[0]).join("") : (palavras[0] ?? "SV").slice(0, 2)) || "SV";
    let codigo = base;
    for (let n = 2; usados.has(codigo); n++) codigo = `${base}${n}`;
    usados.add(codigo);
    return { tipoOsId: s.tipoOsId, codigo, nome: s.nome };
  });
}

/** As competências do plano, mês a mês: de "2026-11" a "2027-11" */
export function mesesDoPlano(dataInicio: string, dataExpiracao: string): string[] {
  let [a, m] = dataInicio.split("-").map(Number);
  const fim = dataExpiracao.slice(0, 7);
  const out: string[] = [];
  for (let i = 0; i < 600; i++) {
    const mes = `${a}-${String(m).padStart(2, "0")}`;
    if (mes > fim) break;
    out.push(mes);
    m++; if (m > 12) { m = 1; a++; }
  }
  return out;
}

/** Parágrafos do texto técnico: blocos separados por linha em branco; as quebras simples ficam */
export function paragrafos(texto: string): string[] {
  return texto.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((p) => p.split("\n").map((l) => l.trim()).filter(Boolean).join("\n")).filter(Boolean);
}

/** O texto técnico do documento: o do plano; sem ele, o padrão da empresa; sem ele, o do sistema */
export function textoTecnico(descricao: string | null | undefined, padraoEmpresa: string | null | undefined): string {
  return txt(descricao) || txt(padraoEmpresa) || DESCRICAO_PADRAO_PMOC;
}

const aplicaSe = (item: ItemCronograma, nomes: ItemDoDocumento | undefined) =>
  item.equipamentoId ? nomes?.equipamentoRotulo || "Um equipamento" : item.tipoEquipamentoId ? nomes?.tipoEquipamentoNome || "Um tipo de equipamento" : "Todos os equipamentos";

/** "Unidade Norte, 1 dos 5 locais do plano" (vazio = o plano inteiro) */
export const campoDoRecorte = (d: Pick<DadosDocumento, "recorte">): CampoDoc[] => (d.recorte ? [{ rotulo: "Abrangência", valor: `${d.recorte.local}, ${d.recorte.n} dos ${d.recorte.total} locais do plano` }] : []);
/** O responsável pelo local (cadastro do local), no documento de um local só: na identificação e na linha de assinatura */
export function responsavelDoLocal(d: Pick<DadosDocumento, "recorte" | "unidade">): string {
  const c = d.recorte?.n === 1 ? d.unidade.contatoResponsavel : null;
  return c?.ativo ? [txt(c.nome), txt(c.cargo)].filter(Boolean).join(" · ") : "";
}
const campoDoResponsavel = (d: Pick<DadosDocumento, "recorte" | "unidade">): CampoDoc[] => { const valor = responsavelDoLocal(d); return valor ? [{ rotulo: "Responsável pelo local", valor }] : []; };
/** O nome do plano no arquivo, com o local quando é o documento dele */
export const nomeComLocal = (d: Pick<DadosDocumento, "pmoc" | "recorte">) => (d.recorte ? `${d.pmoc.nome} - ${d.recorte.local}` : d.pmoc.nome);

/** Nome de arquivo do documento, sem caracteres que o sistema de arquivos recusa */
export function nomeArquivoDocumento(nome: string): string {
  const limpo = nome.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return `${/^pmoc\b/i.test(limpo) ? limpo : `PMOC ${limpo || "plano"}`}.pdf`;
}

/* ───────── B4: planejado × executado ───────── */

/** "12/01/2026", "12 a 15/01/2026" ou "30/01 a 02/02/2026" */
function periodoBR(de: string, ate: string): string {
  if (de === ate) return dataBR(ate);
  const [ano, mes, dia] = de.split("-");
  return `${ate.startsWith(`${ano}-${mes}`) ? dia : ate.startsWith(ano) ? `${dia}/${mes}` : dataBR(de)} a ${dataBR(ate)}`;
}

/**
 * O registro da execução, uma linha por OS: quando foi feita, por quem, e quem aprovou o mês. A data é a do atendimento;
 * sem ela (OS antiga), a do cronograma.
 */
export function registroDasExecucoes(d: Pick<DadosDocumento, "atendimentos" | "aprovacoes" | "linksOs">, execucoes: ExecucaoClassificada[], nomeDoServico: (cronogramaId: string) => string): ExecucaoDoc[] {
  const atendimento = new Map((d.atendimentos ?? []).map((a) => [`${a.osId}|${a.equipamentoId}`, a]));
  const aprovacao = new Map((d.aprovacoes ?? []).map((a) => [a.mes, a]));
  const visitas = new Map<string, ExecucaoClassificada[]>();
  for (const x of execucoes) {
    if (x.situacao !== "REALIZADA" || !x.osId) continue;
    const chave = `${x.periodo}|${x.osId}`;
    visitas.set(chave, [...(visitas.get(chave) ?? []), x]);
  }
  return [...visitas.values()].map((v) => {
    const feitos = v.map((x) => atendimento.get(`${x.osId}|${x.equipamentoId}`));
    const dias = v.map((x, i) => (feitos[i]?.feitoEm ? chaveDiaBR(new Date(feitos[i]!.feitoEm!)) : x.dia)).sort();
    const primeiro = dias[0], ultimo = dias[dias.length - 1], ap = aprovacao.get(v[0].periodo);
    const nomes = [...new Set(feitos.map((a) => txt(a?.tecnico)).filter(Boolean))].sort(ordenar);
    return {
      ordem: `${v[0].periodo}|${primeiro}|${(v[0].osNumero ?? "").padStart(12, "0")}`,
      mes: rotuloMes(v[0].periodo), data: periodoBR(primeiro, ultimo),
      os: v[0].osNumero ?? "—", osHref: hrefDaOs(d, v[0].osId), servico: [...new Set(v.map((x) => nomeDoServico(x.cronogramaId)))].join(", "),
      equipamentos: new Set(v.map((x) => x.equipamentoId)).size, executadoPor: nomes.join(", ") || "—",
      aprovadoPor: !ap ? "—" : ap.alterada ? `Alterado depois da aprovação de ${dataBR(ap.em)}` : `${ap.rtNome}, ${dataBR(ap.em)}`,
    };
  }).sort((a, b) => a.ordem.localeCompare(b.ordem)).map(({ ordem: _ordem, ...linha }) => linha);
}

export const SIGLA_SITUACAO: Record<SituacaoExecucao, string> = { REALIZADA: "OK", ATRASADA: "ATR", NAO_REALIZADA: "NÃO", CANCELADA: "CANC", PREVISTA: "PREV" };
/** Quando o mesmo equipamento tem mais de uma execução no mês, a célula mostra a pior */
const GRAVIDADE_SITUACAO: Record<SituacaoExecucao, number> = { NAO_REALIZADA: 4, ATRASADA: 3, PREVISTA: 2, CANCELADA: 1, REALIZADA: 0 };

export function montarCumprimento(d: DadosDocumento, nomeDoServico: (cronogramaId: string) => string): CumprimentoDoc | null {
  if (!d.estado.execucoes.length) return null;
  const hoje = chaveDiaBR(d.geradoEm);
  const c = cumprimentoDoPlano(d.estado.execucoes, d.pmoc, hoje);
  if (!c.execucoes.length) return null;
  const mesAtual = hoje.slice(0, 7);
  const meses = [...new Set(c.execucoes.map((x) => x.periodo))].filter((m) => m <= mesAtual).sort();
  const equipamento = new Map(equipamentosDoRegistro(d).map((e) => [e.id, e]));
  const rotulo = (id: string) => { const e = equipamento.get(id); return e ? [txt(e.patrimonio), descricaoEquipamento(e)].filter(Boolean).join(" · ") : "Equipamento retirado do plano"; };

  const ids = [...new Set(c.execucoes.filter((x) => meses.includes(x.periodo)).map((x) => x.equipamentoId))];
  // Como na lista de equipamentos: unidade, TAG, descrição; o que saiu do plano vai para o fim
  const ordem = (id: string) => { const e = equipamento.get(id); return e ? `${txt(e.unidadeNome)}|${txt(e.patrimonio) || "~"}|${descricaoEquipamento(e)}` : null; };
  ids.sort((a, b) => { const oa = ordem(a), ob = ordem(b); return oa === null ? (ob === null ? 0 : 1) : ob === null ? -1 : ordenar(oa, ob); });
  const grupo = grupoDoLocal(d.equipamentos.filter((e) => e.ativo));
  const linhas: LinhaCumprimentoDoc[] = ids.map((id) => {
    const e = equipamento.get(id);
    return {
      tag: e ? txt(e.patrimonio) || "—" : "—", descricao: e ? descricaoEquipamento(e) : "Equipamento retirado do plano",
      ...(grupo ? { grupo: e ? grupo(e) : { local: "Sem local", ambiente: "—" } } : {}),
      celulas: meses.map((m) => {
        const doMes = c.execucoes.filter((x) => x.equipamentoId === id && x.periodo === m);
        if (!doMes.length) return null;
        const pior = doMes.reduce((a, b) => (GRAVIDADE_SITUACAO[b.situacao] > GRAVIDADE_SITUACAO[a.situacao] ? b : a));
        return { situacao: pior.situacao, sigla: SIGLA_SITUACAO[pior.situacao], data: `${pior.dia.slice(8, 10)}/${pior.dia.slice(5, 7)}`, href: hrefDaOs(d, pior.osId) };
      }),
      percentual: textoPercentual(c.porEquipamento.get(id)?.percentual ?? null),
    };
  });
  const ate = dataBR(hoje);
  return {
    ate, resumo: resumoDoCumprimento(c.total, ate), percentual: textoPercentual(c.total.percentual), meses, linhas,
    totalMes: meses.map((m) => textoPercentual(c.porMes.get(m)?.percentual ?? null)),
    execucoes: registroDasExecucoes(d, c.execucoes, nomeDoServico),
    pendencias: c.pendencias.map((x) => ({
      data: dataBR(x.dia), equipamento: rotulo(x.equipamentoId), servico: nomeDoServico(x.cronogramaId), os: x.osNumero ?? "—",
      situacao: textoDaExecucao(x),
      osHref: hrefDaOs(d, x.osId),
    })),
  };
}

/* ───────── o relatório de cada OS (versão do cliente) ───────── */

const TOKEN_RELATORIO = /^[A-Za-z0-9_-]{8,128}$/;
/**
 * O link da VERSÃO DO CLIENTE do relatório da OS (/relatorio/os/<token>, a mesma do orçamento e do envio da OS: fotos,
 * medições, checklist, o que foi feito e assinatura, sem valores): só a OS CONCLUÍDA que tem o relatório geral, e só com
 * a origem do endereço (o PDF precisa do endereço completo). Fora disso, o número fica sem link.
 */
export function linkRelatorioCliente(os: { status: string; tokenGeral: string | null | undefined }, origem: string | null | undefined): string | null {
  if (!origem || os.status !== "CONCLUIDA" || !os.tokenGeral || !TOKEN_RELATORIO.test(os.tokenGeral)) return null;
  return `${origem.replace(/\/+$/, "")}/relatorio/os/${os.tokenGeral}`;
}
/** O link da OS no documento (null = sem OS, OS aberta ou sem relatório) */
export const hrefDaOs = (d: Pick<DadosDocumento, "linksOs">, osId: string | null | undefined) => (osId && d.linksOs?.[osId]) || null;

/* ───────── o laudo da qualidade do ar ───────── */

/** A situação na data de emissão: "Vigente · vence em 40 dias", "Vencido · venceu há 3 dias"; sem laudo, diz isso */
export function linhasDosLaudos(d: Pick<DadosDocumento, "laudos" | "diasAvisoLaudo" | "geradoEm">): LinhaLaudoDoc[] {
  return (d.laudos ?? []).map(({ local, laudo }) => {
    if (!laudo) return { local, coleta: "—", laboratorio: "—", validade: "—", resultado: "—", situacao: "Nenhum laudo registrado", observacao: "" };
    const s = situacaoLaudo(laudo.validade, d.geradoEm, d.diasAvisoLaudo);
    return {
      local, coleta: dataBR(laudo.dataColeta), laboratorio: txt(laudo.laboratorio) || "—", validade: dataBR(laudo.validade),
      resultado: LABEL_RESULTADO[laudo.resultado as ResultadoLaudo] ?? laudo.resultado,
      situacao: `${LABEL_SITUACAO_LAUDO[s.situacao]} · ${textoSituacaoLaudo(s).replace(/^V/, "v")}`, observacao: txt(laudo.observacao),
      valores: linhasDosParametros(laudo.parametros).map((p) => `${p.rotulo}: ${p.valor} (${p.fora ? "fora do limite: " : ""}${p.limite})`).join("\n") || undefined,
    };
  });
}

/* ───────── os ambientes climatizados ───────── */

/**
 * Fiscalização (22/12): as recomendações aos ocupantes em falha do equipamento e em emergência, que o modelo de PMOC da
 * Portaria MS 3.523/1998 (Anexo I) pede. Texto fixo; o contato é o da empresa responsável pelo plano.
 */
export function recomendacoesDeEmergencia(contato: string): string[] {
  return [
    "Em parada, ruído anormal, vazamento de água ou de fluido refrigerante, ou gelo no equipamento: desligar no controle ou no disjuntor e chamar a empresa responsável.",
    "Não abrir o equipamento, não retirar filtros nem tentar o conserto sem técnico habilitado.",
    "Com cheiro de queimado, fumaça ou faísca: desligar a energia do sistema, sair do ambiente e acionar o Corpo de Bombeiros (193).",
    "Com queixa de mal-estar dos ocupantes atribuída ao ar: desligar o sistema, ventilar o ambiente e avisar o responsável técnico.",
    "Toda falha vira ocorrência no plano: pelo portal do cliente ou pelo contato da empresa responsável.",
    ...(contato ? [`Contato da empresa responsável: ${contato}.`] : []),
  ];
}

const comAsterisco = (texto: string, estimada: boolean) => (estimada && texto !== "—" ? `${texto}*` : texto);
const quantos = (n: number | null) => (n === null ? "—" : String(n));

/** A tabela dos ambientes: os equipamentos do plano (os cobertos) que estão em cada um e os totais */
export function montarAmbientes(ambientes: AmbienteDados[] | undefined, equipamentos: EquipamentoDoDocumento[]): AmbientesDoc | null {
  if (!ambientes?.length) return null;
  const grupo = grupoDoLocal(equipamentos);
  // O ambiente não guarda o local dele: vale o dos equipamentos que estão nele
  const localDe = (a: AmbienteDados) => [...new Set(equipamentosDoAmbiente(a, equipamentos).map((e) => txt(e.unidadeNome) || "Sem local"))].sort(ordenar).join(" e ") || "Sem equipamento no plano";
  const linhas = linhasDosAmbientes(ambientes, equipamentos).map((a) => ({ ...a, local: grupo ? localDe(a) : undefined }));
  if (grupo) linhas.sort((a, b) => ordenar(a.local!, b.local!)); // dentro do local, segue a ordem de setor e nome
  const t = totaisDosAmbientes(ambientes);
  return {
    linhas: linhas.map((a) => {
      const fora = a.capacidade.naoSomados.length;
      return {
        // Fiscalização: a atividade do ambiente (Portaria 3.523, Anexo I) desce abaixo do setor
        ambiente: [a.nome, a.setor, txt(a.atividade)].filter(Boolean).join("\n"),
        // A capacidade que não deu para ler (vazia ou texto livre) fica fora da soma, e a linha diz quantas
        equipamentos: a.equipamentos.join(", ") || "—",
        capacidade: fora ? `${textoBtuh(a.capacidade.btuh)}\n${fora} não somado${fora === 1 ? "" : "s"}` : textoBtuh(a.capacidade.btuh),
        area: comAsterisco(textoArea(a.areaM2), a.areaEstimada),
        fixos: quantos(a.ocupantesFixos), flutuantes: quantos(a.ocupantesFlutuantes), carga: textoBtuh(a.cargaTermicaBtuh),
        ...(a.local ? { local: a.local } : {}),
      };
    }),
    total: { area: comAsterisco(textoArea(t.areaM2), t.areaEstimada), fixos: String(t.ocupantesFixos), flutuantes: String(t.ocupantesFlutuantes) },
    estimada: t.areaEstimada,
  };
}

/* ───────── o documento ───────── */

export function montarDocumento(d: DadosDocumento): ModeloDocumento {
  const s = situacaoPmoc(d.pmoc, d.geradoEm);
  const status: ModeloDocumento["status"] = d.pmoc.ativo ? s.status : "INATIVO";
  const ativos = d.equipamentos.filter((e) => e.ativo);
  const nomesDoItem = new Map(d.itens.map((i) => [i.id, i]));
  const itensAtivos = d.estado.itens.filter((i) => i.ativo);

  // Serviços (tipos de OS) dos itens ativos, na ordem em que os itens foram criados
  const servicos = codigosDosServicos([...new Map(itensAtivos.map((i) => [i.tipoOsId, { tipoOsId: i.tipoOsId, nome: nomesDoItem.get(i.id)?.tipoOsNome ?? "Serviço" }])).values()]);
  const codigoDe = new Map(servicos.map((x) => [x.tipoOsId, x.codigo]));

  // O cronograma do plano inteiro: todas as execuções disputam (nenhuma é "passada"), sem olhar o que já virou OS
  const { desejado } = execucoesDesejadas({ ...d.estado, execucoes: [] }, new Date("2000-01-01T12:00:00Z"));
  const mesesDaVigencia = mesesDoPlano(d.pmoc.dataInicio, d.pmoc.dataExpiracao);
  const indiceDoMes = new Map(mesesDaVigencia.map((m, i) => [m, i]));
  const porEquipamento = new Map<string, (CelulaDoc & { item: ItemCronograma } | null)[]>();
  let totalExecucoes = 0;
  for (const q of desejado.values()) {
    const iso = chaveDiaBR(q.data);
    const coluna = indiceDoMes.get(q.periodo);
    if (coluna === undefined || iso < d.pmoc.dataInicio) continue; // antes do início do plano não é deste documento
    const linha = porEquipamento.get(q.equipamento.id) ?? mesesDaVigencia.map(() => null);
    const atual = linha[coluna];
    // A substituição deixa um serviço por equipamento e mês; se sobrar mais de um, vale a mesma regra
    if (atual && !prevalece(q.item, atual.item)) continue;
    if (!atual) totalExecucoes++;
    linha[coluna] = { codigo: codigoDe.get(q.item.tipoOsId) ?? "SV", data: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`, iso, item: q.item };
    porEquipamento.set(q.equipamento.id, linha);
  }

  const emOrdem = [...ativos].sort((a, b) => ordenar(txt(a.unidadeNome), txt(b.unidadeNome)) || ordenar(txt(a.patrimonio) || "~", txt(b.patrimonio) || "~") || ordenar(descricaoEquipamento(a), descricaoEquipamento(b)));
  // A tabela vai do primeiro ao último mês COM execução: mês vazio no começo ou no fim da vigência não vira coluna
  const comExecucao = mesesDaVigencia.map((_, i) => [...porEquipamento.values()].some((linha) => linha[i]));
  const primeiro = comExecucao.indexOf(true), ultimo = comExecucao.lastIndexOf(true);
  const meses = primeiro < 0 ? [] : mesesDaVigencia.slice(primeiro, ultimo + 1);
  const local = localNaTabela(ativos, d.unidade.nome), grupo = grupoDoLocal(ativos);
  const cronograma: LinhaCronogramaDoc[] = emOrdem.map((e) => ({
    equipamentoId: e.id, tag: txt(e.patrimonio) || "—", descricao: descricaoEquipamento(e), local: local(e), ...(grupo ? { grupo: grupo(e) } : {}),
    celulas: meses.map((_, i) => { const c = porEquipamento.get(e.id)?.[primeiro + i]; return c ? { codigo: c.codigo, data: c.data, iso: c.iso } : null; }),
  }));

  const itens: LinhaServicoDoc[] = itensAtivos.map((i) => ({
    codigo: codigoDe.get(i.tipoOsId) ?? "SV", servico: nomesDoItem.get(i.id)?.tipoOsNome ?? "Serviço", aplicaSe: aplicaSe(i, nomesDoItem.get(i.id)),
    equipamentos: d.estado.equipamentos.filter((e) => e.ativo && equipamentoNoItem(i, e, d.estado.tipos)).length,
    frequencia: rotuloFrequencia(i.intervaloMeses), dia: i.diaExecucao, fimSemana: LABELS_TRATAMENTO_FIM_SEMANA[i.fimSemana] ?? i.fimSemana, inicio: dataBR(i.dataInicio),
  }));

  // Planejamento: por tipo de equipamento coberto, o checklist do tipo e os formulários dos serviços do plano
  const servicosDoPlano = new Set(itensAtivos.map((i) => i.tipoOsId));
  const nomeDoServico = new Map(servicos.map((x) => [x.tipoOsId, x.nome]));
  const grupos = new Map<string, { tipo: string; equipamentos: number; ids: Set<string>; atividades: AtividadesDoTipo | undefined }>();
  for (const e of ativos) {
    const atividades = d.atividades.find((a) => (e.tipoEquipamentoId ? a.tipoEquipamentoId === e.tipoEquipamentoId : a.chaveEnum === e.tipo));
    const chave = atividades?.tipoEquipamentoId ?? `enum:${e.tipo}`;
    const g = grupos.get(chave) ?? { tipo: atividades?.nome ?? tipoDoc(e), equipamentos: 0, ids: new Set<string>(), atividades };
    g.ids.add(e.id);
    g.equipamentos++;
    grupos.set(chave, g);
  }
  const planejamento: PlanejamentoDoc[] = [...grupos.values()].sort((a, b) => ordenar(a.tipo, b.tipo)).map((g) => ({
    tipo: g.tipo, equipamentos: g.equipamentos, atividades: g.atividades?.checklist ?? [],
    servicos: [...new Set(itensAtivos.filter((i) => d.estado.equipamentos.some((e) => g.ids.has(e.id) && equipamentoNoItem(i, e, d.estado.tipos)))
      .map((i) => `${nomeDoServico.get(i.tipoOsId) ?? "Serviço"} (${rotuloFrequencia(i.intervaloMeses).toLowerCase()})`))],
    formularios: (g.atividades?.formularios ?? []).filter((f) => servicosDoPlano.has(f.tipoOsId)).map((f) => ({ servico: nomeDoServico.get(f.tipoOsId) ?? "Serviço", nome: f.nome, campos: f.campos })),
  }));

  // Ocorrências: o livro em ordem de data (a de mesma data, na ordem em que foi registrada)
  const registradas = [...(d.ocorrencias ?? [])].sort((a, b) => a.data.localeCompare(b.data) || (a.criadoEm ?? "").localeCompare(b.criadoEm ?? ""));
  const ocorrencias: LinhaOcorrenciaDoc[] = registradas.map((o) => ({
    data: dataBR(o.data),
    equipamento: o.equipamento ? [txt(o.equipamento.patrimonio), descricaoEquipamento(o.equipamento)].filter(Boolean).join(" · ") : ROTULO_GERAL,
    descricao: txt(o.descricao), resolucao: o.situacao === "RESOLVIDA" ? txt(o.resolucao) : "",
    gravidade: LABELS_GRAVIDADE[o.gravidade as GravidadeOcorrencia] ?? o.gravidade, situacao: textoDaSituacao(o),
    ...(txt(o.os) ? { os: txt(o.os), osHref: hrefDaOs(d, o.osId) } : {}),
  }));

  // DOC-80: sem texto explicativo no corpo do documento ("Quando dois serviços coincidem…", "As datas que cairiam em
  // sábado…", "As datas são as previstas…"); ficam só as legendas das siglas. O campo segue no modelo, vazio
  const observacoes: string[] = [];

  const cliente = txt(d.cliente.nomeFantasia) && txt(d.cliente.nomeFantasia) !== txt(d.cliente.nome) ? `${txt(d.cliente.nomeFantasia)} (${txt(d.cliente.nome)})` : txt(d.cliente.nome);
  const vigencia = `${dataBR(d.pmoc.dataInicio)} a ${dataBR(d.pmoc.dataExpiracao)}`;
  const statusRotulo = status === "INATIVO" ? "Inativo" : LABELS_STATUS_PMOC[status];

  return {
    nome: d.pmoc.nome, status, statusRotulo, vigencia,
    empresa: empresaNoPapel(d.empresa),
    identificacao: [
      { grupo: "Estabelecimento", campos: [
        { rotulo: "Cliente", valor: cliente || "—" },
        { rotulo: "CNPJ/CPF", valor: txt(d.cliente.cpfCnpj) ? formatarCpfCnpj(txt(d.cliente.cpfCnpj)) : "—" },
        ...camposDoCliente(d),
        ...camposDoLocal(d), ...campoDoResponsavel(d),
        ...telefoneDosLocais(d),
      ] },
      { grupo: "Plano", campos: [
        // DOC-81: a vigência uma vez só (a linha "Situação" repetia a data de fim)
        { rotulo: "Vigência", valor: vigencia },
        ...campoDoRecorte(d),
        { rotulo: "Equipamentos cobertos", valor: String(ativos.length) },
        { rotulo: "Empresa responsável", valor: d.empresa.nome },
      ] },
      { grupo: "Responsabilidade técnica", campos: [
        { rotulo: "Responsável Técnico", valor: txt(d.pmoc.rtNome) || "Não informado" },
        // DOC-82: "Registro" com o conselho na frente ("CREA GO-…"), como nos outros documentos; com a UF e o RNP
        { rotulo: "Registro", valor: registroCompletoRt({ crea: d.pmoc.rtCrea, registroUf: d.pmoc.rtRegistroUf, rnp: d.pmoc.rtRnp }) || "Não informado" },
        ...(txt(d.pmoc.rtContato) ? [{ rotulo: "Contato", valor: txt(d.pmoc.rtContato) }] : []),
        { rotulo: "ART nº", valor: txt(d.pmoc.artNumero) || "Não informada" },
        // Troca de RT no meio da vigência: quem respondia antes, com a ART dele
        ...(d.pmoc.trocasRt?.length ? anterioresNoDocumento(d.pmoc.trocasRt, rtDoPmoc(d.pmoc), d.pmoc.dataInicio, d.pmoc.dataExpiracao) : []),
      ] },
    ],
    rt: { nome: txt(d.pmoc.rtNome), crea: txt(d.pmoc.rtCrea), registroUf: txt(d.pmoc.rtRegistroUf), rnp: txt(d.pmoc.rtRnp) },
    art: { numero: txt(d.pmoc.artNumero), arquivo: d.pmoc.artArquivoNome },
    texto: paragrafos(textoTecnico(d.pmoc.descricao, d.textoPadrao)),
    recomendacoes: recomendacoesDeEmergencia([txt(d.empresa.telefone), txt(d.empresa.email)].filter(Boolean).join(" · ")),
    equipamentos: emOrdem.map((e) => ({ tag: txt(e.patrimonio) || "—", descricao: descricaoComExterna(e), tipo: tipoDoc(e), capacidade: capacidadeDoc(e.capacidade), local: local(e), ...(grupo ? { grupo: grupo(e) } : {}) })),
    inativos: d.equipamentos.length - ativos.length,
    servicos, itens, meses, cronograma, totalExecucoes, observacoes, planejamento,
    ocorrencias, resumoOcorrencias: resumoDasOcorrencias(contarOcorrencias(registradas)),
    cumprimento: montarCumprimento(d, (id) => nomesDoItem.get(id)?.tipoOsNome ?? "Serviço"),
    ...(d.assinaturaCliente ? { assinaturaCliente: assinaturaNoDocumento(d.assinaturaCliente) } : {}),
    ...(responsavelDoLocal(d) ? { responsavelLocal: responsavelDoLocal(d) } : {}),
    laudos: linhasDosLaudos(d),
    ambientes: montarAmbientes(d.ambientes, ativos),
    geradoEm: dataBR(chaveDiaBR(d.geradoEm)),
    nomeArquivo: nomeArquivoDocumento(nomeComLocal(d)),
  };
}

/** Rótulo do mês da competência no cabeçalho da tabela: "2026-11" → "nov/26" */
export function rotuloMes(competencia: string): string {
  const [a, m] = competencia.split("-");
  return `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(m) - 1] ?? m}/${a.slice(2)}`;
}
