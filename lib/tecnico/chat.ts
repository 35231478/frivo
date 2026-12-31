/**
 * CHAT-1 no APP DO TÉCNICO — regras PURAS da tela Chat (o aparelho e os testes). O técnico tem UMA conversa, com o
 * "Escritório" (qualquer pessoa do escritório com permissão lê e responde; o balão diz quem). Cada mensagem leva a OS
 * dela (ou nenhuma): a etiqueta discreta mostra a OS quando ela muda; o seletor de 1 toque escolhe a OS da próxima.
 * As regras do chat em si (estado do balão, junção com a fila, etiqueta, OS padrão) moram em lib/chat/regras; aqui fica
 * só o que é do aparelho:
 *  - as mensagens que ainda estão na FILA (escritas aqui, sem confirmação do servidor) viram balões, com a OS certa;
 *  - qual OS o seletor mostra e por qual atividade a mensagem sobe (sem OS: SEM_OS);
 *  - quando o tempo real pede recarregar a conversa;
 *  - o contador da barra inferior.
 */
import { estadoDaOpcao, marcaValida, ordenarOsDoSeletor, type EstadoOsChat, type OsDoDia } from "@/lib/chat/regras";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { refParaCitacao, type ComentarioTela } from "@/lib/tecnico/comentarios";
import { acharCitada } from "@/lib/chat/regras";
import type { EquipamentoFotoTela } from "@/lib/chat/equipamento-foto";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";
import type { IdentidadeConversa } from "@/lib/chat/identidade";
import {
  membroDaChave, MSG_FORA_DA_EQUIPE, MSG_NAO_ATENDE, MSG_SEM_ENCARREGADO, MSG_SETOR_INATIVO, MSG_SETOR_NAO_ENCONTRADO, osDaChave, setorDaChave,
  type AvisoTransferencia, type ChaveConversa, type ConversaDoApp,
} from "@/lib/chat/canais";

/** GET /api/tecnico/conversas */
export interface RespostaConversa {
  /** CHAT-1.3: o nome e a imagem da conversa (ausente na guardada de antes) */
  conversa?: IdentidadeConversa;
  mensagens: ComentarioTela[]; osDoDia: OsDoDia[]; osPadrao: string | null;
  /** A atividade do técnico nas OS da conversa que não são do dia (responder herda a OS da citada) */
  atividadesDasOs?: OsDoDia[];
  /** CHAT-1.1: por OS, os equipamentos (a foto se vincula a um deles) e o da atividade em andamento dele */
  equipamentosDasOs?: EquipamentosDasOsTela;
  /** CHAT-2: a lista curta das conversas dele (com as não lidas) */
  conversas?: ConversaDoApp[];
  /** CHAT-2 (PR B): os avisos de transferência desta conversa e o setor inativo (só leitura) */
  avisos?: AvisoTransferencia[];
  somenteLeitura?: boolean;
  /** A26: na conversa da OS, a atividade dele na OS por onde a mensagem vai na fila */
  atividadeId?: string;
}
export type EquipamentosDasOsTela = Record<string, { equipamentos: EquipamentoFotoTela[]; emAndamento: string | null }>;
/** A OS como a etiqueta mostra */
export type OsEtiqueta = NonNullable<ComentarioTela["os"]>;

export const URL_CONVERSA_APP = "/api/tecnico/conversas";
/** A conversa desde uma mensagem antiga (a citada que o técnico quer ver) */
export const urlConversaAte = (id: string | null) => (id ? `${URL_CONVERSA_APP}?ate=${encodeURIComponent(id)}` : URL_CONVERSA_APP);
/** A foto inteira (ao ampliar) */
export const urlFotoApp = (fotoId: string) => `${URL_CONVERSA_APP}/fotos/${encodeURIComponent(fotoId)}`;

/** A chave no banco do aparelho (`dados`): a conversa guardada para ler sem sinal */
export const CHAVE_CONVERSA = "conversas" as const;

/* ───────── CHAT-2: as conversas do app (a principal, "Meu encarregado" e, para o líder, as da equipe) ───────── */

/** A lista curta, sem ler nenhuma conversa */
export const URL_LISTA_CONVERSAS = `${URL_CONVERSA_APP}?lista=1`;
/** A lista guardada no aparelho (abre sem sinal; sem ela, a tela de sempre) */
export const CHAVE_LISTA_CONVERSAS = "conversas:lista" as const;

