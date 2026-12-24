import { z } from "zod";

/**
 * PMOC — regras compartilhadas (tela e servidor; sem dependências de Node).
 *
 * Status exibido:
 * - RASCUNHO: enquanto não publicado (status gravado = RASCUNHO, manual);
 * - VIGENTE:  publicado e hoje ≤ data de expiração (o dia da expiração ainda vale);
 * - EXPIRADO: publicado e hoje > data de expiração.
 * Vigente/Expirado não são gravados: são calculados pela data, então nunca ficam
 * desatualizados (não depende de rotina agendada).
 *
 * Decisão D4 (Edione): o plano publicado segue o contrato ligado a ele, também calculado (nada gravado):
 * - PAUSADO:   contrato suspenso (e o plano ainda dentro da vigência);
 * - ENCERRADO: contrato cancelado ou encerrado;
 * - o contrato reativado devolve o plano a Vigente/Expirado pela data.
 */

export type StatusExibidoPmoc = "RASCUNHO" | "VIGENTE" | "EXPIRADO" | "PAUSADO" | "ENCERRADO";
export const DIAS_AVISO_VENCIMENTO = 30;

export const LABELS_STATUS_PMOC: Record<StatusExibidoPmoc, string> = {
  RASCUNHO: "Rascunho",
  VIGENTE: "Vigente",
  EXPIRADO: "Expirado",
  PAUSADO: "Pausado",
  ENCERRADO: "Encerrado",
};

/** O status do contrato que pausa o plano e os que o encerram (D4) */
export const CONTRATO_PAUSA_PMOC = ["SUSPENSO"] as const;
export const CONTRATO_ENCERRA_PMOC = ["CANCELADO", "ENCERRADO"] as const;
export type ContratoDoPmoc = { status?: string | null } | null | undefined;

/** O que o contrato faz com o plano: pausa, encerra ou nada (sem contrato ou contrato em outro status) */
export function efeitoDoContrato(contrato: ContratoDoPmoc): "PAUSADO" | "ENCERRADO" | null {
  const status = contrato?.status;
  if (!status) return null;
  if ((CONTRATO_ENCERRA_PMOC as readonly string[]).includes(status)) return "ENCERRADO";
  if ((CONTRATO_PAUSA_PMOC as readonly string[]).includes(status)) return "PAUSADO";
  return null;
}

/** O porquê, para o selo e o aviso: "contrato suspenso", "contrato cancelado"... */
export function motivoDoContrato(contrato: ContratoDoPmoc): string | null {
  if (!efeitoDoContrato(contrato)) return null;
  return `contrato ${contrato!.status === "SUSPENSO" ? "suspenso" : contrato!.status === "CANCELADO" ? "cancelado" : "encerrado"}`;
}

