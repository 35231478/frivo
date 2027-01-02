import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { authConfig } from "@/auth.config";
import { destinoSemPermissao, portaoBarra } from "@/lib/permissoes";
import { apagarCookiesDaSessao, loginAposEncerrar, semCookieDaSessao } from "@/lib/acesso/cookie-sessao";
import { destinoModoTecnicoComRetorno, emModoTecnico } from "@/lib/tecnico/modo";
import { ROTA_INICIO } from "@/lib/inicio/rota";
import { MSG_SESSAO_EXPIRADA_API, semSessao } from "@/lib/acesso/sem-sessao";
import { CABECALHO_CAMINHO } from "@/lib/acesso/sem-sessao-pagina";
import { MENSAGEM_TROCA_PENDENTE, decisaoDaTroca, trocaPendente } from "@/lib/acesso/troca-obrigatoria";
import { MENSAGEM_DOIS_FATORES_PENDENTE, ativacaoPendente, decisaoDoisFatores } from "@/lib/acesso/dois-fatores-obrigatorio";
import { MENSAGEM_SOMENTE_LEITURA, decisaoSomenteLeitura } from "@/lib/acesso/somente-leitura";
import { MENSAGEM_CONTA_ENCERRANDO, decisaoContaEncerrando } from "@/lib/encerramento/bloqueio";
import { decisaoAssinatura, mensagemDoBloqueio, precisaDaAcaoDoCorpo } from "@/lib/assinatura/bloqueio";

// Instância leve do Auth.js (sem provider/bcrypt/Prisma) — apenas lê e verifica o
// JWT da sessão. Isso mantém o bundle do middleware bem abaixo do limite do Edge.
const { auth } = NextAuth(authConfig);

