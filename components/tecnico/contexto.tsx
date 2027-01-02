"use client";

import { limparCachesDaSessao } from "@/lib/pwa/caches-da-sessao";
import { camadasNoVoltar, entradaDeCamadaNoTopo, quandoHistoricoLivre } from "@/components/ui/camadas";
import { estadoAoEmpilhar, estadoAoTrocar, passosAte, pilhaDoEstado } from "@/lib/tecnico/historico-app";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BancoTecnico } from "@/lib/tecnico/offline/banco";
import { MotorSync, type EstadoSync } from "@/lib/tecnico/offline/motor";
import { estadoDaAtividade } from "@/lib/tecnico/offline/estado";
import { iniciaAtividade } from "@/lib/tecnico/offline/trava";
import { comRespostas, faltamParaIniciar } from "@/lib/tecnico/formularios-atividade";
import type { NovaOperacao, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";
import { CONFIG_APP_PADRAO, type ConfigApp } from "@/lib/tecnico/config-app";
import { MSG_SEM_ESPACO, marcarAvisado, protegerArmazenamento, type Armazenamento } from "@/lib/tecnico/offline/armazenamento";
import { dentroNoAparelho, type ExpedienteNoAparelho } from "@/lib/colaborador/expediente";
import { Rastreio, motivoDaOperacao, type EstadoRastreio } from "@/lib/tecnico/offline/rastreio";
import { cadastroNoAparelho } from "@/lib/tecnico/permissao-equipamento";
import { EntradaNecessaria } from "@/components/tecnico/entrada-necessaria";
import { modoNoAparelho } from "@/lib/tecnico/localizacao-modo";
import { lerGuardadas } from "@/lib/tecnico/offline/etiqueta-guardada";
import type { MotivoPosicao } from "@/lib/tecnico/posicao";
import { confirmar, toast } from "@/components/ui/avisos";
import { urlConversaApp } from "@/lib/chat/regras";
import { lerChaveConversa, type ChaveConversa } from "@/lib/chat/canais";
import type { IdentidadeConversa } from "@/lib/chat/identidade";
import { TEXTO_DESCARTAR_EDICOES } from "@/lib/ui/sair-sem-salvar";
import { posicaoDaRolagem, rolarAte } from "@/components/tecnico/rolagem";

export interface UsuarioApp {
  id: string; nome: string; email: string; empresaNome: string; podeGravar: boolean;
  /** Documentos enviados para a própria pessoa assinar. null = nenhum */
  documentos?: { paraAssinar: number } | null;
  /** Assinatura do Frivo em atraso: a OS já iniciada segue até o fim; OS nova não começa (lib/tecnico/assinatura-pendente) */
  assinaturaPendente?: boolean;
  /** Foto de perfil (Meus dados › Foto de perfil; sem ela, a do cadastro do colaborador). Sem foto: iniciais */
  avatar?: string | null;
  /** O colaborador participa do Desempenho da empresa: o app mostra a vista "Desempenho" */
  desempenho?: boolean;
  /** Módulo QR Codes da empresa (o "Ler QR do equipamento" do Meu dia). Ausente = ligado */
  qrcodes?: boolean;
  /** Perfil › Inventário: módulo Estoque ligado (a permissão "contar" o app confere). Ausente = ligado */
  estoque?: boolean;
  /** CHAT-1.3: o nome e a imagem da conversa com o escritório (Configurações). Ausente = "Escritório" */
  conversa?: IdentidadeConversa;
  /** g4-02: a versão da configuração do app com que a página foi montada (lib/tecnico/config-app-versao). Ausente = não confere */
  configVersao?: string;
  /**
   * P-05: o perfil tem "Equipamentos › Criar" (o cadastro em campo; a empresa decide se o app oferece:
   * lib/tecnico/permissao-equipamento › cadastroNoAparelho). Ausente = sim
   */
  podeCadastrarEquipamento?: boolean;
  /** Frivo IA ligada na empresa: o "Perguntar" do Meu dia e da OS (components/tecnico/perguntar) */
  perguntar?: boolean;
  /** Quem também trabalha no escritório (o dono que atende em campo): a volta para o sistema e a cobrança da OS concluída */
  escritorio?: { cobrar: boolean; ficha: string | null } | null;
  /** Quando este login entrou (ms): 7 dias sem contato com o servidor pedem um login mais novo (offline/contato) */
  entrouEm?: number | null;
  /** A jornada, para o app só ler a localização dentro do expediente. Ausente (página de antes) = o servidor decide */
  expediente?: ExpedienteNoAparelho | null;
}

interface Contexto {
  usuario: UsuarioApp;
  /** Permissões/autorizações do app do colaborador (por empresa) — governa o que ele vê e pode fazer */
  config: ConfigApp;
  motor: MotorSync | null;
  estado: EstadoSync;
  /** O navegador não guarda dados offline (ex.: aba anônima antiga) */
  semBanco: boolean;
  /** O navegador aceitou proteger o que o app guarda no aparelho? ("comum" = pode limpar se faltar espaço) */
  armazenamento: Armazenamento;
  /** A foto que o topo e o Perfil mostram (null = iniciais) */
  avatar: string | null;
  /** O técnico trocou a foto em Meus dados: o topo acompanha na hora, sem recarregar */
  definirAvatar: (avatar: string | null) => void;
  /**
   * Rastreio da localização (Operações › Mapa): null com "Rastrear localização dos técnicos" desligado —
   * aí nada é lido nem enviado. Com ele ligado, o estado alimenta o indicador que o técnico vê.
   */
  rastreio: EstadoRastreio | null;
  /** Lê e envia a posição agora (no-op com o rastreio desligado) */
  capturarPosicao: (motivo: MotivoPosicao) => void;
}

const ESTADO_INICIAL: EstadoSync = { situacao: "sincronizado", pendentes: 0, erros: 0, ultimoSync: null, versao: 0 };
const Ctx = createContext<Contexto | null>(null);

/** Abre o banco do aparelho (um por usuário) e liga o motor de sincronização. */
export function ProvedorTecnico({ usuario, config = CONFIG_APP_PADRAO, children, motorPronto, criarRastreio }: {
  usuario: UsuarioApp; config?: ConfigApp; children: React.ReactNode; motorPronto?: MotorSync;
  /** Os testes trocam o rastreio (GPS e rede simulados) */ criarRastreio?: (motor: MotorSync) => Rastreio;
}) {
  const [motor, setMotor] = useState<MotorSync | null>(motorPronto ?? null);
  const [conferido, setConferido] = useState(!!motorPronto);
  const [estado, setEstado] = useState<EstadoSync>(ESTADO_INICIAL);
  const [semBanco, setSemBanco] = useState(false);
  const [armazenamento, setArmazenamento] = useState<Armazenamento>("desconhecido");
  const [avatar, definirAvatar] = useState<string | null>(usuario.avatar ?? null);
  // A página foi recarregada com outra foto (ex.: trocada pelo escritório): vale a que chegou
  useEffect(() => { definirAvatar(usuario.avatar ?? null); }, [usuario.avatar]);

  useEffect(() => {
    if (motorPronto) return;
    let m: MotorSync | null = null;
    let cancelado = false;
    BancoTecnico.abrir(usuario.id)
      .then(async (banco) => {
        if (cancelado) { banco.fechar(); return; }
        m = new MotorSync(banco, { usuarioId: usuario.id });
        // Gravação que subiu com um aviso do servidor (ex.: série que já existia): mostra, sem travar nada
        m.aoAvisar = (texto) => toast(texto, "info");
        // Login bloqueado ou desligado: as cópias já saíram do aparelho; saem as páginas guardadas e a tela fecha
        m.aoEncerrar = () => { void limparCachesDaSessao().catch(() => undefined).then(() => window.location.assign("/sessao-encerrada")); };
        // Entraram com outra conta neste aparelho e a página guardada ainda era a de antes: ela sai e abre a de quem está com
        // a sessão. O que esta pessoa gravou e não subiu fica no banco dela. Com algo digitado na tela, não recarrega
        m.aoTrocarDeDono = () => { if (!temRascunho()) void limparCachesDaSessao().catch(() => undefined).then(() => window.location.replace("/tecnico")); };
        // 7 dias sem contato com o servidor: pede nova entrada, menos com algo digitado e não gravado na tela
        m.podeTravar = () => !temRascunho();
        // A fila aparece já na abertura (o "Sair" pergunta); enviar, rastrear e ler foto esperam a conta dos 7 dias
        setMotor(m);
        await m.abrirContato(usuario.entrouEm ?? null).catch(() => { /* sem a marca: o app segue */ });
        if (cancelado) return;
        m.ligar();
        setConferido(true);
      })
      .catch(() => setSemBanco(true));
    return () => { cancelado = true; m?.parar(); m?.banco.fechar(); };
  }, [usuario.id, usuario.entrouEm, motorPronto]);

  useEffect(() => motor?.assinar(setEstado), [motor]);
  const travado = !!(estado.contato ?? motor?.atual?.contato)?.travado;

  // Rastreio da localização: SÓ com a permissão da empresa ligada. Desligada, nada é lido nem enviado —
  // e o que tinha ficado guardado no aparelho é apagado.
  const [rastreio, setRastreio] = useState<EstadoRastreio | null>(null);
  const rastreador = useRef<Rastreio | null>(null);
  const expediente = useRef(usuario.expediente);
  expediente.current = usuario.expediente;
  // P-01: só no "Acompanhar no mapa" (a página já desligou o rastrear sem o módulo Mapa)
  // D-81: a conclusão leva o que a tela cobrava; o resumo é configuração da empresa, e não do retrato da visita
  useEffect(() => { if (motor) motor.exigeResumo = config.conclusaoObrigatoria; }, [motor, config.conclusaoObrigatoria]);
  const acompanhar = modoNoAparelho(config) === "ACOMPANHAR";
  useEffect(() => {
    if (!motor || !conferido || travado) return;
    if (!acompanhar) { void Rastreio.esquecer(motor.banco); return; }
    const r = criarRastreio ? criarRastreio(motor) : new Rastreio(motor.banco, { dentro: (t) => dentroNoAparelho(expediente.current, new Date(t)) });
    rastreador.current = r;
    const sair = r.assinar(setRastreio);
    // Momentos-chave: "Cheguei", iniciar e concluir a execução; e cada sincronização que subiu algo
    motor.aoRegistrar = (ops) => { const motivo = ops.map(motivoDaOperacao).find(Boolean); if (motivo) void r.capturar(motivo); };
    motor.aoSincronizar = () => { void r.capturar("SINCRONIZACAO"); };
    r.ligar();
    return () => { sair(); r.parar(); motor.aoRegistrar = null; motor.aoSincronizar = null; rastreador.current = null; setRastreio(null); };
  }, [motor, conferido, travado, acompanhar, criarRastreio]);
  const capturarPosicao = useCallback((motivo: MotivoPosicao) => { void rastreador.current?.capturar(motivo); }, []);
  // A23: as fotos de etiqueta guardadas sem leitura (cadastro salvo sem sinal) são lidas quando há sinal: ao abrir, quando
  // o sinal volta, quando o app volta para a frente e a cada minuto. Com o cadastro em campo desligado (ou, P-05, sem
  // Equipamentos › Criar no perfil), nada é lido
  const cadastroLigado = cadastroNoAparelho(config, usuario);
  useEffect(() => {
    if (!motor || !conferido || travado || !cadastroLigado || typeof window === "undefined") return;
    const ler = () => { void lerGuardadas({ banco: motor.banco, registrar: (ops) => motor.registrar(ops) }).catch(() => undefined); };
    const aoMostrar = () => { if (document.visibilityState === "visible") ler(); };
    ler();
    window.addEventListener("online", ler);
    document.addEventListener("visibilitychange", aoMostrar);
    const relogio = setInterval(ler, 60_000);
    return () => { window.removeEventListener("online", ler); document.removeEventListener("visibilitychange", aoMostrar); clearInterval(relogio); };
  }, [motor, conferido, travado, cadastroLigado]);
  // Pede ao navegador para não limpar o que o técnico gravou sem sinal (uma vez, ao abrir o app)
  useEffect(() => {
    let vivo = true;
    void protegerArmazenamento().then((a) => { if (vivo) setArmazenamento(a); });
    return () => { vivo = false; };
  }, []);

  const valor = useMemo(() => ({ usuario, config, motor, estado, semBanco, armazenamento, avatar, definirAvatar, rastreio, capturarPosicao }),
    [usuario, config, motor, estado, semBanco, armazenamento, avatar, rastreio, capturarPosicao]);
  return <Ctx.Provider value={valor}>{travado && motor ? <EntradaNecessaria motor={motor} pendentes={estado.pendentes} /> : children}</Ctx.Provider>;
}

export function useTecnico() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTecnico fora do ProvedorTecnico");
  return c;
}

