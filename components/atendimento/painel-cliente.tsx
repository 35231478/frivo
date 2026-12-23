"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, Building2, Link2, Loader2, Unlink, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusPill, TOM_ESTAGIO_OS } from "@/components/ui/status-pill";
import { SelectCadastroRapido, type OpcaoCadastro } from "@/components/ui/select-cadastro-rapido";
import { CLIENTE } from "@/components/cadastro-rapido/definicoes";
import { confirmar, toast } from "@/components/ui/avisos";
import { LABELS_STATUS_OS } from "@/lib/utils";
import { dataDaOsNaConversa } from "@/lib/whatsapp/os";
import { rotuloDaOs } from "@/lib/os/rotulo";
import type { PainelCliente, PedidoVinculo } from "@/lib/whatsapp/cliente-server";

const Titulo = ({ children }: { children: React.ReactNode }) => (
  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">{children}</h3>
);

/**
 * ATENDIMENTO WHATSAPP — o cliente da conversa, no painel direito:
 *  - vinculado: o nome (e, para quem vê clientes, razão social, documento e cidade), o contato e as OS dele;
 *  - sem cliente: os cadastros com o mesmo telefone ("Vincular"), a escolha de outro cliente e o cadastro rápido;
 *  - trocar, desvincular e guardar o número como contato do cliente.
 * Cada mudança vira uma linha na conversa. O que aparece segue as permissões (lib/whatsapp/cliente.ts).
 */