/** "YYYY-MM-DD" de hoje no fuso de Brasília (datas do PMOC são só data, sem hora). */
export function hojeISO(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

/** Data gravada como DATE (meia-noite UTC) → "YYYY-MM-DD", sem deslocar o dia pelo fuso. */
export function dataISO(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (typeof d === "string") return d.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export function dataBR(d: Date | string | null | undefined): string {
  const iso = dataISO(d);
  if (!iso) return "—";
  const [y, m, dia] = iso.split("-");
  return `${dia}/${m}/${y}`;
}

function diasEntre(deISO: string, ateISO: string): number {
  return Math.round((Date.parse(`${ateISO}T00:00:00Z`) - Date.parse(`${deISO}T00:00:00Z`)) / 864e5);
}

/**
 * `diasAviso`: com quantos dias de antecedência o plano vigente já conta como "vencendo" (padrão da empresa).
 * `contrato`: o contrato ligado ao plano (D4). Encerrado/cancelado vence a data; suspenso só pausa o plano ainda vigente.
 */
export function situacaoPmoc(
  p: { status: string; dataInicio: Date | string; dataExpiracao: Date | string; contrato?: ContratoDoPmoc },
  agora = new Date(), diasAviso = DIAS_AVISO_VENCIMENTO,
): {
  status: StatusExibidoPmoc; diasParaExpirar: number | null; vencendo: boolean; aIniciar: boolean;
} {
  if (p.status !== "PUBLICADO") return { status: "RASCUNHO", diasParaExpirar: null, vencendo: false, aIniciar: false };
  const hoje = hojeISO(agora);
  const fim = dataISO(p.dataExpiracao)!;
  const dias = diasEntre(hoje, fim);
  const efeito = efeitoDoContrato(p.contrato);
  if (efeito === "ENCERRADO") return { status: "ENCERRADO", diasParaExpirar: null, vencendo: false, aIniciar: false };
  if (dias < 0) return { status: "EXPIRADO", diasParaExpirar: dias, vencendo: false, aIniciar: false };
  if (efeito === "PAUSADO") return { status: "PAUSADO", diasParaExpirar: dias, vencendo: false, aIniciar: false };
  return { status: "VIGENTE", diasParaExpirar: dias, vencendo: dias <= diasAviso, aIniciar: diasEntre(hoje, dataISO(p.dataInicio)!) > 0 };
}

/** O contrato ligado não pausa nem encerra o plano (sem contrato também conta) */
const CONTRATO_NAO_MEXE = { OR: [{ contratoId: null }, { contrato: { status: { notIn: [...CONTRATO_PAUSA_PMOC, ...CONTRATO_ENCERRA_PMOC] } } }] };
const CONTRATO_NAO_ENCERRA = { OR: [{ contratoId: null }, { contrato: { status: { notIn: [...CONTRATO_ENCERRA_PMOC] } } }] };

/**
 * Filtro de status (lista) em SQL: Vigente/Expirado dependem da data de hoje. "VENCENDO" é o plano
 * vigente que expira em até `diasAviso` dias (o que o aviso de vencimento mostra).
 */
export function filtroStatusPmoc(status: string, agora = new Date(), diasAviso = DIAS_AVISO_VENCIMENTO): Record<string, unknown> | null {
  const hoje = new Date(`${hojeISO(agora)}T00:00:00Z`);
  if (status === "VENCENDO") {
    const limite = new Date(hoje); limite.setUTCDate(limite.getUTCDate() + diasAviso);
    return { status: "PUBLICADO", dataExpiracao: { gte: hoje, lte: limite }, AND: [CONTRATO_NAO_MEXE] };
  }
  if (status === "RASCUNHO") return { status: "RASCUNHO" };
  if (status === "VIGENTE") return { status: "PUBLICADO", dataExpiracao: { gte: hoje }, AND: [CONTRATO_NAO_MEXE] };
  if (status === "EXPIRADO") return { status: "PUBLICADO", dataExpiracao: { lt: hoje }, AND: [CONTRATO_NAO_ENCERRA] };
  if (status === "PAUSADO") return { status: "PUBLICADO", dataExpiracao: { gte: hoje }, contrato: { status: { in: [...CONTRATO_PAUSA_PMOC] } } };
  if (status === "ENCERRADO") return { status: "PUBLICADO", contrato: { status: { in: [...CONTRATO_ENCERRA_PMOC] } } };
  return null;
}

/** Os filtros da lista de PMOC lidos da URL (o resto é ignorado). */
export function lerFiltrosPmoc(sp: Record<string, string | string[] | undefined>) {
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] ?? "" : v ?? "");
  return { busca: um(sp.busca).trim(), status: um(sp.status), inativos: um(sp.inativos) === "1", atrasadas: um(sp.atrasadas) === "1", semRenovacao: um(sp.semRenovacao) === "1" };
}

/**
 * O `where` da lista de PMOC: empresa, situação (inclusive "vencendo em N dias") e a busca por
 * nome do plano, cliente ou local. Inativado (soft-delete) só entra com "Mostrar inativos".
 * Fora da página para a lista e o typeahead da busca filtrarem igual.
 */
export function wherePmoc(
  empresaId: string,
  f: { busca?: string; status?: string; inativos?: boolean },
  diasAviso = DIAS_AVISO_VENCIMENTO,
  agora = new Date(),
): Record<string, unknown> {
  const where: Record<string, unknown> = {
    empresaId,
    ...(f.inativos ? {} : { ativo: true }),
    ...(filtroStatusPmoc(f.status ?? "", agora, diasAviso) ?? {}),
  };
  const q = (f.busca ?? "").trim();
  if (q) {
    where.OR = [
      { nome: { contains: q, mode: "insensitive" } },
      { cliente: { nome: { contains: q, mode: "insensitive" } } },
      { cliente: { nomeFantasia: { contains: q, mode: "insensitive" } } },
      { unidade: { nome: { contains: q, mode: "insensitive" } } },
    ];
  }
  return where;
}