/** P-25: o mesmo contexto, ou null fora do ProvedorTecnico (a tela que também funciona sem a fila do aparelho) */
export function useTecnicoOpcional() {
  return useContext(Ctx);
}

/* ───────── Vistas (uma página só: abre sem sinal; a vista vem da query) ───────── */

export type Vista =
  | { ver: "dia" }
  | { ver: "agenda" }
  /** sec: a tela de uma linha do Perfil (comissoes: também o card "Comissões" do Meu dia; sincronizacao: o indicador do topo) */
  | { ver: "perfil"; sec?: SecaoPerfil }
  | { ver: "desempenho" }
  /** Minhas despesas de campo (e o lançamento) */
  | { ver: "despesas" }
  /** O QUE LEVAR do dia, com o "separei" (sem `dia`: o do Meu dia; com `dia`, aquele dia da Agenda) */
  | { ver: "levar"; dia?: string }
  /** CHAT-1: a conversa com o Escritório (uma só; cada mensagem leva a OS dela) — o push abre /tecnico?ver=chat */
  /** CHAT-2: `c` = a conversa aberta (sem ela: a lista curta, ou a principal quando só há ela) */
  /** A29: `a` = a atividade de onde o chat foi aberto (a OS dela já vem escolhida no seletor) */
  /** P-09: `daOs` = aberto pelo "Comentários" da OS ou do equipamento: já filtrado na OS, e o voltar volta para lá */
  | { ver: "chat"; c?: ChaveConversa; a?: string; daOs?: boolean }
  | { ver: "os"; a: string; e?: string | null; /** O formulário do tipo de OS aberto */ f?: string | null; /** Abre já na câmera rápida (atalho do Meu dia) */ cam?: boolean;
      /** QR lido no Meu dia: equipamento da unidade que o técnico pode incluir nesta atividade (pergunta antes) */ inc?: string | null;
      /** 31/12: a etiqueta lida no Meu dia é de um cadastro inativo do local: a OS abre com a troca (ou o aviso ao escritório) */ etq?: string | null;
      /** Concluiu o último equipamento: a OS abre já na confirmação da conclusão */ fim?: boolean;
      /** Acabou de chegar: a OS segue para o primeiro equipamento a fazer */ primeiro?: boolean;
      /** P-07: o atalho das fotos do "Antes de concluir" — o equipamento abre já na etapa das fotos; "camera" ("Tirar as fotos") = com a câmera aberta nas que faltam */ fotos?: boolean | "camera" }
  /** Ficha do equipamento pelo QR lido (o que não está em nenhuma OS do técnico hoje) */
  | { ver: "equipamento"; q: string };

