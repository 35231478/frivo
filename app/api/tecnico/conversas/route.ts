import { NextResponse } from "next/server";
import { conversaDoTecnicoComEscritorio } from "@/lib/chat/pessoas-servidor";
import { guardaTecnico, lerAte, SEM_CACHE } from "@/lib/chat/rotas-server";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { identidadeDaConversa } from "@/lib/chat/identidade-servidor";
import { donosVisiveis } from "@/lib/chat/encarregado-servidor";
import { conversaEncarregado, conversasDoApp, conversaSetorApp } from "@/lib/chat/encarregado-conversa";
import { lerChaveConversa, membroDaChave, NOME_ENCARREGADO, osDaChave, setorDaChave, type AvisoTransferencia } from "@/lib/chat/canais";
import { conversaOsApp } from "@/lib/chat/conversa-os-servidor";
import type { OsDoDia } from "@/lib/chat/regras";
import { avisosDaConversa, identidadeDoSetor } from "@/lib/chat/setores-servidor";

/**
 * GET /api/tecnico/conversas[?c=encarregado|equipe:<usuário>] — a conversa aberta no app:
 *  - sem `c` (CHAT-1): a do técnico com o ESCRITÓRIO — as mensagens (com a etiqueta da OS de cada uma, ou sem OS), as
 *    OS dele no dia (o seletor de 1 toque) e a OS padrão;
 *  - CHAT-2: "encarregado" (a dele com o líder da equipe) ou "equipe:<usuário>" (o líder, a de um membro);
 *  - CHAT-2 (PR B): "setor:<id>" (a dele com um setor; inativo, só leitura). Junto, os avisos de transferência.
 *  - A26: "os:<OS>" (a conversa da OS entre as equipes; `somenteLeitura` e `atividadeId`, por onde o app envia).
 * `?lista=1`: só a lista (abrir a tela Chat não marca nada como lido).
 * Sempre junto: a lista curta das conversas dele (`conversas`, com as não lidas). Sem encarregado nem equipe, a lista
 * tem só a principal e o app mostra a tela de sempre. Ler marca como lidas. Escrever é pela fila do app.
 */
export async function GET(req: Request) {
  const g = await guardaTecnico();
  if (g.resposta) return g.resposta;
  const chave = lerChaveConversa(new URL(req.url).searchParams.get("c"));
  const agora = new Date();
  const [config, principal, canais] = await Promise.all([carregarConfigApp(g.empresaId), identidadeDaConversa(g.empresaId), donosVisiveis(g.empresaId, g.usuarioId, g.tecnicoId)]);
  if (new URL(req.url).searchParams.get("lista") === "1") {
    return NextResponse.json({ conversas: await conversasDoApp(g.empresaId, g.usuarioId, g.tecnicoId, principal, canais) }, { headers: SEM_CACHE });
  }
  let r;
  let conversa = principal;
  let extra: { avisos: AvisoTransferencia[]; somenteLeitura?: boolean; atividadeId?: string } = { avisos: [] };
  const setorId = setorDaChave(chave);
  const osId = osDaChave(chave);
  if (osId) {
    // A26: a conversa da OS (só quem tem atividade nela; desligada: 403). `atividadeId`: por onde o app envia
    const o = await conversaOsApp(g.empresaId, g.usuarioId, g.tecnicoId, osId, agora, { ate: lerAte(req.url) });
    if (!o.ok) return NextResponse.json({ erro: o.erro }, { status: o.status, headers: SEM_CACHE });
    r = { mensagens: o.dados.mensagens, osDoDia: [] as OsDoDia[], osPadrao: osId as string | null, atividadesDasOs: [] as OsDoDia[], equipamentosDasOs: {} };
    extra = { avisos: [], somenteLeitura: o.dados.estado.somenteLeitura, atividadeId: o.dados.atividadeId };
    conversa = { ...principal, id: chave, nome: o.dados.nome, personalizado: true, imagem: null };
  } else if (chave === "principal") {
    [r, extra.avisos] = await Promise.all([
      conversaDoTecnicoComEscritorio(g.empresaId, g.usuarioId, g.tecnicoId, agora, { ate: lerAte(req.url) }),
      // CHAT-2 (PR B): os avisos de transferência desta conversa (sem o motivo, que é do escritório)
      avisosDaConversa(g.empresaId, g.usuarioId, null, principal.nome, false),
    ]);
  } else if (setorId) {
    const s = await conversaSetorApp(g.empresaId, g.usuarioId, g.tecnicoId, setorId, principal.nome, agora, { ate: lerAte(req.url), donos: canais.donos });
    if (!s.ok) return NextResponse.json({ erro: s.erro }, { status: s.status, headers: SEM_CACHE });
    const { avisos, somenteLeitura, ...dados } = s.dados;
    r = { ...dados, atividadesDasOs: [] as typeof dados.osDoDia, equipamentosDasOs: {} };
    extra = { avisos, somenteLeitura };
    conversa = identidadeDoSetor(s.setor);
  } else {
    const e = await conversaEncarregado(g.empresaId, g.usuarioId, g.tecnicoId, chave, canais, agora, { ate: lerAte(req.url) });
    if (!e.ok) return NextResponse.json({ erro: e.erro }, { status: e.status, headers: SEM_CACHE });
    r = { ...e.dados, atividadesDasOs: [] as typeof e.dados.osDoDia, equipamentosDasOs: {} };
    const membro = membroDaChave(chave);
    conversa = { ...principal, id: chave, nome: membro ? canais.equipe.find((m) => m.usuarioId === membro)?.nome ?? NOME_ENCARREGADO : NOME_ENCARREGADO, personalizado: true, imagem: null };
  }
  // A lista curta (depois de ler: a conversa aberta já sai sem não lidas)
  const conversas = await conversasDoApp(g.empresaId, g.usuarioId, g.tecnicoId, principal, canais);
  // "Exibir dados do cliente" desligado (Equipes › App do colaborador): o nome do cliente nem sai do servidor
  if (!config.exibirDadosCliente) {
    r.mensagens = r.mensagens.map((m) => (m.os ? { ...m, os: { ...m.os, cliente: "", local: "" } } : m));
    r.osDoDia = r.osDoDia.map((o) => ({ ...o, cliente: "", local: "" }));
    r.atividadesDasOs = r.atividadesDasOs.map((o) => ({ ...o, cliente: "", local: "" }));
  }
  // CHAT-1.3: o nome e a imagem da conversa (o app guarda junto com a conversa: valem sem sinal)
  return NextResponse.json({ ...r, ...extra, conversa, conversas }, { headers: SEM_CACHE });
}