/** Texto técnico/legal padrão (editável em cada PMOC). */
export const DESCRICAO_PADRAO_PMOC = `Plano de Manutenção, Operação e Controle (PMOC) dos sistemas de climatização do estabelecimento identificado neste documento, elaborado para garantir a qualidade do ar interior, a segurança dos ocupantes e o bom desempenho dos equipamentos.

Base legal e normativa:
• Lei Federal nº 13.589/2018 — obriga edifícios de uso público e coletivo com ambientes climatizados artificialmente a manter um PMOC;
• Portaria nº 3.523/GM/MS, de 28 de agosto de 1998 — regulamento técnico de limpeza e manutenção dos sistemas de climatização;
• Resolução ANVISA RE nº 09/2003 — padrões referenciais de qualidade do ar interior;
• ABNT NBR 13971 — sistemas de refrigeração, condicionamento de ar, ventilação e aquecimento: manutenção programada;
• ABNT NBR 16401 — instalações de ar-condicionado: projetos, conforto térmico e qualidade do ar interior.

O plano contempla a relação dos equipamentos cobertos, a periodicidade das atividades de manutenção, operação e controle, o registro das execuções e as recomendações para correção de não conformidades, sob a responsabilidade do Responsável Técnico habilitado indicado, com a respectiva Anotação de Responsabilidade Técnica (ART).`;

/* ───────── Validação (POST/PUT) ───────── */
const texto = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const dataStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.");
export const TIPOS_ART = ["application/pdf", "image/jpeg", "image/png"] as const;
/**
 * 3 MB: o arquivo viaja em base64 dentro do pedido (4 MB de texto), e a hospedagem recusa pedidos
 * acima de 4,5 MB. Também é o que cabe, junto do documento, na resposta do PDF. Foto de ART é
 * reduzida na tela antes de enviar; PDF maior que isso precisa ser exportado em tamanho menor.
 */
export const TAMANHO_MAX_ART = 3 * 1024 * 1024;

/** Id opcional que, AUSENTE, mantém o valor salvo (undefined); vazio vira null */
const idMantido = z.string().nullable().optional().transform((v) => (v === undefined ? undefined : v || null));

export const pmocSchema = z.object({
  nome: z.string().trim().min(3, "Informe o nome do PMOC (mín. 3 caracteres).").max(150),
  descricao: z.string().max(20_000).optional().nullable(),
  clienteId: z.string().min(1, "Selecione o cliente."),
  unidadeId: z.string().min(1, "Selecione o local."),
  dataInicio: dataStr,
  dataExpiracao: dataStr,
  status: z.enum(["RASCUNHO", "PUBLICADO"]).default("RASCUNHO"),
  responsavelTecnicoId: z.string().optional().nullable().transform((v) => v || null),
  rtNome: texto(150),
  rtCrea: texto(50),
  artNumero: texto(60),
  /** Anotações 01/12 (D): a ART do cadastro único (undefined = mantém; o arquivo vem dela) */
  artId: z.string().optional().nullable(),
  // Arquivo da ART: data URL para trocar; `removerArt: true` para tirar; ausente = mantém
  artArquivo: z.string().optional().nullable(),
  artArquivoNome: z.string().max(200).optional().nullable(),
  removerArt: z.boolean().optional(),
  /**
   * PMOC B-1: quem executa as OS do cronograma (técnico OU equipe, opcional) e o contrato ligado (opcional).
   * Ausente = fica o que estava; vazio = sem.
   */
  tecnicoPadraoId: idMantido,
  equipePadraoId: idMantido,
  contratoId: idMantido,
}).refine((d) => d.dataExpiracao > d.dataInicio, { message: "A data de expiração deve ser depois da data de início.", path: ["dataExpiracao"] })
  .refine((d) => !(d.tecnicoPadraoId && d.equipePadraoId), { message: "Escolha um técnico OU uma equipe, não os dois.", path: ["executorPadrao"] });

export type PmocInput = z.infer<typeof pmocSchema>;

/**
 * O equipamento CONTA no plano? Ativo e numa unidade do MESMO cliente do plano. O vínculo com o plano fica
 * (nada é apagado), mas o equipamento inativado, ou levado para a unidade de outro cliente depois de entrar,
 * deixa de contar: não gera OS, não entra no documento nem na renovação/cópia, e não conta para publicar.
 * A regra única (cronograma, documento, renovação, cópia, publicação, lista e editor).
 */
export type SituacaoNoPlano = "COBERTO" | "INATIVO" | "OUTRO_CLIENTE";
export function situacaoNoPlano(e: { ativo: boolean; unidade: { clienteId?: string | null } | null }, clienteId: string): SituacaoNoPlano {
  // Sem o cliente da unidade (dado que não veio), não acusa: só o que se sabe que é de outro cliente
  if (e.unidade?.clienteId && e.unidade.clienteId !== clienteId) return "OUTRO_CLIENTE";
  return e.ativo ? "COBERTO" : "INATIVO";
}
export const cobertoPeloPlano = (e: { ativo: boolean; unidade: { clienteId?: string | null } | null }, clienteId: string) =>
  situacaoNoPlano(e, clienteId) === "COBERTO";
