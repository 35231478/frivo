/**
 * A COMUNICAÇÃO EXTERNA DA OS (OS igual ao Field, parte 5) — regra pura (sem React nem banco).
 *
 * A aba Comentários tem, como no Field, a comunicação interna (a conversa com o técnico, que o cliente nunca vê) e a
 * externa: o que se escreve aqui o cliente vê no Portal (no chamado) e recebe por e-mail. Cada comentário leva até 10
 * anexos de até 2 MB. "Comentar para" escolhe quem recebe o e-mail: o contato que abriu a OS, o e-mail do cliente e
 * os contatos dele que têm e-mail.
 */

export const ANEXOS_MAX_COMENTARIO = 10;
export const TAMANHO_MAX_ANEXO_COMENTARIO = 2 * 1024 * 1024;
export const TEXTO_MAX_COMENTARIO = 4000;
/** "Comentar para" com todos os e-mails da lista */
export const PARA_TODOS = "todos";

export interface AnexoDoComentario { id: string; nome: string; tipo: string; tamanho: number }
export interface ComentarioExterno {
  id: string;
  autor: string;
  meu: boolean;
  texto: string;
  criadoEm: string;
  destinatarios: string[];
  anexos: AnexoDoComentario[];
  /** Parte 16: a resposta do cliente, escrita no portal (sem destinatários: não vai e-mail ao próprio cliente) */
  doCliente?: boolean;
  /** O cliente corrigiu no portal (até 15 minutos): quando */
  editadoEm?: string | null;
}
export interface OpcaoDestinatario { email: string; rotulo: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const emailValido = (e: string | null | undefined): e is string => !!e && EMAIL.test(e.trim());

/**
 * "Comentar para": o contato que abriu a OS primeiro, depois o e-mail do cadastro do cliente e os contatos ativos com
 * e-mail (o principal antes). Sem repetir o mesmo e-mail. Quem saiu (o Usuário de local sem acesso ao portal ou bloqueado)
 * não entra, nem quando foi quem abriu: volta à lista quando o acesso volta.
 */
export function destinatariosDoCliente(p: {
  cliente: { nome: string; email?: string | null };
  contatos: readonly { id: string; nome: string; email?: string | null; principal?: boolean; ativo?: boolean; saiu?: boolean }[];
  contatoOrigemId?: string | null;
}): OpcaoDestinatario[] {
  const lista: OpcaoDestinatario[] = [];
  const vistos = new Set<string>();
  const por = (email: string | null | undefined, rotulo: string) => {
    if (!emailValido(email)) return;
    const e = email.trim();
    if (vistos.has(e.toLowerCase())) return;
    vistos.add(e.toLowerCase());
    lista.push({ email: e, rotulo: `${rotulo} (${e})` });
  };
  const ativos = p.contatos.filter((c) => c.ativo !== false && !c.saiu);
  const origem = ativos.find((c) => c.id === p.contatoOrigemId);
  if (origem) por(origem.email, origem.nome);
  por(p.cliente.email, p.cliente.nome);
  for (const c of [...ativos].sort((a, b) => Number(!!b.principal) - Number(!!a.principal))) por(c.email, c.nome);
  return lista;
}

/** Para quem vai o e-mail: a opção escolhida (só se estiver na lista) ou todas */
export function destinatariosEscolhidos(opcoes: readonly OpcaoDestinatario[], para: string | null | undefined): string[] {
  if (!para || para === PARA_TODOS) return opcoes.map((o) => o.email);
  const achada = opcoes.find((o) => o.email.toLowerCase() === para.trim().toLowerCase());
  return achada ? [achada.email] : [];
}

/** O que impede o envio (null = pode enviar). Os tipos e o tamanho de cada arquivo o servidor confere de novo. */
export function erroDoComentario(texto: string, arquivos: readonly { tamanho: number }[]): string | null {
  const t = texto.trim();
  if (!t && !arquivos.length) return "Escreva o comentário ou adicione um anexo.";
  if (t.length > TEXTO_MAX_COMENTARIO) return `O comentário passa de ${TEXTO_MAX_COMENTARIO} caracteres.`;
  if (arquivos.length > ANEXOS_MAX_COMENTARIO) return `Até ${ANEXOS_MAX_COMENTARIO} anexos por comentário.`;
  if (arquivos.some((a) => a.tamanho > TAMANHO_MAX_ANEXO_COMENTARIO)) return "Cada anexo pode ter até 2 MB.";
  return null;
}

/** "320 KB", "1,4 MB" */
export function textoTamanho(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/** A linha dos anexos no e-mail ("Anexos: foto.jpg, laudo.pdf"); sem anexo, vazia */
export const linhaDosAnexos = (nomes: readonly string[]) => (nomes.length ? `Anexos: ${nomes.join(", ")}` : "");

/** O endereço do anexo no escritório e no portal (as rotas conferem a sessão de cada um) */
export const enderecoAnexoComentario = (osId: string, anexoId: string) =>
  `/api/ordens/${encodeURIComponent(osId)}/comentarios-externos/anexos/${encodeURIComponent(anexoId)}`;
export const enderecoAnexoComentarioNoPortal = (osId: string, anexoId: string) =>
  `/api/portal/chamados/${encodeURIComponent(osId)}/comentarios/anexos/${encodeURIComponent(anexoId)}`;
