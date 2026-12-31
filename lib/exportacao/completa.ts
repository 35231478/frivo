/**
 * LGPD: a EXPORTAÇÃO COMPLETA da empresa, a parte pura. Leva o que a exportação do dia a dia deixa de fora de
 * propósito: salário, folha, dados pessoais e documentos do colaborador, anexos, notas e históricos.
 *
 * O conteúdo sai do próprio schema (Prisma.dmmf), não de uma lista escrita à mão: tabela nova entra sozinha. O que NÃO
 * entra é decidido aqui, e o teste reprova tabela sem caminho até a empresa:
 *  - `TABELAS_FORA`: o que é técnico do Frivo, com o motivo (vai escrito no LEIA-ME);
 *  - `colunaSecreta`: senha, token, chave de integração e link público, pelo nome da coluna. Coluna nova com nome
 *    suspeito fica de fora até alguém a liberar em `LIBERADAS`.
 */
import { Prisma } from "@prisma/client";
import { ARQUIVOS, FIM_LINHA, instante } from "@/lib/exportacao/arquivos";

type Modelo = (typeof Prisma.dmmf.datamodel.models)[number];
type Campo = Modelo["fields"][number];
const MODELOS = Prisma.dmmf.datamodel.models;
const modelo = (nome: string) => MODELOS.find((m) => m.name === nome)!;
export const nomeTabela = (m: { name: string; dbName: string | null }) => m.dbName ?? m.name;
export const nomeColuna = (f: Campo) => f.dbName ?? f.name;

/* ───────── o que fica de fora ───────── */

const TECNICO = "controle técnico do Frivo";
const MARCA_DE_LEITURA = "marca de leitura de cada pessoa";
export const TABELAS_FORA: Record<string, string> = {
  PushSubscription: "endereço de notificação de cada aparelho",
  PushEnvio: TECNICO,
  AnotacaoInterna: "ferramenta interna do Frivo",
  AnotacaoImagem: "ferramenta interna do Frivo",
  AnotacaoPrint: "ferramenta interna do Frivo",
  AppMetrica: TECNICO,
  SyncOperacao: TECNICO,
  IaUso: "medição de uso do assistente",
  OrcamentoIaDocumentoParte: "pedaços do envio de um documento, que está inteiro em anexos/",
  ExportacaoDadosParte: "o próprio arquivo das exportações",
  RotinaExecucao: TECNICO,
  RotinaEstado: TECNICO,
  RotinaMarca: TECNICO,
  RotinaTrava: TECNICO,
  TentativaAcesso: TECNICO,
  Municipio: "tabela pública de municípios",
  // Assinatura do Frivo (#1346): a da empresa, as cobranças e os eventos dela vão; o catálogo do Frivo, não
  PlanoFrivo: "catálogo de planos do Frivo",
  CupomFrivo: "catálogo de cupons do Frivo",
  AvisoAsaas: TECNICO,
  CustoFrivoPreco: "custos do próprio Frivo",
  CustoFrivoConfig: "custos do próprio Frivo",
  PlataformaConfig: "configuração do próprio Frivo",
  // A nota da mensalidade vai (número e link); a configuração fiscal do Frivo e o controle do envio, não
  NotaFrivoConfig: "configuração do próprio Frivo",
  NotaFrivoAssinatura: TECNICO,
  ConversaLeitura: MARCA_DE_LEITURA,
  ConversaLeituraCanal: MARCA_DE_LEITURA,
  OsComentarioLeitura: MARCA_DE_LEITURA,
  WhatsappLeitura: MARCA_DE_LEITURA,
};

const NOME_SECRETO = /senha|token|segredo|secret|hash|cripto|cifrad|chavePrivada|chaveWebhook|chaveImpressao|apiKey|totp|p256dh|^certificado$|^auth$|^endpoint$/i;
/** O código do link público do relatório abre o relatório sem login; o motivo da recusa da nota do Frivo é só do dono */
const SECRETAS_SEM_PISTA = new Set(["RelatorioLink.codigo", "NotaFrivo.motivo"]);
/** Nome suspeito, conteúdo inofensivo (só sim/não ou data; o código de integridade já sai impresso no documento assinado) */
const LIBERADAS = new Set(["Usuario.trocarSenha", "AssinaturaProva.hash"]);

