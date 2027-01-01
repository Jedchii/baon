import { Clipboard, Download, ExternalLink, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useData } from '../../app/data';
import { useUI } from '../../app/store';
import { Button, Group, Page, PageHeader, Segmented, Toggle } from '../../components/ui/ui';
import { useHidden } from '../../components/ui/Amount';
import { buildClaudeExport, type ExportRange } from '../../domain/claudeExport';
import { copyText, shareOrDownload, shareText, download } from '../../lib/share';

const QUESTIONS = [
  'How can I save ₱1,000 a month?',
  'Which loan should I pay first?',
  'Am I spending too much on food?',
  'Can I afford something new this month?'
];

export function AskClaude() {
  const { data, d, today } = useData();
  const toast = useUI((s) => s.toast);
  const [range, setRange] = useState<ExportRange>('all');
  const [notes, setNotes] = useState(true);
  const [question, setQuestion] = useState('');
  const [copied, setCopied] = useState(false);
  const hidden = useHidden();

  const out = useMemo(
    () =>
      buildClaudeExport(
        { data, today, totals: d.totals, plan: d.plan, safe: d.safe, income: d.income, goalSaved: d.reserves.byGoal },
        { range, includeNotes: notes, question }
      ),
    [data, d, today, range, notes, question]
  );
  const kb = Math.round(new Blob([out.text]).size / 1024);
  const big = out.text.length > 150000;

  const copy = async () => {
    const ok = await copyText(out.text);
    setCopied(ok);
    toast(ok ? 'Copied. Now open Claude and paste it.' : "Couldn't copy. Try Share or Download.");
  };

  return (
    <Page>
      <PageHeader title="Ask Claude about my money" sub="Turns everything in Baon into one message you can paste into Claude for advice." />

      <section className="rounded-[20px] bg-surface p-4">
        <ol className="m-0 flex list-none flex-col gap-3">
          {['Pick what to include below.', 'Copy it, or share it as a file.', 'Open Claude, paste, and send. Ask follow-up questions after.'].map((s, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-[0.8125rem] font-bold text-ink-2" aria-hidden="true">
                {i + 1}
              </span>
              <span className="pt-0.5">{s}</span>
            </li>
          ))}
        </ol>
      </section>

      <div>
        <p className="mb-2 px-1 text-[0.8125rem] font-semibold text-ink-2">Entries to include</p>
        <Segmented
          label="Entries to include"
          value={range}
          onChange={setRange}
          options={[
            { value: 'all', label: 'All time' },
            { value: '365d', label: '12 months' },
            { value: '90d', label: '90 days' }
          ]}
        />
      </div>
      <Group>
        <Toggle label="Include notes" sub="Notes like 'milk tea' help Claude spot habits. Turn off to keep them private." checked={notes} onChange={setNotes} />
      </Group>

      <div>
        <label htmlFor="q" className="mb-2 block px-1 text-[0.8125rem] font-semibold text-ink-2">
          Your question (optional)
        </label>
        <textarea
          id="q"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={2}
          placeholder="What do you want to know?"
          className="w-full rounded-2xl border border-line bg-surface p-3 outline-none placeholder:text-ink-3 focus:border-ink-2"
        />
        <div className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5">
          {QUESTIONS.map((q) => (
            <button key={q} type="button" onClick={() => setQuestion(q)} className="min-h-11 shrink-0 rounded-xl border border-line bg-surface px-3.5 text-[0.875rem] font-semibold whitespace-nowrap">
              {q}
            </button>
          ))}
        </div>
      </div>

      <section aria-labelledby="prev-h">
        <div className="mb-2 flex items-baseline justify-between px-1">
          <h2 id="prev-h" className="font-display text-[1.0625rem] font-bold">
            Preview
          </h2>
          <span className="text-[0.8125rem] text-ink-2">
            {out.count} entries, {kb} KB
          </span>
        </div>
        <pre aria-label={hidden ? 'Preview hidden while balances are hidden' : undefined} className={`max-h-64 overflow-auto rounded-[20px] bg-surface p-4 font-mono text-[0.75rem] leading-relaxed whitespace-pre-wrap text-ink-2 ${hidden ? 'amount-hidden select-none' : ''}`}>{out.text.slice(0, 4000)}{out.text.length > 4000 ? '\n\n(and the rest)' : ''}</pre>
        {big && <p className="mt-2 px-1 text-[0.875rem] text-ink-2">This is long. If Claude says it's too much to paste, pick a shorter range or send it as a file instead.</p>}
      </section>

      <div className="flex flex-col gap-2">
        <Button onClick={copy}>
          <Clipboard size={18} aria-hidden="true" />
          {copied ? 'Copied, copy again' : 'Copy for Claude'}
        </Button>
        <a href="https://claude.ai/new" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 font-semibold">
          <ExternalLink size={18} aria-hidden="true" />
          Open Claude
        </a>
        <div className="flex gap-2">
          <Button
            variant="plain"
            block
            onClick={async () => {
              const r = await shareOrDownload(out.text, `baon-money-${today}.md`, 'text/markdown');
              if (r === 'downloaded') toast('File downloaded');
            }}
          >
            <Share2 size={18} aria-hidden="true" />
            Share file
          </Button>
          <Button variant="plain" block onClick={() => download(out.text, `baon-money-${today}.md`, 'text/markdown')}>
            <Download size={18} aria-hidden="true" />
            Download
          </Button>
        </div>
        {'share' in navigator && (
          <Button variant="quiet" onClick={() => shareText(out.text, 'My money from Baon')}>
            Share as text to the Claude app
          </Button>
        )}
      </div>
      <p className="px-1 text-[0.8125rem] text-ink-3">Nothing leaves your phone until you paste or share it. Claude sees only what you send.</p>
    </Page>
  );
}
