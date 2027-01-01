import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useData } from '../../app/data';
import { withUndo } from '../../app/store';
import { Icon, PICKABLE_ICONS } from '../../components/ui/Icon';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Field, Page, PageHeader, Segmented, Toggle, Well } from '../../components/ui/ui';
import { saveCategory } from '../../data/repos/setup';
import type { Category } from '../../domain/types';
import { newId } from '../../lib/ids';

function CategoryForm({ existing, type, onClose }: { existing?: Category; type: 'expense' | 'income'; onClose: () => void }) {
  const { data } = useData();
  const [name, setName] = useState(existing?.name ?? '');
  const [icon, setIcon] = useState(existing?.icon ?? 'tag');
  const [archived, setArchived] = useState(existing?.archived ?? false);
  const [err, setErr] = useState('');
  const save = async () => {
    if (!name.trim()) return setErr('Give it a name');
    const c: Category = {
      id: existing?.id ?? newId(),
      name: name.trim(),
      type: existing?.type ?? type,
      icon,
      color: existing?.color ?? (type === 'income' ? 'mint' : 'ink'),
      isDefault: existing?.isDefault ?? false,
      archived,
      sortOrder: existing?.sortOrder ?? data.categories.filter((x) => x.type === type).length
    };
    onClose();
    await withUndo(existing ? 'Category saved' : `${c.name} added`, () => saveCategory(c));
  };
  return (
    <Sheet open onClose={onClose} title={existing ? `Edit ${existing.name}` : 'New category'} footer={<Button block onClick={save}>Save</Button>}>
      <div className="flex flex-col gap-4">
        <Field label="Name" value={name} onChange={(e) => (setName(e.target.value), setErr(''))} error={err} />
        <div>
          <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Icon</p>
          <div role="radiogroup" aria-label="Icon" className="grid grid-cols-7 gap-2">
            {PICKABLE_ICONS.map((i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={icon === i}
                aria-label={i.replace(/-/g, ' ')}
                onClick={() => setIcon(i)}
                className={`grid aspect-square place-items-center rounded-xl ${icon === i ? 'bg-ink-fill text-on-ink-fill' : 'bg-surface text-ink-2'}`}
              >
                <Icon name={i} />
              </button>
            ))}
          </div>
        </div>
        {existing && (
          <ul className="m-0 list-none rounded-[20px] bg-surface px-4">
            <Toggle label="Archived" sub="Hidden when logging. Past entries keep it." checked={archived} onChange={setArchived} />
          </ul>
        )}
      </div>
    </Sheet>
  );
}

export function CategorySettings() {
  const { data } = useData();
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const list = data.categories.filter((c) => c.type === type).sort((a, b) => Number(a.archived) - Number(b.archived) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  return (
    <Page>
      <PageHeader
        title="Categories"
        action={
          <button type="button" onClick={() => setEditing('new')} className="flex min-h-11 items-center gap-1.5 rounded-xl bg-ink-fill px-4 font-semibold text-on-ink-fill">
            <Plus size={18} aria-hidden="true" />
            Add
          </button>
        }
      />
      <Segmented
        label="Kind"
        value={type}
        onChange={setType}
        options={[
          { value: 'expense', label: 'Spending' },
          { value: 'income', label: 'Money in' }
        ]}
      />
      <ul className="m-0 list-none rounded-[20px] bg-surface px-4 [&>li+li]:border-t [&>li+li]:border-line">
        {list.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => setEditing(c)} className={`flex min-h-14 w-full items-center gap-3 text-left ${c.archived ? 'opacity-50' : ''}`}>
              <Well tone={type === 'income' ? 'income' : 'neutral'} size={36}>
                <Icon name={c.icon} size={18} />
              </Well>
              <span className="flex-1 font-semibold">{c.name}</span>
              {c.archived && <span className="text-[0.8125rem] text-ink-2">Archived</span>}
            </button>
          </li>
        ))}
      </ul>
      {editing && <CategoryForm existing={editing === 'new' ? undefined : editing} type={type} onClose={() => setEditing(null)} />}
    </Page>
  );
}
