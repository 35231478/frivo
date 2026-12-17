import { notFound } from "next/navigation";

/**
 * Endereço do portal que não existe (/portal/qualquer-coisa): o 404 do portal, dentro do menu (PC2-01).
 * As rotas que existem vêm antes desta (as fixas e as com [id] ganham da que pega tudo).
 */
export default function PortalEnderecoInexistente(): never {
  notFound();
}
