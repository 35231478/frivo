# Equipe de cada contrato

## Quem executa a preventiva

A ordem é: o item do cronograma, depois o plano, depois o contrato. O campo em branco herda o de baixo e mostra de onde vem ("Do contrato: Equipe X"), sem copiar o valor. Trocar a equipe do contrato muda todos os planos e locais que não têm executor próprio, a partir das próximas OS geradas.

- **Contrato:** campo "Equipe da preventiva", com uma equipe ou um colaborador. Opcional.
- **Equipe reserva:** opcional. Entra na OS gerada quando a titular está inativa ou sem colaborador apto no tipo de OS, e o Histórico da OS diz o motivo. Só acompanha a equipe do contrato, não a do plano nem a do item. Sem reserva apta, a OS nasce sem técnico e fica como pendência.
- **É preferência, não trava:** quem despacha troca a visita à vontade. A troca não muda o contrato, o plano nem as outras visitas.
- **Quem executa:** a equipe do contrato e a reserva ficam no topo da lista, com a etiqueta. Na corretiva, só informam e nada vem marcado. Sem a habilidade no tipo de OS, o aviso aparece antes de salvar.
- **Tipo de OS:** opção "Usar a equipe do contrato". No padrão, fica ligada nos tipos usados em cronograma ativo e desligada nos outros. A corretiva continua livre.
- **OS:** a gerada, a aberta à mão e a solicitação aceita vêm com a equipe, as pessoas e o veículo. Tudo pode ser trocado.
- **Contrato sem equipe:** funciona como antes.
- **Duplicar o contrato** leva a equipe e a reserva que estiverem ativas. **Renovar o plano** segue o contrato.
- **Equipe inativada depois:** entra a reserva ou, sem ela, a OS nasce sem técnico, e o contrato continua editável.

Banco: `prisma/sql/2027-07-22_contrato_equipe_preventiva.sql` (só colunas e índices novos), antes do deploy. O arquivo pode rodar de novo: ganhou as duas colunas da reserva.

## Os contratos de cada equipe

Tela Equipes, sem menu novo. As colunas Contratos e Visitas no mês aparecem para quem vê contratos e todas as OS.

- **Gaveta da equipe:** abas Dados e Contratos, com o total no fim. A linha "Sem equipe: N contratos" abre a mesma gaveta.
- **Adicionar contratos:** a busca mostra a equipe atual, e vários vão de uma vez.
- **Passar para outra equipe:** a caixa "Levar também as N OS futuras" vem marcada. Vai a série inteira das visitas não iniciadas, até o fim do contrato: as que estão com a equipe anterior, com a reserva dela ou sem ninguém. A escolha feita na OS fica, e o veículo acompanha. A reserva do contrato continua, a não ser que ela mesma assuma. Sem a contagem, a tela não deixa passar.
- **Inativar equipe com contratos** pede antes para qual equipe eles vão, no botão, no formulário e em massa.
- **Inativar ou demitir colaborador com contratos** pede antes quem assume, equipe ou outro colaborador, com as visitas futuras.
- **Contrato sem equipe:** sugere a que mais atendeu o cliente nos últimos 12 meses, com o número de visitas concluídas. "Usar" aceita com um clique, na gaveta e na ficha, e leva as visitas futuras; no formulário, só preenche. Nada é preenchido sozinho.
- **Só contrato ativo conta** (Ativo e Em renovação). Suspenso e encerrado ficam de fora.
- **Lista de Contratos:** coluna e filtro Equipe.
- **Permissões:** Equipes › Gerenciar e Contratos › Editar para passar; OS › Editar para levar as OS futuras.

## A carga da equipe

Só para quem vê contratos e todas as OS. É consulta: nada é gravado.

