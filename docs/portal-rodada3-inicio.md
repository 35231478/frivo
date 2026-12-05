# Portal do cliente, rodada 3, PR 1: Início e Chamados

Aprovado pelo Edione em 04/12/2026. Itens 1, 2, 3 e 7 da rodada (o 7 nas telas tocadas aqui).

## O que muda

### Início

Ordem, de cima para baixo. Bloco vazio não aparece.

1. **Aguardando você**: uma linha por pendência, com o valor e a ação à direita.
   - Orçamento ou proposta enviada e ainda válida: Aprovar, abre o link público.
   - Fatura (medição) para aprovar: Aprovar com "aprovar medições", Ver sem.
   - Faturas em aberto, somadas numa linha, com a mais próxima e o número de vencidas.
   - Serviço concluído para confirmar: Confirmar, abre o aceite.
   - Pedido de compra: o número de serviços sem pedido, Enviar.
   - Contrato perto do fim da vigência: só informa, sem ação.
2. **Em andamento**: só os chamados (os abertos pelo cliente e as corretivas).
3. **Próximas visitas**: só as visitas programadas (preventiva e PMOC), em execução e a reagendar primeiro.
4. **Documentos e PMOC** e **Equipamentos** que pedem atenção (o texto dos equipamentos fica para o PR 3).

### Chamados

- Abas: Chamados em aberto, Visitas programadas, Concluídos, Todos. Abre na primeira com algo.
- Título da linha: o serviço (tipo das atividades; sem atividade, o tipo do problema; sem os dois, a descrição).
- Abaixo: a unidade e o equipamento, ou "8 equip." quando a visita cobre vários.
- O número da OS ou do chamado fica à direita, em fonte menor.
- Estado com o ponto de cor do padrão visual, sem pílula.
- A visita que passou da data aparece como "A reagendar" em âmbar, nunca o vermelho de atrasada.

### Página do chamado

- Título: o serviço.
- Apoio: onde, o número e a abertura.
- Estado: o ponto de cor.
- A linha do tempo continua a de hoje e muda no PR 2.

## Decisões de produto

- **Chamado ou visita.** Cada OS é uma das duas, nunca as duas.
  - Visita: a recorrente do contrato, a do cronograma do PMOC, ou a lançada pelo escritório quando todas as atividades são de um tipo que a própria empresa usa na recorrência de contrato ou no cronograma do PMOC.
  - Chamado: o resto, incluindo tudo o que o cliente abre (portal, WhatsApp).
  - O tipo de OS não tem campo de natureza, então a classificação sai da configuração da empresa. Nada é fixo no código.
- **Quem vê o orçamento.** Com "ver valores", todos. Sem, só o orçamento endereçado ao contato, sem valor.
  - Não existe permissão de orçamento no portal.
- **Saiu do Início:**
  - os cartões de números;
  - a faixa de alertas;
  - o bloco Financeiro (a fatura em aberto foi para Aguardando você);
  - o aviso de aceite obrigatório (fica na tela de abrir chamado).
- **O título do chamado do cliente.** Antes do aceite, é o tipo do problema que ele escolheu.

## Pontas soltas (fora deste PR)

- Equipamentos no Início ainda usam a pílula "Atrasada": é o PR 3 (conformidade do PMOC).
- A página Agenda ainda usa "·" e travessão: não foi tocada aqui.
- A linha do tempo do chamado: PR 2.
- Os cabeçalhos da tabela no desktop estão em caixa alta. Vem do componente TabelaPro, que é usado no sistema todo.
- No celular, as abas de Chamados rolam na horizontal: "Concluídos" e "Todos" ficam fora da tela até rolar.
- O título "Aguardando você" está registrado como exceção no ratchet de despoluição ("você" é tom informal pela regra). É o texto pedido.

## SQL

Nenhum. O PR só lê o que já existe.

## Prints

Antes e depois, no celular (390) e no desktop (1366), em `docs/prints/portal-rodada3-inicio/`:

- `10-inicio`
- `11-chamados`
- `12-chamado`

Base: a Clínica Vitta da demo local.
