import { Award, CalendarSync, Goal, HandCoins, History, ListChecks, MessageSquareText, Settings } from 'lucide-react';
import { useData } from '../../app/data';
import { Amount } from '../../components/ui/Amount';
import { Group, Page, PageHeader, Row, Well } from '../../components/ui/ui';

export function More() {
  const { d, data } = useData();
  const openUtang = data.utang.filter((u) => u.status === 'open').length;
  const goals = data.goals.filter((g) => g.status !== 'archived').length;
  return (
    <Page>
      <PageHeader title="More" />
      <Group>
        <Row
          to="/planner"
          chevron
          leading={
            <Well tone="bills">
              <ListChecks size={20} />
            </Well>
          }
          title="Planner"
          sub={
            d.plan.setAsidePerDay > 0 ? (
              <>
                Set aside <Amount value={d.plan.setAsidePerDay} whole /> a day
              </>
            ) : (
              'What to set aside for bills'
            )
          }
        />
        <Row
          to="/goals"
          chevron
          leading={
            <Well tone="goal">
              <Goal size={20} />
            </Well>
          }
          title="Goals"
          sub={goals ? `${goals} going` : 'Save for something'}
        />
        <Row
          to="/utang"
          chevron
          leading={
            <Well>
              <HandCoins size={20} />
            </Well>
          }
          title="Utang and splits"
          sub={openUtang ? `${openUtang} open` : 'Who owes whom'}
        />
        <Row
          to="/recurring"
          chevron
          leading={
            <Well>
              <CalendarSync size={20} />
            </Well>
          }
          title="Recurring"
          sub="Subscriptions, load, fare"
        />
        <Row
          to="/badges"
          chevron
          leading={
            <Well tone="coral">
              <Award size={20} />
            </Well>
          }
          title="Badges"
          sub={`${data.badges.length} earned`}
        />
        <Row
          to="/history"
          chevron
          leading={
            <Well>
              <History size={20} />
            </Well>
          }
          title="All entries"
          sub="Search and filter"
        />
      </Group>
      <Group>
        <Row
          to="/ask-claude"
          chevron
          leading={
            <Well>
              <MessageSquareText size={20} />
            </Well>
          }
          title="Ask Claude about my money"
          sub="Export everything for advice"
        />
        <Row
          to="/settings"
          chevron
          leading={
            <Well>
              <Settings size={20} />
            </Well>
          }
          title="Settings"
          sub="Theme, wallets, backup"
        />
      </Group>
    </Page>
  );
}
