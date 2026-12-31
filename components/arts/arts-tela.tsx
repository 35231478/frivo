"use client";

import { gravarConferindoMudanca } from "@/lib/ao-mesmo-tempo/gravar";
import { semAcento } from "@/lib/listagem";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Dica } from "@/components/ui/dica";
import { BotaoNovo, CabecalhoLista, MaisAcoes } from "@/components/listagem/cabecalho-lista";
import { BotaoFiltros, FiltrosAplicados } from "@/components/listagem/filtros-lista";
import { FiltroCanceladosUrl, type FiltroDef } from "@/components/listagem/barra-filtros";
import { CampoBusca } from "@/components/listagem/listagem-ui";
import { TabelaPro, type ColunaPro, type LinhaPro } from "@/components/listagem/tabela-pro";
import { StatusPill } from "@/components/ui/status-pill";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { ART_VAZIA, FormArt, type OpcaoSimples, type RtOpcao } from "@/components/arts/form-art";
import { GavetaArt, TOM_SITUACAO_ART, dataBr } from "@/components/arts/gaveta-art";
import { AvisoArtSemUso } from "@/components/arts/aviso-sem-uso";
import { ROTULO_SEM_USO } from "@/lib/arts/sem-uso";
import { ROTULO_SITUACAO_ART, ROTULO_TIPO_ART, textoDias, type TipoArt } from "@/lib/arts/art";
import type { ArtTela } from "@/lib/arts/art-server";
import { plural } from "@/lib/texto/plural";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, SemResultado, ErroAoCarregar } from "@/components/ui/sem-dado";

const AJUDA = "O cadastro das ARTs de todos os clientes: o vencimento, os itens da ART múltipla e a renovação pelo responsável técnico. As mais urgentes vêm primeiro.";
const DICA_RENOVACAO = "Ligado: o responsável técnico recebe por e-mail os dados para emitir a ART nova e um link seguro (sem login) para mandá-la; o escritório vai em cópia. Desligado: só o aviso nas Pendências e o botão do WhatsApp.";

/**
 * Anotações 01/12 (D): ARTs — o cadastro único, de todos os clientes. A lista mostra as mais urgentes primeiro
 * (vencidas, vencendo). `?art=<id>` abre a ART na gaveta (o toque da Pendência); `?cliente=<id>` filtra.
 */
/** As colunas da lista (componente único: esconder, arrastar, largura e "Restaurar padrão", salvo por usuário) */
const COLUNAS_ARTS: ColunaPro[] = [
  { id: "numero", titulo: "ART", obrigatoria: true, largura: 185, minimo: 139, classe: "whitespace-nowrap" },
  { id: "cliente", titulo: "Cliente", minimo: 160 },
  { id: "tipo", titulo: "Tipo", largura: 105 },
  { id: "rt", titulo: "Responsável técnico", largura: 165 },
  { id: "prazo", titulo: "Prazo", largura: 115, minimo: 103, classe: "whitespace-nowrap" },
  { id: "situacao", titulo: "Situação", largura: 140, minimo: 118, classe: "whitespace-nowrap" },
];

