import type { NextConfig } from "next";
import type { RuntimeCaching } from "workbox-build";
import withPWAInit from "@ducanh2912/next-pwa";
import path from "node:path";
import { ARQUIVOS as REACT_DO_NAVEGADOR } from "./scripts/react-hidratacao.cjs";

/**
 * O que o service worker guarda no aparelho (exportado para os testes). A primeira regra que casa vence.
 * Os urlPattern viram texto dentro do sw.js gerado: cada função só pode usar o que está nela mesma (nada de
 * constante de fora).
 */
/**
 * VO-36 (varredura de 22/12): sem internet, a tela que não estava guardada no aparelho tem de abrir a página
 * "Sem internet" (`fallbacks.document`). O next-pwa põe nas regras um `handlerDidError` próprio, mas ele chega ao
 * sw.js transpilado e chama `_async_to_generator`/`_ts_generator`, que não existem lá: dava ReferenceError e a
 * navegação terminava em ERR_FAILED. Com o nosso plugin na regra, o next-pwa não põe o dele. Sem `async` e sem
 * nada de fora da função: ela vira texto dentro do sw.js. `fallback` é o do worker de fallback do next-pwa
 * (`/offline` para documento; erro de rede para o resto).
 */
export const paginaSemInternet = {
  handlerDidError: ({ request }: { request: Request }) => (globalThis as any).fallback(request),
};

