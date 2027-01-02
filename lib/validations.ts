import { MSG_CASAS, quantidadeCabe } from "@/lib/compras/item-medida";
import { FATOR_MAX } from "@/lib/estoque/preco";
import { lerTemperatura, MSG_TEMPERATURA } from "@/lib/equipamento/temperatura";
import { MSG_QTD_ALTA, MSG_TOTAL_ALTO, MSG_VALOR_ALTO, QTD_MAX, somaCabe, temCentavo, VALOR_MAX, VALOR_MAX_CONTRATO } from "@/lib/valor-minimo";
import "@/lib/forms/zod-ptbr";
import { numeroDigitado } from "@/lib/forms/erros";
import { z } from "zod";
import { DIAS_SEMANA, ESCALA_MAX, FAIXAS_MAX, problemasDaJornada } from "@/lib/colaborador/jornada";
import { MAX_FOTOS_CHAMADO } from "@/lib/anexos";
import { camposCompra } from "@/lib/compras/movimento";
import {
  TipoServico, Prioridade, StatusOS,
  TipoEquipamento, TipoContrato, StatusContrato,
  Periodicidade, TipoPessoa, TipoTecnico,
  Segmento, OrigemCliente, StatusFinanceiro,
  TipoContato,
  TipoDesconto, TipoOrcamento,
  PerfilFaturamento, TipoMedicao, TipoItemMedicao,
  StatusMedicaoFin, StatusContaReceber, FormaPagamento,
  ResponsavelPrazo, CanalNotificacao,
  TipoTabelaPreco, TipoPrecoTabela,
  TratamentoFimSemana, TipoRelatorio,
  TipoVencimento, IndiceReajuste, PeriodoRefNFSe, PeriodoVisita,
  StatusColaborador, TipoVeiculo, StatusVeiculo, StatusEquipe,
  TipoManutencaoVeiculo, TipoDocumentoVeiculo, FrequenciaChecklist, TipoItemChecklist,
  TipoComunicacao, CanalComunicacao,
} from "@/lib/prisma/enums"; // os mesmos do Prisma, sem o cliente inteiro no navegador (lib/prisma/enums.ts)
import { anoBR, mesBR } from "@/lib/fuso";
import { hojeBR } from "@/lib/periodo";
import { assinaturaPngNoTeto, ehAssinaturaPng, MSG_ASSINATURA_GRANDE_PUBLICA } from "@/lib/assinatura-png";
import { regrasAtendimentoSchema } from "@/lib/atendimento/prazo";
import { caixaNome, caixaEndereco, caixaEmail, caixaLivre } from "@/lib/texto/zod";
import { cnpjValido, cpfValido, formatarDocumento } from "@/lib/documento";
import { registroUfSchema, rnpSchema } from "@/lib/rt/registro";
import { quantidadeDaLinha } from "@/lib/orcamentos/calculo";
import { MAX_NOME_GRUPO } from "@/lib/orcamentos/grupos";
import { MAX_EQUIPAMENTOS_DA_LINHA } from "@/lib/orcamentos/equipamentos-do-item";
import { PASSO_COBRANCA_MAX } from "@/lib/financeiro/contrato-previsao";

const valorOpcional = z.preprocess(
  (v) =>
    v === "" || v === null || v === undefined || (typeof v === "number" && isNaN(v as number))
      ? undefined
      : Number(v),
  z.number().positive("Deve ser maior que zero").max(VALOR_MAX_CONTRATO, MSG_VALOR_ALTO).optional()
);

/** Data que pode faltar ou vir vazia. Com data, o dia tem de existir: "abc" dava erro 500 e 31/02 virava 03/03 sem aviso */
const temperaturaOpcional = z.preprocess((v) => (v === undefined ? undefined : lerTemperatura(v)), z.number({ invalid_type_error: MSG_TEMPERATURA }).nullable().optional());
const diaOpcional = (msg: string) => z.string().refine((v) => !v.trim() || diaQueExiste(v), msg).optional();

// decimal opcional aceitando 0 (alíquotas, percentuais) — vazio vira null
const decimalOpcional = z.preprocess(
  (v) =>
    v === "" || v === null || v === undefined || (typeof v === "number" && isNaN(v as number))
      ? null
      : Number(v),
  z.number().nonnegative("Não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX, MSG_VALOR_ALTO).nullable()
);

export const loginSchema = z.object({
  email: z.string().email("E-mail inválido: confira o endereço."),
  senha: z.string().min(6, "Senha deve ter pelo menos 6 caracteres"),
});

// Login do Portal do Cliente (contatos)
export const portalLoginSchema = z.object({
  email: z.string().email("E-mail inválido: confira o endereço."),
  senha: z.string().min(1, "Informe a senha."),
});

// Concessão/edição de acesso ao portal para um contato
export const acessoPortalSchema = z.object({
  email: z.string().email("E-mail inválido: confira o endereço."),
  ativo: z.boolean().default(true),
  permissoes: z.object({
    verOS: z.boolean().default(false),
    abrirChamados: z.boolean().default(false),
    verDocumentos: z.boolean().default(false),
    verEquipamentos: z.boolean().default(false),
    verFinanceiro: z.boolean().default(false),
    verBoletos: z.boolean().default(false),
    aprovarMedicoes: z.boolean().default(false),
    verValores: z.boolean().default(false),
    // A chave estava na tela (PERMISSOES_PORTAL) e sumia ao salvar: o objeto do zod descarta o que não conhece
    enviarPedidoCompra: z.boolean().default(false),
  }).default({}),
  /**
   * Acessos por local (#607, PR 3). Sem `papel`, o papel e os locais ficam como estão (o contato de hoje continua sem
   * papel). "ADMINISTRADOR" = todos os locais (um por cliente); "LOCAL" = Usuário de local, com `locais` e o padrão.
   */
  papel: z.enum(["ADMINISTRADOR", "LOCAL"]).optional(),
  locais: z.array(z.string().max(40)).max(200).optional(),
  localPadrao: z.string().max(40).optional().nullable(),
  /** Já há um Administrador: ele passa a Usuário de local (todos os locais) ou tem o acesso revogado */
  administradorAnterior: z.enum(["LOCAL", "REVOGAR"]).optional(),
});

/** Pessoas no portal (#607, item c): o Administrador do cliente convida um Usuário de local */
export const convitePessoaPortalSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome").max(120),
  email: z.string().trim().email("E-mail inválido: confira o endereço.").max(160),
  whatsapp: z.string().trim().max(30).optional().nullable(),
  locais: z.array(z.string().max(40)).min(1, "Escolha ao menos um local").max(200),
  localPadrao: z.string().max(40).optional().nullable(),
});

/** Pessoas no portal: troca dos locais de um Usuário de local */
export const locaisPessoaPortalSchema = z.object({
  locais: z.array(z.string().max(40)).min(1, "Escolha ao menos um local").max(200),
  localPadrao: z.string().max(40).optional().nullable(),
});

// Abertura de chamado pelo portal
export const chamadoPortalSchema = z.object({
  unidadeId: z.string().max(40).optional().nullable(),
  equipamentoId: z.string().max(40).optional().nullable(),
  /** Rodada 2 (B): o tipo do cadastro da empresa (o nome vai também na descrição, como sempre) */
  tipoProblemaId: z.string().max(40).optional().nullable(),
  tipoProblema: z.string().max(100).optional().nullable(),
  descricao: z.string().min(5, "Descreva o problema (mín. 5 caracteres)").max(2000, "Descrição muito longa (máx. 2000 caracteres)"),
  urgencia: z.enum(["NORMAL", "URGENTE", "CRITICO"]).default("NORMAL"),
  /** Rodada 2 (C): o motivo marcado em Urgente/Crítico (opcional: nunca trava o envio) */
  motivoUrgenciaId: z.string().max(40).optional().nullable(),
  fotos: z.array(z.object({
    nome: z.string(),
    tipo: z.string(),
    tamanho: z.number(),
    conteudo: z.string(),
  })).max(MAX_FOTOS_CHAMADO, `Envie no máximo ${MAX_FOTOS_CHAMADO} fotos`).default([]),
  /** Saída de emergência: abre o chamado mesmo com confirmações de serviço pendentes (empresa que as exige) */
  emergencia: z.boolean().optional(),
});

/** O teto dos nomes de cadastro: sem ele, a lista e os PDFs recebiam o texto inteiro (o mesmo do VO-30 no cliente) */
const NOME_CADASTRO_MAX = 200;
const MSG_NOME_LONGO = `Use até ${NOME_CADASTRO_MAX} caracteres`;

export const contatoClienteSchema = z.object({
  nome: z.string().min(2, "Informe o nome do contato.").max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).transform(caixaNome),
  cargo: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional().transform(caixaNome),
  /** A matrícula do servidor no órgão (contrato público). Sem o campo no corpo, nada muda */
  matricula: z.string().trim().max(40, "Use até 40 caracteres").nullish().transform((v) => (v === "" ? null : v)),
  tipo: z.nativeEnum(TipoContato).default(TipoContato.OUTRO),
  telefone: z.string().optional(),
  whatsapp: z.string().optional(),
  email: z.string().trim().email("E-mail inválido: confira o endereço.").optional().or(z.literal("")).transform(caixaEmail),
  principal: z.boolean().default(false),
});

// Preferências de comunicação: quais contatos recebem cada tipo, por qual canal.
export const comunicacaoPreferenciaItemSchema = z.object({
  contatoId: z.string().min(1),
  tipo: z.nativeEnum(TipoComunicacao),
  canal: z.nativeEnum(CanalComunicacao).default(CanalComunicacao.EMAIL),
});

export const comunicacaoPreferenciasSchema = z.object({
  preferencias: z.array(comunicacaoPreferenciaItemSchema),
});

/** VO-30: o teto do nome e do nome fantasia do cliente (a tela usa o mesmo número no campo). */
export const NOME_CLIENTE_MAX = 200;

