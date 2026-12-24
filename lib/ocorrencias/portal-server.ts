/**
 * A34 — o que o CLIENTE vê das ocorrências: "Equipamentos que precisam de atenção" (situação, desde quando, foto e
 * etapa). O mesmo dado serve ao portal e ao relatório ao cliente (a sessão do relatório chama esta função).
 *
 * Só as ocorrências ABERTAS de equipamento Parado ou em Atenção, de equipamento ativo num local ativo do cliente. Vazio
 * quando a empresa desligou as ocorrências ou a seção do portal (Configurações › Ocorrências).
 */
import { prisma } from "@/lib/prisma";
import { locaisDoContato, type ContatoComLocais } from "@/lib/portal/escopo-local";
import { chaveDiaBR } from "@/lib/fuso";
import { nomeNoPortal } from "@/lib/equipamento-descricao";
import { fotoDoEquipamentoPortal, inicioDaPrimeiraFoto } from "@/lib/portal/equipamentos-server";
import { ROTULO_ETAPA_CLIENTE, ROTULO_TIPO, TIPOS_DO_EQUIPAMENTO, diasEntre, etapaDa, type EtapaOcorrencia, type TipoOcorrencia } from "@/lib/ocorrencias/regras";
import { configOcorrencias } from "@/lib/ocorrencias/quem-trata-server";
import { ABERTA, corretivaDa, ondeFotosDoProblema, SELECT_LIGACOES } from "@/lib/ocorrencias/servidor";

/**
 * `unidadeId`: só um local do cliente (o filtro de local do Início do portal). `papel` e `locais`: o Usuário de local
 * só vê os locais dele (#607); a sessão do portal serve direto.
 */
export interface ClienteDaOcorrencia extends ContatoComLocais { empresaId: string; clienteId: string; unidadeId?: string }

export interface EquipamentoAtencao {
  /** A ocorrência */
  id: string;
  tipo: TipoOcorrencia;
  /** "Parado" / "Em atenção" */
  situacao: string;
  equipamentoId: string;
  equipamento: string;
  local: string | null;
  unidade: string | null;
  /** Desde quando (AAAA-MM-DD, dia de Brasília) e há quantos dias */
  desde: string;
  dias: number;
  /** A etapa nas palavras do cliente ("Em análise", "Orçamento enviado", …) */
  etapa: string;
  /** A foto do problema (a última da visita); sem ela, a do equipamento; sem as duas, null */
  foto: string | null;
}

/** A situação nas palavras do cliente (a linha já é de um equipamento) */
const SITUACAO_CLIENTE: Partial<Record<TipoOcorrencia, string>> = { PARADO: "Parado", ATENCAO: "Em atenção" };


/** A rota da foto do problema no portal (confere o contato, a ocorrência e a foto) */
export const rotaFotoOcorrenciaPortal = (ocorrenciaId: string, fotoId: string) =>
  `/api/portal/ocorrencias/${encodeURIComponent(ocorrenciaId)}/foto?f=${encodeURIComponent(fotoId)}`;

/** O filtro das abertas que o cliente vê (a rota da foto usa o mesmo) */
export const ondeAtencaoDoCliente = (c: ClienteDaOcorrencia) => {
  // O local escolhido na tela, dentro dos locais que o contato vê (fora deles, nenhum)
  const locais = locaisDoContato(c);
  const ids = c.unidadeId ? (locais && !locais.includes(c.unidadeId) ? [] : [c.unidadeId]) : locais;
  return {
    empresaId: c.empresaId, ...ABERTA, tipo: { in: [...TIPOS_DO_EQUIPAMENTO] }, clienteId: c.clienteId,
    equipamento: { ativo: true, unidade: { empresaId: c.empresaId, clienteId: c.clienteId, ativo: true, ...(ids ? { id: { in: ids } } : {}) } },
  };
};

/** A reclamação pelo portal desligada (Configurações › Ocorrências › Portal do cliente) */
export const MSG_RECLAMACAO_DESLIGADA = "Esta empresa não recebe reclamações pelo portal.";

