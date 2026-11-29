/**
 * REEMBOLSO — o CONTEXTO de cada despesa para quem aprova (sem abrir outras telas) e os SINAIS de atenção, calculados
 * na hora a partir do que já existe: colaborador e equipe; a OS (cliente, unidade/cidade, contrato); a atividade e o
 * que ela era naquele dia (início, conclusão, pausas); onde o colaborador estava (a hora do lançamento × a atividade;
 * a distância até a OS só quando o app já tinha a posição na hora); os dados de pagamento; os limites da empresa.
 * Nada é coletado de novo.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { faixasDoColaborador } from "@/lib/colaborador/jornada";
import { excessoDoLimite, type ReembolsoConfig } from "@/lib/reembolso/config";
import { destinoDoColaborador, resumoDestino } from "@/lib/reembolso/pagamento";
import { distanciaAteOs, momentoNaAtividade, sinaisDaDespesa, textoDistancia, textoMomento, type Sinal } from "@/lib/reembolso/sinais";
import type { CategoriaDespesa } from "@/lib/tecnico/despesas";

export interface ContextoDespesa {
  colaborador: { id: string; nome: string; equipe: string };
  os: { id: string; numero: string; cliente: string; unidade: string | null; cidade: string | null; contrato: string | null } | null;
  atividade: { titulo: string; status: string; iniciadaEm: string | null; concluidaEm: string | null; pausas: number } | null;
  /** A hora do lançamento no aparelho e onde ela cai na atividade */
  lancadaEm: string;
  momento: string;
  distancia: string | null;
  temFoto: boolean;
  /** Para onde o reembolso vai (mascarado) e se faltam dados */
  destino: string;
  semDadosPagamento: boolean;
  sinais: Sinal[];
}

const EQUIPE: Record<string, string> = { CAMPO: "Campo", ADMINISTRATIVO: "Administrativo" };

/**
 * O contexto das despesas pedidas (até 500), da empresa. As irmãs (duplicadas e o total do dia por categoria) vêm do
 * mesmo colaborador, nos mesmos dias, sem as recusadas.
 */
export async function contextoDasDespesas(empresaId: string, ids: string[], cfg: ReembolsoConfig): Promise<Map<string, ContextoDespesa>> {
  const out = new Map<string, ContextoDespesa>();
  if (!ids.length) return out;
  const ds = await prisma.despesaCampo.findMany({
    where: { empresaId, id: { in: ids } },
    select: {
      id: true, tecnicoId: true, categoria: true, valor: true, data: true, criadoEm: true, lancadaEm: true, posicaoLat: true, posicaoLng: true,
      foto: { select: { despesaId: true } },
      tecnico: { select: { id: true, nome: true, cpf: true, tipoEquipe: true, jornadaFaixas: true, jornadaEntrada: true, jornadaSaida: true, jornadaDias: true,
        pixTipo: true, pixChave: true, banco: true, agencia: true, conta: true, contaTipo: true, titularNome: true, titularDocumento: true } },
      ordemServico: { select: { id: true, numero: true, chamadoNumero: true,
        cliente: { select: { nome: true, nomeFantasia: true, reembolsaDespesas: true } },
        unidade: { select: { nome: true, cidade: true, estado: true, latitude: true, longitude: true } },
        contrato: { select: { numero: true, reembolsaDespesas: true } } } },
      atividade: { select: { titulo: true, status: true, iniciadaEm: true, concluidaEm: true, pausas: { select: { inicio: true, fim: true, motivo: true }, orderBy: { inicio: "asc" } } } },
    },
  });
  // As irmãs: o mesmo colaborador, nos mesmos dias, não recusadas (para duplicada e limite do dia)
  const tecs = [...new Set(ds.map((d) => d.tecnicoId))];
  const dias = [...new Set(ds.map((d) => d.data.getTime()))].map((t) => new Date(t));
  const irmas = tecs.length ? await prisma.despesaCampo.findMany({
    where: { empresaId, tecnicoId: { in: tecs }, data: { in: dias }, status: { not: "RECUSADA" } },
    select: { id: true, tecnicoId: true, categoria: true, valor: true, data: true },
  }) : [];
  const chave = (x: { tecnicoId: string; categoria: string; data: Date }) => `${x.tecnicoId}|${x.categoria}|${x.data.getTime()}`;
  const porChave = new Map<string, { id: string; valor: number }[]>();
  for (const i of irmas) (porChave.get(chave(i)) ?? porChave.set(chave(i), []).get(chave(i))!).push({ id: i.id, valor: Number(i.valor) });

  for (const d of ds) {
    const valor = Number(d.valor);
    const outras = (porChave.get(chave(d)) ?? []).filter((x) => x.id !== d.id);
    const doDia = outras.reduce((s, x) => s + x.valor, 0);
    const duplicadas = outras.filter((x) => Math.round(x.valor * 100) === Math.round(valor * 100)).length;
    const lancadaEm = d.lancadaEm ?? d.criadoEm;
    const ativ = d.atividade ? { iniciadaEm: d.atividade.iniciadaEm, concluidaEm: d.atividade.concluidaEm, pausas: d.atividade.pausas } : null;
    const os = d.ordemServico;
    const destino = destinoDoColaborador(d.tecnico, cfg.formaPagamento);
    const km = distanciaAteOs({ lat: d.posicaoLat, lng: d.posicaoLng }, { lat: os?.unidade?.latitude ?? null, lng: os?.unidade?.longitude ?? null });
    out.set(d.id, {
      colaborador: { id: d.tecnico.id, nome: d.tecnico.nome, equipe: EQUIPE[d.tecnico.tipoEquipe] ?? d.tecnico.tipoEquipe },
      os: os ? {
        id: os.id, numero: os.chamadoNumero ?? os.numero, cliente: os.cliente ? os.cliente.nomeFantasia || os.cliente.nome : "—",
        unidade: os.unidade?.nome ?? null, cidade: os.unidade?.cidade ? `${os.unidade.cidade}${os.unidade.estado ? `/${os.unidade.estado}` : ""}` : null,
        contrato: os.contrato?.numero ?? null,
      } : null,
      atividade: d.atividade ? { titulo: d.atividade.titulo, status: d.atividade.status, iniciadaEm: d.atividade.iniciadaEm?.toISOString() ?? null, concluidaEm: d.atividade.concluidaEm?.toISOString() ?? null, pausas: d.atividade.pausas.length } : null,
      lancadaEm: lancadaEm.toISOString(),
      momento: d.atividade ? textoMomento(momentoNaAtividade(lancadaEm, ativ)) : "Fora de uma atividade",
      distancia: textoDistancia(km),
      temFoto: !!d.foto,
      destino: resumoDestino(destino), semDadosPagamento: !destino,
      sinais: sinaisDaDespesa({
        temOs: !!os, lancadaEm, data: chaveDiaCivil(d.data), atividade: ativ, jornada: faixasDoColaborador(d.tecnico),
        excesso: excessoDoLimite(cfg, { categoria: d.categoria as CategoriaDespesa, valor, doDia }),
        duplicadas, diasAtrasoSinal: cfg.diasAtrasoSinal,
        clienteReembolsa: !!(os?.cliente?.reembolsaDespesas || os?.contrato?.reembolsaDespesas), temFoto: !!d.foto,
      }),
    });
  }
  return out;
}