/** As telas que abrem de uma linha do Perfil (cada uma com o voltar no alto) */
/** localizacao (T1, item 3): o detalhe da localização compartilhada, que antes era o modal da faixa do topo */
/** A13: "acesso" = Perfil › Primeiro acesso (a situação de cada item do guia) */
export const SECOES_PERFIL = ["comissoes", "pagamento", "dados", "assinatura", "documentos", "avisos", "rota", "sincronizacao", "localizacao", "acesso"] as const;
export type SecaoPerfil = (typeof SECOES_PERFIL)[number];

export function lerVista(search: string): Vista {
  const q = new URLSearchParams(search);
  const ver = q.get("ver");
  const a = q.get("a");
  if (ver === "os" && a) return { ver: "os", a, e: q.get("e"), ...(q.get("f") && { f: q.get("f") }), ...(q.get("cam") === "1" && { cam: true }), ...(q.get("inc") && { inc: q.get("inc") }), ...(q.get("etq") && { etq: q.get("etq") }), ...(q.get("fim") === "1" && { fim: true }), ...(q.get("primeiro") === "1" && { primeiro: true }), ...(q.get("fotos") === "1" && { fotos: true }), ...(q.get("fotos") === "camera" && { fotos: "camera" as const }) };
  const qr = q.get("q");
  if (ver === "equipamento" && qr) return { ver: "equipamento", q: qr };
  const sec = q.get("sec");
  if (ver === "perfil" && (SECOES_PERFIL as readonly string[]).includes(sec ?? "")) return { ver: "perfil", sec: sec as SecaoPerfil };
  if (ver === "levar") { const dia = q.get("dia"); return { ver: "levar", ...(dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && { dia }) }; }
  // O endereço antigo (…&os=<osId>, de antes da conversa por pessoa) abre a mesma conversa
  if (ver === "chat") {
    const origem = q.get("a");
    return { ver: "chat", ...(q.get("c") && { c: lerChaveConversa(q.get("c")) }), ...(origem && { a: origem }), ...(origem && q.get("daOs") === "1" && { daOs: true }) };
  }
  if (ver === "agenda" || ver === "perfil" || ver === "desempenho" || ver === "despesas") return { ver };
  return { ver: "dia" };
}

