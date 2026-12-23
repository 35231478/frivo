"use client";

import { LogoUpload } from "@/components/forms/logo-upload";
import { MarcadoresOs, type Marcador } from "@/components/os/ficha/marcadores-os";
import { formatarCpfCnpj, formatarTelefone } from "@/lib/utils";

/**
 * O bloco "Dados do cliente" da Geral, como no Field: a imagem (Trocar e Excluir gravam na hora), os marcadores (gravam
 * na hora), o nome, o CPF/CNPJ, o telefone, o celular e o e-mail do próprio cadastro (IN-10) e as observações.
 * O resto se edita pelo "Editar" do cabeçalho (IN-11: um só), porque o cadastro completo confere o CNPJ, a inscrição
 * estadual e o endereço juntos (docs/os-field/cliques-cadastros.md).
 */
export function DadosDoClienteField({ cliente, podeEditar }: {
  cliente: {
    id: string; nome: string; nomeFantasia?: string | null; cpfCnpj?: string | null; observacoes?: string | null; logo?: string | null; marcadores?: { marcador: Marcador }[] | null;
    telefone?: string | null; celular?: string | null; email?: string | null;
  };
  podeEditar: boolean;
}) {
  const nome = cliente.nomeFantasia || cliente.nome;
  const obs = cliente.observacoes?.trim();
  return (
    <section className="rounded-card border border-surface-border bg-white p-4 sm:p-5 space-y-4" data-dados-cliente-field>
      <h2 className="text-sm font-semibold text-ink">Dados do cliente</h2>
      {podeEditar ? <LogoUpload clienteId={cliente.id} logoInicial={cliente.logo ?? null} /> : cliente.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cliente.logo} alt={`Imagem de ${nome}`} className="w-20 h-20 object-contain rounded-lg border border-surface-border bg-white p-1" />
      ) : null}
      {/* Os marcadores, como as etiquetas do Field: entre a imagem e o nome; gravam na hora */}
      <MarcadoresOs osId={null} rota={`/api/clientes/${cliente.id}/marcadores`} iniciais={(cliente.marcadores ?? []).map((v) => v.marcador)} podeEditar={podeEditar} className="" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo rotulo="Nome" valor={nome} dado="nome" />
        <Campo rotulo="CPF/CNPJ" valor={cliente.cpfCnpj ? formatarCpfCnpj(cliente.cpfCnpj) : ""} dado="documento" />
      </div>
      <div className="grid gap-4 sm:grid-cols-4" data-contato-do-cadastro>
        <Campo rotulo="Telefone" valor={telefoneDaTela(cliente.telefone)} dado="telefone" />
        <Campo rotulo="Celular" valor={telefoneDaTela(cliente.celular)} dado="celular" />
        <Campo rotulo="E-mail" valor={cliente.email?.trim() ?? ""} dado="email" className="sm:col-span-2" />
      </div>
      <Campo rotulo="Observações" valor={obs ?? ""} dado="observacoes" multilinha />
    </section>
  );
}

function Campo({ rotulo, valor, dado, multilinha, className }: { rotulo: string; valor: string; dado: string; multilinha?: boolean; className?: string }) {
  return (
    <div className={`min-w-0 ${className ?? ""}`}>
      <p className="text-xs font-medium text-ink-muted mb-1">{rotulo}</p>
      <p className={`rounded-lg border border-surface-border bg-surface-page px-3 py-2 text-sm text-ink break-words ${multilinha ? "min-h-[4.5rem] whitespace-pre-wrap" : ""}`} data-campo-cliente={dado}>
        {valor || <span className="text-ink-subtle">—</span>}
      </p>
    </div>
  );
}

/** O número como a tela mostra: com DDD formatado quando tem 10 ou 11 dígitos; senão, como foi gravado */
function telefoneDaTela(v: string | null | undefined): string {
  const t = (v ?? "").trim();
  const d = t.replace(/\D/g, "");
  return d.length === 10 || d.length === 11 ? formatarTelefone(d) : t;
}
