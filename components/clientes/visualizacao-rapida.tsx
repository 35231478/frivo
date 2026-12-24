"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PanelRightOpen, Phone, MessageCircle, Mail, MapPin, ClipboardList, FileCheck, AlertTriangle } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { CopiarDocumento } from "@/components/clientes/copiar-documento";
import { telefoneDaLista } from "@/lib/clientes/lista";
import { hrefOsDoCliente } from "@/lib/navegacao/links-os";
import type { LadoAPagar } from "@/lib/clientes/cabecalho";
import { cn, formatarMoeda } from "@/lib/utils";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";
import { PrimeiraVez, ErroAoCarregar } from "@/components/ui/sem-dado";

interface ResumoCliente {
  id: string; nome: string; nomeFantasia: string | null; cpfCnpj: string | null; ativo: boolean;
  contatos: { id: string; nome: string; cargo: string | null; telefone: string | null; whatsapp: string | null; email: string | null; principal: boolean }[];
  totalContatos: number;
  locais: { id: string; nome: string; cidade: string | null; estado: string | null; principal: boolean }[];
  totalLocais: number;
  osEmAberto: number | null;
  contratosAtivos: number | null;
  etiquetas?: string[];
  aPagar?: LadoAPagar | null;
  financeiro: { emAtraso: boolean; valorEmAtraso?: number; totalProximos30Dias?: number };
}

/**
 * Visualização rápida do cliente na lista: abre numa gaveta, sem sair da lista, com os contatos, os locais, as OS
 * em aberto, os contratos ativos e o aviso de inadimplência. Cada parte só aparece para quem a vê (a rota
 * /api/clientes/[id]/resumo decide). A ficha completa continua a um clique.
 */
export function VisualizacaoRapidaCliente({ id, nome }: { id: string; nome: string }) {
  const [aberto, setAberto] = useState(false);
  const [resumo, setResumo] = useState<ResumoCliente | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const { pode } = usePermissoes();
  const podeEditar = pode("clientes", "editar");

  useEffect(() => {
    if (!aberto || resumo) return;
    let vivo = true;
    setErro(false);
    fetch(`/api/clientes/${id}/resumo`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: ResumoCliente) => { if (vivo) setResumo(d); })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [aberto, resumo, id, tentativa]);

  const ficha = `/clientes/${id}`;
  return (
    <>
      <button
        type="button" onClick={() => setAberto(true)} data-visualizacao-rapida={id}
        aria-label={`Visualização rápida de ${nome}`} title="Visualização rápida"
        className={cn(ALVO_TOQUE, "p-1.5 rounded text-ink-muted hover:text-primary-600 hover:bg-primary-50 transition-colors")}
      >
        <PanelRightOpen className="w-4 h-4" aria-hidden />
      </button>
      <Drawer
        aberto={aberto} onFechar={() => setAberto(false)} titulo={resumo ? (nomeExibido(resumo)) : nome}
        largura="w-full sm:max-w-md"
        rodape={
          <div className="flex items-center justify-end gap-2 w-full">
            {podeEditar && <Link href={`${ficha}/editar`} className="btn-secondary" data-rapida-editar>Editar</Link>}
            <Link href={ficha} className="btn-primary" data-rapida-ficha>Abrir ficha</Link>
          </div>
        }
      >
        <div className="space-y-5 text-sm" data-resumo-cliente={id}>
          {erro && <ErroAoCarregar compacto oque="o resumo" onTentar={() => setTentativa((n) => n + 1)} />}
          {!resumo && !erro && <p className="text-ink-muted" aria-live="polite">Carregando…</p>}
          {resumo && <Conteudo r={resumo} ficha={ficha} />}
        </div>
      </Drawer>
    </>
  );
}