export function urlDaVista(v: Vista): string {
  if (v.ver === "dia") return "/tecnico";
  if (v.ver === "os") return `/tecnico?ver=os&a=${encodeURIComponent(v.a)}${v.e ? `&e=${encodeURIComponent(v.e)}` : ""}${v.f ? `&f=${encodeURIComponent(v.f)}` : ""}${v.cam ? "&cam=1" : ""}${v.inc ? `&inc=${encodeURIComponent(v.inc)}` : ""}${v.etq ? `&etq=${encodeURIComponent(v.etq)}` : ""}${v.fim ? "&fim=1" : ""}${v.primeiro ? "&primeiro=1" : ""}${v.fotos ? `&fotos=${v.fotos === "camera" ? "camera" : "1"}` : ""}`;
  if (v.ver === "equipamento") return `/tecnico?ver=equipamento&q=${encodeURIComponent(v.q)}`;
  if (v.ver === "perfil" && v.sec) return `/tecnico?ver=perfil&sec=${v.sec}`;
  if (v.ver === "levar") return `/tecnico?ver=levar${v.dia ? `&dia=${v.dia}` : ""}`;
  if (v.ver === "chat") return `${urlConversaApp(null, v.c)}${v.a ? `&a=${encodeURIComponent(v.a)}${v.daOs ? "&daOs=1" : ""}` : ""}`;
  return `/tecnico?ver=${v.ver}`;
}