export function colunaSecreta(tabela: string, coluna: string): boolean {
  const c = `${tabela}.${coluna}`;
  return SECRETAS_SEM_PISTA.has(c) || (NOME_SECRETO.test(coluna) && !LIBERADAS.has(c));
}

/* ───────── as tabelas da empresa ───────── */

const aspas = (s: string) => `"${s.replace(/"/g, '""')}"`;
const campoDe = (m: Modelo, nome: string) => m.fields.find((f) => f.name === nome)!;

/**
 * A condição que prende a tabela à empresa ($1): a coluna da empresa ou, sem ela, a do pai (item → OS → empresa), pela
 * relação obrigatória. null = sem caminho até a empresa.
 */
export function condicaoDaEmpresa(m: Modelo, vistos: readonly string[] = []): string | null {
  if (m.name === "Empresa") return `"id" = $1`;
  const direto = m.fields.find((f) => f.name === "empresaId");
  if (direto) return `${aspas(nomeColuna(direto))} = $1`;
  for (const f of m.fields) {
    if (f.kind !== "object" || f.isList || !f.isRequired || f.relationFromFields?.length !== 1 || vistos.includes(f.type)) continue;
    const pai = modelo(f.type);
    const doPai = condicaoDaEmpresa(pai, [...vistos, m.name]);
    if (!doPai) continue;
    return `${aspas(nomeColuna(campoDe(m, f.relationFromFields[0])))} IN (SELECT ${aspas(nomeColuna(campoDe(pai, f.relationToFields![0])))} FROM ${aspas(nomeTabela(pai))} WHERE ${doPai})`;
  }
  return null;
}

export type TipoColuna = "texto" | "xml" | "lista" | "json" | "numero" | "simnao" | "data";
export interface ColunaExportada { nome: string; tipo: TipoColuna }
export interface TabelaExportada {
  modelo: string;
  tabela: string;
  colunas: ColunaExportada[];
  /** As colunas da chave (a ordem e a página da leitura) */
  chave: string[];
  condicao: string;
  /** A coluna que diz de qual colaborador é a linha: os arquivos dela vão para a pasta dele */
  colaborador: string | null;
}

function tipoDaColuna(f: Campo): TipoColuna {
  if (f.isList) return "lista";
  if (f.type === "Json") return "json";
  if (f.type === "Boolean") return "simnao";
  if (f.type === "DateTime") return "data";
  if (["Int", "BigInt", "Float", "Decimal"].includes(f.type)) return "numero";
  return f.name === "xml" ? "xml" : "texto";
}

const DO_COLABORADOR = new Set(["ColaboradorDocumento", "Admissao", "DocumentoEmitido", "TecnicoAssinatura"]);

/** Todas as tabelas da exportação completa, na ordem do schema. Sem caminho até a empresa: erro (o teste acusa antes). */
export function tabelasDaCompleta(): TabelaExportada[] {
  return MODELOS.filter((m) => !(m.name in TABELAS_FORA)).map((m) => {
    const condicao = condicaoDaEmpresa(m);
    if (!condicao) throw new Error(`Tabela sem caminho até a empresa: ${m.name}`);
    const escalares = m.fields.filter((f) => f.kind !== "object" && f.type !== "Bytes" && !colunaSecreta(m.name, f.name));
    const chave = m.primaryKey?.fields ?? m.fields.filter((f) => f.isId).map((f) => f.name);
    const dono = DO_COLABORADOR.has(m.name) ? m.fields.find((f) => f.name === "colaboradorId" || f.name === "tecnicoId") : null;
    return {
      modelo: m.name, tabela: nomeTabela(m), condicao,
      colunas: escalares.map((f) => ({ nome: nomeColuna(f), tipo: tipoDaColuna(f) })),
      chave: chave.map((c) => nomeColuna(campoDe(m, c))),
      colaborador: m.name === "Tecnico" ? "id" : dono ? nomeColuna(dono) : null,
    };
  });
}