/** O portal aceita a reclamação? (ligadas e a reclamação pelo portal ligada) */
export async function reclamacaoNoPortal(empresaId: string): Promise<boolean> {
  const c = await configOcorrencias(empresaId);
  return c.ligadas && c.portalReclamacao;
}

/** O portal mostra? (ligadas e a seção do portal ligada) */
export async function atencaoNoPortal(empresaId: string): Promise<boolean> {
  const c = await configOcorrencias(empresaId);
  return c.ligadas && c.portalAtencao;
}

/** Parados primeiro; entre iguais, a ordem de antes (o mais antigo em cima) */
export const paradosPrimeiro = <T extends { tipo: TipoOcorrencia }>(itens: T[]): T[] =>
  [...itens].sort((a, b) => Number(b.tipo === "PARADO") - Number(a.tipo === "PARADO"));

export async function equipamentosQuePrecisamDeAtencao(c: ClienteDaOcorrencia, agora = new Date()): Promise<EquipamentoAtencao[]> {
  if (!(await atencaoNoPortal(c.empresaId))) return [];
  const linhas = await prisma.pmocOcorrencia.findMany({
    where: ondeAtencaoDoCliente(c),
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: {
      id: true, tipo: true, criadoEm: true, etapa: true, atividadeId: true, equipamentoId: true,
      eventos: { select: { atividadeId: true } },
      unidade: { select: { nome: true } },
      equipamento: { select: { nome: true, marca: true, modelo: true, capacidade: true, tipo: true, tipoEquipamento: { select: { nome: true } }, patrimonio: true, setor: true, localizacao: true, atualizadoEm: true, unidade: { select: { nome: true } } } },
      ...SELECT_LIGACOES,
    },
  });
  if (!linhas.length) return [];
  const equipIds = [...new Set(linhas.map((l) => l.equipamentoId!))];
  const [fotosDoProblema, fotoEquip] = await Promise.all([
    Promise.all(linhas.map((l) => {
      const onde = ondeFotosDoProblema(c.empresaId, l);
      return onde ? prisma.fotoAtendimento.findFirst({ where: onde, orderBy: { criadoEm: "desc" }, select: { id: true } }) : Promise.resolve(null);
    })),
    inicioDaPrimeiraFoto(equipIds),
  ]);
  // O parado vem antes do que está em atenção: o Início mostra só os primeiros, e na rede grande o parado ficava de fora
  return paradosPrimeiro(linhas.map((l, i) => {
    const tipo = l.tipo as TipoOcorrencia;
    const etapa = (l.etapa as EtapaOcorrencia | null) ?? etapaDa({ situacao: l.situacao, dispensadaEm: l.dispensadaEm, confirmarEm: l.confirmarEm, orcamento: l.orcamento, corretiva: corretivaDa(l) });
    const e = l.equipamento!;
    const problema = fotosDoProblema[i];
    return {
      id: l.id, tipo, situacao: SITUACAO_CLIENTE[tipo] ?? ROTULO_TIPO[tipo],
      equipamentoId: l.equipamentoId!, // Jornada 20/12: o nome é o de toda tela do portal (nomeNoPortal: o cadastrado; sem ele, a sala;
      // sem sala, tipo, marca e capacidade), não "Gree G-Top" (marca e modelo); o local leva o bloco antes da sala, como
      // na lista, sem repetir a sala que virou o nome
      equipamento: nomeNoPortal(e), local: [e.setor?.trim(), e.localizacao?.trim()].filter((v) => v && v !== nomeNoPortal(e)).join(" › ") || null,
      unidade: l.unidade?.nome ?? e.unidade?.nome ?? null,
      desde: chaveDiaBR(l.criadoEm), dias: diasEntre(l.criadoEm, agora),
      etapa: ROTULO_ETAPA_CLIENTE[etapa] ?? ROTULO_ETAPA_CLIENTE.A_ORCAR,
      foto: problema ? rotaFotoOcorrenciaPortal(l.id, problema.id) : fotoDoEquipamentoPortal(l.equipamentoId!, fotoEquip.get(l.equipamentoId!), e.atualizadoEm),
    };
  }));
}