export function ArtsTela({ clientes, rts, podeCriar, podeEditar, podeExcluir }: {
  clientes: OpcaoSimples[]; rts: RtOpcao[]; podeCriar: boolean; podeEditar: boolean; podeExcluir: boolean;
}) {
  const roteador = useRouter();
  const caminho = usePathname();
  const busca = useSearchParams();
  const [lista, setLista] = useState<ArtTela[] | null>(null);
  // Cliente e encerradas ficam na URL (?cliente=, ?encerradas=1): viram etiquetas e o link da ficha do cliente continua valendo
  const clienteId = busca.get("cliente") ?? "";
  const encerradas = busca.get("encerradas") === "1";
  // O toque da Pendência "ART sem plano vigente" quando há mais de uma
  const soSemUso = busca.get("semUso") === "1";
  const [texto, setTexto] = useState("");
  const [aberta, setAberta] = useState<string | null>(busca.get("art"));
  const [nova, setNova] = useState(busca.get("novo") === "1");
  const [config, setConfig] = useState<{ renovacaoAuto: boolean; avisoDias: string; lembreteDias: string; emailEscritorio: string } | null>(null);
  const [erroConfig, setErroConfig] = useState("");
  const [erroLista, setErroLista] = useState<string | null>(null);
  const [configAberta, setConfigAberta] = useState<Record<string, unknown> | null>(null);

  const carregar = useCallback(async () => {
    const q = new URLSearchParams();
    if (clienteId) q.set("clienteId", clienteId);
    if (encerradas) q.set("encerradas", "1");
    // auditoria 05/12, O12: falha na leitura é ERRO (mensagem + Tentar de novo), não "Nenhuma ART por aqui"
    setErroLista(null);
    const r = await fetch(`/api/arts?${q}`).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r) { setLista(null); setErroLista("Sem conexão: as ARTs não foram carregadas. Tente de novo."); return; }
    if (!r.ok || !Array.isArray(d)) { setLista(null); setErroLista(d?.erro ?? "Não foi possível carregar as ARTs. Tente de novo."); return; }
    setLista(d);
  }, [clienteId, encerradas]);
  useEffect(() => { void carregar(); }, [carregar]);

  function abrir(id: string | null) {
    setAberta(id);
    const q = new URLSearchParams(busca.toString());
    if (id) q.set("art", id); else q.delete("art");
    roteador.replace(q.size ? `${caminho}?${q}` : caminho, { scroll: false });
  }

  async function abrirConfig() {
    setErroConfig("");
    const r = await fetch("/api/arts/config").catch(() => null);
    const c = r?.ok ? await r.json() : null;
    if (!c) { toast("Não foi possível abrir a configuração. Tente de novo.", "erro"); return; }
    setConfig({ renovacaoAuto: c.renovacaoAuto, avisoDias: String(c.avisoDias), lembreteDias: String(c.lembreteDias), emailEscritorio: c.emailEscritorio ?? "" });
    setConfigAberta(c);
  }
  async function salvarConfig() {
    const r = await gravarConferindoMudanca("/api/arts/config", { ...config, antes: configAberta }).catch(() => null);
    if (!r?.ok) { setErroConfig((await r?.json().catch(() => null))?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
    setConfig(null); toast("Renovação da ART salva."); await carregar();
  }

  const navegar = (m: Record<string, string | null>) => {
    const q = new URLSearchParams(busca.toString());
    for (const [k, v] of Object.entries(m)) { if (v) q.set(k, v); else q.delete(k); }
    roteador.replace(q.size ? `${caminho}?${q}` : caminho, { scroll: false });
  };
  const filtros: FiltroDef[] = [
    {
      id: "cliente", label: "Cliente", params: ["cliente"], etiqueta: () => `Cliente: ${clientes.find((c) => c.id === clienteId)?.nome ?? "um só"}`,
      render: () => (
        <Select value={clienteId} onChange={(e) => navegar({ cliente: e.target.value || null })} placeholder="Todos os clientes" className="w-full" aria-label="Cliente" data-filtro-cliente-art>
          {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Select>
      ),
    },
    { id: "encerradas", label: "Encerradas", params: ["encerradas"], etiqueta: () => "Com as encerradas", render: () => <FiltroCanceladosUrl navegar={navegar} param="encerradas" rotulo="Mostrar encerradas" /> },
    { id: "semUso", label: ROTULO_SEM_USO, params: ["semUso"], etiqueta: () => ROTULO_SEM_USO, render: () => <FiltroCanceladosUrl navegar={navegar} param="semUso" rotulo="Só as sem plano vigente" /> },
  ];

  const filtradas = useMemo(() => {
    const t = semAcento(texto);
    return (lista ?? []).filter((a) => !soSemUso || !!a.avisosSemUso?.length).filter((a) => !t || [a.numero, a.clienteNome, ...a.clientes.map((c) => c.nome), a.rtNome ?? ""].some((x) => semAcento(x).includes(t)));
  }, [lista, texto, soSemUso]);

  return (
    <div className="space-y-3" data-arts-tela>
      <CabecalhoLista
        titulo="ARTs" total={lista ? filtradas.length : undefined} ajuda={<Dica texto={AJUDA} rotulo="ARTs" lado="direita" />}
        busca={<CampoBusca valor={texto} onChange={setTexto} placeholder="Pesquisar ARTs" rotulo="Pesquisar número, cliente ou RT" atalho={false} />}
        filtros={<BotaoFiltros tela="arts" filtros={filtros} navegar={navegar} />}
        maisAcoes={podeEditar ? <MaisAcoes acoes={[{ id: "renovacao", rotulo: "Renovação da ART", icone: Settings2, onClick: () => void abrirConfig(), dados: { "data-config-art": "" } }]} /> : null}
        novo={podeCriar ? <BotaoNovo rotulo="Nova ART" onClick={() => setNova(true)} dados={{ "data-nova-art": "" }} /> : null}
      />
      <FiltrosAplicados filtros={filtros} navegar={navegar} />

      <AvisoArtSemUso avisos={filtradas.flatMap((a) => a.avisosSemUso ?? [])} podeEditar={podeEditar} aoMudar={() => void carregar()} comCliente abrir={abrir} />

      {erroLista !== null && <ErroAoCarregar oque="as ARTs" motivo={erroLista} onTentar={() => void carregar()} />}
      {lista && !filtradas.length && <div className="card">
          {lista.length > 0 || clienteId || soSemUso
            ? <SemResultado busca={texto.trim()} onLimpar={() => { setTexto(""); roteador.replace(encerradas ? `${caminho}?encerradas=1` : caminho, { scroll: false }); }} data-sem-arts />
            : <PrimeiraVez frase="Nenhuma ART cadastrada." acao={podeCriar && <AcaoVazio rotulo="Nova ART" onClick={() => setNova(true)} />} data-sem-arts />}
        </div>}
      {filtradas.length > 0 && (
        <TabelaPro
          tela="arts" colunas={COLUNAS_ARTS} atributos={{ "data-tabela-arts": true }}
          linhas={filtradas.map((a): LinhaPro => ({
            id: a.id, aoAbrir: () => abrir(a.id), atributos: { "data-art-linha": a.numero },
            celulas: {
              numero: <span className="font-medium text-ink">ART {a.numero}</span>,
              cliente: a.clientes.length > 1 ? <span title={a.clientes.map((c) => c.nome).join(", ")}>{a.clientesResumo}</span> : a.clientesResumo,
              tipo: ROTULO_TIPO_ART[a.tipo as TipoArt],
              rt: a.rtNome ?? <span className="text-ink-muted">Sem RT</span>,
              prazo: <span className="text-ink-muted">{a.tipo === "MULTIPLA" ? plural(a.itens.filter((i) => !i.encerrado).length, "item", "itens") : `até ${dataBr(a.termino)}`}</span>,
              situacao: (
                <StatusPill tom={a.semUso ? "previsto" : TOM_SITUACAO_ART[a.situacao]} tamanho="sm" data-situacao-linha={a.semUso ? "SEM_USO" : a.situacao}>
                  {a.semUso ? ROTULO_SEM_USO : a.situacao === "VENCENDO" || a.situacao === "VENCIDA" ? textoDias(a.dias) : ROTULO_SITUACAO_ART[a.situacao]}
                </StatusPill>
              ),
            },
          }))}
          cartoes={
            <ul className="divide-y divide-surface-border rounded-lg border border-surface-border bg-surface-card" data-lista-arts>
              {filtradas.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => abrir(a.id)} className="flex w-full flex-wrap items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-surface-page focus-visible:ring-2 focus-visible:ring-acento" data-art={a.numero}>
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-ink">ART {a.numero}</span>
                      <span className="block text-xs text-ink-muted">{a.clientesResumo} · {ROTULO_TIPO_ART[a.tipo as TipoArt]}{a.rtNome ? ` · ${a.rtNome}` : ""}</span>
                    </span>
                    <span className="text-xs text-ink-muted">{a.tipo === "MULTIPLA" ? plural(a.itens.filter((i) => !i.encerrado).length, "item", "itens") : `até ${dataBr(a.termino)}`}</span>
                    <StatusPill tom={a.semUso ? "previsto" : TOM_SITUACAO_ART[a.situacao]} tamanho="sm" data-situacao={a.semUso ? "SEM_USO" : a.situacao}>
                      {a.semUso ? ROTULO_SEM_USO : a.situacao === "VENCENDO" || a.situacao === "VENCIDA" ? textoDias(a.dias) : ROTULO_SITUACAO_ART[a.situacao]}
                    </StatusPill>
                  </button>
                </li>
              ))}
            </ul>
          }
        />
      )}

      <GavetaArt artId={aberta} onFechar={() => abrir(null)} onAlterada={carregar} clientes={clientes} rts={rts} podeEditar={podeEditar} podeExcluir={podeExcluir} />

      <Modal aberto={nova} onFechar={() => setNova(false)} titulo="Nova ART" tamanho="lg">
        {nova && (
          <FormArt inicial={{ ...ART_VAZIA, clienteId: busca.get("cliente") ?? clienteId }} clientes={clientes} rts={rts}
            onSalvo={async (id) => { setNova(false); toast("ART cadastrada."); await carregar(); abrir(id); }} onCancelar={() => setNova(false)} />
        )}
      </Modal>

      <Modal aberto={!!config} onFechar={() => setConfig(null)} titulo="Renovação da ART">
        {config && (
          <div className="space-y-3" data-form-config-art>
            <ToggleSwitch checked={config.renovacaoAuto} onChange={(v) => setConfig({ ...config, renovacaoAuto: v })} label="Mandar a renovação ao responsável técnico por e-mail" dica={DICA_RENOVACAO} />
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-sm font-medium">Aviso (dias antes)
                <Input value={config.avisoDias} onChange={(e) => setConfig({ ...config, avisoDias: e.target.value })} inputMode="numeric" data-campo-aviso-dias />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">Lembrete (dias antes)
                <Input value={config.lembreteDias} onChange={(e) => setConfig({ ...config, lembreteDias: e.target.value })} inputMode="numeric" data-campo-lembrete-dias />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-sm font-medium">E-mail do escritório (cópia e avisos)
              <Input value={config.emailEscritorio} onChange={(e) => setConfig({ ...config, emailEscritorio: e.target.value })} placeholder="Vazio = o e-mail da empresa" data-campo-email-escritorio />
            </label>
            {erroConfig && <p role="alert" className="text-sm text-atrasado-texto">{erroConfig}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConfig(null)}>Cancelar</Button>
              <Button size="sm" onClick={salvarConfig} data-salvar-config-art>Salvar</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
