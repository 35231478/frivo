"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Crown, RefreshCw } from "lucide-react";
import { confirmar, toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { horaBR } from "@/lib/fuso";
import { Dica } from "@/components/ui/dica";
import { ConversaChat, type EnvioMensagem } from "@/components/chat/conversa";
import { SeletorOs } from "@/components/chat/seletor-os";
import { useNovidades } from "@/components/chat/use-novidades";
import { useAreaVisivel } from "@/components/tecnico/use-area-visivel";
import { useOrigemFotosChat } from "@/components/tecnico/fotos-chat";
import { posicaoDaTelaChat } from "@/lib/tecnico/area-visivel";
import { URL_NOVIDADES_APP } from "@/lib/chat/novidades-cliente";
import { juntarComFila, osDaResposta, refDaCitada, rotuloDaOpcao, rotuloDoFiltroOs, type FiltroOs } from "@/lib/chat/regras";
import { lerQrDaFoto } from "@/lib/qr/leitor";
import { equipamentoDoQr } from "@/lib/tecnico/offline/estado";
import { irPara, lerVista, urlDaVista, useTecnico, voltarPara, type Vista } from "@/components/tecnico/contexto";
import { novoClientId } from "@/lib/tecnico/offline/motor";
import { MSG_SEM_ESPACO } from "@/lib/tecnico/offline/armazenamento";
import { chaveVisto, comentarioSchema, type ComentarioTela } from "@/lib/tecnico/comentarios";
import { pilhaDoEstado } from "@/lib/tecnico/historico-app";
import { BotaoDitar } from "@/components/tecnico/captura";
import type { OperacaoFila } from "@/lib/tecnico/offline/tipos";
import { AvatarConversa } from "@/components/tecnico/imagem-conversa";
import { IDENTIDADE_PADRAO, placeholderDaConversa, rotuloEscritorio } from "@/lib/chat/identidade";
import { membroDaChave, MSG_SETOR_INATIVO, NOME_ENCARREGADO, setorDaChave, textoDoAviso, type ChaveConversa, type ConversaDoApp } from "@/lib/chat/canais";
import {
  aplicarCorrecoesDaFila, atividadeDaOs, atividadeDoEnvio, estadoComFila, osDaOrigem, numeroDaOs, CHAVE_LISTA_CONVERSAS, chaveNoAparelho, confirmadasForaDaConversa, conversaValida, destinoDoEnvio,
  filaDaConversa, iniciais, listaValida, mapaDeAtividades, mensagemPendenteNaFila, mensagensDaFila, mensagensSumidas, MSG_CONVERSA_SEM_SINAL, MSG_MENSAGEM_JA_FOI, opcoesDoSeletor, osDoSeletor, placeholderEncarregado,
  precisaRecarregar, semCliente, temLista, URL_LISTA_CONVERSAS, urlDaConversa, urlFotoApp,
  type OsEtiqueta, type RespostaConversa,
} from "@/lib/tecnico/chat";

/** A27: a capa do cadastro do equipamento no seletor (só a de equipamento das OS do técnico) */
const urlCapaEquipamentoApp = (id: string) => `/api/tecnico/equipamentos/${encodeURIComponent(id)}/capa`;

type Carga = { dados: RespostaConversa | null; baixadoEm: number | null; doAparelho: boolean; erro?: string };

/** g4-09: a pergunta antes de descartar a mensagem recusada (ela só existe no aparelho) */
export const CONFIRMAR_DESCARTAR = { titulo: "Descartar a mensagem?", mensagem: "Ela não chegou ao escritório.", confirmarTexto: "Descartar", cancelarTexto: "Voltar", perigo: true } as const;

/** C9 (auditoria 05/12): escrever no chat vale com OS › Editar OU OS › Concluir (o mesmo `podeGravar` do resto do app) */
export const MSG_CHAT_SEM_PERMISSAO = "Para escrever no chat é preciso a permissão OS › Editar ou OS › Concluir.";

/**
 * O aviso acima da conversa quando ela não veio do servidor agora. C3 (auditoria 05/12): o servidor respondeu com erro
 * (ex.: o líder saiu da equipe) = o motivo dele — "Sem sinal" só quando falta sinal mesmo.
 */
export function textoDaCarga(c: Pick<Carga, "dados" | "baixadoEm" | "erro">, semSinal: boolean): string {
  const guardada = c.dados ? `conversa da última sincronização${c.baixadoEm ? ` (às ${horaBR(c.baixadoEm)})` : ""}` : null;
  if (c.erro) return guardada ? `${c.erro} Mostrando a ${guardada}.` : `${c.erro.replace(/ (Tente de novo|Atualize a tela)\.$/, "")} Toque em Atualizar para tentar de novo.`;
  if (guardada) return `Sem sinal: ${guardada}.`;
  return semSinal ? MSG_CONVERSA_SEM_SINAL : "Não foi possível carregar a conversa. Toque em Atualizar para tentar de novo.";
}
type AtividadeGuardada = { atividadeId: string; osId: string; osNumero: string; cliente: string };
type QrGuardado = { equipamentoId: string; valor: (lido: string) => boolean };
/** P-09: sem a conversa no aparelho, o Chat aberto pelo "Comentários" mostra as mensagens que vieram com a OS */
export const MSG_SO_A_OS_GUARDADA = "Sem sinal: as mensagens desta OS da última sincronização.";
export const MSG_SEM_ATIVIDADE_NA_OS ="Sem atividade sua nesta OS neste celular: o escritório corrige o equipamento.";

// O contador da barra inferior mora em chat-nao-lidas (a barra carrega sempre; esta tela, só ao abrir o Chat)
import { SeloNaoLidas } from "@/components/tecnico/chat-nao-lidas";
export { SeloNaoLidas };
export { useNaoLidasChat } from "@/components/tecnico/chat-nao-lidas";

function AvisoGuardado({ texto }: { texto: string }) {
  return (
    // Aviso de bloqueio (sem sinal): a frase fica; o ícone de enfeite sai (docs/padrao-visual-app-tecnico.md). g4-07: aviso
    // neutro, cinza claro (o âmbar é só de Atenção e prazo)
    <p className="rounded-card bg-surface-alt px-3 py-2 text-xs text-ink-muted" data-aviso-aparelho>{texto}</p>
  );
}

// Abriu a conversa pela lista: o "voltar" do topo volta no histórico (o do celular faz o mesmo)
let veioDaLista = false;
function voltarParaLista() {
  if (veioDaLista) { veioDaLista = false; window.history.back(); return; }
  irPara({ ver: "chat" }, true);
}

/**
 * Decisão D8 (varredura do chat): o "voltar" do celular, dentro de uma conversa, vai para a LISTA — nunca para outra
 * conversa nem para fora do Chat. Aberta sem passar pela lista (o push, um link), a lista entra no histórico atrás dela.
 */
function colocarListaAtras(chave: ChaveConversa) {
  window.history.replaceState(null, "", urlDaVista({ ver: "chat" }));
  window.history.pushState(null, "", urlDaVista({ ver: "chat", c: chave }));
  veioDaLista = true;
}

/**
 * P-09: a conversa aberta pelo "Comentários" da OS (ou do equipamento) volta para onde estava. `de` = o endereço da
 * vista logo abaixo no histórico (sem ele, aberta por um link: a OS).
 */
export function voltarDaConversaDaOs(de: string | undefined, a: string): { rotulo: string; vista: Vista } {
  const vista = de ? lerVista(de.includes("?") ? de.slice(de.indexOf("?")) : "") : null;
  if (vista?.ver === "os") return { rotulo: vista.e ? "Voltar para o equipamento" : "Voltar para a OS", vista };
  return { rotulo: "Voltar para a OS", vista: { ver: "os", a } };
}

/** A lista guardada no aparelho (sem ela, null) */
async function listaGuardada(motor: NonNullable<ReturnType<typeof useTecnico>["motor"]>): Promise<ConversaDoApp[] | null> {
  const g = await motor.banco.ler<{ dados: unknown }>(CHAVE_LISTA_CONVERSAS).catch(() => null);
  return g && listaValida(g.dados) ? g.dados.conversas : null;
}

/**
 * A tela Chat do app. CHAT-1: a conversa com o "Escritório" (o técnico não escolhe pessoa; quem responde aparece no
 * balão). CHAT-2: com encarregado (ou, para o líder, com equipe), a tela abre na lista curta das conversas; sem eles, a
 * tela de sempre — direto na conversa com o escritório.
 */
export function VistaChat({ c, a, daOs }: { c?: ChaveConversa; /** A29: a atividade de onde o chat foi aberto */ a?: string;
  /** P-09: aberto pelo "Comentários" da OS: já filtrado na OS de origem, e o voltar volta para ela */ daOs?: boolean }) {
  const { motor } = useTecnico();
  // undefined = ainda lendo; null = sem lista (só a principal)
  const [lista, setLista] = useState<ConversaDoApp[] | null | undefined>(undefined);
  const carregarLista = useCallback(async () => {
    if (!motor) return;
    const x = await motor.baixarLista<unknown>(CHAVE_LISTA_CONVERSAS, URL_LISTA_CONVERSAS).catch(() => null);
    setLista(x && listaValida(x.dados) ? x.dados.conversas : null);
  }, [motor]);
  useEffect(() => {
    if (!motor || c) return;
    let vivo = true;
    // A guardada decide a tela (abre sem esperar a rede); com lista, a baixada atualiza as não lidas. Sem guardada, ou
    // só com a principal: a tela de sempre, sem pedido a mais — a conversa traz a lista junto, guarda e, se houver
    // outras conversas, mostra o "voltar" para elas
    void listaGuardada(motor).then((g) => { if (!vivo) return; setLista(g); if (temLista(g)) void carregarLista(); });
    return () => { vivo = false; };
  }, [motor, c, carregarLista]);
  const marca = useRef<string | null>(null);
  useNovidades(URL_NOVIDADES_APP, (r) => {
    const antes = marca.current;
    marca.current = r.marca;
    if (precisaRecarregar(antes, r.marca)) void carregarLista();
  }, !!motor && !c && temLista(lista));

  if (c) return <ConversaAberta chave={c} comVoltar origem={a} daOs={!!daOs && !!a && c === "principal"} />;
  if (lista === undefined) return <div className="fixed inset-x-0 mx-auto max-w-2xl" data-vista="chat" data-chat-carregando aria-busy />;
  // Sem lista guardada: a de sempre; se a conversa trouxer outras, o "voltar" mostra a lista (já baixada com ela)
  if (!temLista(lista)) return <ConversaAberta chave="principal" aoVoltar={setLista} origem={a} />;
  return <ListaConversas conversas={lista!} origem={a} />;
}

/** O avatar de uma conversa da lista: a imagem da empresa (a principal), a coroa do líder ou a foto / iniciais do membro */
function AvatarDaConversa({ c, className }: { c: Pick<ConversaDoApp, "chave" | "nome" | "imagem">; className?: string }) {
  if (c.chave === "principal") return <AvatarConversa url={c.imagem} className={className} />;
  // CHAT-2 (PR B): o setor com a imagem dele (guardada à parte no aparelho); sem imagem, o ícone
  if (setorDaChave(c.chave)) return <AvatarConversa url={c.imagem} className={className} chave={`conversa-imagem:${c.chave}`} />;
  const base = cn("shrink-0 w-10 h-10 rounded-full overflow-hidden bg-primary-50 text-primary-700 inline-flex items-center justify-center", className);
  if (c.chave === "encarregado") return <span className={base} aria-hidden data-avatar-conversa="encarregado"><Crown className="w-5 h-5" /></span>;
  return (
    <span className={base} aria-hidden data-avatar-conversa={c.imagem ? "imagem" : "iniciais"}>
      {c.imagem
        // eslint-disable-next-line @next/next/no-img-element
        // g4-14: 40 px na lista; o navegador só baixa quando aparece e decodifica fora da rolagem
        ? <img src={c.imagem} alt="" width={40} height={40} loading="lazy" decoding="async" className="w-full h-full object-cover" />
        : <span className="text-sm font-bold">{iniciais(c.nome)}</span>}
    </span>
  );
}

/** CHAT-2: a lista curta — a principal, "Meu encarregado" e (o líder) as conversas da equipe, com as não lidas */
function ListaConversas({ conversas, origem }: { conversas: ConversaDoApp[]; origem?: string }) {
  // D8: na lista, a próxima conversa aberta de outro jeito (push, link) põe a lista atrás de novo
  useEffect(() => { veioDaLista = false; }, []);
  return (
    <div className="space-y-3" data-vista="chat" data-chat-lista>
      <h1 className="text-2xl font-bold text-ink leading-tight inline-flex items-center gap-1.5">
        Conversas
        <Dica rotulo="Conversas" texto={DICA_CONVERSAS} />
      </h1>
      <ul className="rounded-card border border-surface-border bg-white divide-y divide-surface-border overflow-hidden">
        {conversas.map((c) => (
          <li key={c.chave}>
            <button type="button" data-conversa={c.chave} onClick={() => { veioDaLista = true; irPara({ ver: "chat", c: c.chave, ...(origem && { a: origem }) }); }}
              className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-surface-alt touch-target">
              <AvatarDaConversa c={c} />
              <span className="flex-1 min-w-0">
                <span className={cn("block truncate text-base text-ink", c.naoLidas > 0 ? "font-bold" : "font-semibold")} data-conversa-nome>{c.nome}</span>
                {c.detalhe && <span className="block truncate text-sm text-ink-muted" data-conversa-detalhe>{c.detalhe}</span>}
              </span>
              {/* As não lidas: o número em negrito, na cor do estado (sem pílula); a linha inteira é o toque, sem a seta */}
              <SeloNaoLidas n={c.naoLidas} texto />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** g4-13: o (i) da lista de conversas, curto */
export const DICA_CONVERSAS = "Cada conversa só é lida por quem atende e pelo administrador. O líder da equipe vê também a de cada pessoa dela.";
/** g4-13: o (i) de cada conversa, curto. "O cliente não vê" fica aqui, e não no meio da conversa */
export function dicaDaConversa(chave: ChaveConversa): string {
  const semSinal = "Sem sinal, a mensagem sobe quando o sinal voltar.";
  if (chave === "principal") return `Interna: o cliente não vê. Cada mensagem leva a OS escolhida ou Sem OS. ${semSinal}`;
  if (setorDaChave(chave)) return `Só quem atende o setor e o administrador leem. Setor inativo: só leitura. ${semSinal}`;
  if (chave === "encarregado") return `Só quem escreve, o líder e o administrador leem. Líder novo lê a conversa toda. ${semSinal}`;
  return `Só esta pessoa, os líderes dela e o administrador leem. ${semSinal}`;
}

/** O "porquê" de cada conversa (o ⓘ do título) */
function DicaDaConversa({ chave, rotulo }: { chave: ChaveConversa; rotulo: string }) {
  return <Dica rotulo={rotulo} texto={dicaDaConversa(chave)} />;
}

/**
 * Uma conversa aberta. CHAT-1: cada mensagem leva a OS dela — a etiqueta discreta mostra a OS quando muda (e abre a
 * execução); o seletor de 1 toque acima do campo escolhe a OS da próxima (começa na OS padrão do servidor). Escrever é
 * pela fila do aparelho (com ou sem sinal); sem sinal, a conversa guardada no aparelho. CHAT-2: a mesma tela serve a
 * conversa do encarregado (a fila separa as mensagens de cada conversa; nenhuma aparece na outra).
 */
function ConversaAberta({ chave, comVoltar = false, aoVoltar, origem, daOs = false }: { chave: ChaveConversa; comVoltar?: boolean; aoVoltar?: (lista: ConversaDoApp[]) => void; origem?: string; daOs?: boolean }) {
  const { motor, estado, usuario, config } = useTecnico();
  // P-09: aberta pelo "Comentários" da OS — o voltar volta para a OS ou o equipamento (o de baixo no histórico)
  const [voltarOs] = useState(() => (daOs && origem ? voltarDaConversaDaOs(pilhaDoEstado(window.history.state).at(-1), origem) : null));
  // P-09: as mensagens da OS guardadas com ela no aparelho (o que a folha "Comentários" mostrava sem sinal), para quando
  // a conversa nunca foi baixada; e o "visto" da OS de antes desta visita (o destaque dos novos e o contador do topo)
  const [daOsGuardada, setDaOsGuardada] = useState<ComentarioTela[] | null>(null);
  const [vistoAntes, setVistoAntes] = useState<string | null | undefined>(undefined);
  const [carga, setCarga] = useState<Carga | null>(null);
  const [atualizando, setAtualizando] = useState(false);
  const [fila, setFila] = useState<OperacaoFila[]>([]);
  const [guardadas, setGuardadas] = useState<AtividadeGuardada[]>([]);
  // CHAT-1.1: os QR codes dos equipamentos das unidades guardadas no aparelho (a prévia do QR lido na foto, sem sinal)
  const [qrsGuardados, setQrsGuardados] = useState<QrGuardado[]>([]);
  // A OS que o técnico escolheu no seletor (undefined = ainda não escolheu: vale a OS padrão do servidor)
  const [escolha, setEscolha] = useState<string | null | undefined>(undefined);
  // Responder herda a OS da citada (entra no seletor); cancelar volta à escolha de antes, se o técnico não trocou
  const [herdada, setHerdada] = useState<OsEtiqueta | null>(null);
  const antesDaCitacao = useRef<{ herdada: string | null; antes: string | null | undefined } | null>(null);
  // Foi até uma citada antiga: as próximas leituras continuam desde ela
  const ate = useRef<string | null>(null);
  // A que saiu da fila (o servidor confirmou) segue "Enviando…" até a conversa trazê-la com o ✓;
  // `pedido` = o 1º pedido da conversa feito depois de ela sair da fila (o que a traz)
  const [sumidas, setSumidas] = useState<{ m: ComentarioTela; pedido: number }[]>([]);
  const pedido = useRef(0);

  const carregar = useCallback(async () => {
    if (!motor) return;
    const n = ++pedido.current;
    setAtualizando(true);
    let x: Carga;
    try { x = await motor.baixarLista<RespostaConversa>(chaveNoAparelho(chave), urlDaConversa(chave, ate.current)); } catch { x = { dados: null, baixadoEm: null, doAparelho: true }; }
    if (n !== pedido.current) return; // outro pedido saiu depois (ou a tela fechou): vale o mais novo
    setAtualizando(false);
    const ok = conversaValida(x.dados);
    setCarga({ ...x, dados: ok ? x.dados : null });
    if (ok && !x.doAparelho) setSumidas((s) => s.filter((m) => m.pedido > n));
    // CHAT-2: a lista curta vem junto — fica guardada (abrir o Chat sem sinal já sabe se há lista)
    if (ok && !x.doAparelho && x.dados!.conversas) void motor.banco.gravar(CHAVE_LISTA_CONVERSAS, { dados: { conversas: x.dados!.conversas }, baixadoEm: x.baixadoEm }).catch(() => {});
  }, [motor, chave]);
  useEffect(() => { void carregar(); return () => { pedido.current += 1; }; }, [carregar]);
  // O sinal voltou: a conversa se atualiza sozinha
  useEffect(() => {
    const aoVoltar = () => { void carregar(); };
    window.addEventListener("online", aoVoltar);
    return () => window.removeEventListener("online", aoVoltar);
  }, [carregar]);
  // Tempo real: chegou mensagem (ou alguém leu): recarrega. A leitura do próprio técnico (que a recarga muda) não conta
  const marca = useRef<string | null>(null);
  useNovidades(URL_NOVIDADES_APP, (r) => {
    const antes = marca.current;
    marca.current = r.marca;
    if (precisaRecarregar(antes, r.marca)) void carregar();
  }, !!motor);

  // A fila do aparelho e as atividades guardadas (relidas a cada mudança do motor): o que foi escrito aqui e ainda não subiu
  useEffect(() => {
    if (!motor) return;
    let vivo = true;
    motor.banco.fila().then((f) => { if (vivo) setFila(filaDaConversa(f, chave)); }, () => { /* banco fechado: fica a última lida */ });
    motor.banco.retratos().then((rs) => {
      if (!vivo) return;
      setGuardadas(rs.map(({ retrato: { cartao: c } }) => ({ atividadeId: c.atividadeId, osId: c.osId, osNumero: c.osNumero, cliente: c.cliente })));
      setQrsGuardados(rs.flatMap(({ retrato: r }) => r.equipamentosUnidade.filter((e) => e.qr).map((e) => ({ equipamentoId: e.id, valor: (lido: string) => equipamentoDoQr(r, lido)?.id === e.id }))));
    }, () => { /* idem */ });
    return () => { vivo = false; };
  }, [motor, estado.versao, chave]);

  // P-09: a OS de origem guardada no aparelho — as mensagens dela (sem a conversa baixada) e o "visto" de antes
  useEffect(() => {
    if (!motor || !daOs || !origem) return;
    let vivo = true;
    void motor.banco.retrato(origem).then(async (g) => {
      if (!vivo || !g) return;
      const c = g.retrato.cartao;
      const os = { id: c.osId, numero: c.osNumero, cliente: config.exibirDadosCliente ? c.cliente : "" };
      setDaOsGuardada((g.retrato.execucao.comentarios ?? []).filter((m) => !m.pendente).map((m) => ({ ...m, os: m.os ?? os })));
      const v = await motor.banco.ler<string>(chaveVisto(c.osId)).catch(() => null);
      if (vivo) setVistoAntes((atual) => (atual === undefined ? v ?? null : atual));
    }, () => { /* banco fechado: fica sem */ });
    return () => { vivo = false; };
  }, [motor, daOs, origem, estado.versao, config.exibirDadosCliente]);

  const dados = useMemo(() => (carga?.dados ? semCliente(carga.dados, config.exibirDadosCliente) : null), [carga, config.exibirDadosCliente]);
  const osDoDia = useMemo(() => dados?.osDoDia ?? [], [dados]);
  const atividades = useMemo(() => {
    const daConversa = (dados?.atividadesDasOs ?? []).flatMap((o) => (o.atividadeId ? [{ atividadeId: o.atividadeId, osId: o.osId, osNumero: o.numero, cliente: o.cliente, ...(o.local && { local: o.local }) }] : []));
    return mapaDeAtividades(osDoDia, [...daConversa, ...(config.exibirDadosCliente ? guardadas : guardadas.map((g) => ({ ...g, cliente: "" })))]);
  }, [dados, osDoDia, guardadas, config.exibirDadosCliente]);
  // P-09: sem a conversa (nem guardada), as mensagens da OS de origem que vieram com ela
  const soDaOsGuardada = !!carga && !carga.dados && !!daOsGuardada;
  const servidor = useMemo(() => dados?.mensagens ?? (soDaOsGuardada ? daOsGuardada! : []), [dados, soDaOsGuardada, daOsGuardada]);
  const equipamentos = useMemo(() => dados?.equipamentosDasOs ?? {}, [dados]);
  const daFila = useMemo(() => mensagensDaFila(fila, atividades, usuario.nome, equipamentos), [fila, atividades, usuario.nome, equipamentos]);

  const antes = useRef<ComentarioTela[]>([]);
  const pedidas = useRef(new Set<string>());
  // N5: as que o técnico cancelou saem da fila sem ter subido: não ficam "Enviando…" nem pedem a conversa de novo
  const canceladas = useRef(new Set<string>());
  useEffect(() => {
    const saiu = mensagensSumidas(antes.current, daFila, servidor).filter((m) => !canceladas.current.has(m.clientId!));
    antes.current = daFila;
    const seguram = saiu.filter((m) => !m.falhou);
    if (seguram.length) setSumidas((s) => [...s, ...seguram.map((m) => ({ m, pedido: pedido.current + 1 }))]);
    const confirmadas = [...confirmadasForaDaConversa(fila, servidor), ...saiu.map((m) => m.clientId!)].filter((id) => !pedidas.current.has(id));
    if (confirmadas.length) { for (const id of confirmadas) pedidas.current.add(id); void carregar(); }
  }, [daFila, fila, servidor, carregar]);

  // A29: aberto de dentro de uma OS, ela já vem escolhida (até o técnico trocar)
  const daOrigem = useMemo(() => osDaOrigem(origem, osDoDia, atividades), [origem, osDoDia, atividades]);
  const osVista = daOs ? daOrigem?.id ?? daOsGuardada?.[0]?.os?.id ?? null : null;

  const mensagens = useMemo(() => {
    const ids = new Set(daFila.map((m) => m.clientId));
    // CHAT-1.1: a correção do equipamento da foto que ainda está na fila já vale na tela
    const todas = aplicarCorrecoesDaFila(juntarComFila(servidor, [...daFila, ...sumidas.map((s) => s.m).filter((m) => !ids.has(m.clientId))]), fila, equipamentos);
    // P-09: aberta pelo "Comentários", o que chegou na OS depois do último "visto" fica destacado nesta visita (como na folha)
    if (!osVista || vistoAntes === undefined) return todas;
    return todas.map((m) => (m.os?.id === osVista && !m.meu && !m.pendente && (!vistoAntes || m.criadoEm > vistoAntes) ? { ...m, novo: true } : m));
  }, [servidor, daFila, sumidas, fila, equipamentos, osVista, vistoAntes]);

  // P-09: o "visto" da OS avança para a mais recente dela (o contador do "Comentários" e o aviso do Meu dia). Só depois
  // de ler o de antes (senão a gravação ganha a corrida e o destaque some antes de aparecer)
  const ultimaDaOs = useMemo(() => (osVista ? mensagens.filter((m) => m.os?.id === osVista && !m.pendente).reduce<string | null>((u, m) => (!u || m.criadoEm > u ? m.criadoEm : u), null) : null), [mensagens, osVista]);
  useEffect(() => {
    if (motor && osVista && ultimaDaOs && vistoAntes !== undefined && (!vistoAntes || ultimaDaOs > vistoAntes)) void motor.banco.gravar(chaveVisto(osVista), ultimaDaOs).catch(() => {});
  }, [motor, osVista, ultimaDaOs, vistoAntes]);

  // D2: o estado real de cada OS (o do servidor com o que a fila ainda não subiu: pausou sem sinal = "Pausada")
  const osDoDiaReal = useMemo(() => estadoComFila(osDoDia, fila), [osDoDia, fila]);
  const opcoes = useMemo(() => opcoesDoSeletor(osDoDiaReal, herdada, atividades, daOrigem), [osDoDiaReal, herdada, atividades, daOrigem]);
  // P-09: a conversa entra filtrada na OS de origem (a faixa "OS-… · local" com o X para ver a conversa inteira)
  const filtroInicial = useMemo<FiltroOs | null>(() => (daOs && daOrigem ? { id: daOrigem.id, rotulo: rotuloDaOpcao(daOrigem.id, opcoes) ?? rotuloDoFiltroOs(daOrigem) } : null), [daOs, daOrigem, opcoes]);
  const osEscolhida = osDoSeletor(escolha === undefined && daOrigem ? daOrigem.id : escolha, dados?.osPadrao, opcoes);
  const origemFotos = useOrigemFotosChat(numeroDaOs(osEscolhida, opcoes));

  /** Responder: a OS vem da citada (sem atividade dele nela, sem OS); cancelar volta à escolha de antes */
  function aoCitar(m: ComentarioTela | null) {
    if (m) {
      const os = osDaResposta(m);
      antesDaCitacao.current = { herdada: os, antes: antesDaCitacao.current ? antesDaCitacao.current.antes : escolha };
      setHerdada(m.os ?? null);
      setEscolha(os);
      return;
    }
    const a = antesDaCitacao.current;
    antesDaCitacao.current = null;
    if (a && (escolha ?? null) === a.herdada) setEscolha(a.antes);
  }

  async function carregarAte(id: string) { ate.current = id; await carregar(); }

  async function enviar(d: EnvioMensagem): Promise<string | null> {
    if (!motor) return MSG_SEM_ESPACO;
    const v = comentarioSchema.safeParse({
      clientId: novoClientId(), texto: d.texto, ...destinoDoEnvio(chave), ...(d.foto && d.miniatura && { foto: d.foto, miniatura: d.miniatura }), ...(d.respostaA && { respostaA: d.respostaA }),
      ...(d.foto && d.equipamentoId !== undefined && { equipamentoId: d.equipamentoId }), ...(d.foto && d.qr && { qr: d.qr }),
    });
    if (!v.success) return v.error.issues[0]?.message ?? MSG_SEM_ESPACO;
    try {
      await motor.registrar([{ tipo: "comentario", atividadeId: atividadeDoEnvio(osEscolhida, opcoes), dados: v.data, osNumero: numeroDaOs(osEscolhida, opcoes) }]);
    } catch {
      return MSG_SEM_ESPACO; // o aparelho não guardou: nunca finge que enviou
    }
    antesDaCitacao.current = null;
    setEscolha(osEscolhida); // a próxima vai na mesma OS (ou sem OS)
    setFila(filaDaConversa(await motor.banco.fila(), chave));
    return null;
  }

  /** O QR lido na foto, no aparelho: só se for de um equipamento desta OS (o resto o servidor confere) */
  function resolverQr(valor: string) {
    const lista = osEscolhida ? equipamentos[osEscolhida]?.equipamentos ?? [] : [];
    const g = qrsGuardados.find((q) => q.valor(valor) && lista.some((e) => e.id === q.equipamentoId));
    const e = g && lista.find((x) => x.id === g.equipamentoId);
    return e ? { equipamentoId: e.id, mesmoCliente: true, titulo: e.titulo } : null;
  }

  /** Corrigir o equipamento de uma foto: pela fila (sem sinal também), pela atividade dele naquela OS */
  async function corrigirEquipamento(m: ComentarioTela, equipamentoId: string | null): Promise<string | null> {
    const atividadeId = m.os ? atividadeDaOs(m.os.id, opcoes, atividades) : null;
    const ref = refDaCitada(m);
    if (!motor || !atividadeId || !ref) return MSG_SEM_ATIVIDADE_NA_OS;
    try {
      await motor.registrar([{ tipo: "fotoChatEquipamento", atividadeId, dados: { comentario: ref, equipamentoId } }]);
    } catch {
      return MSG_SEM_ESPACO;
    }
    setFila(filaDaConversa(await motor.banco.fila(), chave));
    return null;
  }

  /**
   * A mensagem RECUSADA pela fila (regra, não rede): reenviar noutra OS (ou sem OS) com o MESMO conteúdo e o mesmo
   * clientId — ela nunca chegou ao servidor —, ou descartar. Primeiro entra a nova, depois sai a recusada: nada se perde.
   */
  const recusaDaFila = (m: ComentarioTela) => fila.find((o) => o.tipo === "comentario" && o.estado === "erro" && o.dados.clientId === m.clientId);
  async function reenviar(m: ComentarioTela, osId: string | null) {
    const op = recusaDaFila(m);
    if (!motor || !op || op.tipo !== "comentario") return;
    try {
      await motor.registrar([{ tipo: "comentario", atividadeId: atividadeDoEnvio(osId, osDoDia), dados: op.dados, osNumero: numeroDaOs(osId, osDoDia) }]);
      await motor.descartar(op.seq!);
    } catch {
      toast("Não foi possível guardar no celular. Libere espaço e tente de novo.", "erro");
    } finally {
      setFila(filaDaConversa(await motor.banco.fila(), chave));
    }
  }
  async function descartar(m: ComentarioTela) {
    const op = recusaDaFila(m);
    if (!motor || !op) return;
    // g4-09: a mensagem nunca chegou ao servidor; descartada, não volta
    if (!(await confirmar(CONFIRMAR_DESCARTAR))) return;
    try { await motor.descartar(op.seq!); } catch { toast("Não foi possível descartar. Tente de novo.", "erro"); }
    setFila(filaDaConversa(await motor.banco.fila(), chave));
  }
  /**
   * N5: a mensagem ainda "Enviando…" (pendente no aparelho) é cancelada — some da conversa e da fila. Já subiu ou está
   * subindo agora (o lote em envio): o toque avisa que já foi, e ela segue.
   */
  async function cancelar(m: ComentarioTela) {
    if (!motor || !m.clientId) return;
    const clientId = m.clientId;
    canceladas.current.add(clientId);
    let ok = false;
    try {
      const op = mensagemPendenteNaFila(await motor.banco.fila(), clientId);
      ok = !!op && await motor.retirarPendentes([op.seq!]);
    } catch { /* banco fechado: não cancelou */ }
    if (!ok) { canceladas.current.delete(clientId); toast(MSG_MENSAGEM_JA_FOI, "info"); }
    setFila(filaDaConversa(await motor.banco.fila().catch(() => []), chave));
  }

  /** Apagar a própria mensagem (até 15 minutos): direto no servidor — sem sinal, a hora não se confere */
  async function apagar(m: ComentarioTela): Promise<string | null> {
    try {
      const r = await fetch(`/api/tecnico/conversas/mensagens/${encodeURIComponent(m.id!)}`, { method: "DELETE" });
      const j = await r.json().catch(() => null);
      if (!r.ok) return j?.erro ?? "Não foi possível excluir. Tente de novo.";
    } catch {
      return "Sem conexão: a mensagem não foi apagada. Tente de novo.";
    }
    await carregar();
    return null;
  }

  // A etiqueta abre a execução da OS quando há uma atividade dele nela (a do dia; senão a guardada no aparelho)
  const abrirOs = atividades.size
    ? (osId: string) => { const a = atividadeDaOs(osId, osDoDia, atividades); if (a) irPara({ ver: "os", a }); }
    : undefined;
  const semSinal = motor?.atual.situacao === "offline";
  // A conversa ocupa EXATAMENTE o que se vê entre o topo do app e a barra inferior (ou o teclado): medidos, não somados
  // (no iPhone instalado o topo e a barra ganham a área do relógio e do gesto de início — a conta fixa deixava o campo de
  // escrever atrás da barra)
  const area = useAreaVisivel();
  // CHAT-1.3: o nome e a imagem da conversa — os da conversa baixada (ou guardada); antes dela, os da página do app
  const principal = chave === "principal";
  const membro = membroDaChave(chave);
  const setor = setorDaChave(chave);
  // CHAT-2: a do encarregado: o nome vem da conversa baixada; antes dela, da lista guardada (o membro) ou "Meu encarregado"
  const daLista = dados?.conversas?.find((x) => x.chave === chave);
  const conversa = dados?.conversa ?? (principal ? usuario.conversa ?? IDENTIDADE_PADRAO
    : { id: chave, nome: daLista?.nome ?? (membro || setor ? "" : NOME_ENCARREGADO), personalizado: true, imagem: daLista?.imagem ?? null });
  // O setor fala com o nome dele ("Escreva para Financeiro"), como a principal personalizada
  const placeholder = principal || setor ? placeholderDaConversa(conversa) : placeholderEncarregado(chave, conversa.nome);
  // CHAT-2 (PR B): os avisos de transferência; o atalho abre a conversa de destino (se ela está na lista dele)
  const avisos = (dados?.avisos ?? []).map((a) => {
    const t = textoDoAviso(a, chave, false);
    const destino = t.abrir && dados?.conversas?.some((x) => x.chave === t.abrir) ? t.abrir as ChaveConversa : null;
    // D8: de uma conversa para outra, a nova toma o lugar (o voltar continua indo para a lista)
    return { id: a.id, criadoEm: a.criadoEm, texto: t.texto, ...(destino && { rotuloAbrir: "Abrir", onAbrir: () => irPara({ ver: "chat", c: destino }, true) }) };
  });
  const voltar = comVoltar || temLista(dados?.conversas);
  // D8: aberta pelo push ou por um link (sem a lista atrás): quando a conversa mostra que há lista, ela entra atrás
  const temListaAtras = temLista(dados?.conversas);
  // P-09: aberta pelo "Comentários" da OS, atrás dela fica a OS (o voltar volta para lá), não a lista
  useEffect(() => { if (comVoltar && !voltarOs && !veioDaLista && temListaAtras) colocarListaAtras(chave); }, [comVoltar, voltarOs, temListaAtras, chave]);

  return (
    <div className="fixed inset-x-0 z-20 mx-auto flex max-w-2xl flex-col bg-surface-page" data-vista="chat" data-chat-conversa data-teclado={area.teclado || undefined}
      style={posicaoDaTelaChat(area)}>
      <header className={cn("flex items-center gap-2.5 border-b border-surface-border bg-white py-2 pr-4", voltar ? "pl-2" : "pl-4")}>
        {voltar && (
          <button type="button" onClick={() => (voltarOs ? voltarPara(voltarOs.vista) : aoVoltar && dados?.conversas ? aoVoltar(dados.conversas) : voltarParaLista())}
            aria-label={voltarOs?.rotulo ?? "Voltar para as conversas"} title={voltarOs?.rotulo ?? "Conversas"} {...(voltarOs ? { "data-voltar-os-chat": "" } : { "data-voltar-conversas": "" })}
            className="shrink-0 rounded-full w-11 h-11 -mr-1.5 inline-flex items-center justify-center text-ink-muted hover:bg-surface-alt touch-target">
            <ChevronLeft className="w-5 h-5" aria-hidden />
          </button>
        )}
        {principal ? <AvatarConversa url={conversa.imagem} /> : <AvatarDaConversa c={{ chave, nome: conversa.nome, imagem: membro || setor ? daLista?.imagem ?? conversa.imagem ?? null : null }} />}
        <h1 className="flex-1 min-w-0 text-lg font-bold text-ink inline-flex items-center gap-1.5" data-chat-titulo>
          <span className="truncate">{conversa.nome}</span>
          <DicaDaConversa chave={chave} rotulo={conversa.nome || NOME_ENCARREGADO} />
        </h1>
        <button type="button" onClick={() => void carregar()} disabled={atualizando} aria-label="Atualizar a conversa" title="Atualizar" data-atualizar-chat
          className="shrink-0 rounded-full w-11 h-11 inline-flex items-center justify-center text-ink-muted hover:bg-surface-alt disabled:opacity-50 touch-target">
          <RefreshCw className={cn("w-4 h-4", atualizando && "animate-spin")} aria-hidden />
        </button>
      </header>
      {carga?.doAparelho && (
        <div className="px-4 pt-2 bg-surface-page">
          <AvisoGuardado texto={soDaOsGuardada && !carga.erro ? MSG_SO_A_OS_GUARDADA : textoDaCarga(carga, semSinal)} />
        </div>
      )}
      {/* A grade do app: a mesma margem lateral (16 px) das outras telas na lista e no campo de escrever (no escritório, a conversa segue compacta) */}
      <ConversaChat className="flex-1 [&_[data-mensagens]]:px-4 [&_[data-escrever]]:px-4" mensagens={mensagens} carregando={!carga} mostrarOs
        semTextoVazio={!!carga?.doAparelho && !carga.dados && !soDaOsGuardada} abrirOs={abrirOs}
        filtroInicial={filtroInicial} ditar={(t, mudar) => <BotaoDitar valor={t} onChange={mudar} rotulo="mensagem" />} podeAbrirOs={(osId) => !!atividadeDaOs(osId, osDoDia, atividades)}
        avisos={avisos} somenteLeitura={dados?.somenteLeitura ? MSG_SETOR_INATIVO : null}
        podeEscrever={usuario.podeGravar} semPermissao={MSG_CHAT_SEM_PERMISSAO}
        onEnviar={enviar} onApagar={apagar} urlFoto={urlFotoApp} onTentarDeNovo={() => { void motor?.tentarDeNovo(); }} placeholder={placeholder} rotuloEscritorio={rotuloEscritorio(conversa)}
        onCitar={aoCitar} carregarAte={carregarAte}
        origem="APP" osDaMensagem={osEscolhida} rotuloDaOs={(id) => rotuloDaOpcao(id, opcoes)}
        onFiltrarOs={(id) => { if (id === null || opcoes.some((o) => o.osId === id)) setEscolha(id); }}
        equipamentosDaOs={(id) => equipamentos[id]} lerQr={(f) => lerQrDaFoto(f)} resolverQr={resolverQr}
        onCorrigirEquipamento={corrigirEquipamento} origemFotos={origemFotos} urlFotoEquipamento={urlCapaEquipamentoApp}
        recusa={{ opcoesOs: osDoDia, reenviar: (m, osId) => { void reenviar(m, osId); }, descartar: (m) => { void descartar(m); } }}
        onCancelar={usuario.podeGravar ? (m) => { void cancelar(m); } : undefined}
        acimaDoTexto={<SeletorOs opcoes={opcoes} valor={osEscolhida} onValor={(id) => setEscolha(id)} />} />
    </div>
  );
}
