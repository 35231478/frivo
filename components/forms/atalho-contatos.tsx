"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

const CLASSE = "inline-flex items-center gap-1 min-h-[44px] text-sm text-primary-600 hover:text-primary-700 mt-1";

/**
 * QA-26: o "Cadastrar contatos" do vazio das abas Portal e Comunicação. Na ficha em consulta (só leitura, dentro do
 * `fieldset disabled`) é um LINK para a edição já em Dados gerais › Contatos, porque o botão ficaria desativado;
 * na edição, troca para a aba Dados gerais e rola até os contatos.
 */
export function AtalhoCadastrarContatos({ onGerenciar, linkContatos }: { onGerenciar: () => void; linkContatos?: string }) {
  if (linkContatos) {
    return (
      <Link href={linkContatos} className={CLASSE} data-atalho-contatos="editar">
        Cadastrar contatos <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    );
  }
  return (
    <button type="button" onClick={onGerenciar} className={CLASSE} data-atalho-contatos="aba">
      Cadastrar contatos <ArrowRight className="w-3.5 h-3.5" />
    </button>
  );
}
