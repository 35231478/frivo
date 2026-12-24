/**
 * ATENDIMENTO WHATSAPP — o cliente da conversa (o painel direito): quem é, os cadastros com o mesmo telefone, as OS
 * dele, e vincular / trocar / desvincular. As regras estão em cliente.ts; a busca pelo telefone, em identificar-server.
 */
import { comEscopo } from "@/lib/escopo/proprios";
import { prisma } from "@/lib/prisma";
import { podeVer, type PapelAtendimento } from "./atendimento";
import { evento } from "./atendimento-server";
import { acoesDoCliente, OS_EM_ABERTO, OS_RECENTES, type Candidato, type PermissoesCliente } from "./cliente";
import { candidatosPorTelefone } from "./identificar-server";
import { telefoneParaCadastro } from "./telefone";

export interface PainelCliente {
  acoes: ReturnType<typeof acoesDoCliente>;
  cliente: null | {
    id: string;
    nome: string;
    /** Só para quem vê clientes */
    razaoSocial: string | null;
    documento: string | null;
    cidade: string | null;
  };
  contato: null | { id: string; nome: string; cargo: string | null };
  /** O telefone da conversa no jeito do cadastro (o cadastro rápido já vem com ele) */
  telefoneCadastro: string;
  /** O nome do perfil do WhatsApp (sugestão de nome no cadastro rápido) */
  nomePerfil: string | null;
  /** O número da conversa já está no cadastro do cliente vinculado (senão, dá para guardar como contato) */
  numeroNoCadastro: boolean;
  /** Sem cliente: os cadastros com o mesmo telefone (para quem pode vincular) */
  candidatos: Candidato[];
  /** As OS do cliente (para quem vê OS) */
  /** QA-54: cada uma com a DATA PREVISTA (`previsaoConclusao`, a agenda), não a de criação */
  ordens: null | { emAberto: number; recentes: { id: string; numero: string; status: string; descricao: string; prevista: string | null }[] };
}

const conversaDoPainel = (empresaId: string, id: string) =>
  prisma.whatsappConversa.findFirst({
    where: { id, empresaId },
    select: {
      id: true, telefone: true, nomePerfil: true, atendenteId: true, situacao: true, clienteId: true, contatoClienteId: true,
      cliente: { select: { id: true, nome: true, nomeFantasia: true, cpfCnpj: true, cidade: true, estado: true } },
      contatoCliente: { select: { id: true, nome: true, cargo: true } },
    },
  });

export async function painelDoCliente(empresaId: string, p: PapelAtendimento, perm: PermissoesCliente, id: string): Promise<PainelCliente | null> {
  const c = await conversaDoPainel(empresaId, id);
  if (!c || !podeVer(p, c)) return null;
  const acoes = acoesDoCliente(p.atender, perm);
  // A busca pelo telefone só serve a quem pode escolher (e mostra nomes de clientes: precisa ver clientes)
  const candidatos = acoes.vincular ? await candidatosPorTelefone(empresaId, c.telefone) : [];
  const cl = c.cliente;
  let ordens: PainelCliente["ordens"] = null;
  if (cl && acoes.verOrdens) {
    const [emAberto, recentes] = await Promise.all([
      prisma.ordemServico.count({ where: comEscopo({ empresaId, clienteId: cl.id, status: { in: [...OS_EM_ABERTO] } }, perm.escopoOrdens ?? {}) }),
      prisma.ordemServico.findMany({
        where: comEscopo({ empresaId, clienteId: cl.id }, perm.escopoOrdens ?? {}), orderBy: { criadoEm: "desc" }, take: OS_RECENTES,
        select: { id: true, numero: true, status: true, descricao: true, previsaoConclusao: true },
      }),
    ]);
    ordens = {
      emAberto,
      recentes: recentes.map((o) => ({ id: o.id, numero: o.numero, status: o.status, descricao: o.descricao.slice(0, 120), prevista: o.previsaoConclusao?.toISOString() ?? null })),
    };
  }
  return {
    acoes,
    cliente: cl
      ? {
          id: cl.id,
          nome: cl.nomeFantasia?.trim() || cl.nome,
          razaoSocial: acoes.verDados && cl.nomeFantasia?.trim() ? cl.nome : null,
          documento: acoes.verDados ? cl.cpfCnpj : null,
          cidade: acoes.verDados && cl.cidade ? [cl.cidade, cl.estado].filter(Boolean).join(" / ") : null,
        }
      : null,
    contato: c.contatoCliente ? { id: c.contatoCliente.id, nome: c.contatoCliente.nome, cargo: c.contatoCliente.cargo } : null,
    telefoneCadastro: telefoneParaCadastro(c.telefone),
    nomePerfil: c.nomePerfil?.trim() || null,
    numeroNoCadastro: !!cl && candidatos.some((x) => x.clienteId === cl.id),
    candidatos: cl ? [] : candidatos,
    ordens,
  };
}

