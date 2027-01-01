"use client";

import { agoraMs } from "@/lib/tecnico/relogio";
import { useVoltarDoApp } from "@/components/tecnico/voltar-raiz";
import { useEffect, useRef, useState } from "react";
import { ProvedorBarraInterna } from "@/components/tecnico/barra-interna";

/** "Toque para ver o motivo": o indicador de sincronização abre direto a Sincronização do Perfil */
const abrirSincronizacao = () => irPara({ ver: "perfil", sec: "sincronizacao" });
import { sair } from "@/lib/sair";
import { SincronizarPush } from "@/components/push/sincronizar-push";
import { AcessoNaSincronizacao } from "@/components/tecnico/acesso-na-sincronizacao";
import { useGuardarTela, useRenovarPaginaAoAtualizar } from "@/lib/tecnico/offline/pagina-guardada";
import { CalendarDays, MessageCircle, Sun, Trophy, UserRound } from "lucide-react";
import { Avisos, toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { textoAvisoContato } from "@/lib/tecnico/offline/contato";
import { toqueLeve } from "@/lib/haptico";
import { FrivoMark } from "@/components/layout/frivo-logo";
import { AvatarTecnico } from "@/components/ui/avatar-tecnico";
import { IndicadorSync } from "@/components/tecnico/indicador-sync";
import { FaixaLocalizacao, IndicadorLocalizacao } from "@/components/tecnico/indicador-localizacao";
import { ProvedorTecnico, irPara, useTecnico, useVista, voltarPara, type UsuarioApp, type Vista } from "@/components/tecnico/contexto";
import type { ConfigApp } from "@/lib/tecnico/config-app";
import { Agenda, MeuDia } from "@/components/tecnico/meu-dia";
import { CarregandoVista, telaSobDemanda, useAdiantarTelas } from "@/components/tecnico/sob-demanda";
import { HostSimultaneas } from "@/components/tecnico/simultaneas";
import { HostChegada } from "@/components/tecnico/chegada-gps";
import { VistaFichaEquipamento } from "@/components/tecnico/qr-equipamento";
import { VistaDespesas } from "@/components/tecnico/despesas";
import { VistaOQueLevar } from "@/components/tecnico/o-que-levar";
import { SeloNaoLidas, useNaoLidasChat } from "@/components/tecnico/chat-nao-lidas";
import { useAreaVisivel } from "@/components/tecnico/use-area-visivel";
import { BloqueioLocalizacao, useLocalizacaoObrigatoria } from "@/components/tecnico/localizacao-gate";
import type { PerfilClient } from "@/components/perfil/perfil-client";
import { AtalhoChecklist, PorteiroChecklist, usePorteiro } from "@/components/tecnico/porteiro";
import { DepoisDoTituloInicio } from "@/components/tecnico/inicio-dia";
import type { ResumoPorteiro } from "@/lib/checklist-diario/regras";
import { comChecklistDoVeiculo } from "@/lib/checklist-diario/aparelho";
import { SaidasDaTrava } from "@/components/tecnico/sair";
import { areaSeguraBaixo, espacoNoFimDaTela, faltaNoFundoAgora } from "@/lib/tecnico/fundo-da-tela";
import { ProvedorPrimeiroAcesso, usePrimeiroAcesso } from "@/components/tecnico/primeiro-acesso";
import { guiaAbre, type PrimeiroAcessoServidor } from "@/lib/tecnico/primeiro-acesso";
import { exigeNoAparelho, raioNoAparelho } from "@/lib/tecnico/localizacao-modo";
import { baixarMeuDia } from "@/lib/tecnico/saiu-do-dia";
import { chaveDiaBR } from "@/lib/fuso";

type PerfilInicial = React.ComponentProps<typeof PerfilClient>["initial"];

/**
 * Velocidade (varredura g1-09): as vistas que não são o Meu dia nem a Agenda carregam só quando abrem. A tela da OS
 * (com câmeras, conferência e leitor), o Chat, o Perfil e o Desempenho saem do JS da primeira abertura. Sem sinal
 * continua abrindo: o app instalado já guarda todos os pedaços do build (o service worker pré-carrega os chunks).
 * 23/12: no primeiro dia ele ainda está guardando; as telas vêm antes e se recuperam sozinhas (sob-demanda.tsx).
 */
const telaOs = telaSobDemanda(() => import("@/components/tecnico/execucao").then((m) => m.VistaOs));
const telaChat = telaSobDemanda(() => import("@/components/tecnico/chat").then((m) => m.VistaChat));
const telaPerfil = telaSobDemanda(() => import("@/components/tecnico/perfil").then((m) => m.PerfilTecnico));
const telaDesempenho = telaSobDemanda(() => import("@/components/tecnico/desempenho").then((m) => m.DesempenhoTecnico));
const telaGuia = telaSobDemanda<{ rodape?: React.ReactNode }>(() => import("@/components/tecnico/primeiro-acesso-telas").then((m) => m.GuiaPrimeiroAcesso));
const VistaOs = telaOs.Tela, VistaChat = telaChat.Tela, PerfilTecnico = telaPerfil.Tela, DesempenhoTecnico = telaDesempenho.Tela, GuiaPrimeiroAcesso = telaGuia.Tela;
/** O que o técnico usa no primeiro dia, na ordem: a OS (com a câmera e o leitor), o guia, o Perfil e o Chat */
const TELAS_DO_PRIMEIRO_DIA = [
  telaOs, { adiantar: () => import("@/components/tecnico/execucao").then((m) => m.adiantarDaOs()).catch(() => false) }, telaGuia, telaPerfil, telaChat,
];

const NAV = [
  { ver: "dia" as const, rotulo: "Meu dia", Icone: Sun },
  { ver: "agenda" as const, rotulo: "Agenda", Icone: CalendarDays },
  /** CHAT-1: a conversa com o Escritório, com o contador de não lidas */
  { ver: "chat" as const, rotulo: "Chat", Icone: MessageCircle },
  { ver: "perfil" as const, rotulo: "Perfil", Icone: UserRound },
];
/** Só para quem participa do Desempenho (entra antes do Perfil) */
/** Com o app aberto, a página fica parada e só a área do app rola. Fica aqui, e não em globals.css, para não pesar no escritório */
const PAGINA_PARADA = "html:root, html:root body { height: 100%; overflow: hidden; overscroll-behavior: none; }";
const NAV_DESEMPENHO = { ver: "desempenho" as const, rotulo: "Desempenho", Icone: Trophy };

/**
 * App do TÉCNICO (PWA, offline-first): uma página só, com as vistas Meu dia · Agenda · Chat · Perfil e a
 * execução da OS. Navegação mínima — sem o menu do sistema. Tudo o que ele grava fica no aparelho e
 * sobe sozinho; o indicador no topo diz se está offline, sincronizando ou sincronizado.
 */
export function AppTecnico({ usuario, config, perfilInicial, porteiro = null, primeiroAcesso = null }: {
  usuario: UsuarioApp; config: ConfigApp; perfilInicial: PerfilInicial;
  /** Checklist de veículo obrigatório (o "porteiro"): null = este colaborador não tem */
  porteiro?: ResumoPorteiro | null;
  /** A13: o que o servidor sabe do primeiro acesso deste colaborador (só marcas); null = sem o guia */
  primeiroAcesso?: PrimeiroAcessoServidor | null;
}) {
  // Versão nova do app assumiu com ele aberto: a página guardada para abrir sem sinal passa a ser a nova
  useRenovarPaginaAoAtualizar();
  // O Serviço já feito é página própria: fica guardado antes do primeiro uso, para abrir sem sinal
  useGuardarTela("/tecnico/ja-feita", !!usuario.perguntar);
  return (
    <ProvedorTecnico usuario={usuario} config={config}>
      {/* Hotfix push: refaz a inscrição feita com outra chave e devolve ao servidor a que ele apagou (sem pedir nada) */}
      <SincronizarPush usuarioId={usuario.id} />
      {/* g4-01: permissão nova vale na próxima sincronização, sem sair e entrar */}
      <AcessoNaSincronizacao />
      <ProvedorPrimeiroAcesso servidor={primeiroAcesso}>
        <Casca perfilInicial={perfilInicial} resumoPorteiro={porteiro} />
      </ProvedorPrimeiroAcesso>
    </ProvedorTecnico>
  );
}

/** B11 (auditoria 05/12): o texto da tela de quando o navegador não guarda dados no aparelho */
export const MSG_SEM_ARMAZENAMENTO = "Este navegador não guarda dados (janela anônima?). Abra o app instalado ou uma janela normal.";
/** Varredura g1-47: a faixa de quando o banco não abre mas o app segue (só com sinal) */
export const MSG_FAIXA_SEM_ARMAZENAMENTO = "Janela anônima: sem sinal, nada é gravado.";
/** Varredura g1-48: o toast de quem clicou num link do escritório */
export const MSG_AREA_ESCRITORIO = "Essa área é só do escritório.";

/** B11: a saída quando o banco do aparelho não abre — em vez do "carregando" para sempre */
function SemArmazenamento() {
  return (
    <div className="flex flex-col items-center text-center gap-3 py-16 px-4" data-sem-armazenamento>
      <h2 className="text-lg font-bold text-ink">Este navegador não abre o app</h2>
      <p className="text-base text-ink-muted max-w-sm">{MSG_SEM_ARMAZENAMENTO}</p>
      <button type="button" onClick={() => window.location.reload()} className="mt-1 w-full max-w-sm rounded-card bg-acento text-white py-3 text-base font-semibold touch-target">
        Tentar de novo
      </button>
      <button type="button" onClick={() => void sair()} className="w-full max-w-sm rounded-card border border-surface-border bg-white text-ink py-3 text-base font-semibold touch-target">
        Sair
      </button>
    </div>
  );
}

function Casca({ perfilInicial, resumoPorteiro }: { perfilInicial: PerfilInicial; resumoPorteiro: ResumoPorteiro | null }) {
  const { estado, semBanco, motor, config, usuario, avatar } = useTecnico();
  // D15: o voltar do Android fecha só a camada de cima, volta de vista e, no Meu dia, pede o segundo toque para sair
  useVoltarDoApp();
  const vista = useVista();
  // Varredura g1-52/g1-55: o endereço de uma vista desligada para este técnico troca para o Meu dia (sem empilhar)
  const desligada = vistaDesligada(vista, { desempenho: usuario.desempenho, oQueLevar: config.oQueLevar });
  useEffect(() => { if (desligada) irPara({ ver: "dia" }, true); }, [desligada]);
  const ativa =vista?.ver === "os" || vista?.ver === "equipamento" ? "dia" : vista?.ver === "levar" ? (vista.dia ? "agenda" : "dia") : vista?.ver === "despesas" ? "perfil" : vista?.ver;
  // "Exigir localização ativa": sem GPS, o app fica travado (libera sozinho quando a posição volta). P-01: só vale no
  // "Acompanhar no mapa" (antes, com a localização sem uso, o técnico ficava travado por nada)
  const exigeLoc = exigeNoAparelho(config);
  const loc = useLocalizacaoObrigatoria(exigeLoc);
  const travadoLoc = exigeLoc && loc.estado !== "ok";
  // Checklist do veículo obrigatório: nos dias de checklist, a única tela até fazer (ou "não vou usar")
  const porteiro = usePorteiro(resumoPorteiro);
  const travadoPorteiro = !travadoLoc && !!resumoPorteiro && (porteiro.aberto || porteiro.carregando);
  // A13: o primeiro acesso guiado. Abre só no Meu dia, sem atividade em andamento no aparelho e fora das travas; aberto,
  // fica na frente (como as travas, sem a barra de baixo) até acabar o que falta. Se aparecer atividade em andamento
  // (a lista do dia chegou depois), ele sai da frente: nunca interrompe o serviço
  const pa = usePrimeiroAcesso();
  const [guiaAberto, setGuiaAberto] = useState(false);
  const outraTrava = travadoLoc || travadoPorteiro || !motor;
  // 23/12: sem sinal no primeiro dia, a tela do guia pode ainda não estar no celular. O dia de trabalho não espera por
  // ela: o Meu dia abre, e o guia volta quando a tela baixar (só no Meu dia, sem atividade em andamento, como sempre)
  const semTelaDoGuia = telaGuia.useSituacao(!!pa?.passos.length) === "falhou";
  useAdiantarTelas(TELAS_DO_PRIMEIRO_DIA, !!motor);
  const podeAbrirGuia = !semTelaDoGuia && !!pa && guiaAbre({ ativo: pa.regras.ativo, passos: pa.passos, emAndamento: pa.emAndamento, noMeuDia: !vista || vista.ver === "dia", travado: outraTrava });
  const guiaSai = semTelaDoGuia || !pa || !pa.passos.length || pa.emAndamento !== false || outraTrava;
  useEffect(() => {
    if (podeAbrirGuia) setGuiaAberto(true);
    else if (guiaSai) setGuiaAberto(false);
  }, [podeAbrirGuia, guiaSai]);
  const travadoGuia = guiaAberto && !guiaSai;
  // A8 (auditoria 05/12): o indicador do topo conta também o checklist do veículo (fila própria) e a recusa dele
  const checklist = { pendentes: resumoPorteiro ? porteiro.pendentes : 0, erro: resumoPorteiro ? porteiro.erro : null };
  const estadoApp = comChecklistDoVeiculo(estado, checklist);
  const nav = usuario.desempenho ? [NAV[0], NAV[1], NAV[2], NAV_DESEMPENHO, NAV[3]] : NAV;
  // Onde a bolha da barra fica (-1: nenhuma aba ativa, a bolha não aparece)
  const iAtiva = nav.findIndex((n) => n.ver === ativa);
  const cinco = nav.length === 5;
  // O contador do Chat acompanha em tempo real em qualquer vista (o mesmo laço de novidades que a conversa assina)
  const naoLidas = useNaoLidasChat();
  // O topo e a barra inferior como estão desenhados (no iPhone instalado o topo ganha a área do relógio, e a barra a do
  // gesto de início): a tela Chat se encaixa entre os dois, e nada fica atrás da barra. Com o teclado aberto, a barra
  // some (o campo de escrever encosta no teclado).
  const area = useAreaVisivel();
  const topo = useRef<HTMLElement>(null);
  const barra = useRef<HTMLElement>(null);
  // Varredura g1-26: a trava da localização também tira a barra de baixo (as abas não faziam nada sob ela)
  const semBarra = travadoLoc || travadoPorteiro || travadoGuia || area.teclado;
  // T1 (19): a OS (e o equipamento e o checklist dentro dela) é tela interna: a barra fina no lugar do cabeçalho
  const interna = vista?.ver === "os" && !travadoLoc && !travadoPorteiro && !travadoGuia && !(semBanco && !motor);
  // Nova tela inicial (direção A, 20/12): no Meu dia o topo fica sem a marca, os ícones sem nome (localização e
  // sincronização) e a foto (que já está em Perfil). A tela diz a data e "Hoje"; o aviso de conexão aparece nela só
  // quando importa. Nas outras abas e nas travas o topo continua como era
  const inicio = (!vista || vista.ver === "dia" || desligada) && !travadoLoc && !travadoPorteiro && !travadoGuia && !(semBanco && !motor);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const raiz = document.documentElement;
    const medir = () => {
      raiz.style.setProperty("--tec-topo", `${topo.current?.getBoundingClientRect().height ?? 0}px`);
      raiz.style.setProperty("--tec-barra", `${semBarra ? 0 : barra.current?.getBoundingClientRect().height ?? 0}px`);
      // app-08: no iPhone instalado, a parte da área segura que já fica fora da área do app sai do espaço embaixo da
      // barra (lib/tecnico/fundo-da-tela); nada desce além do fim da área do app (ali o sistema corta)
      const segura = areaSeguraBaixo(faltaNoFundoAgora());
      if (segura) raiz.style.setProperty("--area-segura-baixo", segura); else raiz.style.removeProperty("--area-segura-baixo");
    };
    medir();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
    if (topo.current) ro?.observe(topo.current);
    if (barra.current) ro?.observe(barra.current);
    window.addEventListener("resize", medir);
    window.addEventListener("orientationchange", medir);
    return () => { ro?.disconnect(); window.removeEventListener("resize", medir); window.removeEventListener("orientationchange", medir); raiz.style.removeProperty("--area-segura-baixo"); };
  }, [semBarra]);

  // Enquanto o checklist do veículo está na tela, o dia já desce (e fica no aparelho): quem abriu o app com sinal e
  // fez o checklist na garagem sem sinal não fica com o Meu dia vazio ("Sem sinal e nada guardado ainda")
  const adiantou = useRef(false);
  useEffect(() => {
    if (!travadoPorteiro || !motor || adiantou.current) return;
    adiantou.current = true;
    void baixarMeuDia(motor, () => chaveDiaBR(agoraMs())).catch(() => { /* sem sinal: o Meu dia tenta de novo ao abrir */ });
  }, [travadoPorteiro, motor]);

  // G12/UX-3: quem clicou num link do escritório foi trazido para cá — avisa em vez de só "piscar". Quem já ganhou
  // acesso ao escritório nem chega aqui: a página volta ao endereço pedido (`de`) no servidor (lib/acesso/renovar)
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("aviso") !== "restrito") return;
    toast(MSG_AREA_ESCRITORIO, "info");
    url.searchParams.delete("aviso");
    url.searchParams.delete("de");
    window.history.replaceState(null, "", url.pathname + (url.search || "") + url.hash);
  }, []);

  return (
    // campo-sol: contraste de leitura no sol (texto de apoio, alertas e botões principais ≥ 7:1), só no app do técnico
    // Hotfix iPhone: quem rola é esta área (fixa na tela, sem elástico), não a página — as barras de baixo ficam coladas
    // embaixo e a lista não passa atrás do relógio (components/tecnico/rolagem.ts, .app-tecnico-rolagem em globals.css)
    <div className="app-tecnico-rolagem bg-surface-page campo-sol" data-rolagem-app>
      <style>{PAGINA_PARADA}</style>
      {/* no <body>: por cima da câmera em tela cheia (memória cheia: "Não deu para guardar…") */}
      <Avisos noCorpo />
      {/* OS simultâneas: a pausa da outra OS, pedida pelo "Pausar e iniciar esta?" */}
      <HostSimultaneas />
      <header ref={topo} className={cn("sticky top-0 z-30 safe-top", inicio ? "bg-surface-page" : "bg-white border-b border-surface-border")} data-topo-app data-topo-interno={interna || undefined} data-topo-inicio={inicio || undefined}>
        {/* T1 (19): nas telas internas (OS, equipamento, checklist) o cabeçalho é a barra fina da tela (voltar, título ao
            rolar, sincronização em ícone e o chat); a marca fica só nas telas da barra de baixo */}
        {interna ? <div ref={setSlot} className="min-h-12" data-lugar-barra-interna /> : inicio ? null : (
        <div className="flex items-center justify-between gap-2 px-4 h-14 max-w-2xl mx-auto">
          {/* Prints 05/12: a 390 px, "Frivo · Técnico" saía cortado ("Frivo · Téc…") ao lado da localização, da
              sincronização e do avatar. A marca fica só "Frivo" com o ícone, inteira (nada com reticências) */}
          <button type="button" onClick={() => irPara({ ver: "dia" })} aria-label="Frivo, Meu dia"
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg font-display font-bold text-ink touch-target" data-marca-topo>
            <FrivoMark size={28} /> <span>Frivo</span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {/* T1 (3): a localização compartilhada é um ícone no topo (o detalhe fica em Perfil › Localização) */}
            <IndicadorLocalizacao />
            {/* "Toque para ver o motivo": abre direto a Sincronização do Perfil (o que subiu e o que não subiu) */}
            {/* A18 (varredura): o ícone na cor do estado, como na barra fina das telas internas (sem a pílula colorida) */}
            <IndicadorSync estado={estadoApp} onClick={abrirSincronizacao} compacto />
            {/* Quem está logado: a foto de perfil (ou as iniciais); toca e abre o Perfil */}
            <button type="button" onClick={() => irPara({ ver: "perfil" })} aria-label={`Perfil de ${usuario.nome || "técnico"}`} data-avatar-topo data-com-foto={avatar ? "" : undefined}
              className="inline-flex items-center justify-center rounded-full touch-target">
              <AvatarTecnico nome={usuario.nome} fotoUrl={avatar} size={36} title="Perfil" />
            </button>
          </div>
        </div>
        )}
        {/* T1 (3): a faixa da localização só volta com problema (permissão negada, GPS sem posição), em qualquer tela */}
        <FaixaLocalizacao />
      </header>
      {semBanco && motor && <p className="bg-atrasado text-white text-sm px-4 py-2" data-faixa-sem-armazenamento>{MSG_FAIXA_SEM_ARMAZENAMENTO}</p>}
      {/* Do 5º dia sem contato com o servidor em diante (com 7, o app pede nova entrada) */}
      {estado.contato && estado.contato.fase !== "ok" && (
        <p role="status" className="bg-atrasado text-white text-sm px-4 py-2" data-faixa-contato={estado.contato.dias}>{textoAvisoContato(estado.contato)}</p>
      )}
      {/* O fim da página fica acima da barra inferior, qualquer que seja a altura dela (safe area do aparelho) */}
      <main className="max-w-2xl mx-auto px-4 pt-4" style={{ paddingBottom: espacoNoFimDaTela(semBarra) }}>
        {/* N3 (decisão do Edione): com a trava na frente, Perfil › Sincronização abre por cima dela (o indicador do topo
            e o botão da trava levam para lá); o voltar da Sincronização devolve à trava */}
        {(travadoLoc || travadoPorteiro || travadoGuia) && vista?.ver === "perfil" && vista.sec === "sincronizacao"
          ? <Conteudo vista={vista} perfilInicial={perfilInicial} erroChecklist={checklist.erro} pendentesChecklist={checklist.pendentes} dispensarErroChecklist={porteiro.dispensarErro} />
          : travadoLoc
          ? <BloqueioLocalizacao estado={loc.estado} onTentar={loc.tentar}><SaidasDaTrava estado={estadoApp} className="mt-3" /></BloqueioLocalizacao>
          : travadoPorteiro
            ? (porteiro.carregando ? <CarregandoVista />
              : <>
                <PorteiroChecklist resumo={resumoPorteiro!} porteiro={porteiro} trocando={porteiro.situacaoHoje === "NAO_VAI_USAR"} />
                {/* N3: a saída da trava do checklist do veículo (Sincronização e Sair), no fim, discreta */}
                <SaidasDaTrava estado={estadoApp} className="mt-6" />
              </>)
            // A13: o primeiro acesso guiado, com as mesmas saídas das travas (Sincronização e Sair), no fim
            : travadoGuia ? <GuiaPrimeiroAcesso rodape={<SaidasDaTrava estado={estadoApp} className="mt-6" />} />
            // B11 (auditoria 05/12): sem o banco do aparelho o motor nunca liga — antes, o "carregando" ficava para sempre
            : semBanco && !motor ? <SemArmazenamento />
            : !vista || !motor ? <CarregandoVista /> : (
              <ProvedorBarraInterna value={{ slot, estado: estadoApp, onSync: abrirSincronizacao }}>
                {/* Nova tela inicial (direção A): o atalho do checklist vai para baixo do "Hoje" (dentro do Meu dia) */}
                <DepoisDoTituloInicio.Provider value={resumoPorteiro && ativa === "dia" ? <AtalhoChecklist porteiro={porteiro} /> : null}>
                  <Conteudo vista={vista} perfilInicial={perfilInicial} erroChecklist={checklist.erro} pendentesChecklist={checklist.pendentes} dispensarErroChecklist={porteiro.dispensarErro} />
                </DepoisDoTituloInicio.Provider>
                {/* Chegada pelo GPS: "Chegou a <unidade>?" perto do local de uma OS de hoje (P-01: "Só na chegada" e
                    "Acompanhar no mapa", com o raio da empresa) */}
                {raioNoAparelho(config) > 0 && <HostChegada />}
              </ProvedorBarraInterna>
            )}
      </main>
      {/* No porteiro, a navegação some: a única tela é o checklist do veículo */}
      {/* A barra de baixo em cápsula flutuante de vidro (docs/padrao-visual-app-tecnico.md, "Barra de baixo (PR E)"):
          o envoltório só dá as margens (lados, rodapé e a área do gesto de início) e deixa o toque passar; a cápsula
          desfoca o que rola por trás. A bolha atrás do item ativo é uma só e desliza de um item para o outro.
          `--tec-barra` mede o envoltório inteiro: as barras de ação e a câmera da OS ficam acima, com folga. */}
      {!semBarra && <nav ref={barra} className="fixed inset-x-0 z-30 barra-app" aria-label="Navegação do técnico" data-barra-app>
        <div className="barra-app-capsula max-w-md mx-auto" data-capsula-barra>
          {/* Com cinco itens (Desempenho), a borda interna é menor e o rótulo um pouco mais junto: "Desempenho" cabe em 360 px */}
          <div className={cn("relative grid", cinco ? "grid-cols-5 p-1" : "grid-cols-4 p-1.5")}>
            {iAtiva >= 0 && (
              <span aria-hidden="true" data-bolha-barra={ativa} className={cn("barra-app-bolha absolute rounded-full", cinco ? "inset-y-1 left-1" : "inset-y-1.5 left-1.5")}
                style={{ width: `calc((100% - ${cinco ? "0.5rem" : "0.75rem"}) / ${nav.length})`, transform: `translateX(${iAtiva * 100}%)` }} />
            )}
            {nav.map(({ ver, rotulo, Icone }) => (
              // Pulso tátil curtinho no toque (Android; onde não há suporte, nada acontece)
              <button key={ver} type="button" onClick={() => { toqueLeve(); if (ver === "dia") voltarPara({ ver }); else if (ver === "chat" && vista?.ver === "os") irPara({ ver, a: vista.a }); else irPara({ ver } as Vista); }} aria-current={ativa === ver ? "page" : undefined} data-nav={ver}
                className={cn("barra-app-item relative flex flex-col items-center justify-center gap-0.5 min-w-0 min-h-[52px] px-0.5 py-1.5 rounded-full touch-target", ativa === ver ? "text-acento" : "text-ink-muted")}>
                <span className="relative inline-flex">
                  <Icone className="w-6 h-6" aria-hidden />
                  {/* Não lidas: a pílula no canto do ícone, como no WhatsApp (o anel separa do vidro) */}
                  {ver === "chat" && <SeloNaoLidas n={naoLidas} className="absolute -top-1.5 left-3.5 ring-2 ring-white" />}
                </span>
                <span className={cn("leading-tight font-semibold whitespace-nowrap", cinco ? "text-[10.5px] tracking-tight" : "text-[11px]")} data-rotulo-nav>{rotulo}</span>
              </button>
            ))}
          </div>
        </div>
      </nav>}
    </div>
  );
}