const EVENTO = "frivo:vista";

const aqui = () => window.location.pathname + window.location.search;

/* ───────── T1 (19): a posição da lista e o que foi digitado e não salvo ───────── */

/** Onde cada vista estava rolada quando se saiu dela (a lista reabre na mesma posição) */
const rolagens = new Map<string, number>();
const guardarRolagem = (url: string) => { if (typeof window !== "undefined") rolagens.set(url, posicaoDaRolagem()); };
/** A posição guardada da vista `url` (0 = o alto) */
export const rolagemGuardada = (url: string) => rolagens.get(url) ?? 0;

/**
 * A lista (Meu dia, Agenda, a OS) volta à posição em que estava quando se saiu dela — assim que o conteúdo estiver na
 * tela (`pronto`). Uma vez por montagem: depois, a rolagem é do técnico.
 */
export function useRestaurarRolagem(pronto: boolean) {
  const feito = useRef(false);
  useEffect(() => {
    if (!pronto || feito.current) return;
    feito.current = true;
    const y = rolagemGuardada(aqui());
    if (y > 0) window.requestAnimationFrame(() => rolarAte(y));
  }, [pronto]);
}

/** Marca de "digitado e não salvo": o campo (ou o bloco dele) leva `data-rascunho` enquanto o texto não foi gravado */
export const ATRIBUTO_RASCUNHO = "data-rascunho";
export const temRascunho = () => typeof document !== "undefined" && !!document.querySelector(`[${ATRIBUTO_RASCUNHO}]`);
/** A mesma pergunta de todas as telas: "Descartar edições?" (lib/ui/sair-sem-salvar) */
export const PERGUNTA_RASCUNHO = TEXTO_DESCARTAR_EDICOES;
/** Com algo digitado e não salvo, pergunta antes de sair da tela (sem nada, segue direto) */
async function podeSairDaTela(): Promise<boolean> {
  if (!temRascunho()) return true;
  return confirmar(PERGUNTA_RASCUNHO);
}

