/**
 * LGPD: os PRAZOS DE GUARDA por assunto, a parte pura (docs/prazos-de-guarda.md). O prazo é configuração do dono do Frivo
 * (plataforma_config.prazos_guarda); aqui fica só o SUGERIDO, com o motivo. Nada aqui apaga: serve à prévia.
 */
import { chaveDiaCivil, diaCivilUTC, hojeDiaCivil } from "@/lib/fuso";

export const ASSUNTOS = ["OS", "FOTOS", "FINANCEIRO", "NOTAS", "FOLHA", "CONTRATOS", "TECNICA", "CHAT", "ACESSOS", "CADASTROS"] as const;
export type Assunto = (typeof ASSUNTOS)[number];

interface Regra {
  rotulo: string;
  /** Meses sugeridos; null = o assunto não vence enquanto a conta existe */
  sugerido: number | null;
  /** Abaixo disso a lei não deixa */
  minimo?: number;
  /** EXERCICIO: conta de 1º de janeiro do ano seguinte; DATA: do dia do registro */
  conta?: "EXERCICIO" | "DATA";
  /** Quando o prazo começa, para a tela */
  desde: string;
  motivo: string;
  /** true = a lei fixa; false = sugestão que o jurídico ainda precisa confirmar */
  legal: boolean;
}

export const REGRAS: Record<Assunto, Regra> = {
  OS: { rotulo: "Ordens de serviço", sugerido: 60, desde: "a partir da conclusão ou do cancelamento da OS", legal: false,
    motivo: "Prova do serviço prestado, até prescrever a reclamação do cliente (CDC, art. 27; Código Civil, art. 206)" },
  FOTOS: { rotulo: "Fotos e anexos da OS", sugerido: 60, desde: "a partir da conclusão ou do cancelamento da OS", legal: false,
    motivo: "Mesma prova da OS. Não há lei que obrigue a guardar foto" },
  FINANCEIRO: { rotulo: "Financeiro", sugerido: 60, conta: "EXERCICIO", desde: "a partir do ano seguinte ao da baixa", legal: false,
    motivo: "Escrituração e cobrança de dívida (Código Civil, arts. 206 e 1.194)" },
  NOTAS: { rotulo: "Notas fiscais", sugerido: 60, minimo: 60, conta: "EXERCICIO", desde: "a partir do ano seguinte ao da emissão", legal: true,
    motivo: "Prazo legal: documento fiscal fica até prescrever o tributo (CTN, arts. 173, 174 e 195)" },
  FOLHA: { rotulo: "Folha e colaboradores", sugerido: 360, desde: "a partir da demissão do colaborador", legal: false,
    motivo: "Prazo legal trabalhista, do FGTS e da Previdência. Varia por documento, e a sugestão é a mais longa" },
  CONTRATOS: { rotulo: "Contratos, propostas e obras", sugerido: 120, desde: "a partir do fim do contrato ou do registro", legal: false,
    motivo: "Prescrição geral das obrigações (Código Civil, art. 205)" },
  TECNICA: { rotulo: "PMOC, ART e laudos", sugerido: 120, desde: "a partir do fim da vigência", legal: false,
    motivo: "Prova da responsabilidade técnica (Lei 13.589; Código Civil, art. 205)" },
  CHAT: { rotulo: "Chat e WhatsApp", sugerido: 24, desde: "a partir da mensagem", legal: false,
    motivo: "Sem prazo em lei. Guardar só enquanto a conversa tiver utilidade (LGPD, arts. 15 e 16)" },
  ACESSOS: { rotulo: "Registros de acesso", sugerido: 12, minimo: 6, desde: "a partir do registro", legal: true,
    motivo: "Prazo legal mínimo do Marco Civil da Internet (art. 15), com folga para apurar incidente" },
  CADASTROS: { rotulo: "Cadastros e configurações", sugerido: null, desde: "", legal: false,
    motivo: "Em uso enquanto a conta existe. O destino no fim da conta está em Encerramentos" },
};

export const COM_PRAZO = ASSUNTOS.filter((a) => REGRAS[a].sugerido !== null);
export const MAXIMO_MESES = 600;
export type Prazos = Record<Assunto, number | null>;