/**
 * Varredura g1-52/g1-55: a vista que este técnico não tem — Desempenho sem participar, "O que levar" desligado na
 * empresa — aberta pelo endereço: volta ao Meu dia (antes abria uma tela sem aba ativa, com o aviso de desligado).
 */
export function vistaDesligada(vista: Vista | null, p: { desempenho?: boolean; oQueLevar: boolean }): boolean {
  return (vista?.ver === "desempenho" && !p.desempenho) || (vista?.ver === "levar" && !p.oQueLevar);
}

function Conteudo({ vista, perfilInicial, erroChecklist, pendentesChecklist, dispensarErroChecklist }: {
  vista: Vista; perfilInicial: PerfilInicial; erroChecklist: string | null; pendentesChecklist: number; dispensarErroChecklist: () => void;
}) {
  const { usuario, config } = useTecnico();
  if (vistaDesligada(vista, { desempenho: usuario.desempenho, oQueLevar: config.oQueLevar })) return <MeuDia />;
  switch (vista.ver) {
    case "agenda": return <Agenda />;
    case "perfil": return <PerfilTecnico key={vista.sec ?? "perfil"} perfilInicial={perfilInicial} erroChecklist={erroChecklist} pendentesChecklist={pendentesChecklist} dispensarErroChecklist={dispensarErroChecklist} />;
    case "desempenho": return <DesempenhoTecnico />;
    case "os": return <VistaOs key={vista.a} atividadeId={vista.a} equipamentoId={vista.e} formularioId={vista.f} camera={vista.cam} incluir={vista.inc} etiqueta={vista.etq} fim={vista.fim} primeiro={vista.primeiro} fotos={vista.fotos} />;
    case "equipamento": return <VistaFichaEquipamento key={vista.q} valor={vista.q} />;
    case "despesas": return <VistaDespesas />;
    case "levar": return <VistaOQueLevar key={vista.dia ?? "hoje"} dia={vista.dia} />;
    case "chat": return <VistaChat key={`${vista.c ?? ""}${vista.daOs ? "|os" : ""}`} c={vista.c} a={vista.a} daOs={vista.daOs} />;
    default: return <MeuDia />;
  }
}