/** O endereço de uma conversa (desde uma mensagem antiga, se pedida) */
export function urlDaConversa(chave: ChaveConversa, ate: string | null): string {
  if (chave === "principal") return urlConversaAte(ate);
  return `${URL_CONVERSA_APP}?c=${encodeURIComponent(chave)}${ate ? `&ate=${encodeURIComponent(ate)}` : ""}`;
}
/** Cada conversa guardada à parte no aparelho (a principal na chave de sempre: a guardada de antes continua valendo) */
export const chaveNoAparelho = (chave: ChaveConversa) => (chave === "principal" ? CHAVE_CONVERSA : `conversas:${chave}` as const);

/** A lista só aparece quando há mais que a principal: sem encarregado nem equipe, a tela de sempre */
export const temLista = (conversas: readonly ConversaDoApp[] | null | undefined) => (conversas?.length ?? 0) > 1;

export function listaValida(x: unknown): x is { conversas: ConversaDoApp[] } {
  const r = x as { conversas?: unknown };
  return !!r && typeof r === "object" && Array.isArray(r.conversas);
}

/**
 * As mensagens da fila que são DESTA conversa: a principal leva as de sempre (sem canal); "Meu encarregado", as do
 * técnico para o encarregado; a de um membro (o líder), as que o líder escreveu para ele. Uma nunca aparece na outra.
 */
export function filaDaConversa(fila: OperacaoFila[], chave: ChaveConversa): OperacaoFila[] {
  const membro = membroDaChave(chave);
  const setor = setorDaChave(chave);
  return fila.filter((o) => {
    if (o.tipo !== "comentario") return true;
    const d = o.dados;
    if (chave === "principal") return !d.canal;
    if (setor) return d.canal === "SETOR" && d.setorId === setor;
    // A26: a conversa da OS (a fila vai pela atividade dele na OS: `atividadeId` da resposta)
    if (osDaChave(chave)) return d.canal === "OS";
    return d.canal === "ENCARREGADO" && (d.paraUsuarioId ?? null) === membro;
  });
}

/** O que a mensagem leva a mais para a conversa certa (a principal: nada — exatamente como sempre) */
export function destinoDoEnvio(chave: ChaveConversa): { canal?: "ENCARREGADO" | "SETOR" | "OS"; paraUsuarioId?: string; setorId?: string } {
  if (chave === "principal") return {};
  // A26: a conversa da OS é de todos (sem destinatário); a op vai com a atividade dele na OS
  if (osDaChave(chave)) return { canal: "OS" };
  const setor = setorDaChave(chave);
  if (setor) return { canal: "SETOR", setorId: setor };
  const membro = membroDaChave(chave);
  return { canal: "ENCARREGADO", ...(membro && { paraUsuarioId: membro }) };
}

/** "Escreva para o líder da equipe" / "Escreva para Diego Fictício" (o líder, na conversa de um membro) */
export const placeholderEncarregado = (chave: ChaveConversa, nome: string) => (chave === "encarregado" ? "Escreva para o líder da equipe" : `Escreva para ${nome}`);

