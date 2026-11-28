import { NextResponse } from "next/server";
import { conversaDoTecnicoComEscritorio } from "@/lib/chat/pessoas-servidor";
import { guardaTecnico, lerAte, SEM_CACHE } from "@/lib/chat/rotas-server";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { identidadeDaConversa } from "@/lib/chat/identidade-servidor";

/**
 * GET /api/tecnico/conversas — CHAT-1: a conversa do técnico com o ESCRITÓRIO (uma só; o técnico não escolhe pessoa):
 * as mensagens (com a etiqueta da OS de cada uma, ou sem OS), as OS dele no dia (o seletor de 1 toque) e a OS padrão.
 * Ler marca como lidas. Escrever é pela fila do app (com OS: a atividade dele; sem OS: "sem-os").
 */
export async function GET(req: Request) {
  const g = await guardaTecnico();
  if (g.resposta) return g.resposta;
  const [r, config, conversa] = await Promise.all([
    conversaDoTecnicoComEscritorio(g.empresaId, g.usuarioId, g.tecnicoId, new Date(), { ate: lerAte(req.url) }), carregarConfigApp(g.empresaId), identidadeDaConversa(g.empresaId),
  ]);
  // "Exibir dados do cliente" desligado (Equipes › App do colaborador): o nome do cliente nem sai do servidor
  if (!config.exibirDadosCliente) {
    r.mensagens = r.mensagens.map((m) => (m.os ? { ...m, os: { ...m.os, cliente: "" } } : m));
    r.osDoDia = r.osDoDia.map((o) => ({ ...o, cliente: "" }));
    r.atividadesDasOs = r.atividadesDasOs.map((o) => ({ ...o, cliente: "" }));
  }
  // CHAT-1.3: o nome e a imagem da conversa (o app guarda junto com a conversa: valem sem sinal)
  return NextResponse.json({ ...r, conversa }, { headers: SEM_CACHE });
}
