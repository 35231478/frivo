"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronRight, CloudOff, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RodapeTelaCheia, SairDaTela, TelaCheia } from "@/components/ui/tela-cheia";
import { confirmar, toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { CartaoDaOs, temParaConferir } from "@/components/os/ja-feita/cartao";
import { Relato, serieDaEtiqueta } from "@/components/os/ja-feita/relato";
import { dataHoraMarca } from "@/lib/fuso";
import { CARTAO_VAZIO, MSG_LEGENDA_CURTA, errosDoCartao, legendaCurta, manterEditados, operacoesDoCartao, type ErrosDoCartao, type Lido } from "@/lib/os/ja-feita/cartao";
import { enviar } from "@/lib/os/ja-feita/envio";
import { enderecoDaOs, enviarPendentes, resumoDoEnvio } from "@/lib/os/ja-feita/fila";
import { aoMudar, apagar, guardadasDe, guardar, temConteudo, type Escolhivel, type JaFeitaGuardada } from "@/lib/os/ja-feita/guardadas";

/**
 * OS do que já foi feito: o relato, o cartão e o resultado. Nada se perde: o registro mora no aparelho desde a primeira
 * letra, a página recarregada volta ao mesmo ponto, e o que foi confirmado sem internet sobe quando o sinal volta.
 */
const ABERTO = "frivo:ja-feita-aberta", ESPERA_GUARDAR_MS = 400;
const nova = (usuarioId: string, app: boolean): JaFeitaGuardada => ({ ...(app && { app }), chave: crypto.randomUUID(), usuarioId, criadaEm: new Date().toISOString(), fala: "", audios: [], fotos: [], leituras: [] });
const relatoDe = (g: JaFeitaGuardada) => JSON.stringify([g.fala.trim(), g.leituras.map((l) => l.id)]);
const pedidoDoChecklist = (g: JaFeitaGuardada) => { const c = g.lido?.cartao; return c?.clienteId && c.tipoOsId && c.equipamentos.length ? { clienteId: c.clienteId, tipoOsId: c.tipoOsId, equipamentoIds: c.equipamentos.map((e) => e.id), fala: g.fala.trim() } : null; };
const postar = async <T,>(url: string, corpo: unknown): Promise<{ ok: true; dados: T } | { ok: false; erro: string | null }> => {
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => null);
    return r.ok && d ? { ok: true, dados: d as T } : { ok: false, erro: d?.erro ?? "Não foi possível ler o relato. Tente de novo." };
  } catch { return { ok: false, erro: null }; }
};
/** A cópia desta tela para abrir sem internet (o service worker já guarda as páginas neste cache; sai com a sessão) */
const guardarPagina = (endereco: string) => { if (typeof caches !== "undefined" && navigator.serviceWorker?.controller) void caches.open("frivo-paginas").then((c) => c.add(endereco)).catch(() => {}); };

function situacao(g: JaFeitaGuardada): string {
  if (g.enviada) return resumoDoEnvio(g);
  if (g.erro) return g.erro;
  if (g.confirmadaEm) return "Confirmada. É enviada quando o sinal voltar.";
  return g.lido ? "Falta conferir" : g.fala.trim() ? "Relato guardado" : g.audios.length ? "Áudio guardado" : "Fotos guardadas";
}