/** As iniciais (o avatar de quem não tem foto) */
export function iniciais(nome: string): string {
  const p = nome.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

/** g4-08: curto (a conversa ainda não foi aberta neste aparelho) */
export const MSG_CONVERSA_SEM_SINAL = "Sem sinal. As mensagens aparecem quando o sinal voltar.";

/** A resposta é a da conversa (e não um erro, ou a lista do desenho antigo guardada com a mesma chave)? */
export function conversaValida(x: unknown): x is RespostaConversa {
  const r = x as RespostaConversa;
  return !!r && typeof r === "object" && Array.isArray(r.mensagens) && Array.isArray(r.osDoDia);
}

/** Sem "Exibir dados do cliente" (config do app), o nome do cliente não aparece (a guardada de antes também não). */
export function semCliente(r: RespostaConversa, exibir: boolean): RespostaConversa {
  if (exibir) return r;
  return {
    ...r,
    // A28/A29: a unidade (o local) também é dado do cliente
    mensagens: r.mensagens.map((m) => (m.os?.cliente || m.os?.local ? { ...m, os: { ...m.os, cliente: "", local: "" } } : m)),
    osDoDia: r.osDoDia.map((o) => (o.cliente || o.local ? { ...o, cliente: "", local: "" } : o)),
    ...(r.atividadesDasOs && { atividadesDasOs: r.atividadesDasOs.map((o) => (o.cliente || o.local ? { ...o, cliente: "", local: "" } : o)) }),
  };
}

/**
 * De que OS é cada atividade do técnico (a fila do aparelho é por atividade): as OS do dia e os retratos guardados
 * no aparelho (a mensagem escrita dentro de uma OS de outro dia). SEM_OS não entra: é "sem OS".
 */
export function mapaDeAtividades(osDoDia: readonly OsDoDia[], retratos: readonly { atividadeId: string; osId: string; osNumero: string; cliente: string; local?: string }[] = []): Map<string, OsEtiqueta> {
  const m = new Map<string, OsEtiqueta>();
  // VO-27: o local vai junto — a mensagem ainda na fila mostra o mesmo título do trecho que terá depois de enviada
  for (const r of retratos) m.set(r.atividadeId, { id: r.osId, numero: r.osNumero, cliente: r.cliente, ...(r.local && { local: r.local }) });
  for (const o of osDoDia) if (o.atividadeId) m.set(o.atividadeId, { id: o.osId, numero: o.numero, cliente: o.cliente, ...(o.local && { local: o.local }) });
  return m;
}

/** A atividade dele numa OS (abrir a execução pela etiqueta): a do dia primeiro; senão a de um retrato guardado. */
export function atividadeDaOs(osId: string, osDoDia: readonly OsDoDia[], atividades: ReadonlyMap<string, OsEtiqueta> = new Map()): string | null {
  const doDia = osDoDia.find((o) => o.osId === osId)?.atividadeId;
  if (doDia) return doDia;
  for (const [a, os] of atividades) if (os.id === osId) return a;
  return null;
}

/**
 * As mensagens que ainda estão na fila do aparelho (toda operação "comentario": da tela Chat, de dentro da OS, com ou
 * sem OS): pendente = "Enviando…"; recusada pelo servidor = "Não enviada", com o motivo. A etiqueta da OS vem da
 * atividade (SEM_OS = sem OS). A já confirmada (estado "enviada") continua como pendente até a conversa do servidor
 * trazê-la — `juntarComFila` tira a repetida.
 */
export function mensagensDaFila(fila: OperacaoFila[], atividades: ReadonlyMap<string, OsEtiqueta>, autor: string, equipamentos: EquipamentosDasOsTela = {}): ComentarioTela[] {
  return fila.flatMap((o): ComentarioTela[] => {
    if (o.tipo !== "comentario") return [];
    const d = o.dados;
    const recusada = o.estado === "erro";
    const falhou = recusada ? motivoDaRecusa(o.status ?? null, o.erro ?? null, o.atividadeId !== SEM_OS) : null;
    const os = o.atividadeId === SEM_OS ? null : atividades.get(o.atividadeId) ?? (o.osNumero ? { id: "", numero: o.osNumero, cliente: "" } : null);
    // O equipamento que o técnico escolheu para a foto aparece já (o automático, quando o servidor confirmar)
    const escolhido = d.equipamentoId && os ? equipamentos[os.id]?.equipamentos.find((e) => e.id === d.equipamentoId) ?? null : null;
    return [{
      id: null, clientId: d.clientId, texto: (d.texto ?? "").trim(), autor, origem: "APP", criadoEm: o.criadoEm, meu: true,
      pendente: !falhou, falhou, os,
      // `comOs`: ela foi para uma OS (mesmo que a OS já não esteja nas do dia — ex.: cancelada — e a etiqueta não a ache)
      ...(recusada && o.seq != null && { recusa: { seq: o.seq, status: o.status ?? null, comOs: o.atividadeId !== SEM_OS } }),
      ...(d.miniatura && { foto: { id: null, miniatura: d.miniatura, equipamento: escolhido, origemEquipamento: escolhido ? "ESCOLHA" as const : null } }),
      ...(d.respostaA && { respostaA: refParaCitacao(d.respostaA) }),
    }];
  });
}

/**
 * CHAT-1.1: as correções do equipamento da foto que ainda estão na fila valem na tela já (a última de cada foto). A
 * recusada não vale: a foto fica como o servidor tem.
 */
export function aplicarCorrecoesDaFila(mensagens: ComentarioTela[], fila: OperacaoFila[], equipamentos: EquipamentosDasOsTela = {}): ComentarioTela[] {
  const correcoes = fila.filter((o) => o.tipo === "fotoChatEquipamento" && o.estado !== "erro");
  if (!correcoes.length) return mensagens;
  return mensagens.map((m) => {
    if (!m.foto || !m.os) return m;
    const c = [...correcoes].reverse().find((o) => o.tipo === "fotoChatEquipamento" && !!acharCitada([m], { id: o.dados.comentario.id ?? null, clientId: o.dados.comentario.clientId ?? null }));
    if (!c || c.tipo !== "fotoChatEquipamento") return m;
    const equipamento = c.dados.equipamentoId ? equipamentos[m.os.id]?.equipamentos.find((e) => e.id === c.dados.equipamentoId) ?? null : null;
    return { ...m, foto: { ...m.foto, equipamento, origemEquipamento: "CORRIGIDO" } };
  });
}

/**
 * O PORQUÊ da mensagem recusada, em português, no balão (antes ficava só "Não enviada", com o motivo escondido numa dica
 * que o celular não mostra). Recusa de regra é definitiva: o texto já diz o que fazer.
 */
export const MSG_OS_NAO_E_SUA = "Esta OS é de outro colaborador.";
export function motivoDaRecusa(status: number | null, erro: string | null, comOs: boolean): string {
  // Varredura do chat: a recusa da CONVERSA (sem encarregado, fora da equipe, setor sumido ou inativo) fala por si — antes,
  // todo 403 virava "Esta OS não está atribuída…" e todo 404 "OS não encontrada", mesmo sem OS
  if (MOTIVOS_DA_CONVERSA.includes((erro ?? "").trim())) return (erro ?? "").trim();
  const saida = comOs ? " Envie sem OS ou troque a OS." : "";
  // g4-10: curto; as saídas (Enviar sem OS, Trocar a OS) são os botões logo abaixo
  if (status === 403) return MSG_OS_NAO_E_SUA;
  if (status === 404) return `OS não encontrada.${saida}`;
  if (status === 409 && /cancelad/i.test(erro ?? "")) return `OS cancelada: não recebe mais mensagens.${saida}`;
  return (erro ?? "").trim() || "O escritório não recebeu. Tente de novo.";
}

/** As recusas que são da conversa, não da OS (o texto do servidor já diz o que houve) */
const MOTIVOS_DA_CONVERSA: readonly string[] = [MSG_SEM_ENCARREGADO, MSG_FORA_DA_EQUIPE, MSG_SETOR_NAO_ENCONTRADO, MSG_SETOR_INATIVO, MSG_NAO_ATENDE];

/** O tamanho do começo do texto no rótulo da gravação (Perfil › Sincronização) */
export const INICIO_TEXTO = 40;

/**
 * Como a mensagem do chat aparece na lista de gravações (Perfil › Sincronização), em duas linhas (g4-12: sem a
 * corrente com "·"): o título "Mensagem do chat — OS-4440" (sem OS, "Sem OS"), como as outras gravações, e embaixo o
 * começo do texto ("“Opa”", ou "Foto"), para a pessoa saber QUAL é. A OS: a guardada com ela; senão a do retrato no aparelho.
 */
export function rotuloMensagemDaFila(o: Pick<OperacaoFila, "atividadeId" | "osNumero"> & { dados: { texto?: string; foto?: string } }, osDoRetrato?: string): { titulo: string; trecho: string } {
  const os = o.atividadeId === SEM_OS ? "Sem OS" : o.osNumero || osDoRetrato || null;
  const t = (o.dados.texto ?? "").trim().replace(/\s+/g, " ");
  const trecho = t ? `“${t.length > INICIO_TEXTO ? `${t.slice(0, INICIO_TEXTO - 1).trimEnd()}…` : t}”` : o.dados.foto ? "Foto" : "";
  return { titulo: ["Mensagem do chat", os].filter(Boolean).join(" — "), trecho };
}

/** clientIds que o servidor já confirmou (estado "enviada") e a conversa baixada ainda não tem: hora de recarregar. */
export function confirmadasForaDaConversa(fila: OperacaoFila[], servidor: ComentarioTela[]): string[] {
  const ja = new Set(servidor.map((m) => m.clientId).filter(Boolean));
  return fila.flatMap((o) => (o.tipo === "comentario" && o.estado === "enviada" && !ja.has(o.dados.clientId) ? [o.dados.clientId] : []));
}

/**
 * As mensagens que estavam na fila e saíram dela sem a conversa baixada ainda tê-las: o servidor confirmou e a fila as
 * tirou (com OS, o retrato novo da atividade; sem OS, na hora), ou o técnico descartou a recusada. Pede recarregar a
 * conversa; até lá, a que estava "Enviando…" segue na tela (a recusada que saiu não: pode ter sido descartada).
 */
/** N5: o toque em "Cancelar envio" chegou tarde — a mensagem já subiu (ou está subindo agora) */
export const MSG_MENSAGEM_JA_FOI = "Esta mensagem já foi enviada: não dá mais para cancelar.";

/**
 * N5: a gravação da mensagem que ainda espera para subir (pendente; a recusada tem o "Descartar" dela). null = já
 * subiu (ou saiu da fila): não se cancela mais. Quem tira da fila é o motor (retirarPendentes), que confere também o
 * lote em envio.
 */
export function mensagemPendenteNaFila(fila: readonly OperacaoFila[], clientId: string): OperacaoFila | null {
  return fila.find((o) => o.tipo === "comentario" && o.estado === "pendente" && o.dados.clientId === clientId) ?? null;
}

export function mensagensSumidas(antes: ComentarioTela[], agora: ComentarioTela[], servidor: ComentarioTela[]): ComentarioTela[] {
  const ficam = new Set([...agora, ...servidor].map((m) => m.clientId).filter(Boolean));
  return antes.filter((m) => !!m.clientId && !ficam.has(m.clientId));
}

/**
 * A OS que o seletor mostra: a escolha do técnico (fica depois de enviar); sem escolha, a OS padrão do servidor. Só
 * vale OS do dia (é por ela que a mensagem sobe); fora disso, "Sem OS" (null).
 */
export function osDoSeletor(escolha: string | null | undefined, osPadrao: string | null | undefined, osDoDia: readonly OsDoDia[]): string | null {
  const v = escolha === undefined ? osPadrao ?? null : escolha;
  return v && osDoDia.some((o) => o.osId === v && o.atividadeId) ? v : null;
}

/**
 * As opções do seletor: as OS do dia e, respondendo uma mensagem de OUTRA OS, a dela (a resposta herda a OS da citada)
 * — quando o técnico tem atividade nela (a do dia, a guardada no aparelho ou a que veio com a conversa). Sem atividade
 * dele naquela OS, a resposta vai sem OS (a fila sobe pela atividade).
 */
export function opcoesDoSeletor(osDoDia: readonly OsDoDia[], herdada: OsEtiqueta | null | undefined, atividades: ReadonlyMap<string, OsEtiqueta>, origem?: OsEtiqueta | null): OsDoDia[] {
  const lista = [...osDoDia];
  // A29: aberto de dentro de uma OS de outro dia, ela entra também (é a escolhida)
  for (const os of [origem, herdada]) {
    if (!os || lista.some((o) => o.osId === os.id)) continue;
    const atividadeId = atividadeDaOs(os.id, osDoDia, atividades);
    if (atividadeId) lista.push({ osId: os.id, numero: os.numero, cliente: os.cliente, ...(os.local && { local: os.local }), emAndamento: false, atividadeId });
  }
  return lista;
}

/**
 * A29: aberto de dentro de uma OS (`a` = a atividade de lá), ela já vem escolhida no seletor — pela OS daquela
 * atividade (a do dia ou a de um retrato guardado no aparelho). Sem atividade conhecida: null (vale a OS padrão).
 */
export function osDaOrigem(a: string | null | undefined, osDoDia: readonly OsDoDia[], atividades: ReadonlyMap<string, OsEtiqueta>): OsEtiqueta | null {
  if (!a) return null;
  const doDia = osDoDia.find((o) => o.atividadeId === a);
  if (doDia) return { id: doDia.osId, numero: doDia.numero, cliente: doDia.cliente, ...(doDia.local && { local: doDia.local }) };
  return atividades.get(a) ?? null;
}

/**
 * D2: o estado REAL de cada OS do seletor no aparelho — o que o servidor mandou com o que a fila ainda não subiu
 * (iniciar, pausar, retomar, concluir). Pausou sem sinal: "Pausada" na hora, nunca "em andamento". O ponto de "em
 * andamento" fica em uma OS só: a do servidor se seguir em andamento; senão a última iniciada ou retomada aqui. Na
 * ordem da A29.
 */
export function estadoComFila(osDoDia: readonly OsDoDia[], fila: readonly OperacaoFila[]): OsDoDia[] {
  const porAtividade = new Map<string, OsDoDia>();
  for (const o of osDoDia) if (o.atividadeId) porAtividade.set(o.atividadeId, o);
  const estado = new Map<string, EstadoOsChat>(osDoDia.map((o) => [o.osId, estadoDaOpcao(o)]));
  let ultimaRetomada: string | null = null;
  for (const op of [...fila].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))) {
    const o = op.estado === "erro" ? undefined : porAtividade.get(op.atividadeId);
    if (!o) continue;
    const antes = estado.get(o.osId)!;
    if (op.tipo === "iniciar" && antes === "A_FAZER") { estado.set(o.osId, "EM_ANDAMENTO"); ultimaRetomada = o.osId; }
    else if (op.tipo === "pausar" && antes === "EM_ANDAMENTO") estado.set(o.osId, "PAUSADA");
    else if (op.tipo === "retomar" && antes === "PAUSADA") { estado.set(o.osId, "EM_ANDAMENTO"); ultimaRetomada = o.osId; }
    else if (op.tipo === "concluir" || op.tipo === "naoConcluida") estado.set(o.osId, "CONCLUIDA");
  }
  const doServidor = osDoDia.find((o) => o.emAndamento && estado.get(o.osId) === "EM_ANDAMENTO")?.osId;
  const ponto = doServidor ?? (ultimaRetomada && estado.get(ultimaRetomada) === "EM_ANDAMENTO" ? ultimaRetomada : null)
    ?? osDoDia.find((o) => estado.get(o.osId) === "EM_ANDAMENTO")?.osId ?? null;
  return ordenarOsDoSeletor(osDoDia.map((o) => ({ ...o, estadoOs: estado.get(o.osId)!, emAndamento: o.osId === ponto })));
}