/** O código do cadastro cabe na coluna da lista e na etiqueta */
export const CODIGO_CADASTRO_MAX = 20;
/** Texto curto opcional: vazio grava sem valor; sem o campo no corpo, nada muda */
export const textoCurtoOpcional = (max: number) => z.string().trim().max(max, `Use até ${max} caracteres`).nullish().transform((v) => (v === undefined ? undefined : v || null));
/** Data do dia (aaaa-mm-dd) opcional, gravada em coluna DATE: vazia grava sem valor; no futuro, é recusada */
export const dataCivilOpcional = z.string().trim().nullish().transform((v, ctx) => {
  if (v === undefined) return undefined;
  if (!v) return null;
  const dia = v.slice(0, 10);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(dia) ? new Date(`${dia}T00:00:00.000Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dia || dia < "1500-01-01") { ctx.addIssue({ code: "custom", message: "Data inválida. Confira o dia, o mês e o ano." }); return z.NEVER; }
  if (dia > hojeBR()) { ctx.addIssue({ code: "custom", message: "A data não pode ser no futuro. Informe hoje ou um dia anterior." }); return z.NEVER; }
  return d;
});

export const clienteSchema = z.object({
  tipoPessoa: z.nativeEnum(TipoPessoa),
  // VO-30: sem teto, a lista e os PDFs recebiam o texto inteiro (o robô cadastrou 5.000 letras)
  nome: z.string().min(2, "Nome deve ter pelo menos 2 caracteres").max(NOME_CLIENTE_MAX, `Use até ${NOME_CLIENTE_MAX} caracteres`).transform(caixaNome),
  // Em branco grava nulo, como no cadastro rápido: "" no lugar do nome deixava o cliente sem nome nas listas e seletores
  nomeFantasia: z.string().max(NOME_CLIENTE_MAX, `Use até ${NOME_CLIENTE_MAX} caracteres`).nullish()
    .transform((v) => (v === undefined ? v : caixaNome(v) || null)),
  // Frente F, item 5: o cadastro estrangeiro tem documento livre (o CPF/CNPJ é conferido em lib/clientes/documento-server).
  // Tela única (22/12): não é obrigatório; vazio grava sem documento (a nota e o boleto pedem na hora de emitir)
  cpfCnpj: z.string().trim().max(40, "Documento longo demais").nullish().transform((v) => v || null),
  pais: z.string().trim().max(60).optional().nullable(),
  // Novo cadastro (23/12, como no Conta Azul). Sem o campo no corpo, a edição não toca no valor gravado
  codigo: textoCurtoOpcional(CODIGO_CADASTRO_MAX),
  rg: textoCurtoOpcional(20),
  dataNascimento: dataCivilOpcional,
  /** Frente F, item 5: o perfil Transportadora do cadastro único (o Fornecedor vem à parte: `perfilFornecedor`) */
  perfilTransportadora: z.boolean().optional(),
  inscricaoEstadual: z.string().optional(),
  // Informações fiscais (todas opcionais/nulas; alimentam a NFS-e). Salvas no create e no edit.
  optanteSimples: z.boolean().optional().nullable(),
  // 17/12, item 3: órgão público (a regra automática de retenção usa o IRRF de órgão público)
  orgaoPublico: z.boolean().optional(),
  indicadorInscricaoEstadual: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.enum(["CONTRIBUINTE", "ISENTO", "NAO_CONTRIBUINTE"]).nullable(),
  ).default(null),
  inscricaoMunicipal: z.string().optional(),
  inscricaoSuframa: z.string().optional(),
  // O seletor da tela manda "" para "Sem segmento"
  segmento: z.preprocess((v) => (v === "" ? null : v), z.nativeEnum(Segmento).optional().nullable()),
  origem: z.nativeEnum(OrigemCliente).optional().nullable(),
  statusFinanceiro: z.nativeEnum(StatusFinanceiro).default(StatusFinanceiro.ADIMPLENTE),
  ativo: z.boolean().default(true),
  satisfacao: z.number().min(1).max(5).optional().nullable(),
  email: z.string().trim().email("E-mail inválido: confira o endereço.").optional().or(z.literal("")).transform(caixaEmail),
  telefone: z.string().optional(),
  celular: z.string().optional(),
  contato: z.string().optional().transform(caixaNome),
  artNumero: z.string().optional(),
  responsavelTecnicoId: z.string().optional(),
  endereco: z.string().optional().transform(caixaEndereco),
  numero: z.string().optional(),
  complemento: z.string().optional().transform(caixaEndereco),
  bairro: z.string().optional().transform(caixaEndereco),
  cidade: z.string().optional().transform(caixaEndereco),
  estado: z.string().optional(),
  cep: z.string().optional(),
  observacoes: z.string().optional().transform(caixaLivre),
  // Cobrança e faturamento (reaproveita colunas já existentes no cliente). Salvos no create e no edit.
  // E-mails/WhatsApp de cobrança têm prioridade no envio de fatura/cobrança; sem eles, cai no contato
  // principal (lib/cliente/cobranca-destino.ts). As preferências de cobrança alimentam o faturamento.
  emailsFaturamento: z.array(z.string().trim().email()).default([]),
  whatsappFaturamento: z.string().optional(),
  // Saiu da tela do cliente (decisão de 07/12): sem o campo, a edição não toca no valor gravado (a coluna fica)
  boletoUnicoMensal: z.boolean().optional(),
  // Pedido do cliente (lib/pedido-cliente/regra): exigePcAntesNf = "Para faturar"; com exigePedidoExecutar, "Para
  // executar e faturar" (sem o primeiro, o segundo não vale). Contato de compras: quem emite o pedido.
  exigePcAntesNf: z.boolean().default(false),
  exigePedidoExecutar: z.boolean().default(false),
  /** REEMBOLSO: o cliente reembolsa as despesas de campo (só o sinal na aprovação da despesa; nada é faturado) */
  reembolsaDespesas: z.boolean().optional(),
  comprasNome: z.string().trim().max(120).nullish().transform((v) => v || null),
  comprasEmail: z.union([z.literal(""), z.string().trim().email("E-mail de compras inválido: confira o endereço.")]).nullish().transform((v) => v || null),
  comprasTelefone: z.string().trim().max(30).nullish().transform((v) => v || null),
  // PC-2: os lembretes por e-mail ao contato de compras (desligável por cliente; sem o campo, fica como está)
  pedidoLembretesAtivo: z.boolean().optional(),
  agrupaAdicionais: z.boolean().default(false),
  // Faturar o mês (docs/faturar-o-mes.md): a fatura vai antes como boletim de medição (perfil COM_APROVACAO, sem
  // coluna nova: lib/faturamento/faturar-mes.ts perfilDaAprovacao) e "uma fatura por contrato". Sem o campo, nada muda
  faturaComAprovacao: z.boolean().optional(),
  faturaPorContrato: z.boolean().optional(),
  // Perfil de faturamento (tipo/dia/condição) saiu da UI do cliente: as colunas continuam no banco e são
  // preservadas na edição porque NÃO entram mais por este schema. A config de faturamento passou a viver
  // em cada contrato; o dia de faturamento do contrato tem o do cliente só como fallback
  // (lib/financeiro/contrato-previsao.ts). Ver docs/cliente-abas-enxugar.md.
  // Preferências de e-mail
  emailReceberBoletos: z.boolean().default(true),
  emailReceberRelatorios: z.boolean().default(true),
  emailReceberLembretes: z.boolean().default(true),
  emailReceberConfirmacoes: z.boolean().default(true),
  emailReceberOrcamentos: z.boolean().default(true),
  emailReceberOs: z.boolean().default(true),
  emailsCopia: z.array(z.string().trim().email("E-mail em cópia inválido.")).default([]),
  // Anotação 07/12 (C4): a tabela do cliente é escolhida só em Tabelas de preços; o formulário do cliente não manda
  // o campo. Sem o campo = não mexe (sem padrão null, que apagaria o vínculo); "" ou null = sem tabela.
  tabelaPrecoId: z.preprocess(
    (v) => (v === "" || v === null ? null : v),
    z.string().nullable()
  ).optional(),
  // O modelo de relatório do cliente. Sem o campo = não mexe; "" ou null = sem escolha (o do tipo de OS ou o padrão da empresa)
  relatorioModeloId: z.preprocess((v) => (v === "" ? null : v), z.string().nullable()).optional(),
  // CLI-07: "Portal ativo" saiu do cadastro do cliente (o acesso é pelo convite de cada contato). A edição do
  // cadastro não grava mais a coluna; quem a liga é liberar o acesso ou enviar o convite (acesso-portal).
});

export const unidadeSchema = z.object({
  clienteId: z.string().min(1, "Escolha o cliente."),
  // Nome do local ("C.E. Dom Pedro II", "Bloco JK"): a regra do endereço, que preserva siglas e o digitado
  nome: z.string().min(1, "Informe o nome do local.").max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).transform(caixaEndereco),
  principal: z.boolean().default(false),
  logradouro: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional().transform(caixaEndereco),
  numero: z.string().optional(),
  complemento: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional().transform(caixaEndereco),
  bairro: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional().transform(caixaEndereco),
  cidade: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional().transform(caixaEndereco),
  estado: z.string().optional(),
  cep: z.string().optional(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  telefone: z.string().optional(),
  observacoes: z.string().optional().transform(caixaLivre),
  // Pedido do cliente nesta unidade (lib/pedido-cliente/regra): vazio = como o cliente
  exigePedido: z.preprocess((v) => (v === "" ? null : v), z.enum(["NAO", "FATURAR", "EXECUTAR"]).nullish()),
  // Locais (07/12): CNPJ do local (filial), opcional; gravado com a máscara. Razão social e fantasia vêm da consulta.
  cnpj: z.preprocess((v) => (typeof v === "string" && !v.trim() ? null : v), z.string().nullish()
    .refine((v) => !v || cnpjValido(v), "CNPJ inválido: confira os dígitos.").transform((v) => (v ? formatarDocumento(v) : v))),
  razaoSocial: z.preprocess((v) => (v === "" ? null : v), z.string().trim().nullish()),
  nomeFantasia: z.preprocess((v) => (v === "" ? null : v), z.string().trim().nullish()),
  // O contato do cliente responsável pelo local (a rota confere que é do mesmo cliente); vazio = nenhum
  contatoResponsavelId: z.preprocess((v) => (v === "" ? null : v), z.string().nullish()),
});

/** Tipo de equipamento (cadastro de configuração / cadastro rápido). */
export const tipoEquipamentoSchema = z.object({
  nome: z.string().trim().min(1, "Informe o nome."),
  descricao: z.string().nullable().optional(),
  ativo: z.boolean().default(true),
});

export const equipamentoSchema = z.object({
  unidadeId: z.string().min(1, "Escolha o local."),
  tipo: z.nativeEnum(TipoEquipamento),
  /** Tipo personalizado (TipoEquipamentoCustom). Quando enviado, prevalece sobre `tipo`. */
  tipoEquipamentoId: z.string().optional(),
  nome: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional(),
  /** Marca e modelo podem esperar a visita (no app do técnico são obrigatórios): sem a informação, a ficha guarda "" */
  marca: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional(),
  modelo: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional(),
  numeroSerie: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional(),
  patrimonio: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional(),
  anoFabricacao: z.string().optional(),
  capacidade: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional(),
  fluido: z.string().optional(),
  tensao: z.string().optional(),
  potencia: z.string().optional(),
  fase: z.string().optional(),
  correnteNominal: z.string().optional(),
  /** Câmara fria: a faixa de temperatura, em °C. Vazio = sem limite; ausente = não informado (fica o que está) */
  temperaturaMin: temperaturaOpcional,
  temperaturaMax: temperaturaOpcional,
  setor: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional(),
  localizacao: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional(),
  dataInstalacao: diaOpcional("Data de instalação inválida. Confira o dia, o mês e o ano."),
  dataFabricacao: diaOpcional("Data de fabricação inválida. Confira o dia, o mês e o ano."),
  garantiaInicio: diaOpcional("Início da garantia inválido. Confira o dia, o mês e o ano."),
  garantiaAte: diaOpcional("Fim da garantia inválido. Confira o dia, o mês e o ano."),
  observacoes: z.string().optional(),
  observacoesTecnicas: z.string().optional(),
  fotos: z.array(z.string()).max(5, "Máximo de 5 imagens").optional(),
  /** T3 (17): a unidade externa, sempre opcional — split 1 para 1 (os dados aqui) ou multi-split/VRF ("Ligada a") */
  externaMarca: z.string().max(80).optional(),
  externaModelo: z.string().max(120).optional(),
  externaNumeroSerie: z.string().max(80).optional(),
  externaLocal: z.string().max(120).optional(),
  /** Vazio = solta; o id = a condensadora do mesmo cliente (conferida na rota) */
  ligadaAId: z.string().max(64).optional(),
});

/** Limite da descrição dos serviços do contrato (contador "x/1000" no formulário). */
export const MAX_DESCRICAO_SERVICOS = 1000;
/** O mesmo limite do Field */
export const MAX_NOME_CONTRATO = 50;

/** "Repetir a cada": inteiro de 1 a 60 meses; vazio = a periodicidade de nome próprio; ausente = não informado */
const intervaloDaCobranca = z.preprocess(
  (v) => (v === undefined ? undefined : v === "" || v === null ? null : Number(v)),
  z.number({ invalid_type_error: "Informe de quantos em quantos meses." }).int("Informe um número inteiro.")
    .min(1, "Repetir a cada: de 1 a 60 meses.").max(PASSO_COBRANCA_MAX, "Repetir a cada: de 1 a 60 meses ou de 1 a 5 anos.").nullable().optional(),
);

/** A frequência das visitas, em meses; vazio = a mesma da cobrança; ausente = não informado (mantém o gravado) */
const intervaloDasVisitas = z.preprocess(
  (v) => (v === undefined ? undefined : v === "" || v === null ? null : Number(v)),
  z.number({ invalid_type_error: "Informe de quantos em quantos meses é a visita." }).int("Informe um número inteiro.")
    .min(1, "Visitas: de 1 a 60 meses.").max(PASSO_COBRANCA_MAX, "Visitas: de 1 a 60 meses ou de 1 a 5 anos.").nullable().optional(),
);

/**
 * Contrato. Campos que saíram do formulário (NFS-e, itens inclusos, visitas, "exibir RT na NFS-e")
 * NÃO estão aqui: o Zod descarta chave desconhecida, então nada novo é gravado neles e o valor
 * antigo no banco não é apagado ao editar.
 */
export const contratoSchema = z.object({
  clienteId: z.string({ required_error: "Escolha o cliente." }).min(1, "Escolha o cliente."),
  /** OR-07: só ao criar, o orçamento aprovado de onde o contrato nasce (a edição ignora; lib/contratos/do-orcamento-server) */
  origemOrcamentoId: z.string().trim().optional().nullable().transform((v) => v || null),
  /** Só ao criar: a licitação ganha de onde o contrato nasce (lib/licitacoes/contrato-server) */
  origemLicitacaoId: z.string().trim().optional().nullable().transform((v) => v || null),
  numero: z.string().min(1, "Informe o número."),
  tipo: z.nativeEnum(TipoContrato),
  status: z.nativeEnum(StatusContrato).default(StatusContrato.ATIVO),
  periodicidade: z.nativeEnum(Periodicidade).default(Periodicidade.MENSAL),
  // Repetir a cada N meses sem nome próprio (4, 18, 24…). Ausente = tela aberta antes: vale a periodicidade
  intervaloMeses: intervaloDaCobranca,
  intervaloVisitas: intervaloDasVisitas,
  valorMensal: valorOpcional,
  valorTotal: valorOpcional,
  dataInicio: z.string({ required_error: "Informe a data de início." }).min(1, "Informe a data de início.").refine((v) => diaQueExiste(v), "Data de início inválida. Confira o dia, o mês e o ano."),
  dataFim: diaOpcional("Data de término inválida. Confira o dia, o mês e o ano."),
  diaVencimento: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    z.number().min(1).max(31).optional()
  ),
  artNumero: z.string().optional(),
  responsavelTecnicoId: z.string().optional(),
  observacoes: z.string().optional(),
  unidadeIds: z.array(z.string()).default([]),
  // Recorrência de OS
  recorrencia: z.boolean().default(false),
  frequenciaRecorrencia: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.nativeEnum(Periodicidade).nullable()
  ).default(null),
  diaRecorrencia: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().min(1).max(28).nullable()
  ).default(null),
  fimSemanaRecorrencia: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.nativeEnum(TratamentoFimSemana).nullable()
  ).default(null),
  tipoOsRecorrenciaId: z.string().optional().nullable(),
  tecnicoRecorrenciaId: z.string().optional().nullable(),

  // Recorrência de OS por local coberto
  recorrenciasLocais: z.array(z.object({
    unidadeId: z.string(),
    ativa: z.boolean().default(false),
    frequencia: z.preprocess((v) => (v === "" || v == null ? null : v), z.nativeEnum(Periodicidade).nullable()).default(null),
    tipoOsId: z.string().optional().nullable(),
    tecnicoId: z.string().optional().nullable(),
    dataPrimeiraOs: z.string().optional().nullable(),
  })).default([]),

  // Prazo de atendimento prometido ao cliente, por prioridade do chamado (lib/atendimento/prazo.ts).
  // Ausente = não mexe no que está gravado; lista vazia = o contrato não promete prazo.
  prazosAtendimento: regrasAtendimentoSchema.optional(),

  // Faturamento (a NFS-e saiu do contrato: serviços da nota, período de referência, nº do contrato
  // e vencimento na descrição não são mais gravados — o que já existia no banco fica como está)
  // Dia da geração: 1 a 30 ou 31 = último dia do mês (a rotina e o vencimento limitam ao fim do mês)
  diaFaturamento: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(1).max(31).nullable()).default(null),
  // Serviço padrão da mensalidade (NFS-e e retenções). Ausente = não mexe; vazio = sem serviço
  servicoId: z.preprocess((v) => (v === "" ? null : v), z.string().min(1).nullable().optional()),
  // Contratos (itens, 15/12): os itens de serviço e o desconto. O valor da cobrança (valorMensal) e o serviço da nota
  // (servicoId) passam a ser DERIVADOS deles no servidor (lib/contratos/itens.ts). Ausente = não mexe nos itens.
  itens: z.array(z.object({
    servicoId: z.preprocess((v) => (v === "" ? null : v), z.string().min(1).nullable().optional()).transform((v) => v ?? null),
    descricao: z.string().trim().min(1, "Informe a descrição do item.").max(500, "Descrição do item muito longa."),
    quantidade: z.preprocess((v) => (v === "" || v == null ? 1 : quantidadeDaLinha(Number(v))), z.number().positive("A quantidade tem de ser maior que zero.").max(QTD_MAX, MSG_QTD_ALTA)),
    valorUnitario: z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number().nonnegative("O valor não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX_CONTRATO, MSG_VALOR_ALTO)),
  })).max(100, "No máximo 100 itens.").optional(),
  descontoTipo: z.preprocess((v) => (v === "" ? null : v), z.enum(["VALOR", "PERCENTUAL"]).nullable().optional()),
  desconto: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().nonnegative("O desconto não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX_CONTRATO, MSG_VALOR_ALTO).nullable().optional()),
  tipoVencimento: z.preprocess((v) => (v === "" || v == null ? null : v), z.nativeEnum(TipoVencimento).nullable()).default(null),
  diasAposVencimento: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(0).max(365).nullable()).default(null),
  diaFixoMes: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(1).max(31).nullable()).default(null),
  ajusteFinsDeSemana: z.preprocess((v) => (v === "" || v == null ? null : v), z.nativeEnum(TratamentoFimSemana).nullable()).default(null),
  // D3: adicionais do contrato em faturas separadas (padrão) ou consolidados na fatura mensal
  faturamentoAdicionais: z.enum(["SEPARADO", "CONSOLIDADO"]).default("SEPARADO"),
  // PJ4.2 (item 17): como o material de campo das OS do contrato é cobrado. null = como antes; ausente = não mexe
  materiaisCampo: z.preprocess((v) => (v === "" ? null : v), z.enum(["JUNTO_FATURA", "A_PARTE", "INCLUSO"]).nullable()).optional(),
  // PR3-A: faturamento automático (rotina diária) e referência do período na nota. Ausente = não mexe
  faturamentoAutomatico: z.boolean().optional(),
  aprovacaoAutomatica: z.boolean().optional(),
  /** REEMBOLSO: o cliente deste contrato reembolsa as despesas de campo (só o sinal na aprovação; nada é faturado) */
  reembolsaDespesas: z.boolean().optional(),
  emitirNfseAuto: z.boolean().optional(),
  emitirBoletoAuto: z.boolean().optional(),
  // Contratos PR2b (envio automático como no CA): a NFS-e só quando a cobrança é paga; o dia do e-mail com os detalhes
  nfseSoQuandoPago: z.boolean().optional(),
  emailDetalhesDia: z.preprocess((v) => (v === "" ? null : v), z.coerce.number().int("Dia inválido. Confira a data.").min(1, "Escolha um dia de 1 a 31.").max(31, "Escolha um dia de 1 a 31.").nullable()).optional(),
  nfseReferencia: z.enum(["CORRENTE", "ANTERIOR"]).optional(),
  // Contratos PR2 (faturamento como no CA): classificação e pagamento das cobranças. Ausente = não mexe; "" = limpa
  categoriaId: z.preprocess((v) => (v === "" ? null : v), z.string().nullable()).optional(),
  centroCustoId: z.preprocess((v) => (v === "" ? null : v), z.string().nullable()).optional(),
  contaBancariaId: z.preprocess((v) => (v === "" ? null : v), z.string().nullable()).optional(),
  formaPagamento: z.preprocess((v) => (v === "" ? null : v), z.enum(["BOLETO", "PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"]).nullable()).optional(),
  /** A data da 1ª cobrança ("AAAA-MM-DD"); vazio = pela regra de vencimento */
  primeiroVencimento: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Data inválida. Confira o dia, o mês e o ano.").refine(diaDoCalendario, "Data inválida. Confira o dia, o mês e o ano.").nullable()).optional(),
  observacoesPagamento: z.preprocess((v) => (typeof v === "string" && !v.trim() ? null : v), z.string().max(1000, "Observações de pagamento: no máximo 1000 caracteres.").nullable()).optional(),
  observacaoNota: z.preprocess((v) => (typeof v === "string" && !v.trim() ? null : v), z.string().max(500, "Observação da nota: no máximo 500 caracteres.").nullable()).optional(),

  // Escopo: só a descrição (itens inclusos e visitas saíram do formulário; o já gravado fica como está)
  // Como no Field: o apelido do contrato e a descrição que vai para as OS do plano. Ausente = não mexe
  nome: z.preprocess((v) => (typeof v === "string" ? v.trim() || null : v), z.string().max(MAX_NOME_CONTRATO, `Nome do contrato: no máximo ${MAX_NOME_CONTRATO} caracteres.`).nullable()).optional(),
  replicarDescricaoOs: z.boolean().optional(),
  // Equipe da preventiva: uma equipe OU um colaborador. Ausente = não mexe; vazio = limpa
  equipePreventivaId: z.preprocess((v) => (v === "" ? null : v), z.string().nullable()).optional(),
  tecnicoPreventivaId: z.preprocess((v) => (v === "" ? null : v), z.string().nullable()).optional(),
  equipeReservaId: z.preprocess((v) => (v === "" ? null : v), z.string().nullable()).optional(),
  tecnicoReservaId: z.preprocess((v) => (v === "" ? null : v), z.string().nullable()).optional(),
  descricaoServicos: z.string().max(MAX_DESCRICAO_SERVICOS, `Descrição dos serviços: no máximo ${MAX_DESCRICAO_SERVICOS} caracteres.`).optional().nullable(),

  // Responsabilidade técnica
  artVencimento: diaOpcional("Vencimento da ART inválido. Confira o dia, o mês e o ano.").nullable(),
  /** Anotações 01/12 (D): a ART do cadastro único (undefined = não mexe; null = tira o contrato da ART) */
  artId: z.string().optional().nullable(),
  exibirRTPDF: z.boolean().default(false),

  // Reajuste
  reajusteAtivo: z.boolean().default(false),
  reajusteIndice: z.preprocess((v) => (v === "" || v == null ? null : v), z.nativeEnum(IndiceReajuste).nullable()).default(null),
  reajustePercentual: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(0).max(999, "Reajuste: até 999%.").nullable()).default(null),
  reajusteMesAniversario: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(1).max(12).nullable()).default(null),
  reajusteExigeAceite: z.boolean().default(false),
  reajusteNotificar: z.boolean().default(false),
  reajusteNotificarDias: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(0).max(3650, "Informe até 3.650 dias.").nullable()).default(null),

  // D5: a multa de rescisão (só a sugestão do Encerrar a usa). Ausente = não mexe; vazio = sem multa
  multaRescisaoTipo: z.preprocess((v) => (v === "" ? null : v), z.enum(["VALOR", "PERCENTUAL"]).nullable()).optional(),
  multaRescisao: z.preprocess((v) => (v === "" ? null : v == null ? v : Number(v)), z.number().nonnegative("A multa não pode ser negativa. Informe zero ou mais.").max(99999999, "Multa muito alta.").nullable()).optional(),

  // Alertas e renovação
  alertaDias: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(0).max(3650, "Informe até 3.650 dias.").nullable()).default(30),
  renovacaoAutomatica: z.boolean().default(false),
  renovacaoMeses: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(1).max(600, "Renovação: até 600 meses.").nullable()).default(null),
  notificarClienteRenovacao: z.boolean().default(false),
  notificarClienteDias: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(0).max(3650, "Informe até 3.650 dias.").nullable()).default(null),
  alertaEmailCliente: z.boolean().default(false),
});

export const ordemServicoSchema = z.object({
  clienteId: z.string().min(1, "Escolha o cliente."),
  equipamentoId: z.string().optional(),
  contratoId: z.string().optional(),
  tecnicoId: z.string().optional(),
  tipo: z.nativeEnum(TipoServico),
  prioridade: z.nativeEnum(Prioridade),
  status: z.nativeEnum(StatusOS).optional(),
  descricao: z.string().min(10, "Descrição deve ter pelo menos 10 caracteres"),
  diagnostico: z.string().optional(),
  solucao: z.string().optional(),
  pecasUtilizadas: z.string().optional(),
  dataAgendada: z.string().optional(),
  valorServico: valorOpcional,
  valorPecas: valorOpcional,
  observacoes: z.string().optional(),
});

// Colaborador (antigo "Técnico") — cadastro completo em abas
/**
 * As especialidades do colaborador: sem espaço sobrando, sem vazia e sem repetida (maiúscula/minúscula não conta), até
 * 20 de até 60 letras. A mesma regra na ficha e na planilha da Implantação (coluna `especialidades`, separada por ";").
 */
export const especialidadesSchema = z.array(z.string().trim().max(60, "Cada especialidade pode ter até 60 caracteres"))
  .max(20, "Informe no máximo 20 especialidades").default([])
  .transform((l) => l.filter((e, i) => e && l.findIndex((x) => x.toLowerCase() === e.toLowerCase()) === i));

export const tecnicoSchema = z.object({
  // Dados pessoais
  nome: z.string().trim().min(1, "Informe o nome.").min(2, "Nome deve ter pelo menos 2 caracteres").max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).transform(caixaNome),
  cpf: z.string().trim().min(1, "Informe o CPF.").min(11, "CPF inválido: confira os dígitos.").max(20, "CPF inválido: confira os dígitos."),
  rg: z.string().max(30, "Use até 30 caracteres").optional(),
  dataNascimento: diaOpcional("Data de nascimento inválida. Confira o dia, o mês e o ano.").nullable(),
  email: z.string().trim().email("E-mail inválido: confira o endereço.").optional().or(z.literal("")).transform(caixaEmail),
  telefone: z.string().trim().min(1, "Informe o telefone.").min(8, "Telefone inválido. Confira o DDD e o número.").max(30, "Telefone inválido. Confira o DDD e o número."),
  celular: z.string().max(30, "Use até 30 caracteres").optional(),
  whatsapp: z.string().max(30, "Use até 30 caracteres").optional(),
  avatar: z.string().optional(),
  endereco: z.string().max(200, "Use até 200 caracteres").optional().transform(caixaEndereco),
  numero: z.string().max(40, "Use até 40 caracteres").optional(),
  complemento: z.string().max(200, "Use até 200 caracteres").optional().transform(caixaEndereco),
  bairro: z.string().max(200, "Use até 200 caracteres").optional().transform(caixaEndereco),
  cidade: z.string().max(200, "Use até 200 caracteres").optional().transform(caixaEndereco),
  estado: z.string().max(30, "Use até 30 caracteres").optional(),
  cep: z.string().max(15, "Use até 15 caracteres").optional(),
  // Dados profissionais
  cargoId: z.string().optional().nullable(),
  perfilAcessoId: z.string().optional().nullable(),
  /** Veículo "padrão" (opcional) — puxado na OS quando o colaborador executa sozinho */
  veiculoId: z.string().optional().nullable(),
  // Sem padrão: "não veio" é o cadastro rápido/cliente antigo, e a rota tira a equipe do `tipo` (lib/colaborador/funcao)
  tipoEquipe: z.enum(["CAMPO", "ADMINISTRATIVO"]).optional(),
  tipo: z.nativeEnum(TipoTecnico).default(TipoTecnico.TECNICO_CAMPO),
  crea: z.string().max(60, "Use até 60 caracteres").optional(),
  /** Responsável técnico: o título ou a formação que sai com o nome (lib/rt/registro) */
  formacao: z.string().trim().max(80, "A formação pode ter até 80 caracteres").optional(),
  /** Responsável técnico: o RNP (10 dígitos) e a UF do registro; vazio grava nada */
  rnp: rnpSchema.transform((v) => v || undefined),
  registroUf: registroUfSchema.transform((v) => v || undefined),
  dataAdmissao: diaOpcional("Data de admissão inválida. Confira o dia, o mês e o ano.").nullable(),
  // Salário/base NÃO entra aqui: só pela seção "Dados financeiros / Folha" (permissão financeiro.folha)
  jornadaEntrada: z.string().optional(),
  jornadaSaida: z.string().optional(),
  jornadaDias: z.array(z.string()).default([]),
  // Leva J: a jornada em faixas (lib/colaborador/jornada). Vindo, ela manda e os três campos acima são refeitos dela.
  jornadaFaixas: z.array(z.object({
    dias: z.array(z.enum(DIAS_SEMANA)).max(7),
    entrada: z.string().max(5), saida: z.string().max(5),
    intervaloInicio: z.string().max(5).nullish().transform((v) => v || null),
    intervaloFim: z.string().max(5).nullish().transform((v) => v || null),
  }).strict()).max(FAIXAS_MAX).optional()
    .superRefine((faixas, ctx) => {
      if (!faixas) return;
      const p = problemasDaJornada(faixas);
      const msg = [...p.geral, ...p.faixas.flatMap((x, i) => x.map((m) => `Faixa ${i + 1}: ${m}`))][0];
      if (msg) ctx.addIssue({ code: z.ZodIssueCode.custom, message: msg });
    }),
  // PJ4.2 (decisão 10): a escala em texto livre (vazia = sem escala; com ela, as faixas saem)
  jornadaEscala: z.string().max(ESCALA_MAX).nullish(),
  statusColaborador: z.nativeEnum(StatusColaborador).default(StatusColaborador.ATIVO),
  // Competências e especialidades
  competenciaIds: z.array(z.string()).default([]),
  // Sem espaço sobrando, sem vazia e sem repetida (maiúscula/minúscula não conta); a OS e o relatório mostram a lista
  especialidades: especialidadesSchema,
  // Os DOCUMENTOS do colaborador NÃO entram no cadastro: cada arquivo tem a sua própria rota
  // (/api/tecnicos/[id]/documentos), que registra quem anexou e exclui com rastro. Salvar a ficha
  // não mexe nos papéis da pessoa.
  observacoes: z.string().optional().transform(caixaLivre),
});

// ─────────────────────────────────────────────
// VEÍCULOS
// ─────────────────────────────────────────────

/** "45.000" é 45 mil km (antes gravava 45): a leitura única de lib/forms/erros */
const kmOpcional = z.preprocess(
  (v) => (v === "" || v == null ? null : typeof v === "string" ? numeroDigitado(v) ?? v : v), z.number().int().nonnegative().max(9_999_999, "Quilometragem alta demais. Confira os números digitados.").nullable(),
).optional();

/** O ano com quatro números. A importação já recusava os outros; a tela gravava qualquer texto */
const anoOpcional = (nome: string) => z.string().trim().refine((v) => !v || (/^\d{4}$/.test(v) && Number(v) >= 1900 && Number(v) <= 2199), `${nome}: informe os quatro números, como 2022.`).optional();

export const veiculoSchema = z.object({
  // 4 ângulos (frente, traseira, laterais) + até 4 "outros"; cada foto já vem reduzida pela tela (~300 KB)
  fotos: z.array(z.string()).max(8, "Máximo de 8 fotos").default([]),
  fotosRotulos: z.array(z.enum(["FRENTE", "TRASEIRA", "LATERAL_ESQUERDA", "LATERAL_DIREITA", "OUTRO"])).max(8).default([]),
  placa: z.string().min(1, "Informe a placa.").max(10, "Placa inválida. Use o formato ABC1D23 ou ABC-1234."),
  modelo: z.string().min(1, "Modelo é obrigatório").max(NOME_CADASTRO_MAX, MSG_NOME_LONGO),
  marca: z.string().max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).optional(),
  ano: anoOpcional("Ano de fabricação"),
  anoModelo: anoOpcional("Ano modelo"),
  combustivel: z.string().max(30).optional(),
  cor: z.string().max(40, "Use até 40 caracteres").optional(),
  tipo: z.nativeEnum(TipoVeiculo).default(TipoVeiculo.CARRO),
  chassi: z.string().max(40, "Use até 40 caracteres").optional(),
  renavam: z.string().max(20, "Use até 20 caracteres").optional(),
  quilometragemAtual: kmOpcional,
  proximaRevisaoKm: kmOpcional,
  proximaRevisaoData: diaOpcional("Data da próxima revisão inválida. Confira o dia, o mês e o ano.").nullable(),
  seguroVencimento: diaOpcional("Vencimento do seguro inválido. Confira o dia, o mês e o ano.").nullable(),
  status: z.nativeEnum(StatusVeiculo).default(StatusVeiculo.ATIVO),
  responsavelId: z.string().optional().nullable(),
  equipeId: z.string().optional().nullable(),
  observacoes: z.string().optional(),
  documentos: z.array(z.object({
    tipo: z.nativeEnum(TipoDocumentoVeiculo).default(TipoDocumentoVeiculo.OUTRO),
    nome: z.string().min(1),
    arquivoUrl: z.string().optional().nullable(),
    dataVencimento: diaOpcional("Vencimento do documento inválido. Confira o dia, o mês e o ano.").nullable(),
  })).default([]),
});

export const veiculoManutencaoSchema = z.object({
  tipo: z.nativeEnum(TipoManutencaoVeiculo).default(TipoManutencaoVeiculo.PREVENTIVA),
  descricao: z.string().min(1, "Informe a descrição."),
  quilometragem: kmOpcional,
  custo: z.preprocess((v) => (typeof v === "string" && v.trim() ? numeroDigitado(v) ?? v : v), decimalOpcional).optional(),
  dataRealizacao: z.string().min(1, "Informe a data.").refine((v) => !v || diaQueExiste(v), "Data da manutenção inválida. Confira o dia, o mês e o ano."),
  proximaData: diaOpcional("Próxima data inválida. Confira o dia, o mês e o ano.").nullable(),
  proximaKm: kmOpcional,
  anexoUrl: z.string().optional().nullable(),
  /** D-44: a oficina ou a loja (cadastro de fornecedores) */
  fornecedorId: z.string().trim().max(50).optional().nullable(),
});

// ─────────────────────────────────────────────
// EQUIPES
// ─────────────────────────────────────────────

export const equipeSchema = z.object({
  nome: z.string().min(1, "Informe o nome.").max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).transform(caixaNome),
  cor: z.string().default("#0EA5E9"),
  /** Foto da equipe: ausente = não mexe; "" = tira; data URL = troca (validada pelos bytes na rota) */
  foto: z.string().optional(),
  liderId: z.string().optional().nullable(),
  membroIds: z.array(z.string()).default([]),
  /** Legado (1 veículo): só garante o vínculo, nunca desvincula os outros. */
  veiculoId: z.string().optional().nullable(),
  /** Lista completa de veículos da equipe. Ausente = não mexe nos veículos. */
  veiculoIds: z.array(z.string()).optional(),
  /** Obrigatório para DESVINCULAR veículos que já estavam na equipe (senão 409 com a lista). */
  confirmarDesvinculo: z.boolean().optional(),
  status: z.nativeEnum(StatusEquipe).default(StatusEquipe.ATIVA),
  observacoes: z.string().optional().transform(caixaLivre),
});

/**
 * Editar a equipe (PUT /api/equipes/[id]). EQ-07: a ficha manda só foto, veículos e observações (nome, cor, líder e
 * membros são do montador); campo ausente = não mexe. Um corpo completo, como antes, continua valendo.
 */
export const equipeEdicaoSchema = equipeSchema.extend({
  nome: z.string().min(1, "Informe o nome.").max(NOME_CADASTRO_MAX, MSG_NOME_LONGO).transform(caixaNome).optional(),
  cor: z.string().optional(),
  membroIds: z.array(z.string()).optional(),
  status: z.nativeEnum(StatusEquipe).optional(),
});

// ─────────────────────────────────────────────
// CHECKLIST DE VEÍCULO
// ─────────────────────────────────────────────

export const checklistTemplateSchema = z.object({
  nome: z.string().min(1, "Informe o nome."),
  descricao: z.string().optional(),
  frequencia: z.nativeEnum(FrequenciaChecklist).default(FrequenciaChecklist.DIARIO),
  ativo: z.boolean().default(true),
  itens: z.array(z.object({
    /** Item já existente (edição): atualiza no lugar. Sem id = item novo. */
    id: z.string().min(1).nullable().optional(),
    categoria: z.string().min(1),
    descricao: z.string().min(1),
    tipo: z.nativeEnum(TipoItemChecklist).default(TipoItemChecklist.OK_NOK),
    opcoes: z.array(z.string()).default([]),
    obrigatorio: z.boolean().default(true),
    ordem: z.number().int().default(0),
  })).default([]),
});

/** Edição PARCIAL do modelo de checklist: só muda o que veio (sem defaults que reativariam ou zerariam). */
export const checklistTemplateEditarSchema = checklistTemplateSchema.partial();

/** Itens respondidos num checklist (o mesmo teto do envio do app) */
export const ITENS_MAX_CHECKLIST = 200;
export const MSG_ITENS_CHECKLIST = `O checklist vai até ${ITENS_MAX_CHECKLIST} itens.`;
export const checklistPreenchidoSchema = z.object({
  veiculoId: z.string().min(1, "Escolha o veículo."),
  templateId: z.string().min(1, "Escolha o modelo de checklist."),
  observacaoGeral: z.string().optional(),
  itens: z.array(z.object({
    itemTemplateId: z.string().min(1),
    valor: z.string().optional().nullable(),
    foto: z.string().optional().nullable(),
    alerta: z.boolean().default(false),
  })).max(ITENS_MAX_CHECKLIST, MSG_ITENS_CHECKLIST).default([]),
});

// ─────────────────────────────────────────────
// ORÇAMENTO
// ─────────────────────────────────────────────

/** Estoque E3.3 — um material/peça do snapshot da linha de serviço (regra em lib/orcamentos/materiais.ts) */
const numeroNaoNegativo = (msg: string) => z.preprocess((v) => (v === "" || v == null ? 0 : typeof v === "string" ? Number(v.trim().replace(",", ".")) : Number(v)), z.number({ invalid_type_error: msg }).nonnegative(msg).max(QTD_MAX, "Número alto demais no material. Confira o que foi digitado."));
export const materialOrcamentoSchema = z.object({
  id: z.string().optional().nullable(),
  produtoId: z.string().max(40).optional().nullable(),
  descricao: z.string().trim().min(1, "Todo material precisa de uma descrição.").max(300),
  unidade: z.preprocess((v) => (v === "" || v == null ? "un" : v), z.string().trim().max(20)),
  comportamento: z.enum(["VENDA_A_PARTE", "INCLUSO_NO_SERVICO"], { errorMap: () => ({ message: "Comportamento de faturamento do material inválido. Escolha outro." }) }),
  quantidade: numeroNaoNegativo("A quantidade do material não pode ser negativa. Informe zero ou mais."),
  quantidadePadrao: numeroNaoNegativo("A quantidade do material não pode ser negativa. Informe zero ou mais."),
  valorVendaUnit: numeroNaoNegativo("Valor do material não pode ser negativo. Informe zero ou mais."),
  custoUnit: z.preprocess((v) => (v === "" || v == null ? null : typeof v === "string" ? Number(v.trim().replace(",", ".")) : Number(v)), z.number().nonnegative("Valor do material não pode ser negativo. Informe zero ou mais.").nullable()),
  origem: z.enum(["SOLTO", "KIT", "AVULSO"], { errorMap: () => ({ message: "Origem do material inválida. Escolha outra." }) }).default("AVULSO"),
  kitNome: z.string().max(120).optional().nullable(),
  // METROS DE LINHA (parte 3; lib/orcamentos/metros-linha). O padrão dos que acompanham é refeito no servidor
  escalaComprimento: z.boolean().optional(),
  arredondaCima: z.boolean().optional(),
  quantidadePorMetro: z.preprocess((v) => (v === "" || v == null ? null : typeof v === "string" ? Number(v.trim().replace(",", ".")) : Number(v)), z.number().nonnegative("A quantidade do material não pode ser negativa. Informe zero ou mais.").max(1_000_000).nullable()).optional(),
  // Quanto uma unidade do serviço usa: o servidor refaz o padrão por ela × a quantidade da linha
  quantidadePorUnidade: z.preprocess((v) => (v === "" || v == null ? null : typeof v === "string" ? Number(v.trim().replace(",", ".")) : Number(v)), z.number().nonnegative("A quantidade do material não pode ser negativa. Informe zero ou mais.").max(1_000_000).nullable()).optional(),
  alteradoMao: z.boolean().optional(),
}).strict();

/** Metros de linha (parte 3): os metros digitados, o que o kit cobre e o valor do metro adicional (cópia do kit) */
const metrosOpcional = (msg: string) => z.preprocess((v) => (v === "" || v == null ? null : typeof v === "string" ? Number(v.trim().replace(",", ".")) : Number(v)), z.number({ invalid_type_error: msg }).nonnegative(msg).max(100_000, msg).nullable()).optional();
const camposMetros = {
  metrosLinha: metrosOpcional("Metros de linha inválidos. Confira o campo."),
  metrosPadrao: metrosOpcional("Metros padrão inválidos. Confira o campo."),
  valorMetroAdicional: metrosOpcional("Valor do metro adicional inválido. Confira o campo."),
};

/** E3.3b — item da OS sem orçamento (linha livre, serviço/produto do catálogo, serviço com materiais) */
export const itemOsSchema = z.object({
  tipo: z.enum(["SERVICO", "PRODUTO"]).default("SERVICO"),
  servicoId: z.string().max(40).optional().nullable(),
  produtoId: z.string().max(40).optional().nullable(),
  descricao: z.string().trim().min(1, "Informe a descrição do item.").max(500),
  quantidade: z.preprocess((v) => (v === "" || v == null ? 1 : quantidadeDaLinha(typeof v === "string" ? Number(v.replace(",", ".")) : Number(v))), z.number({ invalid_type_error: "Quantidade inválida. Confira o campo." }).positive("Quantidade deve ser > 0")),
  valorUnitario: z.preprocess((v) => (v === "" || v == null ? 0 : typeof v === "string" ? Number(v.replace(",", ".")) : Number(v)), z.number({ invalid_type_error: "Valor inválido. Confira o campo." }).nonnegative("Valor não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX, MSG_VALOR_ALTO)),
  valorTotal: z.preprocess((v) => (v === "" || v == null ? undefined : typeof v === "string" ? Number(v.replace(",", ".")) : Number(v)), z.number().nonnegative("Valor não pode ser negativo. Informe zero ou mais.").optional()),
  valorManual: z.boolean().default(false),
  materiais: z.lazy(() => z.array(materialOrcamentoSchema).max(200, "Uma linha vai até 200 materiais.")).optional(),
  ...camposMetros,
  /** Motivo de alterar o preço que veio da tabela de preço do cliente (lib/precos/trava-tabela; vai para o histórico) */
  motivoPrecoTabela: z.string().trim().max(300).optional().nullable(),
}).strict();

export const orcamentoItemSchema = z.object({
  catalogoId: z.string().optional().nullable(),
  descricao: z.string().min(1, "Informe a descrição."),
  quantidade: z.preprocess(
    (v) => (v === "" || v == null ? 1 : quantidadeDaLinha(Number(v))),
    z.number().positive("Quantidade deve ser > 0").max(QTD_MAX, MSG_QTD_ALTA)
  ),
  valorUnitario: z.preprocess(
    (v) => (v === "" || v == null ? 0 : Number(v)),
    z.number().nonnegative("Valor não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX, MSG_VALOR_ALTO)
  ),
  /** Total da linha como foi digitado (o total manda); o servidor confere com unitário × qtd */
  valorTotal: z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(v)),
    z.number().nonnegative("Valor não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX, MSG_VALOR_ALTO).optional()
  ),
  observacao: z.string().optional().nullable(),
  /** E3.3 (só serviços): o snapshot dos materiais da linha; o total digitado na mão vale quando `valorManual` */
  materiais: z.array(materialOrcamentoSchema).max(200, "Uma linha vai até 200 materiais.").optional(),
  valorManual: z.boolean().default(false),
  ...camposMetros,
  /** Grupo opcional (lib/orcamentos/grupos) e a posição da linha na tela, com serviços e produtos juntos */
  pavimento: z.string().trim().max(MAX_NOME_GRUPO, `Pavimento com até ${MAX_NOME_GRUPO} caracteres.`).optional().nullable(),
  ambiente: z.string().trim().max(MAX_NOME_GRUPO, `Ambiente com até ${MAX_NOME_GRUPO} caracteres.`).optional().nullable(),
  ordem: z.number().int().min(0).max(100_000).optional().nullable(),
  /** Equipamentos da linha (lib/orcamentos/equipamentos-do-item); o servidor tira o que não é do cliente */
  equipamentoIds: z.array(z.string().max(40)).max(MAX_EQUIPAMENTOS_DA_LINHA, `Até ${MAX_EQUIPAMENTOS_DA_LINHA} equipamentos por linha.`).optional().nullable(),
});

const descontoGrupo = z.preprocess(
  (v) => (v === "" || v == null ? undefined : Number(v)),
  z.number().nonnegative("Desconto não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX, "Desconto alto demais. Confira os números digitados.").optional()
);

const intOpcional = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().int().min(min).max(max).nullable()
  ).default(null);

export const orcamentoSchema = z.object({
  // Em branco = nome automático (lib/orcamentos/nome.ts), composto no servidor ao salvar
  nome: z.string().trim().max(200, "Nome muito longo").optional().nullable(),
  clienteId: z.string().min(1, "Escolha o cliente."),
  tipo: z.nativeEnum(TipoOrcamento).default(TipoOrcamento.COMUM),
  prazoExecucao: z.string().trim().max(200, "Prazo de execução muito longo").optional().nullable(),
  formaPagamento: z.string().trim().max(200, "Forma de pagamento muito longa").optional().nullable(),
  /** Venda avulsa: em quantas parcelas mensais a cobrança sai na aprovação (2 a 48); vazio ou 1 = à vista. Não veio = mantém */
  parcelas: z.preprocess((v) => (v === "" || v === 1 || v === "1" ? null : v), z.coerce.number().int("Parcelas: número inteiro").min(2, "De 2 a 48 parcelas").max(48, "De 2 a 48 parcelas").nullable()).optional(),
  // Proposta corporativa: ausente (undefined) = padrão de Configurações no novo / mantém na edição
  garantiaServico: z.string().trim().max(200, "Garantia dos serviços muito longa").optional().nullable(),
  garantiaPecas: z.string().trim().max(200, "Garantia das peças muito longa").optional().nullable(),
  naoIncluso: z.string().max(4000, "\"Não incluso\" muito longo").optional().nullable(),
  normas: z.array(z.string().max(40)).max(20).optional(),
  unidadeId: z.string().optional().nullable(),
  contatoClienteId: z.string().optional().nullable(),
  descricao: z.string().optional().nullable(),
  observacao: z.string().optional().nullable(),
  validadeEm: diaOpcional("Validade do orçamento inválida. Confira o dia, o mês e o ano.").nullable(),
  desconto: z.preprocess(
    (v) => (v === "" || v == null ? 0 : Number(v)),
    z.number().nonnegative("Desconto não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX, "Desconto alto demais. Confira os números digitados.")
  ).default(0),
  tipoDesconto: z.nativeEnum(TipoDesconto).default(TipoDesconto.VALOR),
  // Desconto de cada grupo (R$ ou %). Sem eles, o `desconto` geral acima (formato antigo) é repartido.
  descontoServicos: descontoGrupo,
  tipoDescontoServicos: z.nativeEnum(TipoDesconto).default(TipoDesconto.VALOR),
  descontoProdutos: descontoGrupo,
  tipoDescontoProdutos: z.nativeEnum(TipoDesconto).default(TipoDesconto.VALOR),
  /** Desconto por pavimento (lib/orcamentos/desconto-pavimento): com ele, o servidor refaz os dois acima */
  descontosPavimento: z.object({
    pavimentos: z.array(z.object({ pavimento: z.string().max(200), valor: z.coerce.number().nonnegative("Desconto não pode ser negativo. Informe zero ou mais."), tipo: z.nativeEnum(TipoDesconto) })).max(200),
    geral: z.object({ valor: z.coerce.number().nonnegative("Desconto não pode ser negativo. Informe zero ou mais."), tipo: z.nativeEnum(TipoDesconto) }),
  }).optional().nullable(),
  /** Na edição: trocar a alíquota de ISS congelada no orçamento pela atual da empresa */
  atualizarIss: z.boolean().default(false),
  servicos: z.array(orcamentoItemSchema).default([]).refine((l) => somaCabe(l.map((i) => ({ quantidade: i.quantidade, valor: i.valorUnitario }))), MSG_TOTAL_ALTO),
  produtos: z.array(orcamentoItemSchema).default([]).refine((l) => somaCabe(l.map((i) => ({ quantidade: i.quantidade, valor: i.valorUnitario }))), MSG_TOTAL_ALTO),
  ordensServicoIds: z.array(z.string()).default([]),
  /** Motivo de alterar o preço que veio da tabela de preço do cliente (lib/precos/trava-tabela; vai para a trilha) */
  motivoPrecoTabela: z.string().trim().max(300).optional().nullable(),
  /** Atendimento WhatsApp (PR 4): a conversa que pediu o orçamento (só no POST; ligada se o cliente for o mesmo) */
  conversaWhatsappId: z.string().max(40).optional().nullable(),
  /** R5: a OS de onde o orçamento nasce (a vistoria; só no POST; mesmo cliente). Fecha a pendência "Orçamento a fazer" */
  osOrigemId: z.string().max(40).optional().nullable(),
  /** A34: as ocorrências do painel que ficam ligadas ao orçamento (só no POST; mesmo cliente; tipos que a pessoa trata) */
  ocorrenciaIds: z.array(z.string().max(40)).max(50).optional(),
  /** Retorno programado: o "Cliente confirmou" de Pendências (só no POST; mesmo cliente). O retorno fica Confirmado */
  retornoId: z.string().max(40).optional().nullable(),
  /** Frente F, item 1: o orçamento de onde este foi clonado (só no POST; da empresa). Fica na trilha dos dois */
  copiaDeId: z.string().max(40).optional().nullable(),

  // Proposta de contrato
  valorMensal: decimalOpcional,
  frequenciaContrato: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.nativeEnum(Periodicidade).nullable()
  ).default(null),
  intervaloContrato: intervaloDaCobranca,
  intervaloVisitas: intervaloDasVisitas,
  diaExecucao: intOpcional(1, 31),
  dataInicioContrato: diaOpcional("Início do contrato inválido. Confira o dia, o mês e o ano.").nullable(),
  vigenciaMeses: intOpcional(1, 120),
  condicaoPagamento: z.string().optional().nullable(),
  // Venda recorrente (como no CA): dia da geração 1 a 30 ou 31 = último dia do mês; vencer sempre no dia (vazio = no da geração)
  diaFaturamento: intOpcional(1, 31),
  diaVencimentoContrato: intOpcional(1, 31),
  perfilFaturamento: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.nativeEnum(PerfilFaturamento).nullable()
  ).default(null),
  exigePcAntesNf: z.boolean().default(false),
  responsavelTecnicoId: z.string().optional().nullable(),
  artNumero: z.string().optional().nullable(),
  /** Anotações 01/12 (D): a ART do cadastro único (undefined = mantém) */
  artId: z.string().optional().nullable(),
  termoReferencia: z.string().optional().nullable(),
  visitasPorPeriodo: intOpcional(1, 999),
  equipamentosCobertos: z.array(z.string()).default([]),
  prazoEmergencial: intOpcional(0, 100000),
  prazoNormal: intOpcional(0, 100000),
  horarioAtendimento: z.string().optional().nullable(),

  // Nova venda (lib/orcamentos/venda): ausente = mantém o gravado; null = limpa
  dataVenda: z.preprocess((v) => (v === "" ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data da venda inválida. Confira o dia, o mês e o ano.").refine(diaDoCalendario, "Data da venda inválida. Confira o dia, o mês e o ano.").nullable()).optional(),
  /** A data do orçamento (a venda usa a dataVenda); ausente ou vazia = mantém, e no novo o dia de hoje */
  dataOrcamento: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data do orçamento inválida. Confira o dia, o mês e o ano.").refine(diaDoCalendario, "Data do orçamento inválida. Confira o dia, o mês e o ano.").optional()),
  /** Natureza de operação da NF-e; vazia = a sugerida pelo cadastro do cliente */
  naturezaId: z.string().max(40).nullable().optional(),
  categoriaId: z.string().max(40).nullable().optional(),
  centroCustoId: z.string().max(40).nullable().optional(),
  contaBancariaId: z.string().max(40).nullable().optional(),
  /** Os vencimentos e valores escolhidos (1 = à vista); a soma é acertada para o total do servidor */
  parcelasPlano: z.array(z.object({
    vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Vencimento inválido. Confira a data.").refine(diaDoCalendario, "Vencimento inválido. Confira a data."),
    valor: z.coerce.number().nonnegative("Valor da parcela não pode ser negativo. Informe zero ou mais."),
    /** Vazia = a forma da venda */
    forma: z.enum(["BOLETO", "PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"]).nullish(),
    /** Só na primeira: a entrada, em valor ou porcentagem (lib/orcamentos/entrada) */
    entrada: z.object({
      tipo: z.enum(["VALOR", "PERCENTUAL"]), valor: z.coerce.number().positive("Informe o valor da entrada.").max(9_999_999.99, "Entrada muito alta. Confira o valor."),
    }).refine((e) => e.tipo === "VALOR" || e.valor < 100, "A entrada precisa ser menor que 100%.").nullish(),
  })).min(1).max(48, "No máximo 48 parcelas").nullable().optional(),
  observacaoPagamento: z.string().max(1000, "Observações de pagamento: no máximo 1000 caracteres.").nullable().optional(),
  observacaoNota: z.string().max(500, "Observação da nota: no máximo 500 caracteres.").nullable().optional(),
  /** Só ao criar, com Orçamentos › Trocar vendedor; sem ele, o vendedor é quem cria */
  vendedorId: z.string().max(40).nullable().optional(),
  /** Frete da venda: ausente = mantém o gravado; vazio ou zero = tira */
  frete: z.preprocess((v) => (v === "" ? null : v), z.coerce.number().nonnegative("Frete não pode ser negativo. Informe zero ou mais.").max(9_999_999.99, "Frete muito alto.").nullable()).optional(),
  /** O número trocado à mão (só no novo e no rascunho); ausente = o automático ou o gravado */
  codigo: z.preprocess((v) => (typeof v === "string" && !v.trim() ? undefined : v),
    z.string().trim().max(50, "Número: até 50 caracteres.").regex(/^[\p{L}\d][\p{L}\d./-]*$/u, "Número: letras, números, ponto, barra e hífen.").optional()),
});

export const termoTemplateSchema = z.object({
  nome: z.string().min(1, "Informe o nome."),
  descricao: z.string().optional().nullable(),
  conteudo: z.string().optional().nullable(),
  ativo: z.boolean().optional(),
});

export const aprovacaoPublicaSchema = z.object({
  nome: z.string().trim().min(3, "Informe o nome completo.").max(120, "Até 120 caracteres."),
  // O registro de quem aprovou leva um CPF que existe: os dígitos verificadores conferidos, como no aceite do PMOC
  cpf: z.string().refine(cpfValido, "CPF inválido: confira os dígitos."),
  // SEG-24: o PNG do quadro, conferido pelos bytes, até 300 KB (antes bastava começar com "data:image/")
  assinaturaUrl: z.string().min(20, "Falta a assinatura. Assine no quadro.")
    .refine(ehAssinaturaPng, "Assinatura inválida")
    .refine(assinaturaPngNoTeto, MSG_ASSINATURA_GRANDE_PUBLICA),
});

// ─────────────────────────────────────────────
// MEDIÇÃO / FINANCEIRO
// ─────────────────────────────────────────────

/** O tamanho das colunas da fatura: valor Decimal(12,2) e quantidade Decimal(10,2) */
export const MAX_VALOR_FATURA = 9_999_999_999;
export const MAX_QTD_FATURA = 99_999_999;
export const MSG_FATURA_ALTA_DEMAIS = "O total da fatura passa do limite: confira os valores.";
/** Em centavos, com o meio para cima como o banco (1,125 → 1,13; sem o EPSILON, 1,125 × 100 vira 112,4999…) */
const centavosDaFatura = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

const aliquotaOpcional = z.preprocess((v) => (v === "" || v == null || Number.isNaN(v) ? null : Number(v)), z.number().nonnegative("Não pode ser negativo. Informe zero ou mais.").max(100, "A alíquota vai até 100%.").nullable());

export const medicaoItemSchema = z.object({
  /** O id do item que já estava na fatura (na edição): o servidor guarda os vínculos dele (OS, orçamento, material) */
  id: z.string().max(64).optional(),
  tipo: z.nativeEnum(TipoItemMedicao).default(TipoItemMedicao.SERVICO),
  servicoId: z.string().optional().nullable(),
  produtoId: z.string().optional().nullable(),
  ordemServicoId: z.string().optional().nullable(),
  orcamentoId: z.string().optional().nullable(),
  descricao: z.string().min(1, "Informe a descrição."),
  // Caçada FA-5 e FA-6: em centavos, como a coluna guarda (antes 1,125 × 80,00 gravava 1,13 com total 90,00), e dentro
  // do tamanho da coluna (antes um valor de bilhões, ou "1e400", derrubava a gravação com erro 500)
  quantidade: z.preprocess(
    (v) => (v === "" || v == null ? 1 : centavosDaFatura(Number(v))),
    z.number().finite("Quantidade inválida. Confira o campo.").positive("Quantidade deve ser > 0").max(MAX_QTD_FATURA, "Quantidade alta demais.")
  ),
  valorUnitario: z.preprocess(
    (v) => (v === "" || v == null ? 0 : centavosDaFatura(Number(v))),
    z.number().finite("Valor inválido. Confira o campo.").nonnegative("Valor não pode ser negativo. Informe zero ou mais.").max(MAX_VALOR_FATURA, "Valor alto demais.")
  ),
  codigoMunicipal: z.string().optional().nullable(),
  aliquotaISS: aliquotaOpcional.optional(),
  aliquotaPIS: aliquotaOpcional.optional(),
  aliquotaCOFINS: aliquotaOpcional.optional(),
  aliquotaCSLL: aliquotaOpcional.optional(),
  aliquotaIR: aliquotaOpcional.optional(),
  observacao: z.string().optional().nullable(),
});

export const MSG_FATURA_SEM_ITENS = "Adicione ao menos um serviço ou produto.";

export const medicaoSchema = z.object({
  clienteId: z.string().min(1, "Escolha o cliente."),
  contratoId: z.string().optional().nullable(),
  // Medição manual avulsa não pode calar o gerar-mes da mensalidade (I25): o padrão é ADICIONAL
  tipo: z.nativeEnum(TipoMedicao).default(TipoMedicao.ADICIONAL),
  mes: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().min(1).max(12).nullable()
  ).optional(),
  ano: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().min(2000).max(2100).nullable()
  ).optional(),
  descricao: z.string().optional().nullable(),
  observacao: z.string().optional().nullable(),
  descontoValor: z.preprocess(
    (v) => (v === "" || v == null ? 0 : Number(v)),
    z.number().nonnegative("Desconto não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX, "Desconto alto demais. Confira os números digitados.")
  ).default(0),
  descontoPercent: z.preprocess(
    (v) => (v === "" || v == null ? 0 : Number(v)),
    z.number().nonnegative("Desconto não pode ser negativo. Informe zero ou mais.").max(100, "O desconto vai até 100%.")
  ).default(0),
  // VF-24: a fatura tem ao menos um item, como a tela já exige (antes a API gravava fatura de R$ 0,00 sem nada)
  itens: z.array(medicaoItemSchema).min(1, MSG_FATURA_SEM_ITENS).default([])
    // Caçada FA-5: a linha e a soma cabem na coluna do total
    .refine((itens) => itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0) <= MAX_VALOR_FATURA, MSG_FATURA_ALTA_DEMAIS),
  /** Preço de tabela alterado (lib/precos/trava-tabela): o motivo, exigido de quem tem a permissão */
  motivoPrecoTabela: z.string().trim().max(300).optional().nullable(),
});

export const aprovacaoMedicaoSchema = aprovacaoPublicaSchema;

export const acaoMedicaoSchema = z.object({
  acao: z.enum([
    "ENVIAR", "APROVAR_MANUAL", "REGISTRAR_PC", "REGISTRAR_NF",
    "REGISTRAR_BOLETO", "REGISTRAR_PAGAMENTO", "CANCELAR",
    // CE-07: desfazer o último passo registrado à mão
    "VOLTAR_RASCUNHO", "DESFAZER_NF", "DESFAZER_BOLETO",
  ]),
  // Campos contextuais conforme a ação
  pcNumero: z.string().optional().nullable(),
  pcAnexoUrl: z.string().optional().nullable(),
  nfNumero: z.string().optional().nullable(),
  nfUrl: z.string().optional().nullable(),
  boletoUrl: z.string().optional().nullable(),
  boletoCodigoBarras: z.string().optional().nullable(),
  // FX-20: a mesma data da baixa em Contas a Receber (dia que existe; o dia futuro é barrado na rota)
  dataPagamento: z.string().refine((v) => !v || diaQueExiste(v), "Data do recebimento inválida. Confira o dia, o mês e o ano.").optional().nullable(),
  formaPagamento: z.nativeEnum(FormaPagamento).optional().nullable(),
  /** REGISTRAR_PAGAMENTO: a conta de recebimento; sem ela, vale a de cada cobrança */
  contaBancariaId: z.string().optional().nullable(),
  valorPago: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().nonnegative().max(VALOR_MAX, MSG_VALOR_ALTO).nullable()
  ).optional(),
  /** CANCELAR com NFS-e autorizada: quem cancela confirma que a nota já foi cancelada na prefeitura */
  notaCancelada: z.boolean().optional(),
});

/**
 * Data de vencimento ou de competência que existe no calendário (robô de varredura, ROBO-04: "2027-02-29" passava calado
 * e virava 01/03). Só confere o que vem no formato "AAAA-MM-DD" (com ou sem a hora): o resto segue como antes.
 */
const DIA_ISO = /^(\d{4})-(\d{2})-(\d{2})/;
export function diaDoCalendario(v: string): boolean {
  const m = DIA_ISO.exec(v);
  if (!m) return true;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a < 1900 || a > 2199) return false; // "0206" é erro de digitação
  const dt = new Date(Date.UTC(a, mes - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === d;
}
const vencimentoDoCalendario = z.string().refine(diaDoCalendario, "Data de vencimento inválida. Confira o dia, o mês e o ano.").optional().nullable();

/**
 * A data da baixa, da previsão ou do lote (VF-28): "AAAA-MM-DD" (com ou sem a hora) de um dia que existe e que se lê.
 * Antes, "2026-02-30" virava 02/03 calado e "abc" no pagamento dava erro 500.
 */
export const diaQueExiste = (v: string) => DIA_ISO.test(v) && diaDoCalendario(v) && !Number.isNaN(Date.parse(v));

export { temCentavo };

export const contaReceberUpdateSchema = z.object({
  status: z.nativeEnum(StatusContaReceber).optional(),
  descricao: z.string().optional(),
  /** Categoria financeira pelo ID (Leva 5.1) */
  categoriaId: z.string().optional().nullable(),
  valor: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().positive().max(VALOR_MAX, MSG_VALOR_ALTO).refine(temCentavo, "Valor deve ser maior que zero")).optional(),
  dataVencimento: vencimentoDoCalendario,
  dataRecebimento: z.string().optional().nullable(),
  formaPagamento: z.nativeEnum(FormaPagamento).optional().nullable(),
  banco: z.string().optional().nullable(),
  observacao: z.string().max(2000).optional().nullable(),
  /** Gestão (CR robusto): por ID, da empresa */
  centroCustoId: z.string().optional().nullable(),
  contaBancariaId: z.string().optional().nullable(),
  /** Obrigatório ao cancelar */
  motivoCancelamento: z.string().trim().max(500).optional().nullable(),
  /** Só conta manual sem boleto/nota (regra em lib/financeiro/conta-receber-gestao) */
  clienteId: z.string().min(1).optional(),
  /** Comentário da baixa: vai para a linha do tempo (não sobrescreve as observações da conta) */
  comentario: z.string().trim().max(500).optional().nullable(),
  /** Nova receita: data de competência, código de referência (até 60) e NSU (até 40) */
  dataCompetencia: z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Data de competência inválida. Confira o dia, o mês e o ano.").refine(diaDoCalendario, "Data de competência inválida. Confira o dia, o mês e o ano.").optional().nullable(),
  codigoReferencia: z.string().trim().max(60, "O código de referência vai até 60 caracteres").optional().nullable(),
  nsu: z.string().trim().max(40, "O NSU vai até 40 caracteres").optional().nullable(),
  /** Previsão de recebimento (PR 6): a data em que o cliente disse que paga; não mexe no vencimento nem no status */
  previsaoRecebimento: z.string().refine(diaQueExiste, "Data de previsão inválida. Confira o dia, o mês e o ano.").optional().nullable(),
});

// ─────────────────────────────────────────────
// CONTAS A PAGAR
// ─────────────────────────────────────────────

const valorObrigatorio = z.preprocess(
  (v) => (v === "" || v == null ? undefined : Number(v)),
  z.number().positive("Valor deve ser maior que zero").max(VALOR_MAX, MSG_VALOR_ALTO).refine(temCentavo, "Valor deve ser maior que zero"),
);

export const contaPagarSchema = z.object({
  /** Fornecedor pelo ID (Leva 5.2). O texto livre não é mais aceito: nome/CNPJ vêm do cadastro. */
  fornecedorId: z.string().optional().nullable(),
  /** Ou o colaborador (salário, pró-labore), do grupo Colaboradores no seletor de fornecedor. Nunca os dois */
  tecnicoId: z.string().optional().nullable(),
  descricao: z.string().min(1, "Informe a descrição."),
  valorTotal: valorObrigatorio,
  dataVencimento: vencimentoDoCalendario,
  formaPagamento: z.nativeEnum(FormaPagamento).optional().nullable(),
  banco: z.string().optional().nullable(),
  /** Conta de pagamento (cadastro de Contas bancárias), pelo ID. Ausente na criação = a conta padrão; "" = nenhuma */
  contaBancariaId: z.string().optional().nullable(),
  pedidoCompraId: z.string().optional().nullable(),
  observacao: z.string().optional().nullable(),
  /** Categoria financeira pelo ID (Leva 5.1: conta a pagar passa a ter categoria) */
  categoriaId: z.string().optional().nullable(),
  /** Centro de custo pelo ID (E2.1) */
  centroCustoId: z.string().optional().nullable(),
  /** Projetos O-3: a obra da conta (o custo real da obra) */
  projetoId: z.string().optional().nullable(),
  /** Boleto colado: linha digitável (47/48) ou código de barras (44); DVs conferidos na rota. "" = sem boleto */
  boleto: z.string().max(80).optional().nullable(),
  /** A chave Pix de quem recebe (lib/financeiro/chave-pix), conferida na rota. Ausente = não mexe; "" = sem chave */
  chavePix: z.string().trim().max(77).optional().nullable(),
  /** Nova despesa (P1): data de competência e código de referência (até 60) */
  dataCompetencia: z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Data de competência inválida. Confira o dia, o mês e o ano.").refine(diaDoCalendario, "Data de competência inválida. Confira o dia, o mês e o ano.").optional().nullable(),
  codigoReferencia: z.string().trim().max(60, "O código de referência vai até 60 caracteres").optional().nullable(),
  /** Parcelado (P1): o plano da tela; cada parcela vira uma conta a pagar. A soma é conferida na rota */
  parcelas: z.array(z.object({
    vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Vencimento inválido. Confira a data.").refine(diaDoCalendario, "Vencimento inválido. Confira a data."),
    valor: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number()),
  })).max(48).optional(),
});

export const contaPagarUpdateSchema = contaPagarSchema.omit({ parcelas: true }).partial().extend({
  /** DESPESA RECORRENTE: alcance da edição de uma conta gerada. Ausente = só esta ocorrência. */
  escopo: z.enum(["ESTA", "ESTA_E_PROXIMAS"]).optional(),
  /** Previsão de pagamento (P6): a data em que a empresa pretende pagar; não mexe no vencimento nem no status */
  previsaoPagamento: z.string().refine(diaQueExiste, "Data de previsão inválida. Confira o dia, o mês e o ano.").optional().nullable(),
});

/**
 * DESPESA RECORRENTE (contas a pagar): a regra que se repete. As travas finas (dia, passo, término
 * coerente) ficam em lib/financeiro/conta-pagar-recorrencia.ts — a mesma função valida na tela e no
 * servidor.
 */
export const recorrenciaSchema = z.object({
  descricao: z.string().min(1, "Informe a descrição."),
  /** Favorecido: um dos dois (a rota recusa quando os dois faltam) */
  fornecedorId: z.string().optional().nullable(),
  tecnicoId: z.string().optional().nullable(),
  categoriaId: z.string().optional().nullable(),
  centroCustoId: z.string().optional().nullable(),
  formaPagamento: z.nativeEnum(FormaPagamento).optional().nullable(),
  /** Conta de pagamento das ocorrências. Ausente na criação = a conta padrão */
  contaBancariaId: z.string().optional().nullable(),
  observacao: z.string().optional().nullable(),
  /** Código de referência que cada ocorrência repete (P4) */
  codigoReferencia: z.string().max(60, "Código: até 60 caracteres").optional().nullable(),
  passoMeses: z.number().int().min(1).max(60),
  diaVencimento: z.number().int().min(1).max(31),
  ajusteDiaNaoUtil: z.enum(["ADIANTAR", "POSTERGAR", "MANTER"]).optional().nullable(),
  valor: valorObrigatorio,
  valorEstimado: z.boolean().optional(),
  inicioAno: z.number().int().min(2000).max(2100),
  inicioMes: z.number().int().min(1).max(12),
  fimAno: z.number().int().min(2000).max(2100).optional().nullable(),
  fimMes: z.number().int().min(1).max(12).optional().nullable(),
  ocorrencias: z.number().int().min(1).max(600).optional().nullable(),
});

export const recorrenciaUpdateSchema = recorrenciaSchema.partial();

export const pagamentoContaPagarSchema = z.object({
  valor: valorObrigatorio,
  dataPagamento: z.string().min(1, "Informe a data.").refine(diaQueExiste, "Data do pagamento inválida. Confira o dia, o mês e o ano."),
  formaPagamento: z.nativeEnum(FormaPagamento).optional().nullable(),
  banco: z.string().optional().nullable(),
  /** De qual conta bancária saiu (o nome vai para `banco`). Ausente = a conta de pagamento da conta */
  contaBancariaId: z.string().optional().nullable(),
  comprovante: z.string().optional().nullable(),
  observacao: z.string().optional().nullable(),
  /** D11: a diferença acima do saldo, confirmada na tela como juros ou multa (o servidor confere) */
  jurosMulta: z.number().min(0).max(VALOR_MAX, MSG_VALOR_ALTO).optional().nullable(),
  /** PR D: a parte de `jurosMulta` que é multa, e o desconto do fornecedor na quitação (o servidor confere) */
  multa: z.number().min(0).max(VALOR_MAX, MSG_VALOR_ALTO).optional().nullable(),
  desconto: z.number().min(0).max(VALOR_MAX, MSG_VALOR_ALTO).optional().nullable(),
  /** Outro lançamento igual de propósito (lib/ao-mesmo-tempo/repetida) */
  confirmarRepetida: z.boolean().optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type ClienteInput = z.infer<typeof clienteSchema>;
export type UnidadeInput = z.infer<typeof unidadeSchema>;
export type EquipamentoInput = z.infer<typeof equipamentoSchema>;
export type ContratoInput = z.infer<typeof contratoSchema>;
export type OrdemServicoInput = z.infer<typeof ordemServicoSchema>;
export type TecnicoInput = z.infer<typeof tecnicoSchema>;
export type OrcamentoItemInput = z.infer<typeof orcamentoItemSchema>;
export type OrcamentoInput = z.infer<typeof orcamentoSchema>;
export type AprovacaoPublicaInput = z.infer<typeof aprovacaoPublicaSchema>;
export type MedicaoItemInput = z.infer<typeof medicaoItemSchema>;
export type MedicaoInput = z.infer<typeof medicaoSchema>;
export type AcaoMedicaoInput = z.infer<typeof acaoMedicaoSchema>;
export type ContaReceberUpdateInput = z.infer<typeof contaReceberUpdateSchema>;

// ─────────────────────────────────────────────
// PRAZOS / SLA E COMPRAS
// ─────────────────────────────────────────────

export const prazoEtapaTemplateSchema = z.object({
  nome: z.string().min(1, "Informe o nome da etapa."),
  prazoHoras: z.preprocess(
    (v) => (v === "" || v == null ? 24 : Number(v)),
    z.number().positive("Prazo deve ser > 0")
  ),
  responsavel: z.nativeEnum(ResponsavelPrazo).default(ResponsavelPrazo.COMPRADOR),
  canal: z.nativeEnum(CanalNotificacao).default(CanalNotificacao.WHATSAPP),
  mensagem: z.string().optional().nullable(),
  ordem: z.number().default(0),
});

export const prazoTemplateSchema = z.object({
  nome: z.string().min(2, "Informe o nome do modelo."),
  descricao: z.string().optional().nullable(),
  cor: z.string().default("#0EA5E9"),
  ativo: z.boolean().default(true),
  etapas: z.array(prazoEtapaTemplateSchema).default([]),
});

export const pedidoCompraItemSchema = z.object({
  /** Item já gravado (edição): o histórico compara por ele; vazio = item novo */
  id: z.string().optional().nullable(),
  produtoId: z.string().optional().nullable(),
  descricao: z.string().trim().min(1, "Informe a descrição."),
  quantidade: z.preprocess(
    (v) => (v === "" || v == null ? 1 : Number(v)),
    z.number().positive("Quantidade deve ser > 0").max(QTD_MAX, MSG_QTD_ALTA).refine(quantidadeCabe, MSG_CASAS)
  ),
  unidade: z.string().trim().min(1).default("un"),
  /** Conversão de unidade de medida: 1 [unidade] = fator [unidade do produto]. Vazio = a unidade é a do produto */
  fatorConversao: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(0.000001, "Maior que zero.").max(FATOR_MAX, "Conversão alta demais. Confira o valor.").nullable()).optional(),
  valorEstimado: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().nonnegative("Valor não pode ser negativo. Informe zero ou mais.").max(VALOR_MAX, MSG_VALOR_ALTO).nullable()
  ).optional(),
  observacao: z.string().optional().nullable(),
});

/** Campos editáveis do pedido (criar e editar) */
const pedidoCompraCampos = {
  compradorId: z.string().optional().nullable(),
  fornecedorId: z.string().optional().nullable(),
  prazoNecessario: z.string().optional().nullable(),
  observacao: z.string().optional().nullable(),
  itens: z.array(pedidoCompraItemSchema).min(1, "Adicione ao menos um item")
    .refine((l) => somaCabe(l.map((i) => ({ quantidade: i.quantidade, valor: i.valorEstimado }))), MSG_TOTAL_ALTO),
  // Nova compra (tela da compra): tipo, movimento, datas, classificação, custos e pagamento. Sem `movimento`, nada muda
  ...camposCompra,
};

export const pedidoCompraSchema = z.object({
  ordemServicoId: z.string().optional().nullable(),
  orcamentoId: z.string().optional().nullable(),
  /** Projetos O-3: o pedido feito pela obra (aba Materiais) */
  projetoId: z.string().optional().nullable(),
  /** PC avulso (sem OS/orçamento): o motivo, ex. "Reposição de estoque" */
  motivo: z.string().trim().max(200).optional().nullable(),
  /** Nova compra: a nota já lançada do fornecedor que esta compra atende */
  notaCompraId: z.string().trim().max(64).optional().nullable(),
  /** Editar na nota sem pedido: a categoria e o centro valem também nas contas a pagar da nota */
  classificarContas: z.boolean().optional(),
  ...pedidoCompraCampos,
});

/** Edição inline (a origem não muda) */
export const pedidoCompraEdicaoSchema = z.object({
  /** A versão que a tela abriu (outra pessoa pode ter mudado o pedido depois) */
  versao: z.string().optional().nullable(),
  /** Confirmado na tela: substitui o que outra pessoa salvou no meio (lib/ao-mesmo-tempo/edicao) */
  gravarPorCima: z.boolean().optional(),
  motivo: z.string().trim().max(200).optional().nullable(),
  ...pedidoCompraCampos,
});

/** Baixar ou enviar o PC ao fornecedor */
export const pedidoCompraEnvioSchema = z.object({ canal: z.enum(["BAIXAR", "EMAIL", "WHATSAPP"]) });

export const osPrazoSchema = z.object({
  templateId: z.string().min(1, "Selecione um template de prazo"),
  nome: z.string().optional().nullable(),
});

// ─────────────────────────────────────────────
// TABELAS DE PREÇOS
// ─────────────────────────────────────────────

export const tabelaPrecoItemSchema = z.object({
  servicoId: z.string().optional().nullable(),
  produtoId: z.string().optional().nullable(),
  tipoPreco: z.nativeEnum(TipoPrecoTabela).default(TipoPrecoTabela.VALOR_FIXO),
  valorFixo: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().nonnegative().max(VALOR_MAX, MSG_VALOR_ALTO).nullable()
  ).optional(),
  descontoPercent: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().nonnegative().max(100).nullable()
  ).optional(),
  bloqueado: z.boolean().default(false),
}).refine((it) => it.servicoId || it.produtoId, { message: "Selecione um serviço ou produto" });

export const tabelaPrecoSchema = z.object({
  nome: z.string().min(2, "Informe o nome da tabela."),
  descricao: z.string().optional().nullable(),
  tipo: z.nativeEnum(TipoTabelaPreco).default(TipoTabelaPreco.PERSONALIZADA),
  precosBloqueados: z.boolean().default(false),
  ativo: z.boolean().default(true),
  itens: z.array(tabelaPrecoItemSchema).default([]),
});

export type TabelaPrecoInput = z.infer<typeof tabelaPrecoSchema>;
export type TabelaPrecoItemInput = z.infer<typeof tabelaPrecoItemSchema>;

// ─────────────────────────────────────────────
// RELATÓRIO DE OS
// ─────────────────────────────────────────────

export const relatorioSchema = z.object({
  tipo: z.nativeEnum(TipoRelatorio).default(TipoRelatorio.PMOC),
  mesReferencia: z.preprocess(
    (v) => (v === "" || v == null ? mesBR() : Number(v)),
    z.number().min(1).max(12)
  ),
  anoReferencia: z.preprocess(
    (v) => (v === "" || v == null ? anoBR() : Number(v)),
    z.number().min(2000).max(2100)
  ),
  valorFinanceiro: z.preprocess(
    (v) => (v === "" || v == null ? null : Number(v)),
    z.number().nonnegative().max(VALOR_MAX, MSG_VALOR_ALTO).nullable()
  ).optional(),
  observacao: z.string().optional().nullable(),
});

export const aprovacaoRelatorioSchema = aprovacaoPublicaSchema;

export type RelatorioInput = z.infer<typeof relatorioSchema>;

export type PrazoTemplateInput = z.infer<typeof prazoTemplateSchema>;
export type PrazoEtapaTemplateInput = z.infer<typeof prazoEtapaTemplateSchema>;
export type PedidoCompraInput = z.infer<typeof pedidoCompraSchema>;
export type PedidoCompraItemInput = z.infer<typeof pedidoCompraItemSchema>;
export type OsPrazoInput = z.infer<typeof osPrazoSchema>;

/* ───────── Edição no contexto (leva 2 da padronização) ─────────
 * Só os campos que se corrigem de dentro da OS e do orçamento, sem abrir o cadastro. Parciais (só o que
 * mudou vem no corpo) e estritos (campo fora da lista = 400): a edição completa continua no cadastro.
 */
export const clienteContextoSchema = clienteSchema.pick({
  telefone: true, celular: true, email: true,
  // 23/12: o que se edita direto na Geral do cliente aberto, como no Field (lib/clientes/dados-geral)
  nome: true, nomeFantasia: true, observacoes: true,
  // 22/12: o que a nota fiscal e o boleto exigem, completado de dentro da emissão (components/clientes/completar-cliente)
  tipoPessoa: true, cpfCnpj: true, cep: true, endereco: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true,
  // Licitações › Execução: marcar o órgão já cadastrado como órgão público
  orgaoPublico: true,
}).partial().strict();
export const contatoContextoSchema = contatoClienteSchema.pick({ nome: true, cargo: true, matricula: true, telefone: true, email: true }).partial().strict();
export const unidadeContextoSchema = unidadeSchema
  .pick({ nome: true, cep: true, logradouro: true, numero: true, complemento: true, bairro: true, cidade: true, estado: true }).partial().strict();
export const equipamentoContextoSchema = equipamentoSchema
  .pick({ nome: true, marca: true, modelo: true, numeroSerie: true, patrimonio: true, localizacao: true })
  // No cadastro, a marca e o modelo podem esperar a visita; daqui, não se apagam
  .extend({
    marca: z.string().min(1, "Informe a marca.").max(NOME_CADASTRO_MAX, MSG_NOME_LONGO),
    modelo: z.string().min(1, "Informe o modelo.").max(NOME_CADASTRO_MAX, MSG_NOME_LONGO),
  }).partial().strict();
/** A linha da OS como USO: descrição, quantidade e o preço aplicado naquele documento. Nada do catálogo. */
export const linhaOsContextoSchema = itemOsSchema.pick({ descricao: true, quantidade: true, valorUnitario: true, motivoPrecoTabela: true }).partial().strict();
/** A linha do orçamento como USO (a observação já existe na linha do orçamento). */
export const linhaOrcamentoContextoSchema = linhaOsContextoSchema.extend({ observacao: z.string().trim().max(2000).nullable().optional() }).strict();

/** Parte 18c: a despesa do orçamento (deslocamento, estadia...). Valor em R$, quantidade maior que zero. */
export const despesaOrcamentoSchema = z.object({
  descricao: z.string().trim().min(1, "Informe a descrição da despesa.").max(500, "Descrição longa demais (até 500 letras)."),
  quantidade: z.preprocess((v) => (typeof v === "number" ? quantidadeDaLinha(v) : v), z.number({ required_error: "Informe a quantidade.", invalid_type_error: "Informe a quantidade." }).positive("A quantidade precisa ser maior que zero.").max(99_999_999)),
  valorUnitario: z.number({ invalid_type_error: "Informe o valor." }).min(0, "O valor não pode ser negativo. Informe zero ou mais.").max(9_999_999_999),
  observacao: z.string().trim().max(2000).nullable().optional(),
}).strict();

/** O corpo parcial pronto para gravar: tira o que não veio e grava vazio como nulo. */
export function dadosParciais<T extends Record<string, unknown>>(dados: T): Partial<T> {
  return Object.fromEntries(Object.entries(dados).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v === "" ? null : v])) as Partial<T>;
}
