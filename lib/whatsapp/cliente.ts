/**
 * ATENDIMENTO WHATSAPP — quem é o cliente da conversa (regras puras; o banco fica em cliente-server.ts).
 *
 * IDENTIFICAÇÃO PELO TELEFONE: o número da conversa é comparado pela chave DDD + 8 últimos dígitos
 * (lib/whatsapp/telefone › chaveTelefone) com o celular, o telefone e o WhatsApp de faturamento do cliente e com o
 * WhatsApp e o telefone dos contatos dele (só cadastros ativos, só da empresa). Número de fora do Brasil não
 * identifica ninguém pelo cadastro (vincula-se à mão).
 *  - UM cliente achado: a conversa nasce vinculada a ele (e ao contato, se for um só contato dele com o número).
 *  - VÁRIOS: ninguém é escolhido sozinho — o painel mostra os cadastros e quem atende escolhe.
 *  - NENHUM: o painel oferece vincular a um cliente existente ou o cadastro rápido.
 * O vínculo automático acontece só quando a conversa nasce: quem desvincula não vê o Frivo vincular de novo.
 */
import type { Prisma } from "@prisma/client";
import { chaveDoWaId, chaveTelefone } from "./telefone";

/** Uma linha achada pelo telefone: o cliente, e o contato quando o número é de um contato */
export interface Achado {
  clienteId: string;
  clienteNome: string;
  clienteFantasia: string | null;
  contatoId: string | null;
  contatoNome: string | null;
  /** O número como está no cadastro (a chave confere de novo aqui: o banco só filtrou pelos 8 últimos) */
  numero: string | null;
}

export interface Candidato {
  clienteId: string;
  nome: string;
  /** O contato do cliente que tem o número (só quando é exatamente um) */
  contatoId: string | null;
  contatoNome: string | null;
  /** Onde o número está: "no cliente", "no contato Maria" */
  onde: string[];
}

/** Os 8 últimos dígitos da chave: o filtro barato que o banco faz antes da conferência completa */
export const finalDaChave = (chave: string) => chave.slice(-8);

/** Agrupa por cliente o que confere de verdade com o telefone da conversa (DDD incluído) */
export function candidatosDoTelefone(telefoneConversa: string, achados: Achado[]): Candidato[] {
  const chave = chaveDoWaId(telefoneConversa);
  if (!chave) return [];
  const porCliente = new Map<string, { a: Achado; contatos: Map<string, string>; noCliente: boolean }>();
  for (const a of achados) {
    if (chaveTelefone(a.numero) !== chave) continue;
    const g = porCliente.get(a.clienteId) ?? { a, contatos: new Map(), noCliente: false };
    if (a.contatoId) g.contatos.set(a.contatoId, a.contatoNome ?? "contato");
    else g.noCliente = true;
    porCliente.set(a.clienteId, g);
  }
  return [...porCliente.values()]
    .map(({ a, contatos, noCliente }) => {
      const unico = contatos.size === 1 ? [...contatos.entries()][0] : null;
      return {
        clienteId: a.clienteId,
        nome: a.clienteFantasia?.trim() || a.clienteNome,
        contatoId: unico?.[0] ?? null,
        contatoNome: unico?.[1] ?? null,
        onde: [...(noCliente ? ["no cadastro do cliente"] : []), ...[...contatos.values()].map((n) => `no contato ${n}`)],
      };
    })
    .sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"));
}

/** O vínculo automático: só com exatamente um cliente achado */
export function identificacaoUnica(c: Candidato[]): { clienteId: string; contatoClienteId: string | null } | null {
  return c.length === 1 ? { clienteId: c[0].clienteId, contatoClienteId: c[0].contatoId } : null;
}

/**
 * O que a pessoa pode fazer com o cliente da conversa:
 *  - vincular, trocar e desvincular: quem atende (e vê a conversa) e vê os clientes (precisa escolher entre eles);
 *  - cadastro rápido: + criar clientes; guardar o número como contato do cliente: + editar clientes;
 *  - ver os dados e as OS: ver clientes / ver OS. O nome do cliente vinculado, quem vê a conversa sempre vê.
 */
export interface PermissoesCliente {
  verClientes: boolean;
  criarClientes: boolean;
  editarClientes: boolean;
  verOrdens: boolean;
  /** "Ver só os próprios" em OS (lib/escopo/proprios › filtroOrdens); vazio = todas */
  escopoOrdens?: Prisma.OrdemServicoWhereInput;
}

export function acoesDoCliente(atende: boolean, p: PermissoesCliente) {
  const vincular = atende && p.verClientes;
  return { vincular, cadastrar: vincular && p.criarClientes, guardarContato: vincular && p.editarClientes, verDados: p.verClientes, verOrdens: p.verOrdens };
}

export const OS_RECENTES = 5;
/** Estados da OS que ainda pedem algo (o resto é histórico) */
export const OS_EM_ABERTO = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] as const;
