"use client";

import Link from "next/link";
import { Pencil } from "lucide-react";
import { LogoUpload } from "@/components/forms/logo-upload";
import { EtiquetasCliente } from "@/components/clientes/etiquetas-cliente";
import { formatarCpfCnpj } from "@/lib/utils";

/**
 * O bloco "Dados do cliente" da Geral, como no Field: a imagem (Trocar e Excluir gravam na hora), as etiquetas (gravam
 * na hora), o nome, o CPF/CNPJ e as observações. No Field os campos se editam ali mesmo; no Frivo o lápis abre "Editar" no mesmo painel, porque o
 * cadastro completo confere o CNPJ, a inscrição estadual e o endereço juntos (docs/os-field/cliques-cadastros.md).
 */
export function DadosDoClienteField({ cliente, podeEditar, editarHref }: {
  cliente: { id: string; nome: string; nomeFantasia?: string | null; cpfCnpj?: string | null; observacoes?: string | null; logo?: string | null; etiquetas?: string[] | null };
  podeEditar: boolean;
  editarHref: string | null;
}) {
  const nome = cliente.nomeFantasia || cliente.nome;
  const obs = cliente.observacoes?.trim();
  return (
    <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5 space-y-4" data-dados-cliente-field>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink">Dados do cliente</h2>
        {editarHref && (
          <Link href={editarHref} className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-primary-200 text-primary-700 text-xs font-semibold hover:bg-primary-50" data-editar-dados-cliente title="Editar o cadastro do cliente">
            <Pencil className="w-3.5 h-3.5" aria-hidden /> Editar
          </Link>
        )}
      </div>
      {podeEditar ? <LogoUpload clienteId={cliente.id} logoInicial={cliente.logo ?? null} /> : cliente.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cliente.logo} alt={`Imagem de ${nome}`} className="w-20 h-20 object-contain rounded-lg border border-surface-border bg-white p-1" />
      ) : null}
      {/* Etiquetas, como no Field: entre a imagem e o nome; gravam na hora */}
      <EtiquetasCliente clienteId={cliente.id} iniciais={cliente.etiquetas ?? []} podeEditar={podeEditar} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Nome" valor={nome} dado="nome" />
        <Campo rotulo="CPF/CNPJ" valor={cliente.cpfCnpj ? formatarCpfCnpj(cliente.cpfCnpj) : ""} dado="documento" />
      </div>
      <Campo rotulo="Observações" valor={obs ?? ""} dado="observacoes" multilinha />
    </section>
  );
}

function Campo({ rotulo, valor, dado, multilinha }: { rotulo: string; valor: string; dado: string; multilinha?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-ink-muted mb-1">{rotulo}</p>
      <p className={`rounded-lg border border-surface-border bg-surface-page px-3 py-2 text-sm text-ink break-words ${multilinha ? "min-h-[4.5rem] whitespace-pre-wrap" : ""}`} data-campo-cliente={dado}>
        {valor || <span className="text-ink-subtle">—</span>}
      </p>
    </div>
  );
}
