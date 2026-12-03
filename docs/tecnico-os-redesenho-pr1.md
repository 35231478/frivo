# App do técnico — tela da OS redesenhada (PR1 de 5)

**Sem mudança de banco.** Só tela: a OS foi reorganizada para caber numa mão e mostrar, a cada
momento, uma coisa a fazer. Nenhuma função foi retirada.

Plano aprovado (5 PRs): **PR1** topo, Detalhes, comentários, faixa única, botão principal, menu ⋯ ·
PR2 abas com contadores e busca · PR3 equipamento em etapas · PR4 tela Concluir · PR5 O que levar e
Meu dia.

## A tela da OS, de cima para baixo

1. **Topo enxuto** (`TopoOs`, `components/tecnico/os-moldura.tsx`): voltar ao Meu dia e o ícone de
   comentários com contador; cliente em destaque; "OS · tipo"; status, prazo e prioridade; o
   "O que fazer" em 2 linhas (tocar abre os Detalhes); uma fileira de ações grandes: **Rota · Ligar ·
   WhatsApp · Detalhes** (o que a empresa não libera não aparece).
2. **Detalhes** (folha que sobe de baixo): o problema completo, endereço, os dados de escritório
   (atividade, horário, unidade, orientação…), o registro da chegada/aviso ao cliente e o O que levar.
3. **Comentários** viram um ícone com contador no topo (destaque quando há novos do escritório) e a
   conversa abre numa folha, sem sair da OS.
4. **Uma faixa de aviso por vez** (`faixaDaOs`, `lib/tecnico/acao-os.ts`): visita não concluída >
   antes de chegar/pedido do cliente > esquecida em andamento > pausa > só leitura > gravações a
   enviar.
5. **Progresso "2 de 4"** com barra, acima da lista de equipamentos.
6. **Um botão principal fixo** acima da barra do app (`acaoPrincipalDaOs`): A caminho → Cheguei →
   Retomar (pausada) → Conferir N fotos → Próximo equipamento (com o nome) → Concluir.
7. **Menu ⋯** ao lado do botão: Concluir (quando o botão principal é outro), Pausar e Lançar despesa.
8. **Câmera rápida** flutuante, no canto da coluna, acima do botão principal.

## Decisões de produto

- **Antes do "Cheguei", a OS abre para leitura** (equipamentos, O que levar, detalhes) e a execução
  fica travada: o botão principal é "A caminho" (quando o aviso ao cliente está ligado) com
  "Cheguei" ao lado; sem o aviso, o principal é "Cheguei". Antes o técnico via só o card.
- **Concluir continua sempre à mão:** quando o botão principal é "Próximo equipamento" ou "Conferir
  fotos", o Concluir está no menu ⋯ (concluir com equipamento sem atender continua valendo — eles
  contam como não atendidos, como hoje).
- **Registro da chegada, aviso por WhatsApp, endereço e O que levar foram para os Detalhes**: na tela
  ficam só cliente, o que fazer e as ações.
- **Comentários: o "visto" passa a contar quando a folha é aberta** (antes, ao abrir a OS, porque a
  conversa estava na própria tela).
- **Pausa:** a faixa mostra o motivo e o tempo; o "Retomar" é o botão principal (uma ação só).
- **Meu dia sem mudança neste PR**: abrir a prévia pelo corpo do card fica para o PR5.
- Assinatura continua depois de concluir (regra atual); a tela Concluir chega no PR4.

## O que não mudou (conferido pelos testes)

Offline (fila no aparelho), pausa, atividade esquecida, aceite, relatório, comissão por equipamento,
garantia, serviço extra, materiais, despesas, câmera rápida, conferência de fotos, não atendido com
motivo e cadastro em campo. As telas do equipamento e da conclusão estão iguais (PR3 e PR4).

## Arquivos

- `lib/tecnico/acao-os.ts` (novo): regras puras do botão principal e da faixa —
  `tests/unit/tecnico-acao-os.test.ts`.
- `components/tecnico/os-moldura.tsx` (novo): topo, Detalhes, faixa, rodapé com o menu ⋯ e a câmera.
- `components/tecnico/execucao.tsx`: a OS monta as peças acima; a prévia antes do Cheguei.
- `components/ui/modal.tsx`: `folha` (no celular, o modal sobe de baixo; centralizado a partir de 640 px).
- Ajustes pequenos e aditivos: `aviso-cliente.tsx` (`useAcoesDeChegada`, a mesma do card),
  `comentarios.tsx` (`BotaoComentarios`), `pausa.tsx` (`useRetomar`, `BotaoPausar` no menu),
  `despesas.tsx`, `rota.tsx` (ação vertical).

## Prints

`docs/prints/tecnico-os-redesenho-pr1/` — antes (master) e depois, 390 px (celular) e 768 px
(tablet), com dados fictícios: OS em execução (início e fim da tela), antes do Cheguei, menu ⋯,
Detalhes e Comentários.