export interface PedidoVinculo {
  /** null = desvincular */
  clienteId: string | null;
  contatoClienteId?: string | null;
  /** Guardar o número da conversa como um contato novo do cliente (precisa editar clientes) */
  guardarContato?: boolean;
}

export type ResultadoVinculo = { ok: true; painel: PainelCliente } | { ok: false; status: number; erro: string };

/** Vincular, trocar ou desvincular o cliente — cada mudança vira uma linha de evento na conversa */
export async function vincularCliente(
  empresaId: string, p: PapelAtendimento, perm: PermissoesCliente, id: string, pedido: PedidoVinculo, nomeDeQuem: string, agora: Date = new Date(),
): Promise<ResultadoVinculo> {
  const c = await conversaDoPainel(empresaId, id);
  if (!c || !podeVer(p, c)) return { ok: false, status: 404, erro: "Conversa não encontrada. Atualize a página." };
  const acoes = acoesDoCliente(p.atender, perm);
  if (!acoes.vincular) return { ok: false, status: 403, erro: "Sem permissão para vincular o cliente (precisa atender e ver clientes). Fale com o administrador." };
  const nomeAntes = c.cliente ? c.cliente.nomeFantasia?.trim() || c.cliente.nome : null;

  if (pedido.clienteId === null) {
    if (!c.clienteId) return { ok: false, status: 409, erro: "A conversa já está sem cliente. Atualize a página." };
    await prisma.whatsappConversa.update({ where: { id: c.id }, data: { clienteId: null, contatoClienteId: null } });
    await evento(empresaId, c.id, p.usuarioId, `${nomeDeQuem} desvinculou o cliente ${nomeAntes}`, agora);
    return { ok: true, painel: (await painelDoCliente(empresaId, p, perm, id))! };
  }

  // Só cliente ATIVO da MESMA empresa; o contato, só do mesmo cliente
  const cliente = await prisma.cliente.findFirst({ where: { id: pedido.clienteId, empresaId, ativo: true }, select: { id: true, nome: true, nomeFantasia: true } });
  if (!cliente) return { ok: false, status: 400, erro: "Cliente não encontrado. Atualize a página." };
  let contatoId: string | null = null;
  if (pedido.contatoClienteId) {
    const k = await prisma.contatoCliente.findFirst({ where: { id: pedido.contatoClienteId, clienteId: cliente.id, empresaId, ativo: true }, select: { id: true } });
    if (!k) return { ok: false, status: 400, erro: "Contato não encontrado neste cliente. Atualize a página." };
    contatoId = k.id;
  }
  const doTelefone = (await candidatosPorTelefone(empresaId, c.telefone)).find((x) => x.clienteId === cliente.id);
  // Sem contato escolhido: o contato do cliente que tem este número (quando é um só)
  contatoId ??= doTelefone?.contatoId ?? null;

  let guardou = false;
  if (pedido.guardarContato && !doTelefone) {
    if (!acoes.guardarContato) return { ok: false, status: 403, erro: "Sem permissão para editar clientes (guardar o número como contato). Fale com o administrador." };
    const novo = await prisma.contatoCliente.create({
      data: { empresaId, clienteId: cliente.id, nome: c.nomePerfil?.trim() || "Contato do WhatsApp", whatsapp: telefoneParaCadastro(c.telefone), tipo: "OUTRO" },
      select: { id: true },
    });
    contatoId = novo.id;
    guardou = true;
  }

  await prisma.whatsappConversa.update({ where: { id: c.id }, data: { clienteId: cliente.id, contatoClienteId: contatoId } });
  const nome = cliente.nomeFantasia?.trim() || cliente.nome;
  const texto = nomeAntes && c.clienteId !== cliente.id
    ? `${nomeDeQuem} trocou o cliente de ${nomeAntes} para ${nome}`
    : `${nomeDeQuem} vinculou a conversa ao cliente ${nome}`;
  await evento(empresaId, c.id, p.usuarioId, guardou ? `${texto} e guardou o número como contato` : texto, agora);
  return { ok: true, painel: (await painelDoCliente(empresaId, p, perm, id))! };
}