/** Por qual atividade a mensagem sobe na fila: a da OS escolhida; "Sem OS" = SEM_OS. */
export function atividadeDoEnvio(osId: string | null, osDoDia: readonly OsDoDia[]): string {
  return (osId && osDoDia.find((o) => o.osId === osId)?.atividadeId) || SEM_OS;
}

/** O número da OS escolhida (guardado com a mensagem na fila); sem OS = null. */
export function numeroDaOs(osId: string | null, osDoDia: readonly OsDoDia[]): string | null {
  return (osId && osDoDia.find((o) => o.osId === osId && o.atividadeId)?.numero) || null;
}

/**
 * O tempo real pede recarregar a conversa? Só quando chegou mensagem ou alguém leu pela 1ª vez (as duas primeiras
 * partes da marca). A 3ª parte é a leitura do próprio técnico — que a própria recarga muda: recarregar por ela seria
 * um laço sem fim. Marca fora do formato: recarrega se mudou.
 */
export function precisaRecarregar(antes: string | null | undefined, depois: string): boolean {
  if (!antes || antes === depois) return false;
  if (!marcaValida(antes) || !marcaValida(depois)) return true;
  const [a1, a2] = antes.split(".");
  const [d1, d2] = depois.split(".");
  return a1 !== d1 || a2 !== d2;
}

/** O contador da barra: nada com zero; acima de 99, "99+". */
export const rotuloNaoLidas = (n: number) => (n <= 0 ? "" : n > 99 ? "99+" : String(n));
/** O nome acessível do contador */
export const dicaNaoLidas = (n: number) => (n === 1 ? "1 mensagem não lida" : `${n} mensagens não lidas`);
