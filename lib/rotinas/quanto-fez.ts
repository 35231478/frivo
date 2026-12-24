/**
 * O que a rodada fez, em uma linha, para a tela do dono do Frivo (/admin/rotinas): soma os números que a rotina devolveu
 * (rotina_execucoes.resumo) com o nome de cada coisa. Número sem nome aqui não aparece; tudo zerado: "Nada a fazer".
 */
import type { IdRotina } from "@/lib/rotinas/catalogo";

type Nome = readonly [um: string, varios: string];
const EMAIL: Nome = ["e-mail enviado", "e-mails enviados"];
const FALHA: Nome = ["falha", "falhas"];

const FEZ: Partial<Record<IdRotina, Record<string, Nome>>> = {
  "notas-recebidas": { novas: ["nota nova", "notas novas"], comErro: ["empresa com erro", "empresas com erro"] },
  "fiscal-reconciliar": { consultadas: ["nota consultada", "notas consultadas"], retomadas: ["nota retomada", "notas retomadas"], cancelamentos: ["cancelamento conferido", "cancelamentos conferidos"], falhas: FALHA },
  assinaturas: {
    faturas: ["fatura conferida", "faturas conferidas"], notasLidas: ["nota conferida", "notas conferidas"], avisosEnviados: EMAIL,
    descontosAvisados: ["fim de desconto avisado", "fins de desconto avisados"], descontosEncerrados: ["desconto encerrado", "descontos encerrados"],
    reajustesAvisados: ["reajuste avisado", "reajustes avisados"], reajustesAplicados: ["reajuste aplicado", "reajustes aplicados"],
    falhas: FALHA, notasFalhas: FALHA, falhasDesconto: FALHA, falhasReajuste: FALHA,
  },
  "email-lembretes": { enviados: EMAIL },
  "relatorios-em-espera": { enviados: ["relatório enviado", "relatórios enviados"] },
  "relatorios-agendados": { enviados: ["relatório enviado", "relatórios enviados"], parciais: ["envio parcial", "envios parciais"], falhas: FALHA, faltam: ["na fila", "na fila"] },
  "faturar-contratos": {
    previsoes: ["previsão gerada", "previsões geradas"], contas: ["conta a pagar gerada", "contas a pagar geradas"], processadas: ["faturamento processado", "faturamentos processados"],
    enviados: EMAIL, faturarMes: ["Faturar o mês feito", "Faturar o mês feitos"], falhas: FALHA,
  },
  municipios: { inseridos: ["município incluído", "municípios incluídos"] },
  ocorrencias: { etapas: ["aviso de prazo", "avisos de prazo"], escalonadas: ["escalonada", "escalonadas"], lembretes: ["lembrete", "lembretes"], resumos: ["resumo enviado", "resumos enviados"] },
  "lembretes-pedido": { enviados: EMAIL, erros: FALHA },
  "orcamentos-a-fazer": { novas: ["aviso de pendência nova", "avisos de pendência nova"], vencidas: ["aviso de prazo vencido", "avisos de prazo vencido"] },
  arts: { enviados: ["e-mail ao responsável técnico", "e-mails ao responsável técnico"], escritorio: ["aviso ao escritório", "avisos ao escritório"], falhas: FALHA, erros: ["empresa com erro", "empresas com erro"] },
  "conferir-boletos": { total: ["boleto conferido", "boletos conferidos"], pagos: ["pago", "pagos"], cancelados: ["cancelado", "cancelados"], erros: ["consulta com erro", "consultas com erro"], semTempo: ["empresa sem tempo", "empresas sem tempo"] },
  "boletos-pendentes": { vistos: ["pedido visto", "pedidos vistos"], emitidos: ["emitido", "emitidos"], esperando: ["em espera", "em espera"], recusados: ["recusado", "recusados"], erros: FALHA },
  "regua-cobranca": { enviados: ["mensagem enviada", "mensagens enviadas"], semDestinatario: ["sem destinatário", "sem destinatário"], falhas: FALHA },
  "emails-devolvidos": { conferidos: ["e-mail conferido", "e-mails conferidos"], devolvidos: ["devolvido", "devolvidos"], semAcesso: ["empresa com chave só de envio", "empresas com chave só de envio"] },
  push: { esquecidas: ["atividade esquecida", "atividades esquecidas"] },
  "compras-recorrentes": { geradas: ["pedido gerado", "pedidos gerados"], erros: FALHA },
  "resumo-financeiro": { enviados: EMAIL, noCelular: ["aviso no celular", "avisos no celular"] },
  "ia-autonomia": { criadas: ["OS criada", "OS criadas"], puladas: ["pulada", "puladas"] },
  "resumo-manha": { enviados: ["resumo enviado", "resumos enviados"], falhas: FALHA, simulados: ["simulado", "simulados"] },
  encerramentos: { avisados: ["empresa avisada", "empresas avisadas"], listados: ["empresa listada", "empresas listadas"], semEmail: ["sem e-mail", "sem e-mail"] },
};

function somar(v: unknown, nomes: Record<string, Nome>, total: Map<string, number>) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return;
  for (const [k, x] of Object.entries(v)) {
    const n = typeof x === "number" ? x : Array.isArray(x) ? x.length : null;
    if (n === null) somar(x, nomes, total);
    else if (nomes[k]) total.set(k, (total.get(k) ?? 0) + n);
  }
}

/** `resumo` = a coluna da rodada. null: a rodada não devolveu resultado (parou, pulou ou deu erro) */
export function quantoFez(id: IdRotina, resumo: unknown): string | null {
  const resultado = (resumo as { resultado?: unknown } | null)?.resultado;
  if (!resultado || typeof resultado !== "object") return null;
  const nomes = FEZ[id] ?? {};
  const total = new Map<string, number>();
  somar(resultado, nomes, total);
  // Chaves com o mesmo nome (as falhas de cada passo) somam numa parte só, na ordem da lista
  const partes = new Map<Nome, number>();
  for (const [k, nome] of Object.entries(nomes)) if (total.get(k)) partes.set(nome, (partes.get(nome) ?? 0) + total.get(k)!);
  if (!partes.size) return "Nada a fazer";
  return [...partes].map(([nome, n]) => `${n} ${n === 1 ? nome[0] : nome[1]}`).join(" · ");
}
