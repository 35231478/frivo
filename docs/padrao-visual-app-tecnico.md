# App do técnico: padrão visual

Decisão do Edione no PR B (#400). O **Meu dia** é o piloto. Aprovado pelo print, o mesmo padrão desce para
**OS, Equipamento, Agenda e Chat**, uma tela por PR.

O objetivo: o app deixa de ter "cara de IA" (saudação, frases explicando, pílulas coloridas, cartões dentro de
cartões, ícones de enfeite) e passa a ter cara de ferramenta de trabalho. Lista densa, rótulo e número, cor só
para estado.

## As 8 regras

1. **Texto: rótulo e número, sem frase com verbo.**
   - Exceções: erro e bloqueio (ex.: "Aguardando pedido do cliente: o escritório precisa informar o pedido
     antes do início"; a trava do checklist do veículo).
   - Sem saudação ("Bom dia, Nome") e sem frase de resumo ("3 OS para hoje, na ordem do horário").
   - Cabeçalho do Meu dia: data curta (`Sex, 4 dez`) e contador (`3 OS, 1 concluída`), com a barra de progresso.
   - "Atualizado às 10:00" e "Atualizar" ficam numa linha discreta.
2. **Objeto repetido é LINHA de lista, não cartão.**
   - Uma linha por item, dentro de uma única caixa com divisórias.
   - Na OS do dia:
     - o horário fica à esquerda;
     - o cliente ocupa uma linha;
     - o endereço ocupa outra linha (a unidade abre essa linha, em negrito);
     - depois vêm o serviço e os equipamentos;
     - por último, o estado com o nº da OS à direita.
   - O estado é uma **barra fina à esquerda** (exceção registrada em `docs/design-system.md`).
   - O item atual ou próximo se destaca pelo **peso** do texto, sem moldura grossa.
   - A ação de cada linha é um **ícone de 44 px** na própria linha ("Como chegar", "Câmera"), não um rodapé de
     cartão.
   - Meta: caber pelo menos 4 OS inteiras em 390x844 sem rolar.
3. **Cor só para estado.**
   - Sem pílulas: o estado é a barra lateral ou um ponto de cor, com o rótulo em texto simples.
   - Contagens viram texto ("1 equip.", "2 materiais").
   - Uma cor de destaque só, a do Frivo (`acento`), reservada para a ação principal da tela ("Cheguei",
     "Ativar").
4. **Menos caixas: cartão só para o que é objeto.**
   - Ações rápidas são uma barra única dividida, não blocos separados (`BARRA_ATALHOS` em
     `components/tecnico/atalho-dia.ts`).
   - Valor com rótulo curto: "R$ 135,00 a receber".
5. **Ícone só onde é botão.** Sai o ícone decorativo (o sol da data, o pin do endereço, o relógio do prazo).
   O nome do botão de ícone vai no `aria-label`.
6. **Pontuação: sem cadeias de "·" e sem travessão em nome e endereço.**
   - Separar por linha ou por peso.
   - O travessão do endereço vira vírgula (`semTravessao`).
7. **Faixa de aviso é uma linha só: rótulo curto e o botão.**
   - Ex.: "Notificações desligadas" com o botão "Ativar".
   - O porquê vai para a tela própria (Perfil › Avisos).
8. **Vocabulário do ofício na frente, onde couber:** tipo de serviço (Preventiva, Corretiva, PMOC), TAG,
   ambiente. Nunca inventar dado: sem tipo cadastrado, usa o título da OS.

**Rótulo de grupo** ("Meu dinheiro", "Hoje") em texto normal com peso (`TITULO_GRUPO`), sem maiúsculas
gritadas.

## Estados da linha (Meu dia)

| Estado | Barra | Rótulo |
|---|---|---|
| A fazer | cinza (`surface-border`) | A fazer |
| Em deslocamento | índigo (`deslocamento`, o mesmo do painel do gestor) | Em deslocamento |
| No local / em andamento / pausada | âmbar (`atencao`) | No local, Em andamento, Pausada |
| Concluída | verde (`success-600`) | Concluída |
| Atrasada | vermelho (`atrasado`) | o estado (A fazer, Em andamento…) e "Atrasada N dias" |
| Cancelada | cinza claro (`surface-linha`) | Cancelada |

"Atrasada" segue a regra única do sistema: o prazo **definido pelo escritório** já passou
(`lib/os/prazo-execucao`, `prazoParaOTecnico`). Nunca é um palpite pelo horário.

## Onde está

- Regras puras: `lib/tecnico/linha-os.ts`
  - `dataCurtaBR`, `contadorDoDia`, `estadoDaLinha`, `semTravessao`, `textoEquipamentos`
  - testes em `tests/unit/linha-os.test.ts`
- Linha: `LinhaOs` em `components/tecnico/meu-dia.tsx`
- Ícone de ação: `ACAO_ICONE` em `components/tecnico/rota.tsx`
- Barra de atalhos: `BARRA_ATALHOS` / `ATALHO_DIA` em `components/tecnico/atalho-dia.ts`
- Grade e tipografia: `components/tecnico/grade.tsx`

## Próximas telas (PRs seguintes, não agora)

- OS
- Equipamento
- Agenda (hoje ainda usa `CartaoAtividade`)
- Chat

Cada uma entra com prints antes/depois em 390 px e 768 px. Se usar a barra lateral, registra a exceção em
`docs/design-system.md` e no teste de design.
