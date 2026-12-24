/**
 * Parte 18e — MARCADORES e CONTRATANTE do orçamento (as "Etiquetas" e o "Contratante" do Field).
 * "Etiqueta" no Frivo é a etiqueta QR do equipamento (decisão do dono, 10/12), então aqui o nome é Marcadores
 * e a lista é a mesma de Configurações › Marcadores (os_marcadores). O contratante é outro cliente cadastrado
 * que contrata e paga pelo serviço (ex.: a administradora do condomínio). A empresa vem sempre da sessão.
 */
import { prisma } from "@/lib/prisma";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";

type Resultado<T> = { ok: true; dados: T } | { ok: false; status: number; erro: string };

export interface MarcadorNaTela { id: string; nome: string; cor: string }

/** Os nomes como entram no detalhe do evento ("Nenhum" quando vazio). */
export const nomesDosMarcadores = (lista: readonly { nome: string }[]) => (lista.length ? lista.map((m) => m.nome).join(", ") : "Nenhum");

/** Troca a lista inteira de marcadores do orçamento. Só os da empresa; o que já estava continua aceito mesmo desativado. */
export async function definirMarcadores(
  empresaId: string, orcamentoId: string, idsPedidos: string[], usuarioId: string | null,
): Promise<Resultado<MarcadorNaTela[]>> {
  const o = await prisma.orcamento.findFirst({
    where: { id: orcamentoId, empresaId },
    select: { marcadores: { select: { marcador: { select: { id: true, nome: true, cor: true } } }, orderBy: { criadoEm: "asc" } } },
  });
  if (!o) return { ok: false, status: 404, erro: "Orçamento não encontrado. Atualize a página." };
  const ids = [...new Set(idsPedidos)];
  const antes = o.marcadores.map((m) => m.marcador);
  const validos = await prisma.osMarcador.findMany({
    where: { empresaId, id: { in: ids }, OR: [{ ativo: true }, { id: { in: antes.map((m) => m.id) } }] },
    select: { id: true, nome: true, cor: true },
  });
  if (validos.length !== ids.length) return { ok: false, status: 400, erro: "Marcador inválido. Escolha outro." };
  const depois = ids.map((m) => validos.find((v) => v.id === m)!);
  const sai = antes.filter((m) => !ids.includes(m.id)).map((m) => m.id);
  const entra = ids.filter((m) => !antes.some((a) => a.id === m));
  if (sai.length || entra.length) {
    await prisma.$transaction(async (tx) => {
      if (sai.length) await tx.orcamentoMarcadorVinculo.deleteMany({ where: { orcamentoId, marcadorId: { in: sai } } });
      if (entra.length) await tx.orcamentoMarcadorVinculo.createMany({ data: entra.map((marcadorId) => ({ orcamentoId, marcadorId, empresaId })), skipDuplicates: true });
      await registrarEvento({
        empresaId, orcamentoId, tipo: "MARCADORES", usuarioId,
        detalhe: `${nomesDosMarcadores(antes)} → ${nomesDosMarcadores(depois)}`,
      }, tx);
    });
  }
  return { ok: true, dados: depois };
}

/** Define (ou tira, com null) o contratante. Precisa ser cliente da empresa e diferente do próprio cliente do orçamento. */
export async function definirContratante(
  empresaId: string, orcamentoId: string, contratanteId: string | null, usuarioId: string | null,
): Promise<Resultado<{ id: string; nome: string } | null>> {
  const o = await prisma.orcamento.findFirst({
    where: { id: orcamentoId, empresaId },
    select: { clienteId: true, contratante: { select: { id: true, nome: true, nomeFantasia: true } } },
  });
  if (!o) return { ok: false, status: 404, erro: "Orçamento não encontrado. Atualize a página." };
  if (contratanteId && contratanteId === o.clienteId) return { ok: false, status: 400, erro: "O contratante é outro cliente, não o próprio." };
  // O nome que a tela mostra: o fantasia, quando tem
  const naTela = (c: { id: string; nome: string; nomeFantasia: string | null } | null) => (c ? { id: c.id, nome: c.nomeFantasia || c.nome } : null);
  const novo = naTela(contratanteId
    ? await prisma.cliente.findFirst({ where: { id: contratanteId, empresaId }, select: { id: true, nome: true, nomeFantasia: true } })
    : null);
  const atual = naTela(o.contratante);
  if (contratanteId && !novo) return { ok: false, status: 400, erro: "Cliente inválido. Escolha outro." };
  if ((atual?.id ?? null) === (novo?.id ?? null)) return { ok: true, dados: novo };
  await prisma.$transaction(async (tx) => {
    await tx.orcamento.update({ where: { id: orcamentoId }, data: { contratanteId: novo?.id ?? null } });
    await registrarEvento({
      empresaId, orcamentoId, tipo: "CONTRATANTE", usuarioId,
      detalhe: `${atual?.nome ?? "Nenhum"} → ${novo?.nome ?? "Nenhum"}`,
    }, tx);
  });
  return { ok: true, dados: novo };
}