/** As fotos de trabalho (as que pesam): só entram com "Com as fotos" marcado. Documento e anexo entram sempre. */
export const TABELAS_DE_FOTO = new Set([
  "FotoAtendimento", "ServicoAdicionalFoto", "OsAnexo", "OsComentarioFoto", "Equipamento", "OsEquipamentoRemovido",
  "AtividadeResposta", "RespostaFormularioEquipamento", "FormularioResposta", "WhatsappMensagem", "ChecklistItemPreenchido",
]);

/* ───────── o LEIA-ME ───────── */

export function leiaMeCompleta(i: { empresa: string; cnpj?: string | null; geradoEm: Date; geradoPor: string; comFotos: boolean }): string {
  const motivos = new Map<string, string[]>();
  for (const [nome, motivo] of Object.entries(TABELAS_FORA)) motivos.set(motivo, [...(motivos.get(motivo) ?? []), nomeTabela(modelo(nome))]);
  return [
    "FRIVO — BACKUP DA CONTA",
    "",
    `Empresa: ${i.empresa}${i.cnpj ? ` (CNPJ ${i.cnpj})` : ""}`,
    `Gerado em: ${instante(i.geradoEm)} (horário de Brasília)`,
    `Gerado por: ${i.geradoPor}`,
    "",
    "ATENÇÃO",
    "Este arquivo contém salário, folha, dados bancários e documentos pessoais de colaboradores, além de dados pessoais",
    "de clientes. A guarda e o compartilhamento são de responsabilidade da empresa (LGPD, Lei 13.709/2018).",
    "",
    "PASTAS",
    "- planilhas/: os cadastros, a operação e o financeiro com os nomes por extenso.",
    ...ARQUIVOS.map((a) => `    ${a.nome}: ${a.descricao}`),
    "- dados/: todas as tabelas da empresa, uma planilha por tabela, com todas as colunas e o que foi excluído e ficou",
    "  guardado. Colaboradores: tecnicos.csv (com salário, documentos e conta bancária), colaborador_folha.csv,",
    "  folha_snapshots.csv, folha_lancamentos.csv, folha_vales.csv, folha_itens_fixos.csv, folha_contracheques.csv",
    "  e colaborador_dependentes.csv. Tabela sem registro não aparece.",
    "- colaboradores/<nome>/: os documentos, a admissão e a assinatura de cada colaborador.",
    "- anexos/<tabela>/: os outros arquivos. O nome começa com o id do registro, e a coluna da planilha traz o caminho.",
    "- notas/: XML e PDF das notas de serviço emitidas. O XML das notas recebidas está em anexos/.",
    ...(i.comFotos ? [] : ["- Fotos de OS e de equipamentos: fora deste arquivo, por escolha de quem gerou."]),
    "",
    "FORMATO",
    "- CSV em UTF-8 com BOM, separado por ponto e vírgula (;). Números com vírgula decimal.",
    "- Em dados/, data e hora estão no padrão AAAA-MM-DDTHH:MM:SSZ, no horário universal (Brasília = 3 horas a menos).",
    "- Texto que começa com = + - ou @ sai com um apóstrofo na frente, para a planilha não o executar como fórmula.",
    "",
    "O QUE NÃO ESTÁ AQUI",
    "- Senhas, chaves de integração, certificados digitais e códigos de links públicos, por segurança.",
    ...[...motivos].map(([motivo, tabelas]) => `- ${tabelas.join(", ")}: ${motivo}.`),
    "- nao-incluidos.txt, quando existe, lista o arquivo que estava indisponível na hora.",
    "",
  ].join(FIM_LINHA);
}
