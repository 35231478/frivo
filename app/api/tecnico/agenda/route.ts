import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { agenda, comecadasAntes } from "@/lib/tecnico/dia";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { aplicarPrivacidade } from "@/lib/tecnico/cartao";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { comMateriaisPrevistos } from "@/lib/tecnico/o-que-levar-server";
import { periodoDaAgenda } from "@/lib/tecnico/agenda";
import { chaveDiaBR, inicioHojeBR } from "@/lib/fuso";

/**
 * Agenda do técnico, agrupada por dia: sem parâmetros, hoje e os próximos 13 dias. P-13: `desde` (primeiro dia, a
 * partir de hoje; -7 = os dias anteriores) e `dias` (quantos) pedem outro trecho, sempre dentro dos limites
 * (lib/tecnico/agenda › periodoDaAgenda: até 7 dias antes, 12 semanas para a frente e 31 dias por pedido).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const tecnico = await tecnicoDaSessao(guard.session);
  if (!tecnico) return NextResponse.json({ tecnico: null, aviso: MSG_SEM_TECNICO, dias: [] });
  const { desde, dias: n } = periodoDaAgenda(req.nextUrl.searchParams);
  const empresaId = guard.session.user.empresaId;
  const agora = new Date();
  // Varredura g1-13: as em andamento de outro dia ("Começadas antes", as mesmas do Meu dia) vêm junto, no topo — só na
  // lista que começa hoje (os trechos "Ver mais" e "Dias anteriores" não as repetem)
  const [dias, anteriores, config] = await Promise.all([
    agenda(empresaId, tecnico.id, n, agora, desde), desde === 0 ? comecadasAntes(empresaId, tecnico.id, agora) : [], carregarConfigApp(empresaId),
  ]);
  // "O que levar": os materiais previstos de cada OS (uma consulta para a agenda toda); opção desligada = nada sai
  const comMateriais = await comMateriaisPrevistos(empresaId, [...anteriores, ...dias.flatMap((g) => g.atividades)], config.oQueLevar);
  const porAtividade = new Map(comMateriais.map((c) => [c.atividadeId, c]));
  // Permissões do app (Equipes › App do colaborador): dado do cliente oculto nem sai do servidor
  const ver = (c: (typeof anteriores)[number]) => aplicarPrivacidade(porAtividade.get(c.atividadeId) ?? c, config);
  // O período em dias do calendário (o primeiro e o último), para o app dizer "Nenhuma OS de 22 dez a 4 jan"
  const periodo = { desde, dias: n, de: chaveDiaBR(inicioHojeBR(agora, desde)), ate: chaveDiaBR(inicioHojeBR(agora, desde + n - 1)) };
  return NextResponse.json(
    { tecnico, periodo, anteriores: anteriores.map(ver), dias: dias.map((g) => ({ dia: g.dia, atividades: g.atividades.map(ver) })) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
