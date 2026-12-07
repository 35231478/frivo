import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { agenda, comecadasAntes } from "@/lib/tecnico/dia";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { aplicarPrivacidade } from "@/lib/tecnico/cartao";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { comMateriaisPrevistos } from "@/lib/tecnico/o-que-levar-server";

/** Agenda do técnico: hoje e os próximos dias (padrão 14, no máximo 31), agrupados por dia. */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const tecnico = await tecnicoDaSessao(guard.session);
  if (!tecnico) return NextResponse.json({ tecnico: null, aviso: MSG_SEM_TECNICO, dias: [] });
  const n = Math.min(31, Math.max(1, Number(req.nextUrl.searchParams.get("dias")) || 14));
  const empresaId = guard.session.user.empresaId;
  // Varredura g1-13: as em andamento de outro dia ("Começadas antes", as mesmas do Meu dia) vêm junto, no topo
  const [dias, anteriores, config] = await Promise.all([agenda(empresaId, tecnico.id, n), comecadasAntes(empresaId, tecnico.id), carregarConfigApp(empresaId)]);
  // "O que levar": os materiais previstos de cada OS (uma consulta para a agenda toda); opção desligada = nada sai
  const comMateriais = await comMateriaisPrevistos(empresaId, [...anteriores, ...dias.flatMap((g) => g.atividades)], config.oQueLevar);
  const porAtividade = new Map(comMateriais.map((c) => [c.atividadeId, c]));
  // Permissões do app (Equipes › App do colaborador): dado do cliente oculto nem sai do servidor
  const ver = (c: (typeof anteriores)[number]) => aplicarPrivacidade(porAtividade.get(c.atividadeId) ?? c, config);
  return NextResponse.json({ tecnico, anteriores: anteriores.map(ver), dias: dias.map((g) => ({ dia: g.dia, atividades: g.atividades.map(ver) })) }, { headers: { "Cache-Control": "private, no-store" } });
}
