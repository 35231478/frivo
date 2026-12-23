"use client";

import { useEffect, useState } from "react";
import { Copy, Pause, Pencil, Play, Trash2, Users } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Select } from "@/components/ui/select";
import { StatusPill, type TomStatus } from "@/components/ui/status-pill";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { Dica } from "@/components/ui/dica";
import { confirmar, toast } from "@/components/ui/avisos";
import { chaveDiaCivil } from "@/lib/fuso";
import { MAX_DIAS_TESTE, dataBR, type PlanoTela } from "@/lib/assinatura/regras";
import { ROTULO_TIPO_DESCONTO, TIPOS_DESCONTO, resumoDoCupom, type CupomTela, type TipoDesconto } from "@/lib/assinatura/cupons";
import type { UsoTela } from "@/lib/assinatura/cupons-servidor";
import { AcaoVazio } from "@/components/listagem/acao-vazio";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

/** A situação do cupom hoje (pausado, vencido, esgotado ou ativo). */
export function situacaoDoCupom(c: CupomTela, hoje: string): { rotulo: string; tom: TomStatus } {
  if (c.pausado) return { rotulo: "Pausado", tom: "previsto" };
  if (c.validoAte && c.validoAte < hoje) return { rotulo: "Vencido", tom: "atrasado" };
  if (c.limiteUsos !== null && c.usos >= c.limiteUsos) return { rotulo: "Esgotado", tom: "atencao" };
  return { rotulo: "Ativo", tom: "ok" };
}

const hojeLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const texto = (n: number | null | undefined) => (n == null ? "" : String(n));

