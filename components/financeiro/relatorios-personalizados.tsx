"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, SlidersHorizontal, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { MenuAcoes, ItemMenu } from "@/components/ui/menu-acoes";
import { confirmar, toast } from "@/components/ui/avisos";
import type { GrupoRelatorios } from "@/lib/financeiro/relatorios";
import { MSG_PERSONALIZADO, NOME_MAX, acharRelatorio, hrefPersonalizar, type LinhaPersonalizado } from "@/lib/financeiro/relatorios-personalizados";

const dataBr = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/**
 * "Novo relatório personalizado" (o modal do Conta Azul): o relatório de base, pelos grupos do catálogo (DRE, Fluxo
 * de caixa, Visão de caixa, Análise financeira, Vendas, Estoque…), o nome e o período. "Continuar" abre o relatório
 * com a barra de salvar, onde a pessoa ajusta os filtros da própria tela.
 */
export function NovoPersonalizadoModal({ aberto, onFechar, grupos }: { aberto: boolean; onFechar: () => void; grupos: GrupoRelatorios[] }) {
  const router = useRouter();
  const [relatorioId, setRelatorioId] = useState("");
  const [nome, setNome] = useState("");
  const [periodoAtual, setPeriodoAtual] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const r = relatorioId ? acharRelatorio(grupos, relatorioId) : null;

  function continuar() {
    if (!r) { setErro("Escolha o relatório."); return; }
    if (!nome.trim()) { setErro("Dê um nome ao relatório."); return; }
    router.push(hrefPersonalizar(r.href, { relatorioId: r.id, nome: nome.trim(), periodoAtual }));
  }

  return (
    <Modal aberto={aberto} onFechar={onFechar} titulo={MSG_PERSONALIZADO.novo} tamanho="md">
      <div className="space-y-4" data-modal-personalizado>
        <FormField label="Relatório" required>
          <Select value={relatorioId} onChange={(e) => { setRelatorioId(e.target.value); setErro(null); }} aria-label="Relatório" data-personalizado-relatorio>
            <option value="">Escolha o relatório</option>
            {grupos.map((g) => (
              <optgroup key={g.id} label={g.nome}>
                {g.relatorios.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </optgroup>
            ))}
          </Select>
        </FormField>
        {r && <p className="text-sm text-ink-muted -mt-2" data-personalizado-descricao>{r.descricao}</p>}
        <FormField label="Nome" required>
          <Input value={nome} onChange={(e) => { setNome(e.target.value); setErro(null); }} maxLength={NOME_MAX} placeholder="Ex.: DRE só da obra Centro" aria-label="Nome" data-personalizado-nome />
        </FormField>
        <label className="flex items-start gap-2 text-sm text-ink cursor-pointer">
          <input type="checkbox" checked={periodoAtual} onChange={(e) => setPeriodoAtual(e.target.checked)} className="mt-0.5" data-personalizado-periodo />
          <span>{MSG_PERSONALIZADO.periodoAtual}<span className="block text-ink-muted">{MSG_PERSONALIZADO.periodoAtualDica}</span></span>
        </label>
        <p className="text-sm text-ink-muted">O relatório abre com a barra “{MSG_PERSONALIZADO.salvar}”: ajuste os filtros da tela e salve.</p>
        {erro && <p className="text-sm text-atrasado" role="alert">{erro}</p>}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button variant="secondary" onClick={onFechar}>Cancelar</Button>
          <Button onClick={continuar} data-personalizado-continuar>Continuar</Button>
        </div>
      </div>
    </Modal>
  );
}

function RenomearModal({ linha, onFechar }: { linha: LinhaPersonalizado; onFechar: () => void }) {
  const router = useRouter();
  const [nome, setNome] = useState(linha.nome);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function salvar() {
    setSalvando(true); setErro(null);
    try {
      const r = await fetch(`/api/financeiro/relatorios/personalizados/${linha.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(d.erro ?? "Não foi possível renomear. Tente de novo."); return; }
      toast(MSG_PERSONALIZADO.renomeado);
      onFechar();
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setSalvando(false); }
  }
  return (
    <Modal aberto onFechar={onFechar} titulo="Renomear relatório" tamanho="sm">
      <div className="space-y-4">
        <FormField label="Nome" required error={erro ?? undefined}>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={NOME_MAX} aria-label="Nome" data-renomear-nome />
        </FormField>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button variant="secondary" onClick={onFechar} disabled={salvando}>Cancelar</Button>
          <Button onClick={salvar} loading={salvando} disabled={!nome.trim()} data-renomear-salvar>Salvar</Button>
        </div>
      </div>
    </Modal>
  );
}

/** A aba Personalizados: cada salvo abre a tela do relatório com os filtros; o menu tem renomear, filtros e excluir */
export function ListaPersonalizados({ linhas, grupos, somenteLeitura }: { linhas: LinhaPersonalizado[]; grupos: GrupoRelatorios[]; somenteLeitura: boolean }) {
  const router = useRouter();
  const [renomear, setRenomear] = useState<LinhaPersonalizado | null>(null);

  async function excluir(l: LinhaPersonalizado) {
    if (!(await confirmar({ titulo: "Excluir relatório personalizado", mensagem: MSG_PERSONALIZADO.excluirPergunta, confirmarTexto: "Excluir", perigo: true }))) return;
    try {
      const r = await fetch(`/api/financeiro/relatorios/personalizados/${l.id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível excluir. Tente de novo.", "erro"); return; }
      toast(MSG_PERSONALIZADO.excluido);
      router.refresh();
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
  }

  function alterarFiltros(l: LinhaPersonalizado) {
    router.push(hrefPersonalizar(l.url, { relatorioId: l.relatorioId, nome: l.nome, periodoAtual: l.periodoAtual, id: l.id }));
  }

  if (linhas.length === 0) {
    return <p className="px-2 py-10 text-center text-sm text-ink-muted" data-personalizados-vazio>{MSG_PERSONALIZADO.vazio}</p>;
  }
  return (
    <>
      <ul className="mt-4 rounded-card border border-surface-border" data-lista-personalizados>
        {linhas.map((l) => {
          const base = acharRelatorio(grupos, l.relatorioId);
          return (
            <li key={l.id} className="flex items-start gap-3 px-4 py-3 border-t border-surface-border first:border-t-0" data-personalizado={l.id}>
              <div className="min-w-0 flex-1">
                <Link href={l.url} className="font-medium text-ink hover:text-acento hover:underline underline-offset-2" data-abrir-personalizado={l.id}>{l.nome}</Link>
                <p className="text-sm text-ink-muted mt-0.5">
                  {l.relatorioNome}{base && base.grupo !== l.relatorioNome ? ` · ${base.grupo}` : ""} · {l.periodoAtual ? "período atual" : "período salvo"}
                  {l.criadoPor ? ` · por ${l.criadoPor}` : ""} · {dataBr(l.atualizadoEm)}
                </p>
              </div>
              {l.podeAlterar && !somenteLeitura && (
                <MenuAcoes>
                  {(fechar) => (
                    <>
                      <ItemMenu icone={Pencil} onClick={() => { fechar(); setRenomear(l); }} id="renomear">Renomear</ItemMenu>
                      <ItemMenu icone={SlidersHorizontal} onClick={() => { fechar(); alterarFiltros(l); }} id="filtros">Editar os filtros</ItemMenu>
                      <ItemMenu icone={Trash2} onClick={() => { fechar(); void excluir(l); }} perigo id="excluir">Excluir</ItemMenu>
                    </>
                  )}
                </MenuAcoes>
              )}
            </li>
          );
        })}
      </ul>
      {renomear && <RenomearModal linha={renomear} onFechar={() => setRenomear(null)} />}
    </>
  );
}
