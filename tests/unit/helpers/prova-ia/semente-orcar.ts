/**
 * O que a prova do orçamento pela conversa precisa além da semente base: os serviços de climatização com e sem preço, o
 * kit de instalação com metros de linha, a tabela de preço do hospital e dois clientes parecidos. Tudo fictício.
 */
export async function semearOrcar(prisma: any) {
  await prisma.cliente.createMany({ data: [
    { id: "cj", empresaId: "e1", nome: "Clínica Dr. João Saúde Ltda", nomeFantasia: "Clínica do Dr. João", cpfCnpj: "12121212000112" },
    { id: "cv1", empresaId: "e1", nome: "Clínica Vida Norte", cpfCnpj: "13131313000113" },
    { id: "cv2", empresaId: "e1", nome: "Clínica Vida Sul", cpfCnpj: "14141414000114" },
  ] });
  await prisma.unidade.createMany({ data: [{ id: "unj", empresaId: "e1", clienteId: "cj", nome: "Consultórios" }] });
  const sv = (id: string, nome: string, valorPadrao: number | null, x = {}) => ({ id, empresaId: "e1", nome, valorPadrao, ...x });
  await prisma.servico.createMany({ data: [
    sv("s9", "Instalação de split hi-wall 9.000 BTU/h", 600), sv("s12", "Instalação de split hi-wall 12.000 BTU/h", 650, { descricao: "Inclui vácuo e teste" }), sv("s18", "Instalação de split hi-wall 18.000 BTU/h", 800),
    sv("sd", "Desinstalação de split hi-wall 12.000 BTU/h", 250), sv("sh", "Higienização de split hi-wall", 180), sv("sk", "Higienização de cassete", null), sv("sv", "Carga de fluido refrigerante", 0),
    sv("st", "Instalação de split 12.000 terceirizada", 300, { tipo: "TOMADO" }), { id: "sx", empresaId: "e2", nome: "Instalação de split hi-wall 12.000 BTU/h SIGILOSO", valorPadrao: 1 },
  ] });
  await prisma.produto.createMany({ data: [
    { id: "ptubo", empresaId: "e1", codigo: 21, nome: "Tubo de cobre 1/4 e 1/2", unidade: "m", valorPadrao: 45 },
    { id: "psup", empresaId: "e1", codigo: 22, nome: "Suporte para condensadora", unidade: "un", valorPadrao: 60 },
    { id: "pap", empresaId: "e1", codigo: 23, nome: "Split hi-wall inverter 12.000 BTU/h", unidade: "un", valorPadrao: 2300 },
  ] });
  await prisma.kitMaterial.create({ data: { id: "kit12", empresaId: "e1", nome: "Kit instalação 12.000", comprimentoPadrao: 3, valorMetroAdicional: 80, itens: { create: [{ produtoId: "ptubo", quantidade: 1, ordem: 1, escalaComprimento: true }, { produtoId: "psup", quantidade: 1, ordem: 2 }] } } });
  await prisma.servicoMaterial.create({ data: { servicoId: "s12", kitId: "kit12", quantidade: 1 } });
  await prisma.tabelaPreco.create({ data: { id: "tab1", empresaId: "e1", nome: "Hospitais", itens: { create: [{ servicoId: "sh", valorFixo: 150, valorFinal: 150 }] } } });
  await prisma.cliente.update({ where: { id: "c1" }, data: { tabelaPrecoId: "tab1" } });
}
