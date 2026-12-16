# Varredura de cliques de Orçamentos (11/12/2026)

Cada botão, menu, aba e o link público de Orçamentos, clicados de verdade no `next dev` com o banco de demonstração
(Polar Climatização, dados fictícios), em 1366 e, no link público, em 390 (celular, sem login). Um script clicou em
cada botão e link visível, um por vez, recarregando entre um e outro, e anotou: o que mudou (endereço, janela, lista)
e qualquer resposta de erro (400 ou mais), erro de página ou erro no console. As ações que mudam dados foram feitas
uma a uma, com conferência no banco.

Comparação com o Field: as tabelas de `cliques-orcamentos.md` (partes 18a a 18e). Aqui fica só o que a varredura
conferiu e o que ela achou.

## Resultado

Nenhum clique deu erro de servidor, de página ou de console. Achados e o que foi feito:

| Onde | Achado | O que foi feito |
|---|---|---|
| Busca de clientes (`components/ui/cliente-combobox.tsx`, usada também no Contratante) | Com texto sem número ("Hotel"), achava todo cliente com CNPJ, porque "contém vazio" é sempre verdadeiro | Corrigido no #782: compara o documento só quando a busca tem número |
| Linha do tempo do orçamento | Os eventos novos "Marcadores alterados" e "Contratante alterado" ficavam com o ícone genérico | Corrigido no #782: ícones próprios |
| Contratante | A busca mostrava o próprio cliente do orçamento (o servidor já recusava) | Corrigido no #782: a busca esconde o próprio cliente |
| Cartões do período e "Totais do período" | Não seguem os chips (com "Marcadores: Urgente", a lista mostra 1 e os cartões, 6) | Mantido: é a regra da casa ("busca e demais filtros mexem só na lista"); o Field não tem esses cartões |

## Conferido e funcionando

### Lista
- Alto da lista: Exportar Excel, Colunas, Atualizar e Novo orçamento.
- Chips: Situações, Moeda, Cliente, Criado por e, no #782, Marcadores e Contratante.
- Período: ‹, › e o mês. O › leva ao mês seguinte; antes parecia não fazer nada, mas era só o tempo de compilação do `next dev`.
- Mais filtros e os cinco cartões, que filtram ao clicar.
- Ordenação por Código, Nome, Cliente, Status, Valor e Criado.
- Na linha: abrir, Baixar PDF, Enviar por e-mail e WhatsApp, e Cancelar.
- Embaixo: Recolher os totais e a paginação.

### Orçamento aberto
Conferido no rascunho, no vencido e no aprovado.
- **Topo:**
  - lápis;
  - Reabrir: testado de verdade, Recusado volta a Rascunho e o evento entra na linha do tempo;
  - Mais ações: Editar (apagado com o motivo fora do rascunho), Gerar PDF, Abrir o link do cliente e Cancelar;
  - X e as seis abas.
- **Compartilhar:**
  - Enviar por e-mail;
  - WhatsApp: testado de verdade, marca como Enviado e grava "Link copiado";
  - Copiar link, Gerar PDF e Editar;
  - Cliente aprovou;
  - no vencido, só o PDF e o Voltar para rascunho.
- **Geral:** Trocar vendedor, Documento do cliente, Gerar obra, Gerar contrato (abre `/contratos/novo` com o orçamento), Solicitar compra de material e o link da OS.
- **Itens:**
  - o lápis da linha no rascunho; travado, com o motivo, fora dele;
  - no #779: Adicionar despesa, editar (quantidade 2 para 3, total de 1.060 para 1.145) e Remover despesa (pergunta antes; total volta a 890), conferidos no banco.
- **Anexos:** Enviar arquivo, testado com um PDF fictício: grava, aparece na lista e a aba passa a 1.
- **Ordem de serviço e Cobrança:** Abrir OS e Abrir fatura no aprovado. No rascunho não há botão, porque o orçamento ainda não foi aprovado.

### Página de criação
Os 38 botões e links de `/orcamentos/novo` (Voltar, Cancelar, ajudas, linhas em branco, sugestões de "Não incluso", R$/% do desconto) funcionam sem erro.

### Link público
Visto no celular (390 px), sem login.
- **Aguardando resposta:** Imprimir / PDF, Aprovar proposta e Recusar.
- **Recusar:** testado de verdade, com nome e um motivo rápido. Grava Recusado e o evento "Recusado pelo cliente — nome: motivo". A página passa a mostrar "Proposta recusada em ...", legível no celular.
- **Vencido ou aprovado:** só Imprimir / PDF.

## Como repetir

Os scripts ficam fora do repositório, porque entram com a conta de demonstração. O roteiro:
1. Subir o `next dev` com o banco de demonstração (ver `passagem.md`).
2. Para cada tela, listar os botões e links visíveis e clicar em um por vez, recarregando entre cliques. Limpe o `localStorage` antes de cada clique, porque a lista lembra o último filtro.
3. Anotar as respostas 400 ou mais, os erros de página e os erros de console.
4. Fazer as ações que mudam dados uma a uma e conferir no banco.