const valido = (a: Assunto, n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= (REGRAS[a].minimo ?? 1) && n <= MAXIMO_MESES;

/** O que vale: o gravado e, no que falta ou não serve, o sugerido */
export function prazosEmVigor(gravado: unknown): Prazos {
  const g = (gravado && typeof gravado === "object" ? gravado : {}) as Record<string, unknown>;
  return Object.fromEntries(ASSUNTOS.map((a) => [a, REGRAS[a].sugerido !== null && valido(a, g[a]) ? g[a] : REGRAS[a].sugerido])) as Prazos;
}

export const mensagemDoPrazo = (a: Assunto) => `Informe de ${REGRAS[a].minimo ?? 1} a ${MAXIMO_MESES} meses.`;

/** Os prazos digitados (todos os assuntos com prazo), ou o erro de cada campo */
export function lerPrazos(corpo: unknown): { ok: true; prazos: Partial<Record<Assunto, number>> } | { ok: false; campos: Record<string, string> } {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const prazos: Partial<Record<Assunto, number>> = {}, campos: Record<string, string> = {};
  for (const a of COM_PRAZO) {
    const v = c[a], n = typeof v === "string" && /^\d{1,4}$/.test(v.trim()) ? Number(v) : v;
    if (valido(a, n)) prazos[a] = n; else campos[a] = mensagemDoPrazo(a);
  }
  return Object.keys(campos).length ? { ok: false, campos } : { ok: true, prazos };
}

/** O registro venceu se é ANTERIOR a este dia. null = não vence */
export function corteDoPrazo(a: Assunto, meses: number | null, agora: Date = new Date()): Date | null {
  if (meses === null) return null;
  const [ano, mes, dia] = chaveDiaCivil(hojeDiaCivil(agora)).split("-").map(Number);
  const m = ano * 12 + (mes - 1) - meses, y = Math.floor(m / 12), mm = m % 12;
  if (REGRAS[a].conta === "EXERCICIO") return diaCivilUTC(y, 0, 1);
  // 31/03 menos 1 mês = 28 ou 29/02. O registro do próprio dia completa o prazo hoje: por isso o dia seguinte
  const ultimo = new Date(Date.UTC(y, mm + 1, 0)).getUTCDate();
  return diaCivilUTC(y, mm, Math.min(dia, ultimo) + 1);
}

/** 60 → "5 anos"; 18 → "1 ano e 6 meses" */
export function prazoPorExtenso(meses: number): string {
  const a = Math.floor(meses / 12), m = meses % 12;
  return [a && `${a} ${a === 1 ? "ano" : "anos"}`, m && `${m} ${m === 1 ? "mês" : "meses"}`].filter(Boolean).join(" e ");
}

/* ───────── de qual assunto é cada tabela ───────── */

/** Na ordem: a primeira que casa vale. O que não casa é cadastro ou configuração, que não vence. */
const POR_NOME: [Assunto, RegExp][] = [
  ["CADASTROS", /^(Tecnico|Equipe|Usuario|AdmissaoConfig|DocumentoModelo|DesempenhoConfig|DesempenhoTipoRetorno|DesempenhoPerfil|DesempenhoRegra|DesempenhoPremiacao|ComissaoRegra|ComissaoTeto|PmocConfiguracao|OsMarcador|OrcamentoModelo|ProjetoModelo|ProjetoModeloEtapa|ProjetoCapituloPadrao|ProjetoComposicao|ProjetoComposicaoItem|OcorrenciaRegra|WhatsappConta|WhatsappModelo|ContaBancaria|CategoriaFinanceira|CentroCusto|DreGrupo|ConciliacaoPreferencia|ConciliacaoAutomacao|NfeSerie|DocumentoEmpresaConfig|ContaReceberRecorrencia|ContaPagarRecorrencia|PedidoCompraRecorrencia(Item)?)$/],
  ["FOTOS", /^(FotoAtendimento|ServicoAdicionalFoto|OsAnexo)$/],
  ["CHAT", /^(Whatsapp(Conversa|Mensagem|Vinculo|Leitura)|OsComentario.*|Conversa(Leitura|LeituraCanal|Transferencia))$/],
  ["NOTAS", /^(NotaFiscal.*|NotaCompra.*|NotaRecebida|MedicaoNf|NfseRascunho)$/],
  ["FOLHA", /^(Colaborador.*|Folha(Snapshot|Lancamento)|Admissao|DocumentoEmitido|Assinatura(Prova|Visto)|TecnicoAssinatura|Comissao|Comissao(Lancamento|Revisao)|Desempenho.*)$/],
  ["FINANCEIRO", /^(Conta(Receber|Pagar).*|PagamentoContaPagar|TransferenciaConta|Extrato(Importacao|Item)|Conciliacao|Medicao|MedicaoItem|DespesaCampo.*|FaturamentoContratoExecucao|PacoteContadorEnvio|CobrancaLembrete|CobrancaFrivo|NotaFrivo|PedidoCompra.*|CotacaoCompra.*)$/],
  ["ACESSOS", /^(EmpresaEvento|ExportacaoDados.*|EmpresaEncerramento|ConviteAcesso|TrocaEmailLogin|EmailLog|Push(Subscription|Envio)|AppMetrica|AppPrimeiroAcessoRegistro|SyncOperacao|IaUso|TecnicoPosicao|RotinaExecucao|RelatorioLink)$/],
  ["TECNICA", /^(Pmoc.*|Art|ArtItem|ArtEnvio|ArtRenovacao|LaudoQualidadeAr.*|OcorrenciaEvento)$/],
  ["CONTRATOS", /^(Contrato.*|AnexoContrato|ReajusteContrato|Orcamento.*|OsAceite|PedidoCliente.*|Projeto.*|Licitacao.*)$/],
  ["OS", /^(OrdemServico|Os[A-Z].*|Atividade.*|RelatorioOs.*|RelatorioEnvio|RelatorioPdf|ServicoAdicional|RespostaFormularioEquipamento|Formulario(Preenchimento|Resposta)|Checklist(Resposta|Preenchido|ItemPreenchido|Correcao|Diario)|RetornoProgramado.*|DocumentacaoEnvio.*|EquipamentoAlteracao.*)$/],
];
export const assuntoDe = (modelo: string): Assunto => POR_NOME.find(([, r]) => r.test(modelo))?.[0] ?? "CADASTROS";