// Rotas liberadas (sem sessão). Mantém as barras finais onde necessário para não
// liberar rotas protegidas semelhantes (ex.: "/qr/" não libera "/qrcodes";
// "/orcamento/" não libera "/orcamentos").
const rotasPublicas = [
  "/login",
  "/sessao-encerrada", // limpa o cookie de uma sessão que o servidor já não aceita
  "/definir-senha",    // convite de usuário e "esqueci a senha" (link assinado, uso único)
  "/confirmar-email",  // a pessoa confirma o novo e-mail de login (link com token, uso único)
  "/esqueci-senha",    // pede o link de nova senha (resposta sempre genérica)
  "/api/auth",        // endpoints internos do Auth.js
  "/api/webhooks",    // webhooks externos (ex.: Banco Inter)
  "/api/email/processar-lembretes", // cron (valida CRON_SECRET internamente)
  "/api/fiscal/reconciliar", // cron das NFS-e paradas (valida CRON_SECRET internamente)
  "/api/cron/faturar-contratos", // cron do faturamento automático dos contratos (valida CRON_SECRET internamente)
  "/api/cron/relatorios-em-espera", // relatório automático das OS concluídas de noite ou no domingo (valida CRON_SECRET internamente)
  "/api/cron/lembretes-pedido", // cron dos lembretes do pedido do cliente (valida CRON_SECRET internamente)
  "/api/cron/regua-cobranca", // Cobrança C2: cron da régua de cobrança por e-mail (valida CRON_SECRET internamente)
  "/api/cron/emails-devolvidos", // cron dos e-mails de cobrança que voltaram (valida CRON_SECRET internamente)
  "/api/cron/resumo-financeiro", // lacunas 22/12: resumo financeiro do dia por e-mail (valida CRON_SECRET internamente)
  "/api/cron/push",  // agendador externo das notificações push (valida CRON_SECRET internamente)
  "/api/cron/arts",  // cron da renovação da ART (valida CRON_SECRET internamente)
  "/api/cron/orcamentos-a-fazer", // R5: cron do aviso de orçamento a fazer vencido (valida CRON_SECRET internamente)
  "/api/cron/boletos-pendentes", // pedidos de boleto sem resposta, fila e novas tentativas (valida CRON_SECRET internamente)
  "/api/cron/conferir-boletos", // conferência diária dos boletos no banco (valida CRON_SECRET internamente)
  "/api/cron/municipios", // a tabela da lista nacional de municípios igual à do código (valida CRON_SECRET internamente)
  "/api/cron/ocorrencias", // A34: cron das ocorrências (etapas, escalonamento, lembretes e resumo; valida CRON_SECRET internamente)
  "/api/cron/notas-recebidas", // busca diária das notas recebidas no PlugNotas (valida CRON_SECRET internamente)
  "/api/cron/encerramentos", // LGPD: avisos e lista das contas em encerramento (valida CRON_SECRET internamente)
  "/api/cron/assinaturas", // conferência diária das faturas da assinatura do Frivo no Asaas (valida CRON_SECRET internamente)
  "/api/cron/relatorios-agendados", // agendador de relatórios por e-mail (valida CRON_SECRET internamente)
  "/api/cron/compras-recorrentes", // Frente F, item 3: gera os pedidos de compra recorrentes do dia (valida CRON_SECRET internamente)
  "/api/cron/ia-autonomia", // Frivo IA, Fase 6: a rotina do nível 3 de autonomia (valida CRON_SECRET internamente)
  "/api/cron/resumo-manha", // Frivo IA, Fase 9: o resumo da manhã do gestor (valida CRON_SECRET internamente)
  "/portal",          // inclui /portal/login
  "/api/portal-auth",
  "/api/portal/",
  "/orcamento/",
  "/visita/",        // confirmação da visita, que o cliente responde (a barra final não libera outra rota)
  "/pedido-compra/",  // PC para o fornecedor (link com token, sem preço)
  "/cotacao/",        // Frente F, item 3: a cotação para o fornecedor responder (link com token, só os preços dele)
  "/medicao/",
  "/obra/",          // boletim de medição da obra que o cliente abre e aprova (não libera "/projetos")
  "/relatorio/",
  "/r/",             // link curto do relatório ao cliente (código aleatório; cancelado = 404)
  "/api/publico/",
  "/boleto/",        // a página do boleto que o cliente abre (link assinado; a barra final não libera outra rota)
  "/avisos/",        // "Parar de receber" do rodapé dos e-mails (link assinado; a barra final não libera outra rota)
  "/art/",           // link da renovação da ART que o RT abre (a barra final não libera "/arts", do escritório)
  "/assinar-documento/", // link para assinar um documento do colaborador (o CPF é conferido antes de mostrar)
  "/admissao/",      // link da admissão digital (a barra final não libera "/admissoes", do RH)
  "/documentacao/",  // link da documentação da equipe, que o cliente abre (não libera "/documentacao-equipe", da empresa)
  "/qr/",
  "/api/qr/",
  "/api/csp-relatorio", // SEG-16: avisos da CSP, que o navegador manda também do portal e dos links públicos
  "/calculadora",     // calculadora de BTU pública (lead do site, sem login)
  "/privacidade",     // páginas institucionais públicas (sem login, indexáveis)
  "/faq",
  "/termos",
  "/teste-gratis",    // destino do CTA da home de vendas
  "/marketing/",      // prints da home de vendas (public/marketing)
  "/opengraph-image", // imagem de compartilhamento da home de vendas
  "/instalar",
  "/offline",
  "/sw.js",
  "/manifest.json",
];

// Públicas por caminho EXATO: a home de vendas ("/" como prefixo liberaria o sistema inteiro).
const rotasPublicasExatas = ["/"];

/**
 * Todo redirecionamento daqui depende do COOKIE da sessão (logado ou não, técnico ou não, com acesso ou não): não pode
 * ficar guardado. O Safari (WebKit, o do iPhone) reaproveitava o 307 de um endereço: quem ganhou acesso depois do
 * login era levado de volta pelo redirecionamento antigo mesmo com o cookie já regravado.
 */