/** O cadastro do cupom (novo ou edição), numa janela. */
function FormCupom({ cupom, planos, aoSalvar, aoFechar }: { cupom: CupomTela | null; planos: PlanoTela[]; aoSalvar: (c: CupomTela) => void; aoFechar: () => void }) {
  const [codigo, setCodigo] = useState(cupom?.codigo ?? "");
  const [diasTeste, setDiasTeste] = useState(texto(cupom?.diasTeste));
  const [tipo, setTipo] = useState<TipoDesconto | "">(cupom?.tipoDesconto ?? "");
  const [valor, setValor] = useState(
    cupom?.tipoDesconto === "VALOR_FIXO" && cupom.valorDesconto != null ? (cupom.valorDesconto / 100).toFixed(2).replace(".", ",") : texto(cupom?.valorDesconto),
  );
  const [meses, setMeses] = useState(texto(cupom?.meses));
  const [planoId, setPlanoId] = useState(cupom?.planoId ?? "");
  const [validoAte, setValidoAte] = useState(cupom?.validoAte ?? "");
  const [limiteUsos, setLimiteUsos] = useState(texto(cupom?.limiteUsos));
  const [primeira, setPrimeira] = useState(cupom?.primeiraContratacao ?? true);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState(false);
  const usado = (cupom?.usos ?? 0) > 0;

  async function salvar() {
    setSalvando(true);
    try {
      const r = await fetch(cupom ? `/api/admin/assinaturas/cupons/${cupom.id}` : "/api/admin/assinaturas/cupons", {
        method: cupom ? "PUT" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          codigo, diasTeste, tipoDesconto: tipo, valorDesconto: valor, meses, planoId, validoAte, limiteUsos,
          primeiraContratacao: primeira, pausado: cupom?.pausado ?? false,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErros(d.erros ?? {}); toast(d.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      aoSalvar(d.cupom);
      toast("Cupom salvo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-3" data-form-cupom>
      <FormField label="Código" error={erros.codigo} hint={usado ? "Já usado: o código não muda." : "Sem espaço. Maiúscula e minúscula valem igual."}>
        <Input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} maxLength={30} disabled={usado} data-cupom-codigo />
      </FormField>
      <FormField label="Dias de teste no total" error={erros.diasTeste} hint={`Contados do 1º dia do teste, até ${MAX_DIAS_TESTE}. Em branco, os do plano.`}>
        <Input type="number" min={1} max={MAX_DIAS_TESTE} value={diasTeste} onChange={(e) => setDiasTeste(e.target.value)} data-cupom-dias />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Desconto" error={erros.tipoDesconto}>
          <Select value={tipo} onChange={(e) => setTipo(e.target.value as TipoDesconto | "")} data-cupom-tipo>
            <option value="">Sem desconto</option>
            {TIPOS_DESCONTO.map((t) => <option key={t} value={t}>{ROTULO_TIPO_DESCONTO[t]}</option>)}
          </Select>
        </FormField>
        {(tipo === "PERCENTUAL" || tipo === "VALOR_FIXO") && (
          <FormField label={tipo === "PERCENTUAL" ? "Desconto (%)" : "Desconto por mês (R$)"} error={erros.valorDesconto}>
            <Input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" data-cupom-valor />
          </FormField>
        )}
        {tipo && (
          <FormField label="Por quantos meses" error={erros.meses} hint={tipo === "PRECO_GARANTIDO" ? undefined : "Em branco, sem prazo."}>
            <Input type="number" min={1} value={meses} onChange={(e) => setMeses(e.target.value)} data-cupom-meses />
          </FormField>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Plano" error={erros.planoId}>
          <Select value={planoId} onChange={(e) => setPlanoId(e.target.value)} data-cupom-plano>
            <option value="">Qualquer plano</option>
            {planos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </Select>
        </FormField>
        <FormField label="Vale até" error={erros.validoAte} hint="Em branco, sem validade.">
          <div data-cupom-validade><InputData value={validoAte} onChange={setValidoAte} aria-label="Vale até" /></div>
        </FormField>
      </div>
      <FormField label="Limite de empresas" error={erros.limiteUsos} hint={usado ? `Já usado por ${cupom!.usos}. Em branco, ilimitado.` : "Em branco, ilimitado."}>
        <Input type="number" min={1} value={limiteUsos} onChange={(e) => setLimiteUsos(e.target.value)} data-cupom-limite />
      </FormField>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={primeira} onChange={(e) => setPrimeira(e.target.checked)} data-cupom-primeira /> Só na primeira contratação
        <Dica rotulo="Primeira contratação" texto="Vale para a empresa que ainda não pagou nenhuma fatura do Frivo. Cada CNPJ usa o cupom uma vez." />
      </label>
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <button type="button" className="btn-secondary" disabled={salvando} onClick={aoFechar}>Cancelar</button>
        <button type="button" className="btn-primary" disabled={salvando} onClick={salvar} data-salvar-cupom>{salvando ? "Salvando..." : "Salvar"}</button>
      </div>
    </div>
  );
}

/** Quem usou o cupom, com os termos do dia em que usou. */
function UsosDoCupom({ cupom }: { cupom: CupomTela }) {
  const [usos, setUsos] = useState<UsoTela[] | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/admin/assinaturas/cupons/${cupom.id}`).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!vivo) return;
      if (!r.ok) setErro(d.erro ?? "Não foi possível carregar. Tente de novo."); else setUsos(d.usos ?? []);
    }).catch(() => { if (vivo) setErro("Não foi possível carregar. Tente de novo."); });
    return () => { vivo = false; };
  }, [cupom.id, tentativa]);
  if (erro) return <ErroAoCarregar compacto oque="os usos" motivo={erro} onTentar={() => { setErro(null); setTentativa((n) => n + 1); }} data-usos-erro />;
  if (usos === null) return <p className="text-sm text-ink-muted">Carregando...</p>;
  if (usos.length === 0) return <PrimeiraVez compacto frase="Nenhuma empresa usou este cupom." data-sem-usos />;
  return (
    <ul className="divide-y divide-surface-border" data-usos>
      {usos.map((u) => (
        <li key={u.id} className="py-2 text-sm" data-uso={u.empresaId}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-medium text-ink">{u.empresa}</span>
            <span className="text-xs text-ink-muted tabular-nums">{dataBR(chaveDiaCivil(u.criadoEm))}</span>
          </div>
          <div className="text-xs text-ink-muted">{u.cnpj} · {u.origem === "DONO" ? "Aplicado pelo Frivo" : "Usado pela empresa"}</div>
          <div className="text-xs text-ink-muted">{u.resumo}</div>
        </li>
      ))}
    </ul>
  );
}

/** Os cupons no painel do dono: criar, editar, pausar, excluir (só sem uso), quem usou e o link com o cupom. */
export function CuponsDono({ cupons, planos, aoMudar }: { cupons: CupomTela[]; planos: PlanoTela[]; aoMudar: (lista: CupomTela[]) => void }) {
  const [editando, setEditando] = useState<CupomTela | "novo" | null>(null);
  const [vendoUsos, setVendoUsos] = useState<CupomTela | null>(null);
  const hoje = hojeLocal();

  const trocar = (c: CupomTela) => aoMudar(cupons.some((x) => x.id === c.id) ? cupons.map((x) => (x.id === c.id ? c : x)) : [c, ...cupons]);

  async function pausar(c: CupomTela) {
    const r = await fetch(`/api/admin/assinaturas/cupons/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pausado: !c.pausado }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast(d.erro ?? "Não foi possível concluir. Tente de novo.", "erro"); return; }
    trocar(d.cupom);
    toast(d.cupom.pausado ? "Cupom pausado." : "Cupom retomado.");
  }

  async function excluir(c: CupomTela) {
    if (!(await confirmar({ titulo: `Excluir o cupom ${c.codigo}?`, mensagem: "Ninguém usou este cupom. Ele sai da lista de vez.", confirmarTexto: "Excluir", perigo: true }))) return;
    const r = await fetch(`/api/admin/assinaturas/cupons/${c.id}`, { method: "DELETE" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { toast(d.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
    aoMudar(cupons.filter((x) => x.id !== c.id));
    toast("Cupom excluído.");
  }

  async function copiarLink(c: CupomTela) {
    const link = `${window.location.origin}/configuracoes/assinatura?cupom=${encodeURIComponent(c.codigo)}`;
    try { await navigator.clipboard.writeText(link); toast("Link copiado."); } catch { toast(link, "info"); }
  }

  return (
    <section data-cupons-dono>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5 text-sm text-ink-muted">
          {cupons.length} {cupons.length === 1 ? "cupom" : "cupons"}
          <Dica rotulo="Cupons" texto="O desconto é calculado no Frivo: o Asaas recebe o valor já com desconto. Sete dias antes do fim do desconto, a empresa recebe o aviso." />
        </div>
        <button type="button" className="btn-primary" onClick={() => setEditando("novo")} data-novo-cupom>Novo cupom</button>
      </div>
      <div className="bg-white border border-surface-border rounded-card shadow-card">
        {cupons.length === 0 ? (
          <PrimeiraVez frase="Nenhum cupom cadastrado." acao={<AcaoVazio rotulo="Novo cupom" onClick={() => setEditando("novo")} />} data-sem-cupons />
        ) : (
          <ul className="divide-y divide-surface-border">
            {cupons.map((c) => {
              const s = situacaoDoCupom(c, hoje);
              return (
                <li key={c.id} data-cupom={c.codigo}
                  className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-4 py-3 text-sm items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink tracking-wide">{c.codigo}</span>
                      <StatusPill tom={s.tom} tamanho="sm" data-situacao-cupom={s.rotulo}>{s.rotulo}</StatusPill>
                    </div>
                    <div className="text-xs text-ink-muted">{c.planoNome ? `Plano ${c.planoNome}` : "Qualquer plano"}{c.primeiraContratacao ? " · 1ª contratação" : ""}</div>
                  </div>
                  <div className="row-start-2 md:row-start-auto text-ink min-w-0" data-resumo-cupom>{resumoDoCupom(c)}</div>
                  <div className="row-start-3 md:row-start-auto text-xs text-ink-muted tabular-nums">
                    <div data-usos-cupom>{c.limiteUsos !== null ? `${c.usos} de ${c.limiteUsos} empresas` : `${c.usos} ${c.usos === 1 ? "empresa" : "empresas"}`}</div>
                    <div>{c.validoAte ? `Até ${dataBR(c.validoAte)}` : "Sem validade"}</div>
                  </div>
                  <div className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto flex items-center justify-end gap-1">
                    <button type="button" className="btn-secondary inline-flex items-center gap-1.5 text-sm" onClick={() => copiarLink(c)}
                      title={`Copiar o link com o cupom ${c.codigo}, para mandar por WhatsApp`} data-copiar-link={c.codigo}>
                      <Copy className="w-3.5 h-3.5" aria-hidden />Copiar link
                    </button>
                    <MenuAcoes rotulo={`Ações do cupom ${c.codigo}`}>
                      {(fechar) => (
                        <>
                          <ItemMenu id="editar-cupom" icone={Pencil} onClick={() => { fechar(); setEditando(c); }}>Editar</ItemMenu>
                          <ItemMenu id="usos-cupom" icone={Users} onClick={() => { fechar(); setVendoUsos(c); }}>Quem usou</ItemMenu>
                          <ItemMenu id="pausar-cupom" icone={c.pausado ? Play : Pause} onClick={() => { fechar(); pausar(c); }}>{c.pausado ? "Retomar" : "Pausar"}</ItemMenu>
                          <ItemMenu id="excluir-cupom" icone={Trash2} perigo desabilitado={c.usos > 0} motivo={c.usos > 0 ? "Já usado: pause em vez de excluir." : null}
                            onClick={() => { fechar(); excluir(c); }}>Excluir</ItemMenu>
                        </>
                      )}
                    </MenuAcoes>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <Modal aberto={editando !== null} onFechar={() => setEditando(null)} titulo={editando === "novo" ? "Novo cupom" : `Editar ${editando?.codigo ?? ""}`}>
        {editando !== null && (
          <FormCupom key={editando === "novo" ? "novo" : editando.id} cupom={editando === "novo" ? null : editando} planos={planos}
            aoSalvar={(c) => { trocar(c); setEditando(null); }} aoFechar={() => setEditando(null)} />
        )}
      </Modal>
      <Modal aberto={vendoUsos !== null} onFechar={() => setVendoUsos(null)} titulo={`Quem usou ${vendoUsos?.codigo ?? ""}`}>
        {vendoUsos && <UsosDoCupom key={vendoUsos.id} cupom={vendoUsos} />}
      </Modal>
    </section>
  );
}