/** Os locais que o plano cobre, o do plano primeiro e os outros em ordem (o plano de vários locais é gravado num só) */
export function locaisDoPlano(p: { clienteId: string; unidadeId: string; unidade: { nome: string }; equipamentos: { equipamento: { ativo: boolean; unidadeId: string; unidade?: { nome: string; clienteId?: string | null } | null } }[] }): string[] {
  const outros = new Map<string, string>();
  for (const { equipamento: e } of p.equipamentos) if (e.unidade && e.unidadeId !== p.unidadeId && cobertoPeloPlano({ ativo: e.ativo, unidade: e.unidade }, p.clienteId)) outros.set(e.unidadeId, e.unidade.nome);
  return [p.unidade.nome, ...[...outros.values()].sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }))];
}
/** Os locais com equipamento coberto, para o documento de cada um (lib/pmoc-local): o do plano primeiro e os outros em ordem */
export function locaisComEquipamento(p: Parameters<typeof locaisDoPlano>[0]): { id: string; nome: string }[] {
  const locais = new Map<string, string>();
  for (const { equipamento: e } of p.equipamentos) if (e.unidade && cobertoPeloPlano({ ativo: e.ativo, unidade: e.unidade }, p.clienteId)) locais.set(e.unidadeId, e.unidade.nome);
  return [...locais].map(([id, nome]) => ({ id, nome })).sort((a, b) => Number(b.id === p.unidadeId) - Number(a.id === p.unidadeId) || a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
}
/** "Unidade Centro", "Unidade Centro e Ginásio", "Unidade Centro e mais 11 locais" */
export const resumoDosLocais = (nomes: string[]) =>
  nomes.length <= 3 ? (nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : nomes[0] ?? "") : `${nomes[0]} e mais ${nomes.length - 1} locais`;
export const contarCobertos = (lista: { ativo: boolean; unidade: { clienteId?: string | null } | null }[], clienteId: string) =>
  lista.filter((e) => cobertoPeloPlano(e, clienteId)).length;

/** O que falta para publicar (vazio = pode publicar). Usado na tela e no servidor. */
export function pendenciasPublicacao(d: { rtNome?: string | null; rtCrea?: string | null; artNumero?: string | null }, totalEquipamentos: number): string[] {
  const p: string[] = [];
  if (!d.rtNome?.trim()) p.push("nome do Responsável Técnico");
  if (!d.rtCrea?.trim()) p.push("registro (CREA/CFT/CRT) do Responsável Técnico");
  if (!d.artNumero?.trim()) p.push("número da ART");
  if (totalEquipamentos < 1) p.push("pelo menos 1 equipamento coberto");
  return p;
}

/**
 * O que falta para publicar, NO CAMPO (padrão de erro no campo): RT, CREA e ART marcam o próprio campo; a falta
 * de equipamento não é campo da identificação e fica na faixa, dizendo onde resolver. `geral` também leva a frase
 * inteira de sempre quando só falta o equipamento. Usado na tela e no servidor.
 */
export function errosPublicacao(d: { rtNome?: string | null; rtCrea?: string | null; artNumero?: string | null }, totalEquipamentos: number): { campos: Record<string, string>; geral: string | null } {
  const campos: Record<string, string> = {};
  if (!d.rtNome?.trim()) campos.rtNome = "Para publicar, informe o nome do Responsável Técnico.";
  if (!d.rtCrea?.trim()) campos.rtCrea = "Para publicar, informe o registro (CREA/CFT/CRT) do Responsável Técnico.";
  if (!d.artNumero?.trim()) campos.artNumero = "Para publicar, informe o número da ART.";
  const geral = totalEquipamentos < 1 ? "Para publicar, inclua pelo menos 1 equipamento coberto (aba Equipamentos AVAC)." : null;
  return { campos, geral };
}

/** Datas DATE vindas do banco/API → "YYYY-MM-DD" (formato do editor). Pode rodar no servidor e no cliente. */
export function serializarPmoc<T>(d: any): T {
  return { ...d, dataInicio: String(d.dataInicio).slice(0, 10), dataExpiracao: String(d.dataExpiracao).slice(0, 10) } as T;
}