export const cacheDoServiceWorker: RuntimeCaching[] = [
  {
    // QA-61: a exportação de dados nunca passa por cache — o .zip é a cópia dos dados da empresa (não fica no
    // navegador) e a lista "Últimas exportações" precisa vir do servidor, não de uma resposta guardada
    urlPattern: ({ url }: { url: URL }) => url.pathname.startsWith("/api/configuracoes/exportar-dados"),
    handler: "NetworkOnly",
  },
  {
    // SEG-05 (varredura de segurança 18/12): o portal do cliente e os links públicos com token (orçamento,
    // relatório, medição, boleto, QR...) nunca ficam guardados no aparelho. Eles abrem em celular e computador
    // de terceiros (cliente, portaria, recepção): a cópia guardada mostraria CPF/CNPJ, valores e o próprio token
    // a quem usar o aparelho depois, sem login nenhum. Não precisam de modo offline.
    urlPattern: ({ url }: { url: URL }) =>
      /^\/(portal(\/|$)|api\/(portal|portal-auth|publico|qr)(\/|$)|(orcamento|relatorio|r|medicao|obra|boleto|pedido-compra|art|admissao|assinar-documento|documentacao|qr)\/|(definir-senha|confirmar-email)(\/|$))/.test(url.pathname),
    handler: "NetworkOnly",
  },
  {
    // App do técnico: UMA página (Meu dia/Agenda/Perfil/OS são vistas dela, escolhidas pela query).
    // ignoreSearch: sem sinal, qualquer /tecnico?… abre a cópia guardada; os dados vêm do aparelho.
    urlPattern: ({ request, url }: { request: Request; url: URL }) => request.mode === "navigate" && url.pathname === "/tecnico",
    handler: "NetworkFirst",
    options: {
      plugins: [paginaSemInternet],
      cacheName: "frivo-tecnico",
      networkTimeoutSeconds: 4,
      matchOptions: { ignoreSearch: true },
      expiration: { maxEntries: 4, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
  {
    // Navegações (páginas) — tenta a rede primeiro, cai no cache se offline
    urlPattern: ({ request }: { request: Request }) => request.mode === "navigate",
    handler: "NetworkFirst",
    options: {
      plugins: [paginaSemInternet],
      cacheName: "frivo-paginas",
      networkTimeoutSeconds: 3,
      expiration: { maxEntries: 60, maxAgeSeconds: 7 * 24 * 60 * 60 },
    },
  },
  {
    // APIs internas — rede primeiro com timeout curto. As do app do técnico ficam de fora: ele guarda
    // os próprios dados no aparelho (IndexedDB) e precisa saber quando a resposta é de verdade da rede.
    // Fora também o que uma tela aberta o dia todo pergunta a cada minuto (posições, versão da agenda, sino): a cópia
    // guardada de uma hora atrás apareceria como se fosse de agora
    urlPattern: ({ url }: { url: URL }) => url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/tecnico/")
      && !/^\/api\/(calendario\/versao|mapa\/posicoes|alertas|notificacoes)$/.test(url.pathname),
    handler: "NetworkFirst",
    options: {
      plugins: [paginaSemInternet],
      cacheName: "frivo-api",
      networkTimeoutSeconds: 3,
      expiration: { maxEntries: 100, maxAgeSeconds: 24 * 60 * 60 },
    },
  },
  {
    // Imagens e ícones do Frivo. Os de outro site (quadros e ícones do mapa) o navegador busca sozinho: buscados pelo
    // service worker, passam a valer pelo connect-src da CSP, que não os libera, e o mapa ficava em branco
    urlPattern: ({ request, sameOrigin }: { request: Request; sameOrigin: boolean }) => sameOrigin && request.destination === "image",
    handler: "StaleWhileRevalidate",
    options: {
      plugins: [paginaSemInternet],
      cacheName: "frivo-imagens",
      expiration: { maxEntries: 120, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
  {
    // Assets estáticos (JS/CSS/fontes) do Frivo; o CSS do mapa vem de outro site (ver a regra das imagens)
    urlPattern: ({ request, sameOrigin }: { request: Request; sameOrigin: boolean }) =>
      sameOrigin && ["style", "script", "worker", "font"].includes(request.destination),
    handler: "StaleWhileRevalidate",
    options: {
      plugins: [paginaSemInternet],
      cacheName: "frivo-assets",
      expiration: { maxEntries: 100, maxAgeSeconds: 30 * 24 * 60 * 60 },
    },
  },
];

/**
 * O que NÃO entra no precache do service worker. Os três primeiros são o padrão do next-pwa (repetidos porque
 * `exclude` substitui o padrão).
 *
 * VO-35 (varredura de 22/12): os pedaços das janelas por cima do escritório (rotas `@camada`, com `(.)` e `[id]`)
 * vão para a lista com `%5B…%5D` e o servidor responde 404. Um 404 no precache derruba a instalação inteira do
 * service worker (fica "redundant"), e aí o app do colaborador não reabre sem sinal. Esses pedaços são só do
 * escritório e continuam vindo da rede quando a tela abre.
 *
 * Celular ruim (3ª rodada do app, 22/12): o precache tinha 881 arquivos (6,3 MB comprimidos, 15,7 MB no aparelho), baixados
 * por todo celular ao instalar e a cada versão nova. Saem: os ~600 pedaços vazios das rotas `/api` (o navegador nunca
 * os pede; no 3G eram centenas de idas ao servidor) e as imagens da página de vendas e do fundo do login (pedem sinal
 * de qualquer jeito). As telas do escritório continuam (o escritório também abre sem sinal).
 */
const EXCLUIR_DO_PRECACHE = [/\/_next\/static\/.*(?<!\.p)\.woff2/, /\.map$/, /^manifest.*\.js$/, /\/@camada\//, /static\/chunks\/app\/api\//];
/** Os arquivos de `public` que não entram no precache (o `noprecache` é o padrão do next-pwa) */
const PUBLICO_FORA_DO_PRECACHE = ["!noprecache/**/*", "!marketing/**/*", "!login/**/*.webp"];

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  // Reler quando a conexão volta: só no sistema do escritório (components/pwa/faixa-conexao), sem recarregar a página;
  // no app do técnico a volta do sinal só sincroniza (não interrompe uma foto ou observação)
  reloadOnOnline: false,
  // Desligados (docs/performance-abertura-telas.md): a cada troca de endereço, um worker baixava de novo o HTML inteiro
  // da página (o servidor montava a tela duas vezes; toda OS aberta pela primeira vez) e todos os scripts dela, para
  // guardar nos caches "pages", "static-js-assets" e "static-style-assets". Nenhuma regra do service worker lê esses
  // caches (as nossas usam os frivo-*): era só trabalho a mais no servidor e dados a mais no celular. O modo offline
  // continua pelas regras de cacheDoServiceWorker (o app do técnico em frivo-tecnico, as páginas em frivo-paginas).
  cacheOnFrontEndNav: false,
  aggressiveFrontEndNavCaching: false,
  // VO-36: a regra própria do next-pwa para "/" (start-url) chega ao sw.js com um cacheWillUpdate transpilado que
  // chama helpers inexistentes: "/" nunca era guardado e, sem internet, não tinha a página "Sem internet". Sem ela,
  // "/" cai na regra das páginas (frivo-paginas), que guarda e tem o fallback.
  cacheStartUrl: false,
  dynamicStartUrl: false,
  fallbacks: {
    document: "/offline",
  },
  publicExcludes: PUBLICO_FORA_DO_PRECACHE,
  workboxOptions: {
    runtimeCaching: cacheDoServiceWorker,
    exclude: EXCLUIR_DO_PRECACHE,
  },
});

// Memória do build (ver docs/build-memoria.md, com as medições):
// - na Vercel (VERCEL definido) o `next build` NÃO repete a checagem de tipos nem o lint. A etapa de tipos é a que mais
//   consome memória e, somada ao resto, estourava a máquina de 8 GB da Vercel (SIGKILL). Quem garante os tipos é o
//   job Typecheck do CI (`tsc --noEmit`, portão obrigatório do PR); no CI e local o next build continua checando;
// - webpackBuildWorker: compila num processo à parte, que termina antes da geração das páginas e devolve a memória.
//   O Next só liga sozinho quando não há `webpack` próprio, e o next-pwa tem o dele. O PWA sai igual (medido);
// - webpackMemoryOptimizations: um pouco menos de memória na compilação (medido: também um pouco mais rápido);
// - na Vercel (16/12) e no build do CI (24/12), sem o cache do webpack: com ele a compilação usa 4 GB a mais.
// - o job "Build de produção" do CI segue as MESMAS regras (FRIVO_BUILD_COMO_VERCEL=1), com o mesmo teto de memória do
//   scripts/build.mjs: o que não cabe na Vercel falha no CI, e não no deploy. Os tipos são do job Typecheck, exigido pelo
//   mesmo portão. FRIVO_BUILD_SEM_TIPOS=1 pula só os tipos (o build com as rotas agrupadas usa).
export const comoNaVercel = (env: Record<string, string | undefined>): boolean => !!env.VERCEL || env.FRIVO_BUILD_COMO_VERCEL === "1";
const naVercel = comoNaVercel(process.env);
const semTiposNoBuild = naVercel || process.env.FRIVO_BUILD_SEM_TIPOS === "1";

/**
 * Cache do webpack desligado no build de produção da Vercel (16/12) e do CI (24/12). O cache em disco é guardado e
 * serializado dentro do processo da compilação, que passa a usar cerca de 4 GB a mais (docs/build-memoria.md).
 * FRIVO_BUILD_SEM_CACHE=1 desliga em outro lugar. Local e no `next dev` o cache continua.
 */
export function semCacheDoWebpack(env: Record<string, string | undefined>, dev: boolean): boolean {
  return (comoNaVercel(env) || env.FRIVO_BUILD_SEM_CACHE === "1") && !dev;
}

/**
 * No bundle do SERVIDOR, o módulo que muitos arquivos do escritório repetem vai para um arquivo comum: um das telas e um
 * das rotas de API (docs/build-memoria.md, 01/01). O padrão do Next só junta o pedaço de 20 KB ou mais; o módulo menor é
 * copiado em cada rota, e a compilação segura todas as cópias na memória.
 *
 * App do técnico, portal, entrada e links públicos ficam FORA: são leves, e carregar o arquivo inteiro atrasava a
 * primeira chamada (+132 ms em 24/12). Os mínimos são altos pelo mesmo motivo: no comum só entra o que muita rota já usa.
 *
 * Telas, rotas e o que fica fora se dividem em separado, com os grupos padrão do webpack desligados: num grupo só, o que
 * sai de um lado volta a ser copiado no outro. O navegador e o middleware não mudam.
 */
export const TELAS_PARA_O_COMUM = 120;
export const ROTAS_PARA_O_COMUM = 300;
/** Pastas de app/api que não são do escritório: app do técnico, portal, links públicos, entrada e chamadas de fora */
export const API_FORA_DO_ESCRITORIO = ["tecnico", "portal", "portal-auth", "publico", "qr", "auth", "cron", "webhooks", "push", "csp-relatorio"];
type Grupo = { name?: string | null; parentsIterable: Iterable<Grupo> };
type Pedaco = { name?: string | null; groupsIterable: Iterable<Grupo> };
export const telaDoEscritorio = (nome: string): boolean => /^app\/\(dashboard\)\/(.*\/)?page$/.test(nome);
export const rotaDoEscritorio = (nome: string): boolean => {
  const pasta = nome.match(/^app\/api\/([^/]+)\/(?:.*\/)?route$/)?.[1];
  return !!pasta && !API_FORA_DO_ESCRITORIO.includes(pasta);
};
/** As entradas que carregam o pedaço. As rotas agrupadas (scripts/agrupar-rotas.mjs) são pedaços sem nome, pedidos pela rota do grupo */
function entradasDoPedaco(pedaco: Pedaco): string[] {
  if (pedaco.name) return [pedaco.name];
  const vistos = new Set<Grupo>(pedaco.groupsIterable), entradas: string[] = [];
  for (const grupo of vistos) {
    const pais = [...grupo.parentsIterable];
    if (pais.length) pais.forEach((pai) => vistos.add(pai));
    else entradas.push(grupo.name ?? "");
  }
  return entradas;
}
const daTela = (pedaco: Pedaco) => telaDoEscritorio(pedaco.name ?? "");
const daRota = (pedaco: Pedaco) => { const entradas = entradasDoPedaco(pedaco); return entradas.length > 0 && entradas.every(rotaDoEscritorio); };
/** Só JavaScript (o CSS tem a divisão dele). `enforce`: vale também para o módulo pequeno, que é o que o padrão repete */
const comum = { enforce: true, priority: 50, test: (modulo: { type?: string }) => !!modulo.type?.startsWith("javascript/") };
/** O resto: a regra padrão do webpack (dois arquivos ou mais, 20 KB) */
const resto = { minChunks: 2, priority: -20, reuseExistingChunk: true };
const restoDoEscritorio = { ...resto, maxInitialRequests: 100, maxAsyncRequests: 100 };
export const PEDACOS_DO_SERVIDOR = {
  default: false as const,
  defaultVendors: false as const,
  comumTelas: { ...comum, name: "comum-telas-escritorio", chunks: daTela, minChunks: TELAS_PARA_O_COMUM },
  comumRotas: { ...comum, name: "comum-rotas-escritorio", chunks: daRota, minChunks: ROTAS_PARA_O_COMUM },
  restoTelas: { ...restoDoEscritorio, chunks: daTela },
  restoRotas: { ...restoDoEscritorio, chunks: daRota },
  foraDoEscritorio: { ...resto, chunks: (pedaco: Pedaco) => !daTela(pedaco) && !daRota(pedaco) },
};

/** Só no bundle do servidor de produção (Node): nem navegador, nem middleware, nem `next dev` */
export function juntarRepetidosNoServidor(config: { optimization?: { splitChunks?: any } }, { dev, nextRuntime }: { dev: boolean; nextRuntime?: string }): void {
  const divisao = config.optimization?.splitChunks;
  if (dev || nextRuntime !== "nodejs" || !divisao) return;
  divisao.cacheGroups = { ...divisao.cacheGroups, ...PEDACOS_DO_SERVIDOR };
}

/**
 * Abertura no celular (JavaScript que a tela baixa sem usar): no bundle do NAVEGADOR, o código do próprio Frivo é
 * marcado como sem efeito colateral ao ser importado. Com isso o webpack deixa de levar o módulo que só foi importado
 * por causa de uma constante que nem é usada: o cabeçalho pegava `FILTRO_SEM_NOTA` em lib/nfse/nota e, junto, a
 * classificação do IBS/CBS, as tabelas, a admissão e o zod, em toda tela do painel.
 *
 * Fora da regra, porque importar já faz algo: os CSS (que o Next trata à parte) e lib/forms/zod-ptbr (põe as mensagens
 * do zod em português). Quem criar outro arquivo assim (import "x" sem usar nada dele) põe aqui. O servidor não muda.
 */
export const SO_PELO_EFEITO = [/[\\/]lib[\\/]forms[\\/]zod-ptbr\.ts$/];

export function regraSemEfeitoColateral(raiz: string) {
  return {
    test: /\.(ts|tsx|js|jsx|mjs)$/,
    include: raiz,
    exclude: [/[\\/]node_modules[\\/]/, ...SO_PELO_EFEITO],
    sideEffects: false,
  };
}

/**
 * SEG-16 (varredura de segurança 18/12): a política de conteúdo (CSP) dos scripts, estilos, imagens e conexões.
 * Passo 1 (PR 1): foi em Content-Security-Policy-Report-Only, só avisando. Passo 2 (este): VALE — vai no
 * Content-Security-Policy, junto com o frame-ancestors, e o navegador bloqueia o que estiver fora da lista. O
 * report-uri continua: o que for bloqueado chega em /api/csp-relatorio (uma linha no log, sem token).
 *
 * O que vem de fora e precisa estar aqui:
 * - mapa: o CSS e os ícones do Leaflet (unpkg.com), os quadros do OpenStreetMap e a busca de endereço (nominatim);
 * - CEP: viacep.com.br e brasilapi.com.br, consultados pelo navegador (lib/cep.ts);
 * - WhatsApp (Configurações): o SDK da Meta (connect.facebook.net), as janelas e a API dela;
 * - arquivos: as rotas de arquivo redirecionam para a URL assinada do Vercel Blob; as fotos antigas ficam no S3/utfs.io;
 * - PDF e anexos abrem num iframe da própria origem (às vezes blob:); o service worker do app (worker-src).
 * 'unsafe-inline' fica nos scripts por ora: o Next põe scripts inline na página. Trocar por nonce é um passo à parte.
 */
export function politicaDeConteudo(env: Record<string, string | undefined>): string {
  // A barra de comentários da Vercel só aparece nos previews
  const vercelLive = env.VERCEL_ENV === "preview" ? " https://vercel.live" : "";
  // Só no `next dev`: o modo de desenvolvimento do Next/React usa eval (recarga e mensagens de erro); sem isso a página
  // não hidrata e o login local não funciona. Produção, preview e testes: nunca (NODE_ENV não é "development")
  const evalDoDev = env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const diretivas: [string, string][] = [
    ["default-src", "'self'"],
    ["script-src", `'self' 'unsafe-inline'${evalDoDev} https://connect.facebook.net${vercelLive}`],
    ["style-src", `'self' 'unsafe-inline' https://unpkg.com${vercelLive}`],
    ["img-src", "'self' data: blob: https://*.tile.openstreetmap.org https://unpkg.com https://*.blob.vercel-storage.com https://*.amazonaws.com https://utfs.io https://*.facebook.com https://*.fbcdn.net" + vercelLive],
    ["font-src", `'self' data:${vercelLive}`],
    ["connect-src", `'self' https://nominatim.openstreetmap.org https://viacep.com.br https://brasilapi.com.br https://*.facebook.com https://*.blob.vercel-storage.com${vercelLive}`],
    ["media-src", "'self' blob: data: https://*.blob.vercel-storage.com https://*.amazonaws.com"],
    ["frame-src", `'self' blob: data: https://*.facebook.com https://*.blob.vercel-storage.com${vercelLive}`],
    ["worker-src", "'self' blob:"],
    ["manifest-src", "'self'"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["report-uri", "/api/csp-relatorio"],
  ];
  return diretivas.map(([nome, valor]) => `${nome} ${valor}`).join("; ");
}

/**
 * Onde a CSP das páginas vale: em tudo, MENOS nas rotas que servem arquivo, que mandam a CSP delas (sandbox: um
 * HTML/SVG enviado como anexo ou foto não roda nada ao abrir sozinho). O cabeçalho do next.config SUBSTITUI o que a
 * rota manda (o middleware também): com a CSP das páginas em "/:path*", o sandbox das rotas de arquivo nunca chegava
 * ao navegador. Ficam de fora:
 * - /api/... (anexos, fotos, áudio, documentos; o JSON das APIs não é página), menos /api/auth/... (as telas do login);
 * - as fotos dos links públicos: /relatorio/.../foto/... e /obra/diario/foto/...
 * Os outros cabeçalhos (nosniff, X-Frame-Options, HSTS...) continuam em todas as rotas.
 */
export const ROTAS_COM_CSP_DAS_PAGINAS = "/:path((?!api/(?!auth/)|relatorio/.+/foto/|obra/diario/foto/).*)";

/** A CSP das páginas (SEG-16, passo 2: VALE, ver politicaDeConteudo), com o frame-ancestors que já valia antes */
export function cspDasPaginas(env: Record<string, string | undefined>): { key: string; value: string }[] {
  return [{ key: "Content-Security-Policy", value: `frame-ancestors 'self'; ${politicaDeConteudo(env)}` }];
}

/** Os cabeçalhos de segurança de todas as rotas (exportado para os testes). A CSP das páginas vai à parte: cspDasPaginas */
export function cabecalhosDeSeguranca(_env: Record<string, string | undefined>): { key: string; value: string }[] {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // SEG-16: HTTPS obrigatório por um ano, também nos subdomínios (antes só o que a Vercel põe no domínio dela)
    { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
    // SEG-16: câmera (fotos), localização (app do colaborador) e microfone (áudio) só para o próprio sistema
    { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(self)" },
  ];
}

export const nextConfig: NextConfig = {
  // Sem o "N" flutuante do Next no `next dev`: ele ficava por cima de painéis e folhas no celular (e nos prints).
  // Só existe em desenvolvimento; o build de produção nunca o teve
  devIndicators: false,
  typescript: { ignoreBuildErrors: semTiposNoBuild },
  // O lint é um passo só, no job Typecheck do CI (npm run lint, .eslintrc.json)
  eslint: { ignoreDuringBuilds: true },
  // Na Vercel, um processo só coleta e gera as páginas: a etapa roda junto com "Collecting build traces" (4,5 GB), e com
  // três processos não sobrava 1 GB nos 8 da máquina (24/12, docs/build-memoria.md)
  experimental: { webpackBuildWorker: true, webpackMemoryOptimizations: true, ...(naVercel ? { cpus: 1 } : {}) },
  // Na Vercel (produção) e no build do CI sem o cache do webpack: ver semCacheDoWebpack
  webpack: (config, { dev, isServer, nextRuntime }) => {
    if (semCacheDoWebpack(process.env, dev)) config.cache = false;
    juntarRepetidosNoServidor(config, { dev, nextRuntime });
    if (!isServer) config.module.rules.push(regraSemEfeitoColateral(process.cwd()));
    // Erro 418 com o HTML igual: a correção do React 19.3 na cópia do React que vem dentro do Next 15.5
    config.module.rules.push({ test: REACT_DO_NAVEGADOR, use: [{ loader: path.resolve("scripts/react-hidratacao.cjs") }] });
    return config;
  },
  // A letra de rubrica do bloco "Executado por" é lida do disco ao gerar o PDF (lib/pdf/executado-por.ts):
  // sem esta linha a função na Vercel não leva o arquivo e o PDF cai para a itálica padrão
  outputFileTracingIncludes: { "/relatorio/atividade/[id]/pdf": ["./lib/pdf/fontes/allura-latim.ttf"] },
  // Faturar o mês (PR3): as telas de medição viraram as de fatura; os links antigos continuam abrindo (a query vai junto)
  async redirects() {
    return [{ source: "/financeiro/medicoes/:caminho+", destination: "/financeiro/faturas/:caminho+", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: cabecalhosDeSeguranca(process.env),
      },
      {
        source: ROTAS_COM_CSP_DAS_PAGINAS,
        headers: cspDasPaginas(process.env),
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.amazonaws.com",
      },
      {
        protocol: "https",
        hostname: "utfs.io",
      },
    ],
  },
};

export default withPWA(nextConfig);