/** `app`: aberta no app do técnico. A OS é dele, e a busca e a abertura são as da Nova OS de lá */
export function JaFeitaClient({ app = false }: { app?: boolean }) {
  const { usuarioId = "" } = usePermissoes();
  const router = useRouter(), abrir = useSearchParams().get("abrir");
  const [g, setG] = useState<JaFeitaGuardada | null>(null);
  const [outras, setOutras] = useState<JaFeitaGuardada[]>([]);
  const [noCartao, setNoCartao] = useState(false);
  const [online, setOnline] = useState(true);
  const [lendo, setLendo] = useState(false);
  const [lendoChecklist, setLendoChecklist] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<ErrosDoCartao & { checklist?: string; fotos?: string }>({});
  const atual = useRef<JaFeitaGuardada | null>(null);
  atual.current = g;

  const mudar = useCallback((v: Partial<JaFeitaGuardada> | ((g: JaFeitaGuardada) => Partial<JaFeitaGuardada>)) => setG((x) => (x ? { ...x, ...(typeof v === "function" ? v(x) : v) } : x)), []);
  const usar = useCallback((x: JaFeitaGuardada) => {
    try { sessionStorage.setItem(ABERTO, x.chave); } catch { /* sem armazenamento */ }
    setErros(x.campos ?? {});
    setNoCartao(!!x.lido);
    setG(x);
  }, []);

  /* ── o que está guardado no aparelho ── */
  useEffect(() => {
    if (!usuarioId) return;
    let vivo = true;
    void guardadasDe(usuarioId).then((l) => {
      if (!vivo) return;
      let ultima: string | null = null;
      try { ultima = abrir ?? sessionStorage.getItem(ABERTO); } catch { /* sem armazenamento */ }
      usar(l.find((x) => x.chave === ultima && !x.enviada) ?? nova(usuarioId, app));
    });
    guardarPagina(app ? "/tecnico/ja-feita" : "/ordens/ja-feita");
    const ver = () => setOnline(navigator.onLine !== false);
    ver();
    window.addEventListener("online", ver); window.addEventListener("offline", ver);
    return () => { vivo = false; window.removeEventListener("online", ver); window.removeEventListener("offline", ver); };
  }, [usuarioId, abrir, usar, app]);
  useEffect(() => {
    if (!g?.chave) return;
    const ler = () => void guardadasDe(usuarioId).then((l) => setOutras(l.filter((x) => x.chave !== g.chave)));
    ler();
    return aoMudar(ler);
  }, [usuarioId, g?.chave]);
  // Guarda a cada pausa e ao sair da tela. O confirmado é guardado pelo envio, passo a passo
  useEffect(() => {
    if (!g || g.confirmadaEm || g.enviada || !temConteudo(g)) return;
    let feito = false;
    const ja = () => { if (!feito) { feito = true; void guardar(g); } };
    const id = setTimeout(ja, ESPERA_GUARDAR_MS), aoSair = () => { if (document.visibilityState === "hidden") ja(); };
    document.addEventListener("visibilitychange", aoSair);
    return () => { clearTimeout(id); document.removeEventListener("visibilitychange", aoSair); };
  }, [g]);

  /* ── a leitura ── */
  const ler = useCallback(async (x: JaFeitaGuardada, escolhas = x.escolhas ?? {}, daEscolha?: Escolhivel) => {
    setLendo(true);
    try {
      // A etiqueta fotografada sem internet é lida agora
      let leituras = x.leituras;
      for (const l of leituras.filter((y) => y.tipo === "etiqueta")) {
        const serie = await serieDaEtiqueta(l.valor);
        if (serie === null) return;
        if (!serie) toast("Número de série da etiqueta não lido. Vincule o equipamento no cartão.", "erro");
        leituras = serie ? leituras.map((y) => (y.id === l.id ? { ...l, tipo: "serie", valor: serie } : y)) : leituras.filter((y) => y.id !== l.id);
      }
      if (leituras !== x.leituras) mudar({ leituras });
      const r = await postar<Lido>("/api/ordens/ja-feita/ler", {
        fala: x.fala.trim(), qrs: leituras.filter((l) => l.tipo === "qr").map((l) => l.valor), series: leituras.filter((l) => l.tipo === "serie").map((l) => l.valor), escolhas,
        ...(daEscolha && x.lido?.leitura && { leitura: x.lido.leitura }),
      });
      if (!r.ok) { if (r.erro) toast(r.erro, "erro"); else setOnline(navigator.onLine !== false); return; }
      mudar((y) => {
        const editados = (y.editados ?? []).filter((k) => k !== daEscolha), antes = y.lido?.cartao ?? CARTAO_VAZIO;
        return { lido: { ...r.dados, cartao: manterEditados(r.dados.cartao, antes, editados) }, lidoDe: relatoDe({ ...x, leituras }), escolhas, editados };
      });
      setNoCartao(true);
    } finally { setLendo(false); }
  }, [mudar]);

  function montar() {
    if (!g) return;
    if (g.lido && g.lidoDe === relatoDe(g)) { setNoCartao(true); return; }
    setErros({});
    void ler(g, {});
  }
  // O sinal voltou com o relato pronto e sem cartão: o cartão é montado e espera a conferência
  const eraOffline = useRef(false);
  useEffect(() => {
    if (!online) { eraOffline.current = true; return; }
    if (!eraOffline.current) return;
    eraOffline.current = false;
    const x = atual.current;
    if (x && !x.lido && !x.confirmadaEm && (x.fala.trim() || x.leituras.length)) void ler(x);
  }, [online, ler]);

  /* ── o checklist do tipo de OS e dos equipamentos do cartão ── */
  const pedido = g && !g.confirmadaEm ? pedidoDoChecklist(g) : null, de = pedido ? JSON.stringify(pedido) : "";
  useEffect(() => {
    const x = atual.current;
    if (!x?.lido || x.confirmadaEm) return;
    if (!de) { if (x.checklist) mudar({ checklist: null }); return; }
    if (x.checklist?.de === de || !online) return;
    let vivo = true;
    setLendoChecklist(true);
    void postar<{ equipamentos: NonNullable<JaFeitaGuardada["checklist"]>["equipamentos"] }>("/api/ordens/ja-feita/checklist", JSON.parse(de)).then((r) => {
      if (!vivo) return;
      setLendoChecklist(false);
      if (!r.ok) { mudar({ checklist: null }); return; }
      mudar((y) => {
        // O conferido vale enquanto o checklist for o mesmo: outro tipo de OS ou outro relato pede nova conferência
        const antes = y.checklist ? JSON.parse(y.checklist.de) : null, agora = JSON.parse(de), mesmo = antes && antes.tipoOsId === agora.tipoOsId && antes.fala === agora.fala;
        const conferidas = mesmo ? Object.fromEntries(Object.entries(y.conferidas ?? {}).filter(([id]) => agora.equipamentoIds.includes(id))) : {};
        const l = y.lido!, comItens = r.dados.equipamentos.length > 0;
        return { checklist: { de, equipamentos: r.dados.equipamentos }, conferidas, ...(comItens && l.cartao.materiais.some((m) => m.trecho) && { lido: { ...l, cartao: { ...l.cartao, materiais: l.cartao.materiais.filter((m) => !m.trecho) } } }) };
      });
    });
    return () => { vivo = false; setLendoChecklist(false); };
  }, [de, online, mudar, g?.lido?.cartao.clienteId]);

  /* ── confirmar e enviar ── */
  const mandar = useCallback(async (chave: string) => {
    setEnviando(true);
    try {
      const daFila = (await enviarPendentes(usuarioId)).find((x) => x.chave === chave) ?? (await guardadasDe(usuarioId)).find((x) => x.chave === chave);
      // Outra aba terminou o envio e já tirou do aparelho: o mesmo registro enviado de novo só devolve a OS dele
      const pronta = daFila ?? (atual.current?.chave === chave ? await enviar(atual.current, { guardar: async () => {} }) : null);
      if (!pronta || atual.current?.chave !== chave) return;
      setG(pronta);
      if (pronta.erro) { setErros(pronta.campos ?? {}); toast(pronta.erro, "erro"); }
    } finally { setEnviando(false); }
  }, [usuarioId]);
  async function registrar() {
    if (!g?.lido || enviando) return;
    const c = g.lido.cartao, semConferir = (g.checklist?.equipamentos ?? []).filter((e) => temParaConferir(e) && !g.conferidas?.[e.equipamentoId]);
    const faltam = { ...errosDoCartao(c, new Date(), g.app), ...(semConferir.length && { checklist: `Confira o checklist: ${semConferir.map((e) => e.nome).join(", ")}.` }), ...(g.fotos.some(legendaCurta) && { fotos: MSG_LEGENDA_CURTA }) };
    setErros(faltam);
    if (Object.keys(faltam).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-cartao-ja-feito] [role=alert], [data-cartao-ja-feito] [aria-invalid=true]")?.scrollIntoView({ block: "center", behavior: "smooth" }));
      return;
    }
    const em = new Date().toISOString();
    const pronta: JaFeitaGuardada = { ...g, confirmadaEm: em, erro: null, campos: undefined, operacoes: operacoesDoCartao(c, Object.fromEntries(Object.entries(g.conferidas ?? {}).map(([k, v]) => [k, v.operacoes])), g.fotos, () => crypto.randomUUID(), em, g.app) };
    setG(pronta);
    if (!(await guardar(pronta))) toast("Sem espaço para guardar no aparelho. Não feche a tela até a OS ser registrada.", "erro");
    await mandar(pronta.chave);
  }
  const chaveEsperando = g?.confirmadaEm && !g.enviada ? g.chave : null;
  useEffect(() => {
    if (!chaveEsperando || !online) return;
    const tentar = () => void mandar(chaveEsperando);
    // A página recarregada no meio do envio continua sozinha
    const ja = setTimeout(tentar, 1500), id = setInterval(tentar, 30_000);
    return () => { clearTimeout(ja); clearInterval(id); };
  }, [chaveEsperando, online, mandar]);

  const outra = () => { setErros({}); usar(nova(usuarioId, app)); };
  async function descartar(x: JaFeitaGuardada) {
    if (!(await confirmar({ titulo: "Excluir registro", mensagem: "O relato, as fotos e o cartão guardados neste aparelho são excluídos.", confirmarTexto: "Excluir", perigo: true }))) return;
    await apagar(x.chave);
    if (x.chave === g?.chave) outra();
  }

  const esperando = !!g?.confirmadaEm && !g.enviada;
  const podeMontar = !!g && (g.fala.trim().length >= 3 || g.leituras.length > 0);
  return (
    <TelaCheia titulo="Serviço já feito" lista={app ? "/tecnico" : "/ordens"} dica="Registra a OS de um serviço que já foi feito, com o dia e a hora reais. A OS mostra quem registrou e quando.">
      <div className="w-full space-y-4">
        {!online && !g?.confirmadaEm && (
          <p role="status" className="flex items-center gap-2 rounded-lg border border-surface-border bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-sem-conexao-ja-feita>
            <CloudOff className="h-4 w-4 shrink-0" aria-hidden />Sem conexão. Tudo fica guardado neste aparelho.
          </p>
        )}
        {g?.erro && !g.confirmadaEm && noCartao && <p role="alert" className="rounded-lg border border-surface-border bg-atrasado-claro px-3 py-2 text-sm text-atrasado-texto" data-erro-do-registro>{g.erro}</p>}

        {g && (g.enviada ? (
          <Resultado g={g} aoAbrir={() => { void apagar(g.chave); router.push(enderecoDaOs(g)); }} />
        ) : (
          <div className="rounded-card border border-surface-border bg-white p-4 sm:p-6">
            {esperando ? (
              <div className="space-y-1 py-4 text-center" role="status" data-esperando-envio>
                <p className="text-base font-semibold text-ink">{enviando && online ? "Registrando a OS…" : "OS confirmada"}</p>
                <p className="text-sm text-ink-muted">{online ? "O envio continua mesmo com esta tela fechada." : "Sem conexão. É enviada quando o sinal voltar, com o Frivo aberto."}</p>
                {!online && <Button variant="secondary" className="mt-3" onClick={outra}>Registrar outro</Button>}
              </div>
            ) : noCartao && g.lido ? (
              <CartaoDaOs g={g} mudar={mudar} erros={erros} online={online} lendoChecklist={lendoChecklist} travado={enviando || lendo}
                aoCorrigir={(campos) => setErros((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !campos.includes(k as never))))}
                aoEscolher={(campo, opcao) => void ler(g, { ...g.escolhas, [campo]: opcao }, campo)} />
            ) : <Relato g={g} mudar={mudar} online={online} />}
          </div>
        ))}

        {!noCartao && outras.length > 0 && (
          <section className="space-y-2" data-guardadas-no-aparelho>
            <h2 className="text-sm font-semibold text-ink">Guardados neste aparelho</h2>
            <ul className="divide-y divide-surface-linha rounded-card border border-surface-border bg-white">
              {outras.map((x) => (
                <li key={x.chave} className="flex items-center gap-1 pl-3">
                  <button type="button" onClick={() => (x.enviada ? (void apagar(x.chave), router.push(enderecoDaOs(x))) : usar(x))} className="flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 text-left" data-abrir-guardado={x.chave}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-ink">{x.lido?.cartao.nomes[x.lido.cartao.clienteId] ?? (x.fala.trim() || `Registro de ${dataHoraMarca(x.criadaEm)}`)}</span>
                      <span className="block text-xs text-ink-muted">{situacao(x)}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />
                  </button>
                  {(!x.confirmadaEm || x.enviada) && <button type="button" onClick={() => void descartar(x)} aria-label="Excluir registro" className="inline-flex h-12 w-11 shrink-0 items-center justify-center text-ink-subtle hover:text-atrasado"><X className="h-4 w-4" aria-hidden /></button>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <RodapeTelaCheia>
        <div className="flex items-center justify-end gap-3" data-rodape-ja-feita>
          {!g || g.enviada ? <><SairDaTela rotulo="Fechar" />{g && <Button onClick={outra}>Registrar outro</Button>}</>
            // O botão fica no mesmo lugar, parado: o segundo toque não cai em outra ação
            : esperando ? <><SairDaTela rotulo="Fechar" /><Button disabled loading={online}>Registrar OS</Button></>
            : noCartao ? <>
              <Button variant="secondary" disabled={enviando || lendo} onClick={() => setNoCartao(false)}>Voltar ao relato</Button>
              <Button loading={enviando} disabled={lendo || lendoChecklist} onClick={() => void registrar()} data-registrar-os>Registrar OS</Button>
            </> : <>
              <SairDaTela rotulo={temConteudo(g) ? "Fechar" : "Cancelar"} />
              <Button loading={lendo} disabled={!podeMontar || !online} onClick={montar} data-montar-os>{lendo ? "Lendo o relato…" : g.lido ? "Voltar ao cartão" : "Montar a OS"}</Button>
            </>}
        </div>
      </RodapeTelaCheia>
    </TelaCheia>
  );
}

function Resultado({ g, aoAbrir }: { g: JaFeitaGuardada; aoAbrir: () => void }) {
  return (
    <div className="space-y-4 rounded-card border border-surface-border bg-white p-6 text-center" data-ja-feita-registrada>
      <CheckCircle2 className="mx-auto h-8 w-8 text-ok" aria-hidden />
      <p className="text-base font-semibold text-ink" role="status">{resumoDoEnvio(g)}</p>
      {!!g.avisos?.length && <ul className="space-y-1 text-left text-sm text-atencao-texto" data-avisos-do-envio>{g.avisos.map((a) => <li key={a}>{a}</li>)}</ul>}
      <Button variant="secondary" onClick={aoAbrir} data-abrir-os-registrada>Abrir OS</Button>
    </div>
  );
}
