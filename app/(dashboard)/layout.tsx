import { EntrarDeNovo } from "@/components/acesso/entrar-de-novo";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { SincronizarPush } from "@/components/push/sincronizar-push";
import { cookies } from "next/headers";
import { COOKIE_MENU_LATERAL, fixacaoDoCookie } from "@/lib/layout/menu-lateral";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { LarguraConteudo } from "@/components/layout/largura-conteudo";
import { MobileShell } from "@/components/layout/mobile-shell";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { InstallBanner } from "@/components/pwa/install-banner";
import { RegistrarAcesso } from "@/components/recentes/registrar-acesso";
import { SplashScreen } from "@/components/pwa/splash-screen";
import { PullToRefresh } from "@/components/ui/pull-to-refresh";
import { PermissoesProvider } from "@/components/providers/permissoes-provider";
import { AvisoSomenteLeitura } from "@/components/acesso/aviso-somente-leitura";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { AuthSessionProvider } from "@/components/providers/session-provider";
import { FaixaConexao } from "@/components/pwa/faixa-conexao";
import { EnviarJaFeitas } from "@/components/os/ja-feita/enviar-pendentes";
import { CascaTecnico } from "@/components/tecnico/casca-tecnico";
import { Avisos } from "@/components/ui/avisos";
import { emModoTecnico } from "@/lib/tecnico/modo";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { ehDonoDoFrivo } from "@/lib/anotacoes/dono";
import { AnotacoesCarregador } from "@/components/anotacoes/carregador";
import { SincronizarAcesso } from "@/components/acesso/sincronizar-acesso";
import { nomeDaEmpresa } from "@/lib/empresa/nome";
import { fotoDoUsuarioPorEndereco } from "@/lib/usuario/foto-server";
import { ROTA_OCORRENCIAS, rotasDesligadasPorConfiguracao } from "@/lib/navegacao/rotas-por-configuracao";
import { pode, type Permissoes } from "@/lib/permissoes";
import { contarAlteracoesPendentes } from "@/lib/equipamento/alteracoes-campo-server";
import { ROTA_CONFERIR_CADASTRO } from "@/lib/equipamento/alteracoes-campo";
import { tiposQuePodeTratar } from "@/lib/ocorrencias/regras";
import { contarAbertas } from "@/lib/ocorrencias/servidor";
import { avisoIbsCbsDaEmpresa } from "@/lib/nfse/ibscbs-server";
import { AvisoIbsCbs } from "@/components/fiscal/aviso-ibscbs";
import { encerramentoVigente } from "@/lib/encerramento/servidor";
import { AvisoContaEncerrando } from "@/components/encerramento/aviso-conta-encerrando";
import { iaNoTopo } from "@/lib/ia/ferramentas";
import { assinaturaDaEmpresaAparece, estadoDaEmpresa } from "@/lib/assinatura/servidor";
import { textoDaFaixa } from "@/lib/assinatura/regras";
import { textoDoFimDoDesconto } from "@/lib/assinatura/fim-do-desconto";
import { textoDoReajuste } from "@/lib/assinatura/reajuste";
import { cobrancaLigada } from "@/lib/assinatura/ligada";
import { chaveDiaCivil, hojeDiaCivil } from "@/lib/fuso";
import { AvisoAssinatura } from "@/components/assinatura/aviso-assinatura";
import { AtalhosTeclado } from "@/components/layout/atalhos-teclado";
import { ColarValor } from "@/components/ui/colar-valor";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Sem sessão válida (inclusive usuário inativado): limpa o cookie e vai para o login, que volta a este endereço
  const session = await exigirSessao();

  // Técnico puro: sem o menu do sistema (o middleware só deixa ele aqui no checklist do veículo)
  if (emModoTecnico(session.user)) {
    return (
      <AuthSessionProvider session={session}>
        <PermissoesProvider role={session.user.role} permissoes={session.user.permissoes} usuarioId={session.user.id} empresaId={session.user.empresaId}>
          <Avisos />
          <SincronizarAcesso mudou={session.user.acessoMudou === true} />
          <SincronizarPush usuarioId={session.user.id} />
          <CascaTecnico>{children}</CascaTecnico>
        </PermissoesProvider>
      </AuthSessionProvider>
    );
  }

  // Avatar vem do banco (fora do JWT, para não estourar o cookie com base64) e, junto, os MÓDULOS
  // que a empresa desligou: a permissão do usuário também é a do cadastro de agora (lib/sessao-ativa),
  // e o que a empresa tem é lido aqui a cada navegação — desligar um módulo vale na hora, sem derrubar sessão de ninguém.
  // A34: o número do menu Ocorrências (as abertas dos tipos que a pessoa trata; sem tipo, nem consulta)
  const tiposOcorrencia = tiposQuePodeTratar(session.user.permissoes as Permissoes, session.user.role);
  // A24/A30: o número de Equipamentos › Conferir cadastro (as alterações feitas em campo a conferir), só para quem decide
  const confereCadastro = pode(session.user.permissoes, "equipamentos", "editar", session.user.role);
  // Reforma tributária: o aviso fino do topo, só para quem pode preencher os Dados fiscais
  // O contador (somente leitura) tem "Fiscal" para ver as notas, mas não preenche configuração nenhuma
  // Conta em encerramento: o administrador consulta, sem alterar nada (lib/encerramento/bloqueio)
  const contaEncerrando = session.user.contaEncerrando === true;
  // Assinatura do Frivo em atraso depois da carência: a empresa toda fica em somente leitura (o middleware recusa as
  // gravações; aqui as telas escondem os botões de alterar, como no perfil Contador)
  const assinaturaBloqueada = session.user.assinaturaBloqueada === true;
  const somenteLeitura = session.user.somenteLeitura === true || assinaturaBloqueada || contaEncerrando;
  const cuidaDoFiscal = pode(session.user.permissoes, "financeiro", "fiscal", session.user.role) && !somenteLeitura;
  const adminDaEmpresa = session.user.role === "ADMIN" || session.user.role === "SUPER_ADMIN";
  const [avatarUrl, desligados, empresaNome, rotasDesligadas, ocorrenciasAbertas, alteracoesAConferir, avisoIbsCbs, encerramento, assinatura, planoAparece] = await Promise.all([
    fotoDoUsuarioPorEndereco(session.user.empresaId, session.user.id).catch(() => null),
    modulosDesligados(session.user.empresaId),
    nomeDaEmpresa(session.user.empresaId),
    rotasDesligadasPorConfiguracao(session.user.empresaId),
    contarAbertas(session.user.empresaId, tiposOcorrencia).catch(() => 0),
    confereCadastro ? contarAlteracoesPendentes(session.user.empresaId).catch(() => 0) : Promise.resolve(0),
    cuidaDoFiscal ? avisoIbsCbsDaEmpresa(session.user.empresaId).catch(() => false) : Promise.resolve(false),
    contaEncerrando ? encerramentoVigente(session.user.empresaId).catch(() => null) : Promise.resolve(null),
    // A faixa da assinatura (fim do teste, atraso, somente leitura): falha de leitura não derruba a página
    // Sem a cobrança ligada (sem a chave do Asaas em produção), nenhuma faixa de assinatura
    cobrancaLigada() ? estadoDaEmpresa(session.user.empresaId).catch(() => null) : Promise.resolve(null),
    // O link "Configurações e plano" do topo: Plano e faturamento é do administrador, na empresa que tem assinatura
    adminDaEmpresa ? assinaturaDaEmpresaAparece(session.user.empresaId).catch(() => false) : Promise.resolve(false),
  ]);
  const textoAssinatura = assinatura
    ? textoDaFaixa(assinatura.estado, assinatura.testeAte) ?? (assinatura.estado.fase === "EM_DIA"
      ? textoDoFimDoDesconto(assinatura.fimDoDesconto) ?? textoDoReajuste(assinatura.reajuste, chaveDiaCivil(hojeDiaCivil()))
      : null)
    : null;
  const contadores: Record<string, number> = rotasDesligadas.includes(ROTA_OCORRENCIAS) ? {} : { [ROTA_OCORRENCIAS]: ocorrenciasAbertas };
  if (alteracoesAConferir > 0) contadores[ROTA_CONFERIR_CADASTRO] = alteracoesAConferir;
  // O nome da empresa no menu e no cabeçalho vem do cadastro (lib/empresa/nome), não do token do login:
  // renomear em Configurações › Empresa aparece na próxima navegação, e empresa sem nome fantasia mostra a razão social
  const sessao = { ...session, user: { ...session.user, empresaNome: empresaNome || session.user.empresaNome } };
  // Frivo IA no topo: a tela recebe só o booleano (a chave nunca sai do servidor)
  const frivoIA = iaNoTopo(!!process.env.ANTHROPIC_API_KEY, {
    empresaId: session.user.empresaId, usuarioId: session.user.id, permissoes: (session.user.permissoes ?? {}) as Permissoes,
    role: session.user.role, desligados,
  });

  return (
    <AuthSessionProvider session={sessao}>
      <PermissoesProvider role={session.user.role} permissoes={session.user.permissoes} usuarioId={session.user.id} empresaId={session.user.empresaId} somenteLeitura={somenteLeitura}>
       <ModulosProvider desligados={[...desligados]} rotasDesligadas={rotasDesligadas} contadores={contadores}>
        {/* Impressão (QA-58): a casca de tela cheia (h-screen + overflow-hidden) e a rolagem do <main> cortavam o
            papel na 1ª folha; no print tudo vira fluxo normal e as barras de navegação somem */}
        <div data-escritorio="" className="flex h-screen overflow-hidden bg-surface-page print:block print:h-auto print:overflow-visible print:bg-white">
          <Avisos />
          {/* Papel e permissões vêm do cadastro a cada requisição; este mantém o cookie (que o portão
              do middleware lê) igual a eles — conceder ou retirar acesso vale sem sair e entrar */}
          <SincronizarAcesso mudou={session.user.acessoMudou === true} />
          <SincronizarPush usuarioId={session.user.id} />
          {/* N + letra cria (o menu Novo) e "?" lista os atalhos: só no painel, não no app do técnico */}
          <AtalhosTeclado />
          <RegistrarAcesso />
          <ColarValor />
          <SplashScreen />
          {/* iPhone instalado: a barra de status é translúcida e o relógio é sempre branco; sobre o cabeçalho branco ele
              sumia. A faixa na cor do Frivo fica por cima de tudo, só na altura da área segura (0 fora do iPhone) */}
          <div aria-hidden className="fixed inset-x-0 top-0 h-[var(--area-segura-topo)] bg-acento pointer-events-none z-[110] lg:hidden print:hidden" data-faixa-relogio />
          <Sidebar session={sessao} avatarUrl={avatarUrl} fixacaoInicial={fixacaoDoCookie((await cookies()).get(COOKIE_MENU_LATERAL)?.value, session.user.id)} />
          <MobileShell session={sessao} avatarUrl={avatarUrl} />
          <div className="flex flex-col flex-1 min-w-0 overflow-hidden print:block print:overflow-visible">
            <Header session={sessao} avatarUrl={avatarUrl} frivoIA={frivoIA} planoAparece={planoAparece} />
            {contaEncerrando && <AvisoContaEncerrando reativarAte={encerramento?.reativarAte.toISOString() ?? null} />}
            {!contaEncerrando && assinatura && textoAssinatura && <AvisoAssinatura fase={assinatura.estado.fase} texto={textoAssinatura} admin={adminDaEmpresa} cancelada={assinatura.estado.cancelada === true} testeAcabou={assinatura.estado.testeAcabou === true} />}
            {session.user.somenteLeitura === true && <AvisoSomenteLeitura empresa={sessao.user.empresaNome} />}
            {avisoIbsCbs && <AvisoIbsCbs />}
            <FaixaConexao />
            {/* OS do que já foi feito, confirmada sem internet: sobe quando o sinal volta */}
            <EnviarJaFeitas usuarioId={session.user.id} />
            <InstallBanner />
            {/* lg:pb: o fim da página reserva o espaço do botão "Anotar" quando a ferramenta do dono está montada
                (--folga-anotacoes; sem ela, os 1.5rem de sempre): o rodapé do formulário rola até acima dele */}
            <main id="conteudo-scroll" className="relative flex-1 overflow-y-auto scroller-mobile p-4 sm:p-6 pb-24 lg:pb-[max(1.5rem,var(--folga-anotacoes,0px))] print:block print:h-auto print:overflow-visible print:p-0">
              <PullToRefresh scrollTargetId="conteudo-scroll" />
              {/* A largura máxima do módulo (Financeiro 1606px como o CA; no Operacional, formulários, detalhes, Painel
                  e configurações 1440px, e as listas na largura toda, como o Field) */}
              <LarguraConteudo>{children}</LarguraConteudo>
            </main>
          </div>
          <MobileBottomNav />
          {/* Sessão vencida no meio de um formulário: a entrada por cima da tela, sem perder o que foi digitado */}
          <EntrarDeNovo email={session.user.email ?? ""} usuarioId={session.user.id} />
          {/* ANOTAÇÕES INTERNAS — ferramenta de construção do DONO do Frivo (role SUPER_ADMIN), não
              recurso do cliente. Esta é a 1ª das três travas: quem não é o dono não recebe nem a
              tag no HTML, e por isso nem chega a baixar o chunk da ferramenta (a 2ª trava está em
              components/anotacoes/carregador.tsx; a 3ª é o 403 nas rotas). Sem consulta nova:
              o papel já viaja no token da sessão. */}
          {ehDonoDoFrivo(session.user) && <AnotacoesCarregador usuarioId={session.user.id} />}
        </div>
       </ModulosProvider>
      </PermissoesProvider>
    </AuthSessionProvider>
  );
}
