import { useUI } from '../../app/store';
import { backupFileName, exportBackup } from '../../data/backup';
import { updateSettings } from '../../data/repos/setup';
import type { LocalDate } from '../../domain/types';
import { copyText, download, shareOrDownload } from '../../lib/share';

/** Save a backup and remember the day, so Home only asks again when it is time. */
export async function saveBackup(how: 'share' | 'download' | 'copy', today: LocalDate): Promise<void> {
  const { toast } = useUI.getState();
  const json = await exportBackup();
  if (how === 'copy') {
    if (!(await copyText(json))) {
      toast("Couldn't copy. Try Save or share instead.", undefined, 'warn');
      return;
    }
    toast('Backup copied. Paste it in Notes or send it to yourself.');
  } else if (how === 'share') {
    const r = await shareOrDownload(json, backupFileName(today), 'application/json');
    if (r === 'cancelled') return;
    toast(r === 'shared' ? 'Backup saved' : 'Backup downloaded');
  } else {
    download(json, backupFileName(today), 'application/json');
    toast('Backup downloaded');
  }
  await updateSettings({ lastBackupOn: today, backupLaterUntil: undefined });
}
