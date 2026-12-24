import { NextResponse, type NextRequest } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { empresaComecouAgora } from "@/lib/implantacao/primeiros-passos-servidor";
import { meuDia } from "@/lib/tecnico/dia";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { aplicarPrivacidade } from "@/lib/tecnico/cartao";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { versaoConfigApp } from "@/lib/tecnico/config-app-versao";
import { comMateriaisPrevistos } from "@/lib/tecnico/o-que-levar-server";
import { andamentoDaEmpresa } from "@/lib/execucao/andamento-server";
import { CABECALHO_ANTES, CABECALHO_APARELHO, CABECALHO_FILA, idsDoAntes, lerNoticia } from "@/lib/tecnico/saiu-do-dia";
import { noticiaDoOutro, registrarNoticia, saidasDoDia } from "@/lib/tecnico/saiu-do-dia-server";
import { visitasDaEquipe } from "@/lib/tecnico/assumir-visita-server";
import { veiculosDaDespesa } from "@/lib/execucao/veiculo-despesa-server";
import { pedidosFotosDoTecnico } from "@/lib/veiculos/pedido-fotos-server";

/**
 * "Meu dia": as atividades de hoje atribuídas ao técnico do usuário (+ as começadas e não concluídas).
 * App pronto pra janeiro 2: o cabeçalho "antes" (os ids que o aparelho tinha hoje) → `saidas` (D9: as que o escritório tirou do
 * dia, e por quê); os cabeçalhos do aparelho (id e quantas gravações tem na fila) → `outroAparelho` (D11: o outro
 * aparelho deu notícia de gravação sem enviar).
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return semApp;
  const tecnico = await tecnicoDaSessao(guard.session);
  if (!tecnico) {
    // Empresa nova: quem administra e também atende faz a própria ficha dali (não tem escritório com quem falar)
    const { empresaId, permissoes, role } = guard.session.user;
    const euAtendo = pode(permissoes, "equipes", "gerenciar", role) && (await empresaComecouAgora(empresaId));
    return NextResponse.json({ usuarioId: guard.session.user.id, tecnico: null, aviso: MSG_SEM_TECNICO, ...(euAtendo && { euAtendo }), dia: null, atividades: [], anteriores: [] });
  }
  const empresaId = guard.session.user.empresaId;
  // Fotos do veículo pelo app: os pedidos abertos do escritório para este colaborador (sem o módulo Veículos: nenhum;
  // erro na leitura: o dia segue sem eles)
  const [dia, config, andamento, pedidosFotos, veiculos] = await Promise.all([
    meuDia(empresaId, tecnico.id), carregarConfigApp(empresaId), andamentoDaEmpresa(empresaId),
    pedidosFotosDoTecnico(empresaId, tecnico.id).catch(() => []),
    // O veículo de cada dia, para a despesa já nascer com ele também sem sinal
    veiculosDaDespesa(empresaId, tecnico.id).catch(() => null),
  ]);
  // Permissões do app (Equipes › App do colaborador): dado do cliente oculto nem sai do servidor
  const ver = <T extends Parameters<typeof aplicarPrivacidade>[0]>(c: T) => aplicarPrivacidade(c, config);
  // "O que levar": os materiais previstos de cada OS (uma consulta para o dia todo); opção desligada = nada sai
  const [atividades, anteriores] = await Promise.all([
    comMateriaisPrevistos(empresaId, dia.atividades, config.oQueLevar), comMateriaisPrevistos(empresaId, dia.anteriores, config.oQueLevar),
  ]);
  const usuarioId = guard.session.user.id;
  const noticia = lerNoticia(req?.headers.get(CABECALHO_APARELHO), req?.headers.get(CABECALHO_FILA));
  const noMeuDia = new Set([...dia.atividades, ...dia.anteriores].map((c) => c.atividadeId));
  const [saidas, outroAparelho] = await Promise.all([
    saidasDoDia({ empresaId, tecnicoId: tecnico.id, usuarioId, ids: idsDoAntes(req?.headers.get(CABECALHO_ANTES)), noMeuDia }),
    noticia ? registrarNoticia(usuarioId, noticia).then(() => noticiaDoOutro(empresaId, usuarioId, noticia.aparelho)) : Promise.resolve(null),
  ]);
  // Assumir visita (24/12): vai com o dia, para valer sem sinal; desligado, nada sai (erro na leitura: o dia segue sem ela)
  const daEquipe = config.assumirVisita ? await visitasDaEquipe(empresaId, tecnico.id, usuarioId, config).catch(() => []) : null;
  // g4-02: a versão da configuração do app de agora (o app compara com a da página e, se mudou, pede a página de novo)
  const configVersao = versaoConfigApp(config);
  return NextResponse.json({ usuarioId, tecnico, dia: dia.dia, atividades: atividades.map(ver), anteriores: anteriores.map(ver), naoIniciadas: (dia.naoIniciadas ?? []).map(ver), andamento, saidas, outroAparelho, pedidosFotos, veiculosDespesa: veiculos, ...(daEquipe && { daEquipe }), configVersao }, { headers: { "Cache-Control": "private, no-store" } });
}
