import { prisma } from "@/lib/prisma";
import { baseUrl, enviarEmail } from "@/lib/email";
import { clienteDaOsEntraNoPortal } from "@/lib/portal/entrada-server";
import { linkDoPortal } from "@/lib/portal/senha-provisoria";
import { destinatariosDoCliente, linhaDosAnexos, type ComentarioExterno, type OpcaoDestinatario } from "@/lib/os/ficha/comentarios-externos";

/**
 * A comunicação externa da OS (OS igual ao Field, parte 5), no servidor: a lista, para quem dá para mandar e o e-mail
 * ao cliente. A regra mora em lib/os/ficha/comentarios-externos; as rotas conferem a permissão e a empresa.
 */

const SELECT = {
  id: true, usuarioId: true, autorNome: true, texto: true, criadoEm: true, destinatarios: true, doCliente: true, contatoClienteId: true, editadoEm: true,
  anexos: { select: { id: true, nome: true, tipo: true, tamanho: true }, orderBy: { criadoEm: "asc" as const } },
} as const;

/**
 * Os comentários da OS, do mais antigo ao mais novo. `usuarioId` marca os de quem olha no escritório; no portal, passa
 * `{ contatoId }` para marcar as respostas do próprio contato (null = ninguém marcado).
 */
export async function comentariosExternosDaOs(empresaId: string, osId: string, quem: string | { contatoId: string } | null): Promise<ComentarioExterno[]> {
  const linhas = await prisma.osComentarioExterno.findMany({ where: { empresaId, ordemServicoId: osId }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: SELECT });
  return linhas.map((c) => ({
    id: c.id, autor: c.autorNome,
    meu: typeof quem === "string" ? !c.doCliente && c.usuarioId === quem : !!quem && c.doCliente && c.contatoClienteId === quem.contatoId,
    texto: c.texto, criadoEm: c.criadoEm.toISOString(), destinatarios: c.destinatarios, anexos: c.anexos, doCliente: c.doCliente,
    editadoEm: c.editadoEm?.toISOString() ?? null,
  }));
}

/** "Comentar para": os e-mails do cliente da OS (o contato que abriu primeiro) */
export async function destinatariosDaOs(empresaId: string, osId: string): Promise<OpcaoDestinatario[]> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { contatoOrigemId: true, cliente: { select: { nome: true, nomeFantasia: true, email: true, contatosCliente: { select: { id: true, nome: true, email: true, principal: true, ativo: true, papelPortal: true, senha: true, acessoBloqueadoEm: true } } } } },
  });
  if (!os?.cliente) return [];
  // Só o Usuário de local: o contato sem papel e o Administrador seguem na lista, com ou sem acesso ao portal
  const contatos = os.cliente.contatosCliente.map(({ papelPortal, senha, acessoBloqueadoEm, ...c }) => ({ ...c, saiu: papelPortal === "LOCAL" && (!senha || !!acessoBloqueadoEm) }));
  return destinatariosDoCliente({ cliente: { nome: os.cliente.nomeFantasia || os.cliente.nome, email: os.cliente.email }, contatos, contatoOrigemId: os.contatoOrigemId });
}

/** O e-mail do comentário ao cliente, com os anexos e o botão do portal (quando o cliente tem acesso a ele) */
export async function enviarComentarioAoCliente(empresaId: string, p: {
  osId: string; numeroOs: string; clienteNome: string; autor: string; texto: string; para: string[];
  anexos: { nome: string; conteudo: Uint8Array }[];
}): Promise<{ ok: boolean; erro?: string }> {
  if (!p.para.length) return { ok: false, erro: "Sem e-mail do cliente." };
  const portal = await clienteDaOsEntraNoPortal(empresaId, p.osId).catch(() => false);
  return enviarEmail(empresaId, {
    tipo: "OS_COMENTARIO", para: p.para, referenciaId: p.osId, referenciaTipo: "OS",
    variaveis: {
      cliente_nome: p.clienteNome, numero_os: p.numeroOs, autor_comentario: p.autor, mensagem_comentario: p.texto,
      anexos_comentario: linhaDosAnexos(p.anexos.map((a) => a.nome)),
      link_portal: portal ? linkDoPortal(baseUrl(), `/portal/chamados/${p.osId}`) : "",
    },
    anexos: p.anexos,
  });
}
