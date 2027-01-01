"use client";

/**
 * NOVA OS pelo app do técnico (decisão do Edione, 22/12). Tela cheia aberta pelo "+" do Meu dia, para quem tem "Ordens
 * de serviço › Criar": cliente (busca pelo nome), local, tipo e descrição. A OS nasce agendada para agora, com ele como
 * executor, e abre em seguida. Só com sinal: a busca de cliente e o número da OS são do servidor.
 */
import { useEffect, useState } from "react";
import { AvisoRascunho, useRascunhoGuardado } from "@/components/tecnico/rascunho-guardado";
import { Check, ChevronRight, History, Loader2, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/avisos";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { TelaInterna } from "@/components/tecnico/tela-interna";
import { irPara, useTecnicoOpcional } from "@/components/tecnico/contexto";
import type { ClienteNovaOs } from "@/lib/tecnico/nova-os-server";
import { LOCAIS_SEM_BUSCA, enderecoDoLocal, localCombina } from "@/lib/locais/busca";
import { SemResultado } from "@/components/ui/sem-dado";

const ROTA = "/api/tecnico/ordens";
export const MSG_NOVA_OS_SEM_SINAL = "Sem internet. A Nova OS precisa de sinal.";
const OPCAO = "w-full min-h-[48px] flex items-center gap-2 rounded-card border-2 bg-white px-3 py-2 text-left text-base text-ink touch-target";

export function NovaOs({ onFechar: fechar }: { onFechar: () => void }) {
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<{ q: string; lista: ClienteNovaOs[] } | null>(null);
  const [cliente, setCliente] = useState<ClienteNovaOs | null>(null);
  const [localId, setLocalId] = useState("");
  const [buscaLocal, setBuscaLocal] = useState("");
  const [tipos, setTipos] = useState<{ id: string; nome: string }[]>([]);
  const [tipoId, setTipoId] = useState("");
  const [descricao, setDescricao] = useState("");
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const q = busca.trim();
  // OS do que já foi feito: quem lê o relato é a Frivo IA (components/os/ja-feita)
  const jaFeita = !!useTecnicoOpcional()?.usuario.perguntar;
  const guardado = useRascunhoGuardado({
    chave: "nova-os", campos: { cliente, localId, tipoId, descricao }, preenchido: !!cliente || !!descricao.trim(),
    restaurar: (c) => { setCliente(c.cliente); setLocalId(c.localId); setTipoId(c.tipoId); setDescricao(c.descricao); },
  });
  const onFechar = () => { guardado.esquecer(); fechar(); };
  // O local já escolhido continua à vista mesmo fora da pesquisa
  const locaisVistos = (cliente?.locais ?? []).filter((l) => l.id === localId || localCombina(l, buscaLocal));

  useEffect(() => {
    let vivo = true;
    fetch(ROTA).then((r) => (r.ok ? r.json() : null)).then((d) => { if (vivo && Array.isArray(d?.tipos)) setTipos(d.tipos); }).catch(() => { /* sem sinal: o tipo é opcional */ });
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    if (cliente || q.length < 2) return;
    const parar = new AbortController();
    const espera = setTimeout(() => {
      fetch(`${ROTA}?q=${encodeURIComponent(q)}`, { signal: parar.signal })
        .then(async (r) => { const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.erro ?? "Não foi possível pesquisar os clientes. Tente de novo."); return d; })
        .then((d) => { setErro(""); setAchados({ q, lista: d.clientes ?? [] }); })
        .catch((e) => { if (e?.name !== "AbortError") setErro(e instanceof TypeError ? MSG_NOVA_OS_SEM_SINAL : e.message); });
    }, 300);
    return () => { clearTimeout(espera); parar.abort(); };
  }, [q, cliente]);

  function escolher(c: ClienteNovaOs) {
    setCliente(c);
    setBuscaLocal("");
    setLocalId(c.locais.length === 1 ? c.locais[0].id : "");
    setErros({});
  }

  async function criar() {
    if (salvando) return;
    const faltas: Record<string, string> = {};
    if (!cliente) faltas.clienteId = "Escolha o cliente.";
    if (cliente && cliente.locais.length > 1 && !localId) faltas.unidadeId = "Escolha o local.";
    if (descricao.trim().length < 5) faltas.descricao = "Descreva o serviço (mínimo 5 caracteres).";
    setErros(faltas); setErro("");
    if (Object.keys(faltas).length || !cliente) return;
    setSalvando(true);
    try {
      const r = await fetch(ROTA, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteId: cliente.id, unidadeId: localId || null, tipoOsId: tipoId || null, descricao: descricao.trim() }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setErros(d?.campos ?? {}); setErro(d?.erro ?? "Não foi possível criar a OS. Tente de novo."); return; }
      toast(`${d.numero} criada.`);
      onFechar();
      if (d.atividadeId) irPara({ ver: "os", a: d.atividadeId });
    } catch { setErro(MSG_NOVA_OS_SEM_SINAL); }
    finally { setSalvando(false); }
  }

  const buscando = !cliente && q.length >= 2 && achados?.q !== q && !erro;
  return (
    <TelaInterna aberto titulo="Nova OS" voltar="o Meu dia" onFechar={onFechar} rodape={
      <button type="button" onClick={criar} disabled={salvando} data-criar-os
        className="w-full inline-flex items-center justify-center gap-2 rounded-card bg-primary-600 text-white py-4 text-base font-bold disabled:opacity-40 touch-target">
        {salvando && <Loader2 className="w-5 h-5 animate-spin" aria-hidden />} Criar OS
      </button>
    }>
      <div className="space-y-5" data-nova-os-app>
        <AvisoRascunho recuperado={guardado.recuperado} aoRecomecar={() => { setCliente(null); setLocalId(""); setTipoId(""); setDescricao(""); guardado.dispensar(); }} />
        {erro && <p role="alert" className="rounded-card bg-atrasado-claro p-3 text-sm text-atrasado-texto" data-erro-nova-os>{erro}</p>}
        {jaFeita && !cliente && !q && (
          <a href="/tecnico/ja-feita" className={cn(OPCAO, "border-surface-border")} data-servico-ja-feito>
            <History className="w-5 h-5 shrink-0 text-ink-muted" aria-hidden />
            <span className="min-w-0 flex-1 font-semibold">Serviço já feito</span>
            <ChevronRight className="w-5 h-5 shrink-0 text-ink-muted" aria-hidden />
          </a>
        )}
        <div className="space-y-2">
          <FormField label="Cliente" required name="clienteId" error={erros.clienteId}>
            {cliente ? (
              <div className="flex items-center gap-2 rounded-card border border-surface-border bg-white pl-3 pr-1 min-h-[48px]" data-cliente-escolhido={cliente.id}>
                <span className="min-w-0 flex-1 truncate text-base font-semibold text-ink">{cliente.nome}</span>
                <button type="button" onClick={() => { setCliente(null); setLocalId(""); }} className="px-3 text-sm font-semibold text-primary-700 touch-target">Trocar</button>
              </div>
            ) : (
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Pesquisar pelo nome" autoComplete="off" className="h-12 rounded-card text-base" data-busca-cliente-app />
            )}
          </FormField>
          {!cliente && buscando && <p className="text-sm text-ink-muted" role="status">Pesquisando…</p>}
          {!cliente && achados?.q === q && q.length >= 2 && (
            achados.lista.length === 0
              ? <SemResultado compacto busca={q} rotulo="Limpar pesquisa" onLimpar={() => setBusca("")} />
              : <ul className="space-y-2">{achados.lista.map((c) => (
                  <li key={c.id}><button type="button" onClick={() => escolher(c)} className={cn(OPCAO, "border-surface-border")} data-opcao-cliente={c.id}>{c.nome}</button></li>
                ))}</ul>
          )}
        </div>
        {cliente && cliente.locais.length > 0 && (
          <FormField label="Local" required={cliente.locais.length > 1} name="unidadeId" error={erros.unidadeId}>
            <div className="space-y-2" role="radiogroup" aria-label="Local">
              {cliente.locais.length > LOCAIS_SEM_BUSCA && (
                <Input value={buscaLocal} onChange={(e) => setBuscaLocal(e.target.value)} placeholder={`Pesquisar entre ${cliente.locais.length} locais`} aria-label="Pesquisar local" autoComplete="off" className="h-12 rounded-card text-base" data-busca-local-app />
              )}
              {locaisVistos.length === 0 && <SemResultado compacto busca={buscaLocal.trim()} rotulo="Limpar pesquisa" onLimpar={() => setBuscaLocal("")} />}
              {locaisVistos.map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={localId === l.id} onClick={() => setLocalId(l.id)} data-local-nova-os={l.id}
                  className={cn(OPCAO, localId === l.id ? "border-primary-600 bg-primary-50" : "border-surface-border")}>
                  {localId === l.id ? <Check className="w-5 h-5 shrink-0 text-primary-700" aria-hidden /> : <MapPin className="w-5 h-5 shrink-0 text-ink-muted" aria-hidden />}
                  <span className="min-w-0"><span className="block font-semibold leading-tight">{l.nome}</span>{enderecoDoLocal(l) && <span className="block text-sm text-ink-muted">{enderecoDoLocal(l)}</span>}</span>
                </button>
              ))}
            </div>
          </FormField>
        )}
        {tipos.length > 0 && (
          <FormField label="Tipo de OS" name="tipoOsId" error={erros.tipoOsId}>
            <Select value={tipoId} onChange={(e) => setTipoId(e.target.value)} className="h-12 rounded-card text-base" data-tipo-nova-os>
              <option value="">Sem tipo</option>
              {tipos.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
            </Select>
          </FormField>
        )}
        <FormField label="Descrição do serviço" required name="descricao" error={erros.descricao}>
          <Textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={4} maxLength={2000} className="rounded-card text-base" data-descricao-nova-os />
        </FormField>
      </div>
    </TelaInterna>
  );
}
