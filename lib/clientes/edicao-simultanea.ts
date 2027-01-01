/** Os campos do cadastro do cliente (e do fornecedor) conferidos quando duas pessoas editam juntas (lib/ao-mesmo-tempo/cadastro) */
import type { CampoDoCadastro } from "@/lib/ao-mesmo-tempo/cadastro";
import { CAMPOS_DO_HISTORICO, textoDoValor } from "@/lib/clientes/alteracoes";
import { LABELS_SEGMENTO, LABELS_STATUS_FINANCEIRO } from "@/lib/utils";

const doHistorico = (campos: readonly string[]): Record<string, CampoDoCadastro> =>
  Object.fromEntries(campos.map((c) => [c, { rotulo: CAMPOS_DO_HISTORICO[c], texto: (v: unknown) => textoDoValor(c, v) }]));
const sim = (rotulo: string): CampoDoCadastro => ({ rotulo, tipo: "sim" });

export const ENDERECO_JUNTO = [["cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado"]] as const;

const COMUNS = doHistorico([
  "tipoPessoa", "nome", "nomeFantasia", "cpfCnpj", "codigo", "rg", "inscricaoEstadual", "inscricaoMunicipal", "email", "telefone", "celular",
  "cep", "endereco", "numero", "complemento", "bairro", "cidade", "estado", "observacoes",
]);
const INDICADOR: Record<string, string> = { CONTRIBUINTE: "Contribuinte", ISENTO: "Isento", NAO_CONTRIBUINTE: "Não contribuinte" };
const FISCAIS: Record<string, CampoDoCadastro> = {
  dataNascimento: { rotulo: CAMPOS_DO_HISTORICO.dataNascimento, tipo: "dia" },
  indicadorInscricaoEstadual: { rotulo: "Indicador de inscrição estadual", texto: (v) => INDICADOR[String(v)] ?? null },
  pais: { rotulo: "País" },
};

export const CAMPOS_DO_CLIENTE: Record<string, CampoDoCadastro> = {
  ...COMUNS, ...FISCAIS, ...doHistorico(["contato", "whatsappFaturamento", "comprasNome", "comprasEmail", "comprasTelefone"]),
  segmento: { rotulo: CAMPOS_DO_HISTORICO.segmento, texto: (v) => (v ? LABELS_SEGMENTO[String(v)] ?? String(v) : null) },
  origem: { rotulo: "Origem" },
  statusFinanceiro: { rotulo: "Situação financeira", texto: (v) => LABELS_STATUS_FINANCEIRO[String(v)] ?? null },
  ativo: { rotulo: CAMPOS_DO_HISTORICO.ativo, tipo: "sim", texto: (v) => textoDoValor("ativo", v) },
  satisfacao: { rotulo: "Satisfação", tipo: "numero" },
  inscricaoSuframa: { rotulo: "Inscrição Suframa" },
  artNumero: { rotulo: "Número da ART" },
  responsavelTecnicoId: { rotulo: "Responsável técnico" },
  relatorioModeloId: { rotulo: "Modelo de relatório" },
  emailsFaturamento: { rotulo: CAMPOS_DO_HISTORICO.emailsFaturamento, tipo: "conjunto" },
  emailsCopia: { rotulo: "E-mails em cópia", tipo: "conjunto" },
  perfilTransportadora: sim("Etiqueta Transportadora"),
  optanteSimples: sim("Optante pelo Simples"),
  orgaoPublico: sim("Órgão público"),
  exigePcAntesNf: sim("Pedido de compra para faturar"),
  exigePedidoExecutar: sim("Pedido de compra para executar"),
  pedidoLembretesAtivo: sim("Lembretes do pedido"),
  agrupaAdicionais: sim("Agrupar adicionais"),
  faturaComAprovacao: sim("Fatura com aprovação"),
  faturaPorContrato: sim("Uma fatura por contrato"),
  emailReceberBoletos: sim("E-mail de boletos"),
  emailReceberRelatorios: sim("E-mail de relatórios"),
  emailReceberLembretes: sim("E-mail de lembretes"),
  emailReceberConfirmacoes: sim("E-mail de confirmações"),
  emailReceberOrcamentos: sim("E-mail de orçamentos"),
  emailReceberOs: sim("E-mail de OS"),
};

export const CAMPOS_DO_FORNECEDOR: Record<string, CampoDoCadastro> = { ...COMUNS, ...FISCAIS, razaoSocial: { rotulo: "Razão social" },
  // A tela manda as duas listas inteiras: sem conferir, quem salva por último apaga o contato que a outra pessoa incluiu
  contatos: { rotulo: "Contatos", tipo: "conjunto", texto: (v) => (Array.isArray(v) ? v.map((c) => (c as { nome: string }).nome).join(", ") : null) },
  marcadorIds: { rotulo: "Marcadores", tipo: "conjunto", texto: (v) => (Array.isArray(v) && v.length ? `${v.length} no cadastro` : null) } };
delete CAMPOS_DO_FORNECEDOR.nomeFantasia;
