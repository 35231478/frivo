/** As conferências do cadastro na hora de gravar: as leituras saem juntas e a recusa continua a mesma, na mesma ordem */
import { expect, it } from "vitest";
import { categoriaParaGravar, validarRefEmpresa } from "@/lib/ref-empresa";

const banco = (existe: number, ativo: number) => {
  const abertas = { agora: 0, maximo: 0 };
  const lento = async <T,>(v: T) => { abertas.maximo = Math.max(abertas.maximo, ++abertas.agora); await new Promise((r) => setTimeout(r, 5)); abertas.agora--; return v; };
  const tabela = {
    count: ({ where }: any) => lento(where.ativo ? ativo : existe),
    findFirst: () => lento(existe ? { id: "c1", nome: "Serviços", tipo: "RECEITA", grupo: false } : null),
  };
  return { abertas, db: { categoriaFinanceira: tabela, fornecedor: tabela } as any };
};

it("existe, está ativa e o nome: as três leituras ao mesmo tempo", async () => {
  const { abertas, db } = banco(1, 1);
  expect(await categoriaParaGravar("c1", "e1", null, "RECEITA", db)).toMatchObject({ categoriaId: "c1", nome: "Serviços" });
  expect(abertas.maximo).toBe(3);
});

it("de outra empresa é dito antes de inativa", async () => {
  await expect(categoriaParaGravar("c1", "e1", null, "RECEITA", banco(0, 0).db)).rejects.toThrow("Categoria financeira: opção inválida. Escolha de novo.");
  await expect(categoriaParaGravar("c1", "e1", null, "RECEITA", banco(1, 0).db)).rejects.toThrow("Categoria financeira: opção inativa. Escolha uma ativa.");
});

it("a inativa que já estava no registro continua aceita, sem a segunda leitura", async () => {
  const { abertas, db } = banco(1, 0);
  await validarRefEmpresa("fornecedor", "f1", "e1", "Fornecedor", { novoAtivo: true, manter: ["f1"], db });
  expect(abertas.maximo).toBe(1);
});
