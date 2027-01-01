import { Clipboard, Download, FileSpreadsheet, Share2, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useData } from '../../app/data';
import { useUI } from '../../app/store';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Field, Page, PageHeader, Segmented } from '../../components/ui/ui';
import { applyBackup, deleteAllData, parseBackup, type ImportPreview } from '../../data/backup';
import { updateSettings } from '../../data/repos/setup';
import { transactionsCsv } from '../../domain/csv';
import { fmtDate, relativeDay, toLocalDate } from '../../lib/dates';
import { shareOrDownload } from '../../lib/share';
import { useOnce } from '../../lib/useOnce';
import { saveBackup } from './saveBackup';

function Card({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[20px] bg-surface p-4">
      <h2 className="font-display text-[1.0625rem] font-bold">{title}</h2>
      <p className="mt-1 text-[0.9375rem] text-ink-2">{body}</p>
      <div className="mt-3 flex flex-col gap-2">{children}</div>
    </section>
  );
}

export function DataSettings() {
  const { data, today } = useData();
  const toast = useUI((s) => s.toast);
  const once = useOnce();
  const last = data.settings.lastBackupOn;
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mode, setMode] = useState<'replace' | 'merge'>('merge');
  const [paste, setPaste] = useState(false);
  const [pasted, setPasted] = useState('');
  const [importErr, setImportErr] = useState('');
  const [wipe, setWipe] = useState(0);
  const [wipeText, setWipeText] = useState('');

  const read = (text: string) => {
    const r = parseBackup(text);
    if (!r.ok) {
      setImportErr(r.error);
      return;
    }
    setImportErr('');
    setPaste(false);
    // A phone with nothing logged yet wants the whole backup, not a merge with the starter wallets.
    setMode(data.transactions.length ? 'merge' : 'replace');
    setPreview(r.preview);
  };

  const doExport = (how: 'share' | 'download' | 'copy') => once(() => saveBackup(how, today));

  const restore = async () => {
    if (!preview) return;
    await applyBackup(preview.backup, mode);
    if (mode === 'replace') await updateSettings({ lastBackupOn: toLocalDate(new Date(preview.exportedAt)) });
    setPreview(null);
    toast(mode === 'replace' ? 'Backup restored' : 'Backup merged');
  };

  const csv = async () => {
    const text = transactionsCsv(data, data.transactions, true);
    const r = await shareOrDownload(text, `baon-transactions-${today}.csv`, 'text/csv');
    if (r !== 'cancelled') toast('CSV ready');
  };

  return (
    <Page>
      <PageHeader title="Backup and restore" sub="Your money data lives only on this phone. Back it up now and then." />

      <Card title="Back up" body="Saves everything: wallets, entries, loans, utang, goals and settings, in one file you can restore later.">
        <Button onClick={() => doExport('share')}>
          <Share2 size={18} aria-hidden="true" />
          Save or share backup
        </Button>
        <div className="flex gap-2">
          <Button variant="plain" block onClick={() => doExport('copy')}>
            <Clipboard size={18} aria-hidden="true" />
            Copy
          </Button>
          <Button variant="plain" block onClick={() => doExport('download')}>
            <Download size={18} aria-hidden="true" />
            Download
          </Button>
        </div>
        <p className="px-1 text-[0.8125rem] text-ink-2">{last ? `Last backup: ${relativeDay(last, today)}` : 'No backup yet'}</p>
      </Card>

      <Card title="Restore" body="Load a Baon backup file. You'll see what's inside before anything changes.">
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="Choose backup file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) read(await f.text());
            e.target.value = '';
          }}
        />
        <Button variant="plain" onClick={() => fileRef.current?.click()}>
          <Upload size={18} aria-hidden="true" />
          Choose backup file
        </Button>
        <Button variant="quiet" onClick={() => setPaste(true)}>
          Paste a copied backup instead
        </Button>
        {importErr && (
          <p role="alert" className="px-1 font-semibold text-danger-text">
            {importErr}
          </p>
        )}
      </Card>

      <Card title="Spreadsheet" body="All entries as a CSV file for Excel, Google Sheets or Numbers.">
        <Button variant="plain" onClick={csv}>
          <FileSpreadsheet size={18} aria-hidden="true" />
          Export entries as CSV
        </Button>
      </Card>

      <Card title="Start over" body="Deletes every wallet, entry, loan and setting on this phone. This can't be undone, so back up first.">
        <Button variant="danger" onClick={() => setWipe(1)}>
          <Trash2 size={18} aria-hidden="true" />
          Delete all data
        </Button>
      </Card>

      <Sheet open={paste} onClose={() => setPaste(false)} title="Paste a backup" footer={<Button block onClick={() => read(pasted)}>Check backup</Button>}>
        <label htmlFor="paste" className="mb-2 block px-1 text-[0.8125rem] font-semibold text-ink-2">
          Backup text
        </label>
        <textarea
          id="paste"
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          rows={8}
          className="w-full rounded-2xl border border-line bg-surface p-3 font-mono text-[0.8125rem] outline-none"
          placeholder='{"app":"baon", ...'
        />
        {importErr && <p className="mt-2 font-semibold text-danger-text">{importErr}</p>}
      </Sheet>

      <Sheet
        open={!!preview}
        onClose={() => setPreview(null)}
        title="Restore this backup?"
        footer={
          <Button
            block
            variant={mode === 'replace' ? 'danger' : 'ink'}
            onClick={() => once(restore)}
          >
            {mode === 'replace' ? 'Replace everything' : 'Add what is missing'}
          </Button>
        }
      >
        {preview && (
          <div className="flex flex-col gap-4">
            <p className="text-ink-2">Made {fmtDate(toLocalDate(new Date(preview.exportedAt)), 'd MMMM yyyy')}.</p>
            <ul className="m-0 grid list-none grid-cols-2 gap-2">
              {[
                ['Entries', preview.counts.transactions],
                ['Wallets', preview.counts.wallets],
                ['Loans', preview.counts.loans],
                ['Goals', preview.counts.goals],
                ['Utang', preview.counts.utang],
                ['Recurring', preview.counts.recurring]
              ].map(([k, v]) => (
                <li key={k} className="rounded-2xl bg-surface p-3">
                  <span className="block text-[0.8125rem] text-ink-2">{k}</span>
                  <span className="font-display text-[1.25rem] font-bold">{v}</span>
                </li>
              ))}
            </ul>
            {preview.from && (
              <p className="text-[0.9375rem] text-ink-2">
                Entries from {fmtDate(preview.from, 'd MMM yyyy')} to {fmtDate(preview.to ?? preview.from, 'd MMM yyyy')}.
              </p>
            )}
            <Segmented
              label="How to restore"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'merge', label: 'Merge' },
                { value: 'replace', label: 'Replace' }
              ]}
            />
            <p className="text-[0.9375rem]">
              {mode === 'merge'
                ? 'Keeps what is on this phone and adds anything from the backup that is not here yet.'
                : 'Deletes what is on this phone now and loads the backup exactly as it was.'}
            </p>
          </div>
        )}
      </Sheet>

      <Sheet
        open={wipe > 0}
        onClose={() => (setWipe(0), setWipeText(''))}
        title="Delete all data?"
        footer={
          wipe === 1 ? (
            <div className="flex gap-2">
              <Button variant="plain" block onClick={() => setWipe(0)}>
                Cancel
              </Button>
              <Button variant="danger" block onClick={() => setWipe(2)}>
                Continue
              </Button>
            </div>
          ) : (
            <Button
              variant="danger"
              block
              disabled={wipeText.trim().toUpperCase() !== 'DELETE'}
              onClick={async () => {
                await deleteAllData();
                location.replace(location.pathname);
              }}
            >
              Delete everything
            </Button>
          )
        }
      >
        {wipe === 1 ? (
          <p className="text-ink-2">Every wallet, entry, loan, utang, goal and setting on this phone will be gone. Make a backup first if you might want it back.</p>
        ) : (
          <Field label='Type DELETE to confirm' value={wipeText} onChange={(e) => setWipeText(e.target.value)} autoCapitalize="characters" autoComplete="off" />
        )}
      </Sheet>
    </Page>
  );
}