export function PainelDoCliente({ conversaId, clienteId, aoMudar }: {
  conversaId: string;
  /** O cliente que a conversa tem agora (muda quando outra pessoa vincula: o painel recarrega) */
  clienteId: string | null;
  aoMudar: () => void | Promise<void>;
}) {
  const [painel, setPainel] = useState<PainelCliente | null>(null);
  const [erro, setErro] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(`/api/atendimento/conversas/${conversaId}/cliente`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      setPainel(await r.json()); setErro(false);
    } catch { setErro(true); }
  }, [conversaId]);

  useEffect(() => { setPainel(null); setEscolhendo(false); }, [conversaId]);
  useEffect(() => { void carregar(); }, [carregar, clienteId]);

  async function enviar(chave: string, pedido: PedidoVinculo, aviso: string) {
    setEnviando(chave);
    try {
      const r = await fetch(`/api/atendimento/conversas/${conversaId}/cliente`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pedido),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.erro ?? "Não foi possível mudar o cliente. Tente de novo.", "erro"); return; }
      setPainel(j); setEscolhendo(false); toast(aviso);
      await aoMudar();
    } finally { setEnviando(null); }
  }

  if (!painel) {
    return (
      <section className="space-y-1.5" data-secao-cliente>
        <Titulo>Cliente</Titulo>
        {erro
          ? <p className="text-sm text-ink-muted">Não foi possível carregar o cliente. <button type="button" className="underline" onClick={() => void carregar()}>Tentar de novo</button></p>
          : <p className="text-sm text-ink-muted inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden />Carregando</p>}
      </section>
    );
  }

  const { acoes, cliente, contato, candidatos, ordens } = painel;
  return (
    <>
      <section className="space-y-2" data-secao-cliente>
        <Titulo>Cliente</Titulo>
        {cliente ? (
          <div className="space-y-2" data-cliente-vinculado={cliente.id}>
            <div className="flex items-start gap-2">
              <Building2 className="w-4 h-4 mt-0.5 shrink-0 text-ink-muted" aria-hidden />
              <div className="min-w-0">
                {acoes.verDados
                  ? <Link href={`/clientes/${cliente.id}`} className="text-sm font-medium text-ink hover:underline break-words">{cliente.nome}</Link>
                  : <p className="text-sm font-medium text-ink break-words">{cliente.nome}</p>}
                {cliente.razaoSocial && <p className="text-xs text-ink-muted break-words">{cliente.razaoSocial}</p>}
                {(cliente.documento || cliente.cidade) && (
                  <p className="text-xs text-ink-muted">{[cliente.documento, cliente.cidade].filter(Boolean).join(" · ")}</p>
                )}
                {contato && <p className="text-xs text-ink-muted mt-1" data-contato>Contato: {contato.nome}{contato.cargo ? ` (${contato.cargo})` : ""}</p>}
              </div>
            </div>
            {acoes.vincular && !escolhendo && (
              <div className="flex flex-wrap gap-2">
                {acoes.guardarContato && !painel.numeroNoCadastro && (
                  <Button size="sm" variant="secondary" loading={enviando === "guardar"} data-guardar-contato
                    onClick={() => void enviar("guardar", { clienteId: cliente.id, guardarContato: true }, "Número guardado como contato.")}>
                    <UserPlus className="w-4 h-4" aria-hidden />Guardar o número
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setEscolhendo(true)} data-trocar-cliente>
                  <ArrowRightLeft className="w-4 h-4" aria-hidden />Trocar
                </Button>
                <Button size="sm" variant="secondary" loading={enviando === "desvincular"} data-desvincular
                  onClick={async () => {
                    const ok = await confirmar({ titulo: "Desvincular o cliente", mensagem: `A conversa deixa de ficar ligada a ${cliente.nome}.`, confirmarTexto: "Desvincular" });
                    if (ok) await enviar("desvincular", { clienteId: null }, "Cliente desvinculado.");
                  }}>
                  <Unlink className="w-4 h-4" aria-hidden />Desvincular
                </Button>
              </div>
            )}
            {acoes.vincular && !painel.numeroNoCadastro && !acoes.guardarContato && !escolhendo && (
              <p className="text-xs text-ink-muted">Este número não está no cadastro do cliente.</p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-ink-muted">Ainda não vinculado a um cliente.</p>
            {candidatos.length > 0 && (
              <div className="space-y-1.5" data-candidatos>
                <p className="text-xs text-ink-muted">{candidatos.length === 1 ? "Este número está no cadastro de:" : "Este número está em mais de um cadastro:"}</p>
                <ul className="space-y-1.5">
                  {candidatos.map((k) => (
                    <li key={k.clienteId} className="flex items-start justify-between gap-2 rounded-lg border border-surface-border px-2.5 py-2" data-candidato={k.clienteId}>
                      <div className="min-w-0">
                        <p className="text-sm text-ink break-words">{k.nome}</p>
                        <p className="text-xs text-ink-muted break-words">{k.onde.join(", ")}</p>
                      </div>
                      <Button size="sm" variant="secondary" loading={enviando === k.clienteId} data-vincular-candidato
                        onClick={() => void enviar(k.clienteId, { clienteId: k.clienteId, contatoClienteId: k.contatoId }, "Cliente vinculado.")}>
                        <Link2 className="w-4 h-4" aria-hidden />Vincular
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {acoes.vincular && !escolhendo && (
              <Button size="sm" variant="secondary" onClick={() => setEscolhendo(true)} data-escolher-cliente>
                <Link2 className="w-4 h-4" aria-hidden />{candidatos.length ? "Outro cliente" : "Vincular a um cliente"}
              </Button>
            )}
          </div>
        )}
        {escolhendo && (
          <EscolherCliente painel={painel} enviando={enviando === "escolha"} aoCancelar={() => setEscolhendo(false)}
            aoEscolher={(id, guardar) => void enviar("escolha", { clienteId: id, guardarContato: guardar }, cliente ? "Cliente trocado." : "Cliente vinculado.")} />
        )}
      </section>

      {cliente && ordens && (
        <section className="space-y-1.5" data-secao-ordens>
          <Titulo>Ordens de serviço</Titulo>
          <p className="text-sm text-ink">{ordens.emAberto === 0 ? "Nenhuma em aberto." : ordens.emAberto === 1 ? "1 em aberto" : `${ordens.emAberto} em aberto`}</p>
          {ordens.recentes.length > 0 && (
            <ul className="space-y-1.5">
              {ordens.recentes.map((o) => (
                <li key={o.id}>
                  <Link href={`/ordens/${o.id}`} className="block rounded-lg border border-surface-border px-2.5 py-2 hover:bg-surface-alt" data-os={o.numero}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink">{rotuloDaOs(o.numero)}</span>
                      <StatusPill tom={TOM_ESTAGIO_OS[o.status] ?? "previsto"} tamanho="sm">{LABELS_STATUS_OS[o.status] ?? o.status}</StatusPill>
                    </span>
                    <span className="block text-xs text-ink-muted truncate">{o.descricao}</span>
                    {/* QA-54: a data prevista (a agenda), não a de criação */}
                    <span className="block text-[11px] text-ink-subtle" data-data-os>{dataDaOsNaConversa(o.prevista)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

/** Escolher um cliente da lista, ou cadastrar um novo ali mesmo (já com o telefone e o nome do WhatsApp) */
function EscolherCliente({ painel, enviando, aoCancelar, aoEscolher }: {
  painel: PainelCliente; enviando: boolean; aoCancelar: () => void; aoEscolher: (clienteId: string, guardarContato: boolean) => void;
}) {
  const [opcoes, setOpcoes] = useState<OpcaoCadastro[] | null>(null);
  const [escolhido, setEscolhido] = useState("");
  const [guardar, setGuardar] = useState(painel.acoes.guardarContato);
  // Os cadastrados aqui já nascem com o telefone da conversa
  const [novos, setNovos] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/clientes", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).then((l) => {
      setOpcoes(Array.isArray(l) ? l.filter((c) => c.id !== painel.cliente?.id).map(CLIENTE.opcao) : []);
    }).catch(() => setOpcoes([]));
  }, [painel.cliente?.id]);
  // O número já está no cadastro dele (candidato ou recém-cadastrado): guardar não faz sentido
  const jaTem = novos.includes(escolhido) || painel.candidatos.some((k) => k.clienteId === escolhido);
  return (
    <div className="space-y-2 rounded-lg border border-surface-border p-2.5" data-escolher>
      <SelectCadastroRapido
        value={escolhido}
        onChange={setEscolhido}
        opcoes={opcoes ?? []}
        carregando={!opcoes}
        entidade={CLIENTE.entidade}
        placeholder="Escolha o cliente"
        campos={CLIENTE.campos}
        valoresIniciais={{ ...CLIENTE.valoresIniciais, telefone: painel.telefoneCadastro, ...(painel.nomePerfil ? { nome: painel.nomePerfil } : {}) }}
        campoBusca="nome"
        permissao={CLIENTE.permissao}
        linkCadastroCompleto={CLIENTE.link}
        criar={async (v) => {
          const c = await CLIENTE.criar(v);
          const o = CLIENTE.opcao(c);
          setOpcoes((l) => [...(l ?? []), o]);
          setNovos((n) => [...n, o.value]);
          return o;
        }}
      />
      {painel.acoes.guardarContato && escolhido && !jaTem && (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" className="mt-0.5" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} data-campo="guardar-contato" />
          <span>Guardar este número como contato do cliente</span>
        </label>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="secondary" onClick={aoCancelar}>Cancelar</Button>
        <Button size="sm" disabled={!escolhido} loading={enviando} data-confirmar-vinculo
          onClick={() => aoEscolher(escolhido, painel.acoes.guardarContato && guardar && !jaTem)}>Vincular</Button>
      </div>
    </div>
  );
}
