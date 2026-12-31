# Estoque — contagem pelo celular, às cegas, com conferência

🔵 **SQL aditivo e idempotente:** `prisma/sql/2027-03-26_estoque_contagem.sql` (rodar **antes do merge**).
- **Duas tabelas novas:** `contagens_estoque` e `contagem_estoque_itens`.
- **Nenhuma coluna nova em tabela existente**, nenhum enum, nenhuma linha alterada, nenhum perfil tocado.
- Conferido em `tests/unit/sql-estoque-contagem.test.ts`: duas vezes, igual ao Prisma, as chaves CASCADE/RESTRICT e só
  aditivo.

Até aqui o estoque só tinha o ajuste produto a produto (Lançar › Inventário). Agora a contagem inteira é uma tarefa:
alguém abre, outra pessoa conta pelo celular sem ver o saldo, e o gestor confere só as diferenças antes de virar ajuste.

## Permissões (novas, desligadas nos perfis gravados)

| Permissão | O que faz |
|---|---|
| **Estoque › Contar estoque** | Ser escolhido para contar; contar pelo celular (às cegas: nunca recebe saldo nem custo), incluir produto fora da lista, concluir. Não tira o técnico do app (é tarefa de campo). |
| **Estoque › Aprovar contagem** | Abrir a contagem, ver todas, ver a conferência (com saldo, diferença e valor), aprovar (tudo ou item a item), pedir recontagem, cancelar. |

O administrador tem as duas. Nenhum perfil gravado ganha nada: o dono liga em Configurações › Perfis de acesso.
Tudo filtrado pela empresa (outra empresa recebe 404).

## O caminho

1. **Nova contagem** (Estoque › Contagens): local (**Almoxarifado** ou um **Veículo**), **categoria** (opcional) e
   **quem vai contar** (só aparece quem tem Estoque › Contar). Entram os produtos ativos que controlam estoque.
2. **Contar** (celular): busca por nome ou código, ou **lê o código de barras pela câmera**; digita a quantidade e
   **Próximo** leva ao próximo não contado. Cada item é gravado na hora; **sem sinal**, fica na fila do aparelho e sobe
   sozinho quando o sinal volta (a fila mostra "N a enviar"). Pode parar e continuar depois. Produto que não estava na
   lista: busca e **Incluir**. **Concluir** avisa quantos ficaram sem contar.
3. **Conferência** (gestor): o resumo (contados, sem diferença, sobras e faltas com valor, diferença líquida) e **só as
   diferenças** (sistema × contado, diferença e valor pelo custo médio, o mesmo da lista do estoque, CT-3). Os não contados ficam num bloco à
   parte.
4. **Decidir:** **Aprovar tudo**, ou marcar itens e **Aprovar** / **Recontar**. Recontar devolve a contagem para quem
   conta, só com os itens marcados (inclusive os não contados). Quando não sobra diferença pendente, a contagem fica
   **Aprovada**.
5. **Aprovado vira movimentação**: AJUSTE de origem **Inventário** no razão, com `ref_id` = a contagem, o usuário que
   aprovou e a observação "Contagem CNT-N · contou X · aprovou Y". O item guarda quem contou, quem aprovou e quando.
6. **Cancelar** (com motivo) a qualquer momento antes de aprovada.

As situações: **Contando** → **Para conferir** → **Aprovada**, ou **Cancelada**. A lista mostra a situação, quem conta,
o progresso (contados/itens) e "Recontar N" quando há recontagem pedida.

## As regras que importam

- **Às cegas:** a tela e a API de contar não mandam saldo, custo nem diferença (o teste confere o JSON inteiro).
- **O saldo do sistema é o da hora da contagem:** o `saldo_apos` do último movimento do razão até o momento em que o item
  foi contado (a hora do aparelho, se cabe entre a abertura e agora). Contar na fila, sem sinal, não distorce.
- **A diferença aprovada entra sobre o saldo de agora** (operação nova `DIFERENCA_CONTAGEM` em `lib/estoque/regras`):
  o que entrou e saiu entre a contagem e a aprovação continua valendo. Ex.: contado 7,5 kg com o sistema em 10 → −2,5;
  entraram 5 kg depois → o saldo vai de 15 para 12,5.
- **O mesmo produto em duas contagens abertas do mesmo local:** o ajuste já aprovado numa entra no saldo do sistema da
  outra (na conferência e na aprovação). Ex.: sistema em 10 e as duas contam 8 → a primeira lança −2 e a segunda fica
  sem diferença.
- **Fila do celular:** o mesmo item reenviado não duplica (um item por produto na contagem); o que chega atrasado (contado
  antes do que já está gravado) não sobrescreve o mais novo.
- **Veículo:** só entra em Novo inventário com **Controlar estoque do veículo** ligado. Desligado, a contagem do veículo
  trocaria o saldo da empresa pelo do veículo.
- **Primeira contagem do veículo:** compara com o que estava registrado nele (carregado menos usado).
  - Depósito já contado: o achado a mais soma ao saldo da empresa. Ex.: Depósito com 2,592 kg e veículo com 5,5 kg dão
    8,092 kg na empresa, e o Depósito não fica negativo.
  - Depósito ainda sem contagem: o contado vira a base, e a conta é refeita quando o Depósito for contado. O resultado é
    o mesmo em qualquer ordem.
- **Não contado = fora do ajuste.** Item sem diferença não gera movimento.
- Trava por contagem (`pg_advisory_xact_lock`): contar, concluir, decidir e cancelar não correm juntos.

## Prints

Não gerados nesta leva (sem app rodando com dados fictícios no ambiente). Telas: `/estoque/contagens`,
`/estoque/contagens/<id>/contar` (celular) e `/estoque/contagens/<id>` (conferência).

## Testes

- `estoque-contagem-pg` (PostgreSQL real): permissões; abrir (categoria, numeração, local); às cegas; a fila (reenvio,
  atrasado, incluir); o saldo da hora da contagem; conferência com valores; aprovar item a item e tudo (ajuste sobre o
  saldo de agora, a observação, razão = cache); recontagem; cancelar; outra empresa.
- `estoque-contagem` (puro): a fila do aparelho, a busca, o próximo a contar, a conta da conferência.
- `estoque-contagem-ui` (DOM real): a tela de contar às cegas, Próximo, a fila sem sinal que sobrevive a reabrir e sobe com o sinal, incluir e concluir.
- `sql-estoque-contagem`: o SQL.

## Decisão de 31/12/2026

Aprovada pelo Edione (#2457): na primeira contagem do veículo, o que passa do registrado soma ao saldo da empresa. O
veículo só é contado com o controle dele ligado.

- **Atenção:** a empresa que contou o material dos veículos junto com o do Depósito verá sobra na primeira contagem do
  veículo. A sobra aparece na conferência, antes de aprovar.
- **Inventário de veículo contado e ainda não aprovado na publicação:** guarda a quantidade esperada antiga. Pedir
  recontagem antes de aprovar.