/** Troca de vista sem recarregar (histórico do navegador funciona: o "voltar" do celular volta a vista). */
export function irPara(v: Vista, substituir = false) {
  // T1 (19): a navegação do técnico (não a troca que o app faz sozinho, `substituir`) pergunta antes de largar o digitado
  if (!substituir && temRascunho()) { void podeSairDaTela().then((ok) => { if (ok) navegar(v, substituir); }); return; }
  navegar(v, substituir);
}

function navegar(v: Vista, substituir: boolean) {
  const url = urlDaVista(v);
  // D15: se uma camada acabou de fechar (o voltar dela ainda a caminho), troca de vista só depois dele
  quandoHistoricoLivre(() => {
    liberarSaida = false; // a liberação era para um voltar que já passou
    const de = aqui();
    if (url !== de) guardarRolagem(de);
    // A2: cada entrada guarda o endereço da vista de baixo (o "voltar" da tela usa: voltarPara); T1 (19): e a pilha
    // inteira das de baixo (o "Meu dia" da barra volta até ele de qualquer tela)
    // A entrada do topo é de uma camada que está fechando no mesmo toque: a vista nova toma o lugar dela (por cima da vista atual)
    if (entradaDeCamadaNoTopo()) window.history.replaceState(estadoAoEmpilhar(de, window.history.state), "", url);
    // A2 (auditoria 05/12): a aba/tela em que já se está não empilha outra entrada igual (o voltar "não faria nada")
    else if (url === de) { /* fica onde está */ }
    else if (substituir) window.history.replaceState(estadoAoTrocar(window.history.state), "", url);
    else window.history.pushState(estadoAoEmpilhar(de, window.history.state), "", url);
    window.dispatchEvent(new Event(EVENTO));
    rolarAte(0);
  });
}

/**
 * A2 (auditoria 05/12): o "voltar" DA TELA (Perfil, Meu dia, Agenda, Equipamentos da OS…). Se o destino está embaixo
 * no histórico, volta até ele (como o voltar do aparelho; T1 (19): quantas entradas forem — do equipamento ao Meu dia
 * são duas) — empilhar o destino de novo fazia o voltar do aparelho cair outra vez na tela de onde se saiu, em ciclo.
 * Senão (ex.: abriu direto por um link), vai para o destino. Com algo digitado e não salvo, pergunta antes.
 */
export function voltarPara(v: Vista) {
  void podeSairDaTela().then((ok) => {
    if (!ok) return;
    const url = urlDaVista(v);
    quandoHistoricoLivre(() => {
      const passos = passosAte(pilhaDoEstado(window.history.state), url);
      if (!entradaDeCamadaNoTopo() && camadasNoVoltar() === 0 && passos !== null) {
        liberarSaida = true; // já perguntou (ou não havia o que perguntar)
        if (passos === 1) window.history.back();
        else window.history.go(-passos);
      } else navegar(v, false);
    });
  });
}

/** O voltar do aparelho já foi liberado (pela pergunta do rascunho ou pelo voltar da própria tela) */
let liberarSaida = false;

export function useVista(): Vista | null {
  // null no servidor e no 1º render: a vista sai do endereço só no aparelho (a cópia guardada serve a qualquer ?…)
  const [v, setV] = useState<Vista | null>(null);
  useEffect(() => {
    // A entrada que está na tela (o endereço e o estado), para pôr de volta se o técnico desistir de sair
    let naTela = { url: aqui(), estado: window.history.state as unknown };
    const ler = () => { naTela = { url: aqui(), estado: window.history.state }; setV(lerVista(window.location.search)); };
    const aoVoltar = () => {
      if (aqui() === naTela.url) { ler(); return; }
      // T1 (19): o voltar do aparelho (o gesto do iPhone) com algo digitado e não salvo: a tela fica e o app pergunta
      if (!liberarSaida && temRascunho()) {
        const ficou = naTela;
        window.history.pushState(ficou.estado, "", ficou.url);
        void confirmar(PERGUNTA_RASCUNHO).then((ok) => {
          if (ok) quandoHistoricoLivre(() => { liberarSaida = true; window.history.back(); });
        });
        return;
      }
      liberarSaida = false;
      guardarRolagem(naTela.url);
      ler();
      rolarAte(0);
    };
    ler();
    window.addEventListener("popstate", aoVoltar);
    window.addEventListener(EVENTO, ler);
    return () => { window.removeEventListener("popstate", aoVoltar); window.removeEventListener(EVENTO, ler); };
  }, []);
  return v;
}