- **Aba Contratos da equipe:** este mês e os dois seguintes, com visitas, equipamentos e horas previstas contra a jornada.
- **Horas da visita:** a duração agendada na OS. Sem ela, a média das visitas concluídas naquele local nos últimos 12 meses, sem as pausas. Sem nenhuma das duas, a tela mostra só visitas e equipamentos e diz quantas ficaram sem duração.
- **Horas da jornada:** a média da jornada dos colaboradores da equipe, porque a equipe vai junta à visita. Feriado fica fora.
- **Férias e afastamento:** o cadastro guarda só a situação, sem datas. De férias, o colaborador sai da conta do mês corrente a partir de hoje. Afastado, sai dos três meses, também a partir de hoje.
- **O que conta:** as visitas dos contratos ativos, nos tipos de OS que usam a equipe do contrato. Corretiva e obra ficam fora.
- **De quem é a visita** (decisão do Edione em 31/12/2026, #2499): a feita (iniciada ou concluída) fica com a equipe que a fez, mesmo depois de passar o contrato. A que ainda vai acontecer conta para a equipe do contrato. Vale também na coluna Visitas no mês.
- **Quem fez:** a equipe registrada na OS; com mais de uma, conta para cada uma. Sem equipe na OS, conta para a equipe do colaborador responsável.
- **Lista de Equipes:** coluna Ocupação do mês, em %. Acima de 100%, em destaque. Sem duração ou sem jornada, fica em branco.
- **Passar, adicionar e inativar:** antes de confirmar, a ocupação das duas equipes, de quanto para quanto. Sem a caixa das OS futuras, o quadro some, porque a agenda não muda.

Contratos que já existem: `prisma/sql/diagnostico/contratos-e-equipe-dos-planos.sql` lista cada um com a equipe dos planos dele. Só leitura, para aprovação; nada é preenchido.

## Para depois

Anotado, sem construir:

- Cliente que não aceita certo colaborador.
- Divisão dos clientes por região.

## Telas

Dados de demonstração, em 1440 e 390: `prints/`.

| Tela | 1440 | 390 |
| --- | --- | --- |
| Formulário do contrato | [abrir](prints/contrato-formulario-1440.webp) | [abrir](prints/contrato-formulario-390.webp) |
| Ficha do contrato | [abrir](prints/contrato-ficha-1440.webp) | [abrir](prints/contrato-ficha-390.webp) |
| Plano de manutenção | [abrir](prints/plano-1440.webp) | [abrir](prints/plano-390.webp) |
| Quem executa, na corretiva | [abrir](prints/quem-executa-1440.webp) | [abrir](prints/quem-executa-390.webp) |
| Nova OS | [abrir](prints/nova-os-1440.webp) | [abrir](prints/nova-os-390.webp) |
| Aceite da solicitação | [abrir](prints/aceite-1440.webp) | [abrir](prints/aceite-390.webp) |
| Tipo de OS | [abrir](prints/tipo-de-os-1440.webp) | [abrir](prints/tipo-de-os-390.webp) |
| Lista de Equipes | [abrir](prints/equipes-lista-1440.webp) | [abrir](prints/equipes-lista-390.webp) |
| Equipe, aba Dados | [abrir](prints/equipe-dados-1440.webp) | [abrir](prints/equipe-dados-390.webp) |
| Equipe, aba Contratos | [abrir](prints/equipe-contratos-1440.webp) | [abrir](prints/equipe-contratos-390.webp) |
| Passar para outra equipe | [abrir](prints/equipe-passar-1440.webp) | [abrir](prints/equipe-passar-390.webp) |
| Adicionar contratos | [abrir](prints/equipe-adicionar-1440.webp) | [abrir](prints/equipe-adicionar-390.webp) |
| Contratos sem equipe | [abrir](prints/sem-equipe-1440.webp) | [abrir](prints/sem-equipe-390.webp) |
| Inativar equipe | [abrir](prints/inativar-equipe-1440.webp) | [abrir](prints/inativar-equipe-390.webp) |
| Inativar colaborador | [abrir](prints/inativar-colaborador-1440.webp) | [abrir](prints/inativar-colaborador-390.webp) |
| Lista de Contratos | [abrir](prints/contratos-lista-1440.webp) | [abrir](prints/contratos-lista-390.webp) |