function redirecionar(url: URL): NextResponse {
  const res = NextResponse.redirect(url);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

/**
 * Segue para a página levando o endereço pedido num cabeçalho da REQUISIÇÃO (não vai para o navegador): se o servidor
 * recusar a sessão, a página manda para o login e volta aqui depois (lib/acesso/exigir-sessao › exigirSessao). O valor que o
 * navegador mandar com esse nome é trocado pelo daqui.
 */
function seguir(req: NextRequest): NextResponse {
  const cabecalhos = new Headers(req.headers);
  cabecalhos.set(CABECALHO_CAMINHO, req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.next({ request: { headers: cabecalhos } });
}

const portao = auth(async function middleware(req: NextRequest & { auth: any }) {
  const { pathname } = req.nextUrl;

  const ehRotaPublica = rotasPublicasExatas.includes(pathname) || rotasPublicas.some((rota) => pathname.startsWith(rota));

  if (!req.auth && !ehRotaPublica) {
    // App do técnico: a API responde 401 (o app avisa "Entre de novo" e guarda a fila); a página explica o porquê
    const sem = semSessao(pathname, { metodo: req.method, aceita: req.headers.get("accept") });
    if (sem.tipo === "api") return NextResponse.json({ erro: sem.mensagem ?? MSG_SESSAO_EXPIRADA_API }, { status: 401 });
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    if (sem.motivo) loginUrl.searchParams.set("motivo", sem.motivo);
    return redirecionar(loginUrl);
  }

  // Quem já está logado não vê o login nem a home de vendas: vai direto para o trabalho (o login aberto
  // por /sessao-encerrada nem chega aqui: ver o export abaixo). A tela inicial (empresa + preferência da
  // pessoa) é decidida no servidor, em /inicio (lib/inicio) — o Edge não lê o banco.
  if (req.auth && (pathname === "/login" || pathname === "/")) {
    return redirecionar(new URL(ROTA_INICIO, req.url));
  }

  // Troca de senha no 1º acesso: com a senha definida por outra pessoa e ainda não trocada, só a tela
  // de troca abre (e sair). Página → a tela de troca; API → 403, sem fazer nada (lib/acesso/troca-obrigatoria).
  if (req.auth && !ehRotaPublica) {
    const troca = decisaoDaTroca(pathname, req.auth.user);
    if (troca?.tipo === "api") return NextResponse.json({ erro: MENSAGEM_TROCA_PENDENTE }, { status: 403 });
    if (troca) return redirecionar(new URL(troca.destino, req.url));
    // Troca pendente num caminho liberado (a tela ou a rota da troca): nada mais decide aqui. O modo
    // técnico mandaria a tela de troca para o app, e o app de volta para a troca (ciclo).
    if (trocaPendente(req.auth.user)) return seguir(req);
    // Verificação em duas etapas exigida pelo perfil e ainda não ligada: só a tela de ativação abre (e sair).
    // Página → a ativação; API → 403, sem fazer nada (lib/acesso/dois-fatores-obrigatorio). No caminho liberado, nada
    // mais decide (o modo técnico levaria a ativação para o app, e o app de volta para cá)
    const doisFatores = decisaoDoisFatores(pathname, req.auth.user);
    if (doisFatores?.tipo === "api") return NextResponse.json({ erro: MENSAGEM_DOIS_FATORES_PENDENTE }, { status: 403 });
    if (doisFatores) return redirecionar(new URL(doisFatores.destino, req.url));
    if (ativacaoPendente(req.auth.user)) return seguir(req);
  }

  // Acesso e contador, PR 3: SOMENTE LEITURA (o perfil Contador). Todo pedido que grava é recusado aqui, para todas as
  // rotas, menos o que é da própria conta; as telas de configuração não abrem (lib/acesso/somente-leitura). O cookie
  // que não traz a marca de quem AGORA é contador não vale no servidor (lib/sessao-ativa › motivoDoEncerramento).
  if (req.auth && !ehRotaPublica) {
    const leitura = decisaoSomenteLeitura(pathname, req.method, req.auth.user);
    if (leitura?.tipo === "grava") {
      return leitura.api
        ? NextResponse.json({ erro: MENSAGEM_SOMENTE_LEITURA }, { status: 403 })
        : new NextResponse(MENSAGEM_SOMENTE_LEITURA, { status: 403 });
    }
    // Sem o `de`: o contador tem "Financeiro › Fiscal", e /sem-permissao o devolveria à tela de Dados fiscais (ciclo)
    if (leitura?.tipo === "configuracao" || leitura?.tipo === "formulario") return redirecionar(new URL("/sem-permissao", req.url));
    // Conta em encerramento: só o administrador entra, e nada grava, menos reativar, exportar e a própria conta
    // (lib/encerramento/bloqueio). Cookie sem a marca não vale no servidor (lib/sessao-ativa › motivoDoEncerramento)
    const encerrando = decisaoContaEncerrando(pathname, req.method, req.auth.user);
    if (encerrando?.tipo === "grava") {
      return encerrando.api
        ? NextResponse.json({ erro: MENSAGEM_CONTA_ENCERRANDO }, { status: 403 })
        : new NextResponse(MENSAGEM_CONTA_ENCERRANDO, { status: 403 });
    }
    if (encerrando) return redirecionar(new URL("/configuracoes?secao=encerrar-conta", req.url));
    // Assinatura do Frivo em atraso depois da carência: somente leitura para a empresa toda, menos a própria conta e a
    // assinatura (para pagar). As telas abrem; nada é apagado (lib/assinatura/bloqueio)
    // Em encerramento, a regra é a de cima, que é mais fechada: reativar não espera o pagamento
    // (exportar em massa sai por POST: a ação vem no corpo, lido só neste caso)
    const acaoDoCorpo = precisaDaAcaoDoCorpo(pathname, req.method, req.auth.user)
      ? await req.clone().json().then((b: { acao?: unknown } | null) => b?.acao, () => undefined)
      : undefined;
    const assinatura = req.auth.user.contaEncerrando === true ? null : decisaoAssinatura(pathname, req.method, req.auth.user, acaoDoCorpo);
    if (assinatura) {
      const erro = mensagemDoBloqueio(req.auth.user);
      return assinatura.api ? NextResponse.json({ erro }, { status: 403 }) : new NextResponse(erro, { status: 403 });
    }
  }

  // Modo técnico: o técnico puro fica no app de campo (Meu dia · Agenda · Perfil); o resto do
  // sistema leva para "Meu dia" (link antigo de execução abre a mesma atividade no app)
  if (req.auth && !ehRotaPublica && emModoTecnico(req.auth.user)) {
    // O endereço pedido vai junto (`de`): se o acesso ao escritório foi concedido depois do login, o cookie daqui
    // ainda é o antigo — o app confere a sessão de agora e devolve a pessoa ao endereço (como /sem-permissao)
    const destino = destinoModoTecnicoComRetorno(pathname, req.nextUrl.search);
    if (destino) return redirecionar(new URL(destino, req.url));
  }

  // Controle de acesso por perfil: se a rota exige um módulo e o usuário não pode entrar nele
  // (lib/permissoes.ts › podeEntrarNoModulo), redireciona para /sem-permissao (ADMIN passa direto).
  // O endereço pedido vai junto (`de`): se o acesso foi concedido depois do login, o token daqui
  // ainda é o antigo — /sem-permissao confere no cadastro e devolve a pessoa ao endereço.
  // Rota sem módulo no mapa (lib/permissoes.ts › moduloDaRota) não é rota aberta: é rota em que a
  // PÁGINA confere a permissão certa — a de uma ação que não depende de "visualizar" o módulo.
  if (req.auth && !ehRotaPublica) {
    const user = req.auth.user;
    if (portaoBarra(pathname, user?.permissoes, user?.role)) {
      return redirecionar(new URL(destinoSemPermissao(pathname), req.url));
    }
  }

  return seguir(req);
});

// O middleware LÊ a sessão, mas não regrava o cookie dela: uma resposta que saiu com o cookie antigo
// gravaria o acesso antigo por cima do novo (lib/acesso/cookie-sessao › semCookieDaSessao).
export default async function middleware(req: NextRequest, ev: NextFetchEvent) {
  // BLINDAGEM ANTI-LOOP: o login aberto por /sessao-encerrada (?sessao=encerrada) aparece SEMPRE, mesmo
  // com um cookie que o JWT ainda dá como válido — o servidor já o recusou, e mandar para /dashboard
  // fecharia o ciclo (/dashboard → /sessao-encerrada → /login → /dashboard…, ERR_TOO_MANY_REDIRECTS).
  // E apaga de novo todos os pedaços do cookie da sessão, com os atributos do Auth.js (Secure no __Secure-).
  if (loginAposEncerrar(req.nextUrl)) {
    const res = NextResponse.next();
    apagarCookiesDaSessao(res, req.cookies.getAll().map((c) => c.name));
    return res;
  }
  const res = await portao(req as any, ev as any);
  return res ? semCookieDaSessao(res) : res;
}

export const config = {
  matcher: [
    // Ignora assets estáticos e arquivos do PWA (service worker, workbox, manifest, ícones) e as
    // rotas do próprio Auth.js (/api/auth/*): lá o middleware não decide nada, e o cookie da sessão
    // que ele regrava (com o token que chegou) não pode competir com o que /api/auth/session grava
    // com o acesso atualizado do cadastro (lib/acesso/acesso-atual). "login/…" são as imagens do fundo do login
    // (public/login/) — o "/login" em si (a página) continua passando aqui. "bancos/…" são os logos dos bancos (public/bancos/).
    "/((?!_next/static|_next/image|api/auth/|favicon.ico|sw.js|swe-worker-.*|worker-.*|workbox-.*|fallback-.*|manifest.json|icons/.*|login/.*|bancos/.*|.*\\.png$).*)",
  ],
};