function Conteudo({ r, ficha }: { r: ResumoCliente; ficha: string }) {
  const titulo = "text-[11px] font-bold uppercase tracking-wide text-ink-muted mb-2";
  return (
    <>
      <section className="space-y-1">
        {r.nomeFantasia && <p className="text-ink-muted">{r.nome}</p>}
        <CopiarDocumento documento={r.cpfCnpj} />
        {!!r.etiquetas?.length && <p className="text-ink-muted" data-rapida-etiquetas>{r.etiquetas.length === 2 ? "Cliente e fornecedor" : r.etiquetas[0]}</p>}
        {!r.ativo && <p><span className="text-[10px] font-bold bg-surface-linha text-ink-muted px-2 py-0.5 rounded-full">Inativo</span></p>}
      </section>

      {r.financeiro.emAtraso && (
        <p className="flex items-center gap-2 rounded-lg bg-atrasado-claro text-atrasado-texto px-3 py-2 font-semibold" data-rapida-inadimplente>
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
          Inadimplente{r.financeiro.valorEmAtraso != null ? `: ${formatarMoeda(r.financeiro.valorEmAtraso)} vencido` : ""}
        </p>
      )}

      {/* O que se deve ao mesmo cadastro (também fornecedor), à parte do a receber */}
      {r.aPagar && (r.aPagar.vencido > 0 || r.aPagar.proximos30Dias > 0) && (
        <Link href={`/financeiro/contas-pagar?fornecedorId=${r.aPagar.fornecedorId}&periodo=todos`} className="block rounded-lg border border-surface-border px-3 py-2 hover:border-primary-300" data-rapida-a-pagar>
          <span className="block text-ink-muted text-xs">A pagar</span>
          {r.aPagar.vencido > 0 && <span className="block font-semibold text-ink tabular-nums">{formatarMoeda(r.aPagar.vencido)} vencido</span>}
          {r.aPagar.proximos30Dias > 0 && <span className="block text-ink tabular-nums">{formatarMoeda(r.aPagar.proximos30Dias)} em 30 dias</span>}
        </Link>
      )}

      {(r.osEmAberto != null || r.contratosAtivos != null) && (
        <section className="grid grid-cols-2 gap-2">
          {r.osEmAberto != null && (
            <Link href={hrefOsDoCliente(r.id, { abertas: true })} className="rounded-lg border border-surface-border px-3 py-2 hover:border-primary-300" data-rapida-os>
              <span className="flex items-center gap-1.5 text-ink-muted text-xs"><ClipboardList className="w-3.5 h-3.5" aria-hidden /> OS em aberto</span>
              <span className="text-lg font-bold text-ink tabular-nums">{r.osEmAberto}</span>
            </Link>
          )}
          {r.contratosAtivos != null && (
            <Link href={`/contratos?clienteId=${r.id}&status=TODOS`} className="rounded-lg border border-surface-border px-3 py-2 hover:border-primary-300" data-rapida-contratos>
              <span className="flex items-center gap-1.5 text-ink-muted text-xs"><FileCheck className="w-3.5 h-3.5" aria-hidden /> Contratos ativos</span>
              <span className="text-lg font-bold text-ink tabular-nums">{r.contratosAtivos}</span>
            </Link>
          )}
        </section>
      )}

      <section data-rapida-contatos>
        <h3 className={titulo}>Contatos</h3>
        {r.contatos.length === 0 ? <PrimeiraVez compacto frase="Nenhum contato cadastrado." /> : (
          <ul className="space-y-2">
            {r.contatos.map((c) => {
              const fone = telefoneDaLista(c, {});
              return (
                <li key={c.id} className="rounded-lg border border-surface-border px-3 py-2">
                  <p className="font-semibold text-ink">{c.nome}{c.principal && <span className="ml-1.5 text-[10px] font-bold text-primary-700">Principal</span>}</p>
                  {c.cargo && <p className="text-xs text-ink-muted">{c.cargo}</p>}
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                    {fone && (
                      <a href={fone.href} target={fone.whatsapp ? "_blank" : undefined} rel={fone.whatsapp ? "noopener noreferrer" : undefined} className="inline-flex items-center gap-1 text-primary-600 hover:underline">
                        {fone.whatsapp ? <MessageCircle className="w-3.5 h-3.5" aria-hidden /> : <Phone className="w-3.5 h-3.5" aria-hidden />} {fone.texto}
                      </a>
                    )}
                    {c.email && <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1 text-primary-600 hover:underline break-all"><Mail className="w-3.5 h-3.5" aria-hidden /> {c.email}</a>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {r.totalContatos > r.contatos.length && <Link href={ficha} className="mt-2 inline-block text-xs font-semibold text-primary-600 hover:underline">Ver os {r.totalContatos} contatos na ficha</Link>}
      </section>

      <section data-rapida-locais>
        <h3 className={titulo}>Locais</h3>
        {r.locais.length === 0 ? <PrimeiraVez compacto frase="Nenhum local cadastrado." /> : (
          <ul className="space-y-1.5">
            {r.locais.map((l) => (
              <li key={l.id} className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 mt-0.5 text-ink-subtle shrink-0" aria-hidden />
                <span className="min-w-0">
                  <span className="text-ink">{l.nome}</span>
                  {(l.cidade || l.estado) && <span className="text-ink-muted"> · {[l.cidade, l.estado].filter(Boolean).join("/")}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {r.totalLocais > r.locais.length && <Link href={`${ficha}?aba=enderecos`} className="mt-2 inline-block text-xs font-semibold text-primary-600 hover:underline">Ver os {r.totalLocais} locais na ficha</Link>}
      </section>
    </>
  );
}
