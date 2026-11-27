/**
 * Настройки Проводника, общие для компании: шаблон папки проекта и предел загрузки.
 *
 * Читать их может любой вошедший (окно показывает предел в сообщении об
 * отказе), менять — только администратор. Шаблон действует на проекты,
 * создаваемые после правки; у уже созданных папки не трогаются: переименованная
 * или удалённая человеком папка не должна воскресать от чужой правки шаблона.
 */
import type { Express, Request, Response } from 'express';
import { getPrisma } from '../context.js';
import { isPrivilegedUser } from '../accessPolicy.js';
import { DEFAULT_FOLDER_TEMPLATE } from '../explorerNames.js';
import { TRASH_DAYS, getFolderTemplate, getUploadLimit, setFolderTemplate, setUploadLimit } from '../projectFolders.js';

export function registerExplorerSettingsRoutes(app: Express): void {
  app.get('/api/explorer/settings', async (req: Request, res: Response) => {
    if (!(req as any).authUser?.id) return res.status(401).json({ error: 'Требуется вход в систему' });
    const db = getPrisma();
    res.json({ template: await getFolderTemplate(db), defaultTemplate: DEFAULT_FOLDER_TEMPLATE, uploadMaxBytes: await getUploadLimit(db), trashDays: TRASH_DAYS });
  });

  app.put('/api/explorer/settings', async (req: Request, res: Response) => {
    const user = (req as any).authUser;
    if (!user?.id) return res.status(401).json({ error: 'Требуется вход в систему' });
    if (!isPrivilegedUser(user)) return res.status(403).json({ error: 'Шаблон папок и предел загрузки меняет администратор.' });
    const db = getPrisma();
    if (req.body?.template !== undefined) {
      const { error } = await setFolderTemplate(db, req.body.template);
      if (error) return res.status(400).json({ error });
    }
    if (req.body?.uploadMaxBytes !== undefined) {
      const error = await setUploadLimit(db, Number(req.body.uploadMaxBytes));
      if (error) return res.status(400).json({ error });
    }
    res.json({ template: await getFolderTemplate(db), uploadMaxBytes: await getUploadLimit(db), trashDays: TRASH_DAYS });
  });
}
