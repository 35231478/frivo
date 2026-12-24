"use client";

import { AvisoIssAlto } from "@/components/fiscal/aviso-iss-alto";
import { useCallback, useEffect, useRef, useState } from "react";
import { ANCORA_ISS_MUNICIPIOS } from "@/lib/fiscal/iss-municipio";
import { MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";

const AJUDA_DEVIDO_NO_LOCAL = "Quando esta cidade for o local da prestação, o ISS é devido aqui e não no município do prestador. Só para as exceções da LC 116, art. 3º.";
import { Input } from "@/components/ui/input";
import { CampoMunicipio } from "@/components/municipios/campo-municipio";
import { confirmar, toast } from "@/components/ui/avisos";
import { UFS } from "@/lib/admissao/admissao";
import { RETENCOES_FEDERAIS_MUNICIPIO, resumoRegra, rotuloMunicipio, type CampoFederalMunicipio, type RegraIssMunicipio } from "@/lib/fiscal/iss-municipio";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

type Rascunho = { id?: string; cidade: string; uf: string; aliquotaISS: string; issRetido: boolean; issDevidoNoLocal: boolean; observacao: string } & Record<CampoFederalMunicipio, boolean>;
const VAZIO: Rascunho = { cidade: "", uf: "", aliquotaISS: "", issRetido: false, issDevidoNoLocal: false, observacao: "", retIr: false, retPis: false, retCofins: false, retCsll: false, retInss: false };
const doRegistro = (r: RegraIssMunicipio): Rascunho => ({
  id: r.id, cidade: r.cidade, uf: r.uf, aliquotaISS: r.aliquotaISS != null ? String(r.aliquotaISS).replace(".", ",") : "",
  issRetido: r.issRetido, issDevidoNoLocal: !!r.issDevidoNoLocal, observacao: r.observacao ?? "", retIr: r.retIr, retPis: r.retPis, retCofins: r.retCofins, retCsll: r.retCsll, retInss: r.retInss,
});

const AJUDA = "A regra fiscal de cada cidade. O ISS é devido no município do prestador (o destes Dados fiscais), a regra geral da LC 116, art. 3º, que vale para manutenção e instalação de climatização: a alíquota e o ISS retido são os da linha dessa cidade, se ela estiver aqui. Exceção, só quando a lei do serviço exigir: marque \"ISS devido no local\" na cidade (ou no cadastro do serviço) e o ISS passa a ser devido no local da prestação (o local da OS; senão o do orçamento; senão o local do contrato; senão a cidade do cliente). O local da prestação vai na nota como informação. As retenções federais marcadas aqui valem pela cidade do local, e a alíquota delas continua a do serviço. Cidade fora da tabela: vale o cadastro de cada serviço. Um serviço pode ter regra própria na cidade (no cadastro dele, Impostos por cidade de prestação), e ela vale por cima desta.";

/**
 * ISS por município (anotações 01/12, B): a tabela da empresa, dentro dos Dados fiscais. Lista compacta (uma linha por
 * cidade, com o resumo "ISS 3% retido · retém IR, CSLL") e um formulário só para incluir e editar.
 */
export function IssMunicipios() {
  const [lista, setLista] = useState<RegraIssMunicipio[] | null>(null);
  const [form, setForm] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [falhou, setFalhou] = useState(false);

  const carregar = useCallback(async () => {
    const r = await fetch("/api/fiscal/iss-municipios").catch(() => null);
    if (r?.ok) { setFalhou(false); setLista(await r.json()); } else setFalhou(true);
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  // Atalho do cadastro de serviço (…&secao=dados-fiscais#iss-municipios): a tela abre já nesta seção
  const secao = useRef<HTMLElement>(null);
  useEffect(() => { if (window.location.hash === `#${ANCORA_ISS_MUNICIPIOS}`) secao.current?.scrollIntoView?.({ block: "start" }); }, []);

  const mudar = <K extends keyof Rascunho>(k: K, v: Rascunho[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  async function salvar() {
    if (!form) return;
    setOcupado(true); setErro("");
    const { id, ...dados } = form;
    const r = await fetch(id ? `/api/fiscal/iss-municipios/${id}` : "/api/fiscal/iss-municipios", {
      method: id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados),
    }).catch(() => null);
    setOcupado(false);
    if (!r?.ok) { setErro((await r?.json().catch(() => null))?.erro ?? "Não foi possível salvar. Tente de novo."); return; }
    setForm(null);
    toast(id ? "Cidade salva." : "Cidade incluída.");
    await carregar();
  }

  async function tirar(r: RegraIssMunicipio) {
    const ok = await confirmar({
      titulo: `Excluir ${rotuloMunicipio(r)}?`,
      mensagem: "Os serviços prestados lá voltam a usar o cadastro do serviço. Notas e faturas já feitas não mudam.",
      confirmarTexto: "Excluir", perigo: true,
    });
    if (!ok) return;
    setErro("");
    const res = await fetch(`/api/fiscal/iss-municipios/${r.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) { setErro((await res?.json().catch(() => null))?.erro ?? "Não foi possível excluir. Tente de novo."); return; }
    toast(`${rotuloMunicipio(r)} saiu da tabela.`);
    await carregar();
  }

  return (
    <section ref={secao} id={ANCORA_ISS_MUNICIPIOS} data-iss-municipios aria-labelledby="iss-municipios-titulo" className="space-y-3 scroll-mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id="iss-municipios-titulo" className="text-sm font-semibold text-ink flex items-center gap-1.5">
          <MapPin className="h-4 w-4 text-ink-muted" /> ISS por município
          <Dica rotulo="ISS por município" texto={AJUDA} />
        </h3>
        {!form && (
          <Button size="sm" variant="secondary" className="ml-auto" onClick={() => { setErro(""); setForm({ ...VAZIO }); }} data-incluir-municipio>
            <Plus className="h-3.5 w-3.5" /> Incluir cidade
          </Button>
        )}
      </div>

      <p className="text-xs text-ink-muted" data-regra-incidencia>
        Onde o ISS é devido: no <strong className="font-medium text-ink">município do prestador</strong> (regra geral da LC 116, art. 3º).
        A regra de uma cidade vale para o ISS quando ela é o município de incidência. Marque &ldquo;ISS devido no local&rdquo; só quando a lei do serviço exigir.
      </p>

      {falhou && !lista && <ErroAoCarregar compacto oque="as cidades" onTentar={() => void carregar()} />}
      {lista && lista.length === 0 && !form && (
        <PrimeiraVez compacto frase="Nenhuma cidade cadastrada." data-sem-municipios />
      )}
      {lista && lista.length > 0 && (
        <ul className="divide-y divide-surface-border rounded-lg border border-surface-border" data-lista-municipios>
          {lista.map((r) => (
            <li key={r.id} data-municipio={rotuloMunicipio(r)} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-medium text-ink">{rotuloMunicipio(r)}</span>
                <span className="block text-xs text-ink-muted" data-resumo-regra>{resumoRegra(r)}</span>
              </span>
              <button type="button" className="rounded p-1.5 text-ink-muted hover:bg-surface-page hover:text-ink focus-visible:ring-2 focus-visible:ring-acento"
                aria-label={`Editar ${rotuloMunicipio(r)}`} onClick={() => { setErro(""); setForm(doRegistro(r)); }} data-editar-municipio>
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button type="button" className="rounded p-1.5 text-ink-muted hover:bg-atrasado-claro hover:text-atrasado-texto focus-visible:ring-2 focus-visible:ring-acento"
                aria-label={`Excluir ${rotuloMunicipio(r)}`} onClick={() => tirar(r)} data-tirar-municipio>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <div data-form-municipio className="space-y-3 rounded-lg border border-surface-border bg-surface-alt/50 p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] sm:grid-cols-[minmax(0,1fr)_5.5rem_8rem] gap-3">
            {/* A cidade sai da lista nacional de municípios (IBGE); escolher sem UF preenche a UF também */}
            <div className="flex flex-col gap-1 text-sm font-medium text-ink">
              <span aria-hidden>Cidade</span>
              <CampoMunicipio cidade={form.cidade} uf={form.uf} onChange={({ cidade, uf }) => setForm((f) => (f ? { ...f, cidade, uf } : f))}
                atributos={{ "data-campo-cidade": true }} />
            </div>
            <label className="flex flex-col gap-1 text-sm font-medium text-ink">
              UF
              <select value={form.uf} onChange={(e) => mudar("uf", e.target.value)} data-campo-uf
                className="h-10 rounded-lg border border-surface-border bg-white px-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-acento">
                <option value="">—</option>
                {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            <label className="col-span-2 sm:col-span-1 flex flex-col gap-1 text-sm font-medium text-ink">
              Alíquota ISS (%)
              <Input value={form.aliquotaISS} onChange={(e) => mudar("aliquotaISS", e.target.value)} inputMode="decimal" placeholder="Do serviço" data-campo-aliquota-iss />
            </label>
          </div>
          <AvisoIssAlto valor={form.aliquotaISS} />
          <div className="flex items-center gap-1.5">
            <label className="flex items-center gap-1.5 text-sm text-ink">
              <input type="checkbox" checked={form.issDevidoNoLocal} onChange={(e) => mudar("issDevidoNoLocal", e.target.checked)} data-campo-iss-devido-no-local />
              ISS devido no local
            </label>
            <Dica rotulo="ISS devido no local" texto={AJUDA_DEVIDO_NO_LOCAL} />
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">Retenções nesta cidade</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-ink">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={form.issRetido} onChange={(e) => mudar("issRetido", e.target.checked)} data-campo-iss-retido /> ISS retido
              </label>
              {RETENCOES_FEDERAIS_MUNICIPIO.map((d) => (
                <label key={d.campo} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={form[d.campo]} onChange={(e) => mudar(d.campo, e.target.checked)} data-campo-federal={d.campo} /> Reter {d.rotulo}
                </label>
              ))}
            </div>
            <p className="text-xs text-ink-muted">A alíquota de IR, PIS, COFINS, CSLL e INSS é a do cadastro do serviço.</p>
          </fieldset>
          <label className="flex flex-col gap-1 text-sm font-medium text-ink">
            Observação <span className="sr-only">(opcional)</span>
            <Input value={form.observacao} onChange={(e) => mudar("observacao", e.target.value)} maxLength={300} placeholder="Opcional (ex.: lei municipal, contato da prefeitura)" />
          </label>
          {erro && <p role="alert" data-erro-municipio className="text-xs text-atrasado-texto">{erro}</p>}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => { setForm(null); setErro(""); }} disabled={ocupado}>Cancelar</Button>
            <Button size="sm" onClick={salvar} loading={ocupado} data-salvar-municipio>{form.id ? "Salvar" : "Incluir"}</Button>
          </div>
        </div>
      )}
      {!form && erro && <p role="alert" data-erro-municipio className="text-xs text-atrasado-texto">{erro}</p>}
    </section>
  );
}
