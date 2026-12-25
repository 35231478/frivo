"use client";

import { AvisoIssAlto } from "@/components/fiscal/aviso-iss-alto";
import { useCallback, useEffect, useRef, useState } from "react";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { Input } from "@/components/ui/input";
import { CampoMunicipio } from "@/components/municipios/campo-municipio";
import type { GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { confirmar, toast } from "@/components/ui/avisos";
import { UFS } from "@/lib/admissao/admissao";
import { resumoRegraServico, rotuloMunicipio, validarRegraServico, type RegraServicoMunicipio } from "@/lib/fiscal/iss-municipio";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

const AJUDA = "A regra deste serviço numa cidade. Vale quando o ISS é devido nela: no município do prestador (a regra geral) ou no local da prestação (exceção marcada). Ordem: a cidade aqui, depois a cidade em ISS por município, depois o cadastro acima. Campo vazio usa a regra seguinte.";
const AJUDA_LOCAL = "Quando esta cidade for o local da prestação, o ISS deste serviço é devido aqui, e não no município do prestador. Só para as exceções da LC 116, art. 3º.";

const CAMPO = "h-10 w-full rounded-lg border border-surface-border bg-white px-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-acento";

type Rascunho = { id?: string; cidade: string; uf: string; aliquotaISS: string; codigoMunicipal: string; issRetido: boolean; issDevidoNoLocal: boolean; retInss: boolean | null; observacao: string };
const VAZIO: Rascunho = { cidade: "", uf: "", aliquotaISS: "", codigoMunicipal: "", issRetido: false, issDevidoNoLocal: false, retInss: null, observacao: "" };
const doRegistro = (r: RegraServicoMunicipio): Rascunho => ({
  id: r.id, cidade: r.cidade, uf: r.uf, aliquotaISS: r.aliquotaISS != null ? String(r.aliquotaISS).replace(".", ",") : "",
  codigoMunicipal: r.codigoMunicipal ?? "", issRetido: r.issRetido, issDevidoNoLocal: r.issDevidoNoLocal, retInss: r.retInss ?? null, observacao: r.observacao ?? "",
});

/**
 * Impostos municipais (Frente F, item 7), dentro do cadastro do serviço: uma linha por cidade com o resumo
 * ("ISS 2% retido · código 14.01") e um formulário só para incluir e editar. Grava na hora, fora do Salvar do serviço
 * (como ISS por município nos Dados fiscais). Serviço novo, como no Conta Azul: as cidades ficam no formulário e são
 * gravadas logo depois de o serviço ser criado.
 */
export function ServicoMunicipios({ servicoId, aposCriar, aoMudarNovas }: {
  servicoId: string | null; aposCriar?: GrupoFormProps["aposCriar"];
  /** Quantas cidades o serviço novo já tem: conta como mudança do formulário */
  aoMudarNovas?: (quantas: number) => void;
}) {
  const [lista, setLista] = useState<RegraServicoMunicipio[] | null>(servicoId ? null : []);
  const [form, setForm] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const base = servicoId ? `/api/servicos/${servicoId}/municipios` : null;

  const carregar = useCallback(async () => {
    if (!base) return;
    const r = await fetch(base).catch(() => null);
    if (r?.ok) { setLista(await r.json()); setFalhou(false); } else setFalhou(true);
  }, [base]);
  useEffect(() => { void carregar(); }, [carregar]);

  // Serviço novo: o que está na lista, mais a cidade ainda aberta no formulário (o Salvar do serviço não a perde)
  const novas = useRef<Rascunho[]>([]);
  const aberta = form?.cidade.trim() ? form : null;
  novas.current = servicoId ? [] : [...(lista ?? []).map(doRegistro).map((r) => (r.id === aberta?.id ? aberta! : r)), ...(aberta && !aberta.id ? [aberta] : [])];
  const quantas = novas.current.length;
  const avisarNovas = useRef(aoMudarNovas);
  avisarNovas.current = aoMudarNovas;
  useEffect(() => { if (!servicoId) avisarNovas.current?.(quantas); }, [servicoId, quantas]);
  useEffect(() => {
    if (servicoId || !aposCriar) return;
    aposCriar("municipios", async (id) => {
      const falhas: string[] = [];
      for (const { id: _local, ...dados } of novas.current) {
        const r = await fetch(`/api/servicos/${id}/municipios`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) }).catch(() => null);
        if (!r?.ok) falhas.push(`${dados.cidade}: ${(await r?.json().catch(() => null))?.erro ?? "não foi possível salvar."}`);
      }
      return falhas.length ? `Serviço salvo sem ${falhas.length === 1 ? "uma cidade" : `${falhas.length} cidades`}. ${falhas[0]}` : null;
    });
    return () => aposCriar("municipios", null);
  }, [servicoId, aposCriar]);

  const mudar = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function salvar() {
    if (!form) return;
    const { id, ...dados } = form;
    if (!base) {
      const v = validarRegraServico(dados);
      if (!v.ok) { setErro(v.erro); return; }
      if (lista?.some((r) => r.chave === v.dados.chave && r.id !== id)) { setErro(`${rotuloMunicipio(v.dados)} já está neste serviço: edite a linha dela.`); return; }
      const regra = { ...v.dados, id: id ?? `nova-${v.dados.chave}` };
      setLista((l) => (id ? (l ?? []).map((r) => (r.id === id ? regra : r)) : [...(l ?? []), regra]));
      setForm(null); setErro("");
      return;
    }
    setOcupado(true); setErro("");
    const r = await fetch(id ? `${base}/${id}` : base, {
      method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados),
    }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) { setErro((await r?.json().catch(() => null))?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
    setForm(null);
    toast(id ? "Cidade salva." : "Cidade incluída no serviço.");
    await carregar();
  }

  async function tirar(r: RegraServicoMunicipio) {
    if (!base) { setLista((l) => (l ?? []).filter((x) => x.id !== r.id)); if (form?.id === r.id) setForm(null); return; }
    const ok = await confirmar({
      titulo: `Remover ${rotuloMunicipio(r)} deste serviço?`,
      mensagem: "Volta a valer ISS por município ou o cadastro acima. Notas e faturas já feitas não mudam.",
      confirmarTexto: "Remover do serviço", perigo: true,
    });
    if (!ok) return;
    setErro("");
    const res = await fetch(`${base}/${r.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) { setErro((await res?.json().catch(() => null))?.erro ?? "Não foi possível remover. Tente de novo."); return; }
    toast(`${rotuloMunicipio(r)} removida do serviço.`);
    await carregar();
  }

  return (
    <div data-servico-municipios className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-ink-muted flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5" aria-hidden /> Impostos deste serviço em cada cidade.
          <Dica rotulo="Impostos municipais" texto={AJUDA} />
        </p>
        {!form && (
          <Button type="button" size="sm" variant="secondary" className="ml-auto" onClick={() => { setErro(""); setForm({ ...VAZIO }); }} data-incluir-cidade-servico>
            <Plus className="h-3.5 w-3.5" /> Nova cidade
          </Button>
        )}
      </div>

      {falhou && !lista && <ErroAoCarregar compacto oque="as cidades" onTentar={() => void carregar()} />}
      {lista && lista.length === 0 && !form && (
        <PrimeiraVez compacto frase="Nenhuma cidade com regra própria." texto="Vale o cadastro acima." data-sem-cidades-servico />
      )}
      {lista && lista.length > 0 && (
        <ul className="divide-y divide-surface-border rounded-lg border border-surface-border" data-lista-cidades-servico>
          {lista.map((r) => (
            <li key={r.id} data-cidade-servico={rotuloMunicipio(r)} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-ink">{rotuloMunicipio(r)}</span>
                <span className="block text-xs text-ink-muted" data-resumo-cidade-servico>{resumoRegraServico(r)}</span>
              </span>
              <button type="button" className="rounded p-1.5 text-ink-muted hover:bg-surface-page hover:text-ink focus-visible:ring-2 focus-visible:ring-acento"
                aria-label={`Editar ${rotuloMunicipio(r)}`} onClick={() => { setErro(""); setForm(doRegistro(r)); }} data-editar-cidade-servico>
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button type="button" className="rounded p-1.5 text-ink-muted hover:bg-atrasado-claro hover:text-atrasado-texto focus-visible:ring-2 focus-visible:ring-acento"
                aria-label={`Remover ${rotuloMunicipio(r)} deste serviço`} onClick={() => tirar(r)} data-tirar-cidade-servico>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <div data-form-cidade-servico className="space-y-3 rounded-lg border border-surface-border bg-surface-alt/50 p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem] gap-3">
            {/* A cidade sai da lista nacional de municípios (IBGE); escolher sem UF preenche a UF também */}
            <div className="flex flex-col gap-1 text-sm font-medium text-ink">
              <span aria-hidden>Cidade</span>
              <CampoMunicipio cidade={form.cidade} uf={form.uf} onChange={({ cidade, uf }) => setForm((f) => (f ? { ...f, cidade, uf } : f))}
                atributos={{ "data-campo-cidade-servico": true }} />
            </div>
            <label className="flex flex-col gap-1 text-sm font-medium text-ink">
              UF
              <select value={form.uf} onChange={(e) => mudar("uf", e.target.value)} data-campo-uf-servico className={CAMPO}>
                <option value="">—</option>
                {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            <label className="col-span-2 sm:col-span-1 flex flex-col gap-1 text-sm font-medium text-ink">
              Alíquota ISS (%)
              <Input value={form.aliquotaISS} onChange={(e) => mudar("aliquotaISS", e.target.value)} inputMode="decimal" placeholder="Da cidade" data-campo-aliquota-servico />
            </label>
          </div>
          <AvisoIssAlto valor={form.aliquotaISS} />
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-sm font-medium text-ink">
              Responsável pelo ISS
              <select value={form.issRetido ? "tomador" : "prestador"} onChange={(e) => mudar("issRetido", e.target.value === "tomador")} data-campo-retido-servico className={CAMPO}>
                <option value="prestador">Prestador</option>
                <option value="tomador">Tomador (ISS retido)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-ink">
              Reter INSS
              <select value={form.retInss == null ? "" : form.retInss ? "sim" : "nao"} onChange={(e) => mudar("retInss", e.target.value ? e.target.value === "sim" : null)} data-campo-inss-servico className={CAMPO}>
                <option value="">Conforme a cidade ou o serviço</option>
                <option value="sim">Sim</option>
                <option value="nao">Não</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-ink">
              Código municipal
              <Input value={form.codigoMunicipal} onChange={(e) => mudar("codigoMunicipal", e.target.value)} maxLength={20} placeholder="Vazio: o do serviço" data-campo-codigo-servico />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-ink">
            <span className="flex items-center gap-1">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={form.issDevidoNoLocal} onChange={(e) => mudar("issDevidoNoLocal", e.target.checked)} data-campo-local-servico /> ISS devido no local
              </label>
              <Dica rotulo="ISS devido no local" texto={AJUDA_LOCAL} />
            </span>
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium text-ink">
            Observação <span className="sr-only">(opcional)</span>
            <Input value={form.observacao} onChange={(e) => mudar("observacao", e.target.value)} maxLength={300} placeholder="Opcional (ex.: lei municipal)" />
          </label>
          {erro && <p role="alert" data-erro-cidade-servico className="text-xs text-atrasado-texto">{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => { setForm(null); setErro(""); }} disabled={ocupado}>Cancelar</Button>
            <Button type="button" size="sm" onClick={salvar} loading={ocupado} data-salvar-cidade-servico>{form.id ? "Salvar cidade" : "Incluir"}</Button>
          </div>
        </div>
      )}
      {!form && erro && <p role="alert" data-erro-cidade-servico className="text-xs text-atrasado-texto">{erro}</p>}
    </div>
  );
}