/* ───────── Uma atividade: retrato guardado + fila, com o servidor ao fundo ───────── */

/** As esperas entre uma tentativa e outra de baixar a OS que não está no aparelho */
export const ESPERAS_BAIXAR_MS = [2000, 5000, 15000, 30000, 60000] as const;
/** A cópia da OS aberta há mais que isto é buscada de novo ao voltar ao app ou à lista de equipamentos */
export const RETRATO_VELHO_MS = 60_000;
/** A OS aberta: de quanto em quanto tempo o app pergunta se algo mudou (com um colega nela; sozinho, só o escritório muda) */
export const CONFERIR_DUPLA_MS = 20_000;
export const CONFERIR_OS_MS = 60_000;

export function useAtividade(atividadeId: string) {
  const { motor, estado, usuario } = useTecnico();
  const [retrato, setRetrato] = useState<RetratoAtividade | null>(null);
  const [fila, setFila] = useState<OperacaoFila[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [baixando, setBaixando] = useState(false);

  // Relê do aparelho a cada mudança da fila/retratos
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    Promise.all([motor.banco.retrato(atividadeId), motor.banco.filaDaAtividade(atividadeId)]).then(([g, f]) => {
      if (!vivo) return;
      setRetrato(g?.retrato ?? null);
      setFila(f);
      setCarregando(false);
    });
    return () => { vivo = false; };
  }, [motor, atividadeId, estado.versao]);

  // Ao abrir: retrato novo do servidor (se houver sinal)
  const [tentativa, setTentativa] = useState(0);
  const pedidoEm = useRef(0);
  const baixar = useCallback(() => {
    if (!motor) return;
    pedidoEm.current = Date.now();
    setBaixando(true);
    motor.baixarRetrato(atividadeId).finally(() => setBaixando(false));
  }, [motor, atividadeId]);
  useEffect(() => { setTentativa(0); baixar(); }, [baixar]);
  // Um dia inteiro (23/12): uma falha do servidor na 1ª abertura deixava a OS "fora do celular" com sinal, sem saída.
  // Sem a OS no aparelho, o app baixa de novo sozinho (e logo que o sinal volta)
  const semSinal = estado.situacao === "offline";
  const faltaBaixar = !!motor && !carregando && !retrato && !baixando;
  useEffect(() => {
    if (!faltaBaixar || semSinal || tentativa >= ESPERAS_BAIXAR_MS.length) return;
    const t = window.setTimeout(() => { setTentativa(tentativa + 1); baixar(); }, ESPERAS_BAIXAR_MS[tentativa]);
    return () => window.clearTimeout(t);
  }, [faltaBaixar, semSinal, tentativa, baixar]);
  // 23/12: dois técnicos na mesma OS. A OS aberta ficava com a cópia da hora em que foi aberta: o que o colega fez
  // depois não aparecia, e o Concluir dizia que faltava. Voltar ao app ou à lista de equipamentos busca a cópia nova
  const aberta = !!retrato && !["CONCLUIDA", "CANCELADA"].includes(retrato.execucao.atividade.status);
  const emDupla = aberta && (retrato.presentes?.pessoas.length ?? 0) > 1;
  const atualizar = useCallback(() => {
    if (Date.now() - pedidoEm.current >= RETRATO_VELHO_MS) baixar();
    else if (emDupla) void motor?.conferirRetrato(atividadeId);
  }, [baixar, emDupla, motor, atividadeId]);
  // Também com a OS parada na tela: o que o colega faz, ou o escritório muda, aparece sem sair e voltar (só a marca vai
  // e volta: poucos bytes)
  useEffect(() => {
    if (!motor || !aberta || semSinal) return;
    const t = window.setInterval(() => { if (document.visibilityState === "visible") void motor.conferirRetrato(atividadeId); }, emDupla ? CONFERIR_DUPLA_MS : CONFERIR_OS_MS);
    return () => window.clearInterval(t);
  }, [motor, aberta, emDupla, semSinal, atividadeId]);
  useEffect(() => {
    const aoVoltar = () => { if (document.visibilityState === "visible") atualizar(); };
    window.addEventListener("online", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { window.removeEventListener("online", aoVoltar); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [atualizar]);

  // OS igual ao Field (parte 14): a 1ª abertura da atividade neste aparelho vai na fila como "visualizada" (a hora do
  // toque, com ou sem sinal). Uma vez por aparelho; o servidor só grava a 1ª de todas e só a do técnico da atividade
  const viu = useRef(false);
  useEffect(() => {
    // Só OS › Visualizar: o servidor recusa toda gravação desse acesso; a "visualizada" deixava o app em "Não enviado"
    // só por abrir a OS (varredura do app, 22/12)
    if (!motor || !retrato || viu.current || !usuario.podeGravar) return;
    viu.current = true;
    const chave = `frivo:visualizada:${atividadeId}`;
    try { if (localStorage.getItem(chave)) return; } catch { return; }
    motor.registrar([{ tipo: "visualizada", atividadeId }])
      .then((feitas) => { try { localStorage.setItem(chave, "1"); } catch { /* sem armazenamento: tenta de novo na próxima abertura */ } setFila((f) => [...f, ...feitas]); })
      .catch(() => { viu.current = false; });
  }, [motor, retrato, atividadeId, usuario.podeGravar]);

  const tela = useMemo(() => (retrato ? estadoDaAtividade(retrato, fila) : null), [retrato, fila]);
  const iniciou = useRef(false);
  /** As respostas do formulário da atividade já pedidas nesta tela (duas seguidas, antes de ela redesenhar, contam as duas) */
  const respostasDaVisita = useRef<NovaOperacao[]>([]);
  // Saiu de "Agendada" (o início já vale): a marca volta ao zero, para uma eventual reabertura
  useEffect(() => { if (tela && tela.atividade.status !== "AGENDADA") iniciou.current = false; }, [tela]);

  /** Grava (na fila do aparelho). A 1ª gravação numa atividade agendada também a marca como iniciada. */
  const registrar = useCallback(async (ops: NovaOperacao[]) => {
    if (!motor) return;
    // Formulário obrigatório ao iniciar: enquanto falta resposta, a atividade não começa; na última, o início vai atrás dela
    // (da foto basta saber que existe: a imagem não fica repetida na memória)
    respostasDaVisita.current.push(...ops.flatMap((o) => (o.tipo === "formularioAtividade" ? [{ ...o, dados: { ...o.dados, ...(o.dados.arquivoUrl && { arquivoUrl: "x" }) } }] : [])));
    const segura = !!tela && faltamParaIniciar(comRespostas(tela, respostasDaVisita.current)).length > 0;
    const soFormulario = ops.length > 0 && ops.every((o) => o.tipo === "formularioAtividade");
    // "A caminho" / "Cheguei" e o chat não começam o atendimento: só as gravações da execução marcam o início (D3)
    const iniciar = !(soFormulario && segura) && tela?.atividade.status === "AGENDADA" && !fila.some((o) => o.tipo === "iniciar") && !ops.some((o) => o.tipo === "iniciar")
      && iniciaAtividade(ops) && !iniciou.current;
    // Duas gravações seguidas, antes de a tela redesenhar, não marcam o início duas vezes
    if (iniciar) iniciou.current = true;
    const todas: NovaOperacao[] = !iniciar ? ops : soFormulario ? [...ops, { tipo: "iniciar", atividadeId }] : [{ tipo: "iniciar", atividadeId }, ...ops];
    let feitas: OperacaoFila[];
    try {
      feitas = await motor.registrar(todas);
    } catch (e) {
      // O aparelho não guardou (sem espaço, armazenamento bloqueado): avisa na hora — nunca finge que gravou
      if (iniciar) iniciou.current = false;
      toast(MSG_SEM_ESPACO, "erro");
      // Já avisado: quem chamou (a câmera) não repete outro aviso para o mesmo problema
      throw marcarAvisado(e);
    }
    setFila((f) => [...f, ...feitas]);
  }, [motor, tela, fila, atividadeId]);

  const aEnviar = fila.filter((o) => o.estado !== "enviada").length;
  /** O escritório passou a OS para outro técnico com ela aberta aqui */
  const passou = motor?.passaramParaOutro.has(atividadeId) ?? false;
  return { retrato, tela, passou, fila, aEnviar, registrar, carregando: carregando || (!retrato && baixando), baixando, semSinal, baixar, atualizar };
}
