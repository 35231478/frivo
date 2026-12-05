"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { StatusPill } from "@/components/ui/status-pill";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import { toast } from "@/components/ui/avisos";
import { ErroAoCarregar } from "@/components/cadastros/cadastro-padrao";
import { ART_VAZIA, FormArt, type OpcaoSimples, type RtOpcao } from "@/components/arts/form-art";
import { GavetaArt, TOM_SITUACAO_ART, dataBr } from "@/components/arts/gaveta-art";
import { ROTULO_SITUACAO_ART, ROTULO_TIPO_ART, textoDias, type TipoArt } from "@/lib/arts/art";
import type { ArtTela } from "@/lib/arts/art-server";

const DICA_RENOVACAO = "Ligado: o responsável técnico recebe por e-mail os dados para emitir a ART nova e um link seguro (sem login) para mandá-la; o escritório vai em cópia. Desligado: só o aviso nas Pendências e o botão do WhatsApp.";

/**
 * Anotações 01/12 (D): ARTs — o cadastro único, de todos os clientes. A lista mostra as mais urgentes primeiro
 * (vencidas, vencendo). `?art=<id>` abre a ART na gaveta (o toque da Pendência); `?cliente=<id>` filtra.
 */
export function ArtsTela({ clientes, rts, podeCriar, podeEditar, podeExcluir }: {
  clientes: OpcaoSimples[]; rts: RtOpcao[]; podeCriar: boolean; podeEditar: boolean; podeExcluir: boolean;
}) {
  const roteador = useRouter();
  const caminho = usePathname();
  const busca = useSearchParams();
  const [lista, setLista] = useState<ArtTela[] | null>(null);
  const [clienteId, setClienteId] = useState(busca.get("cliente") ?? "");
  const [texto, setTexto] = useState("");
  const [encerradas, setEncerradas] = useState(false);
  const [aberta, setAberta] = useState<string | null>(busca.get("art"));
  const [nova, setNova] = useState(busca.get("novo") === "1");
  const [config, setConfig] = useState<{ renovacaoAuto: boolean; avisoDias: string; lembreteDias: string; emailEscritorio: string } | null>(null);
  const [erroConfig, setErroConfig] = useState("");
  const [erroLista, setErroLista] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    const q = new URLSearchParams();
    if (clienteId) q.set("clienteId", clienteId);
    if (encerradas) q.set("encerradas", "1");
    // auditoria 05/12, O12: falha na leitura é ERRO (mensagem + Tentar de novo), não "Nenhuma ART por aqui"
    setErroLista(null);
    const r = await fetch(`/api/arts?${q}`).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    if (!r) { setLista(null); setErroLista("Erro de conexão: as ARTs não foram carregadas."); return; }
    if (!r.ok || !Array.isArray(d)) { setLista(null); setErroLista(d?.erro ?? "Não foi possível carregar as ARTs."); return; }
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
    if (!c) { toast("Não foi possível abrir a configuração.", "erro"); return; }
    setConfig({ renovacaoAuto: c.renovacaoAuto, avisoDias: String(c.avisoDias), lembreteDias: String(c.lembreteDias), emailEscritorio: c.emailEscritorio ?? "" });
  }
  async function salvarConfig() {
    const r = await fetch("/api/arts/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(config) }).catch(() => null);
    if (!r?.ok) { setErroConfig((await r?.json().catch(() => null))?.erro ?? "Não foi possível salvar."); return; }
    setConfig(null); toast("Renovação da ART salva."); await carregar();
  }

  const filtradas = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return (lista ?? []).filter((a) => !t || a.numero.toLowerCase().includes(t) || a.clienteNome.toLowerCase().includes(t) || (a.rtNome ?? "").toLowerCase().includes(t));
  }, [lista, texto]);

  return (
    <div className="space-y-4" data-arts-tela>
      <div className="flex flex-wrap items-end gap-2">
        <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Pesquisar número, cliente ou RT" className="max-w-xs" aria-label="Pesquisar ARTs" />
        <Select value={clienteId} onChange={(e) => setClienteId(e.target.value)} placeholder="Todos os clientes" className="max-w-xs" aria-label="Cliente" data-filtro-cliente-art>
          {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </Select>
        <label className="flex items-center gap-1.5 text-sm text-ink"><input type="checkbox" checked={encerradas} onChange={(e) => setEncerradas(e.target.checked)} /> Mostrar encerradas</label>
        <div className="ml-auto flex gap-2">
          {podeEditar && <Button variant="secondary" size="sm" onClick={abrirConfig} data-config-art><Settings2 className="h-4 w-4" /> Renovação</Button>}
          {podeCriar && <Button size="sm" onClick={() => setNova(true)} data-nova-art><Plus className="h-4 w-4" /> Nova ART</Button>}
        </div>
      </div>

      {erroLista !== null && <ErroAoCarregar mensagem={erroLista} onTentar={() => void carregar()} />}
      {lista && !filtradas.length && <p className="text-sm text-ink-muted" data-sem-arts>Nenhuma ART por aqui. Cadastre a ART do cliente para usá-la no contrato, no PMOC e no orçamento.</p>}
      {filtradas.length > 0 && (
        <ul className="divide-y divide-surface-border rounded-lg border border-surface-border bg-surface-card" data-lista-arts>
          {filtradas.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => abrir(a.id)} className="flex w-full flex-wrap items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-surface-page focus-visible:ring-2 focus-visible:ring-acento" data-art={a.numero}>
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-ink">ART {a.numero}</span>
                  <span className="block text-xs text-ink-muted">{a.clienteNome} · {ROTULO_TIPO_ART[a.tipo as TipoArt]}{a.rtNome ? ` · ${a.rtNome}` : ""}</span>
                </span>
                <span className="text-xs text-ink-muted">{a.tipo === "MULTIPLA" ? `${a.itens.filter((i) => !i.encerrado).length} item(ns)` : `até ${dataBr(a.termino)}`}</span>
                <StatusPill tom={TOM_SITUACAO_ART[a.situacao]} tamanho="sm" data-situacao={a.situacao}>
                  {a.situacao === "VENCENDO" || a.situacao === "VENCIDA" ? textoDias(a.dias) : ROTULO_SITUACAO_ART[a.situacao]}
                </StatusPill>
              </button>
            </li>
          ))}
        </ul>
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
