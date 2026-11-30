// Многоразовые ссылки региональных представителей и жизненный цикл доступа (R04).
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface RepLink {
  id: string;
  token: string;
  staffId: string;
  staffName: string;
  region: string;
  orgHint?: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
  uses: number;
}

export interface PendingAccessApplication {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  orgName: string;
  inn: string;
  city: string;
  repLinkId: string;
  repStaffId: string;
  repStaffName: string;
  region: string;
  status: 'pending' | 'confirmed' | 'rejected';
  createdAt: string;
  decidedAt?: string;
  rejectedReason?: string;
  crmId?: string;
}

interface RepLinksFile {
  repLinks: RepLink[];
  applications: PendingAccessApplication[];
}

export class RepLinkStore {
  private readonly filePath: string;
  private repLinks: RepLink[] = [];
  private applications: PendingAccessApplication[] = [];

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'rep-links.json');
    this.load();
  }

  private load(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    if (!fs.existsSync(this.filePath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as RepLinksFile;
      this.repLinks = Array.isArray(parsed.repLinks) ? parsed.repLinks : [];
      this.applications = Array.isArray(parsed.applications) ? parsed.applications : [];
    } catch {
      this.repLinks = [];
      this.applications = [];
    }
  }

  private save(): void {
    const tmp = `${this.filePath}.tmp.${process.pid}`;
    // Токены ссылок и данные заявителей — только для сервера.
    fs.writeFileSync(tmp, JSON.stringify({ repLinks: this.repLinks, applications: this.applications }, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
  }

  listLinks(): RepLink[] {
    return this.repLinks.map((l) => ({ ...l }));
  }

  createLink(input: {
    staffId: string;
    staffName: string;
    region: string;
    orgHint?: string;
    expiresInDays?: number;
  }): RepLink {
    const now = Date.now();
    const days = input.expiresInDays && input.expiresInDays > 0 ? input.expiresInDays : 90;
    const link: RepLink = {
      id: `repl_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      token: randomBytes(24).toString('base64url'),
      staffId: input.staffId,
      staffName: input.staffName,
      region: input.region.trim() || 'РФ',
      orgHint: input.orgHint?.trim() || undefined,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + days * 86_400_000).toISOString(),
      uses: 0,
    };
    this.repLinks.unshift(link);
    this.save();
    return { ...link };
  }

  revokeLink(id: string): RepLink | null {
    const found = this.repLinks.find((l) => l.id === id);
    if (!found) return null;
    if (!found.revokedAt) {
      found.revokedAt = new Date().toISOString();
      this.save();
    }
    return { ...found };
  }

  findActiveByToken(token: string, nowMs = Date.now()): RepLink | null {
    const found = this.repLinks.find((l) => l.token === token.trim());
    if (!found) return null;
    if (found.revokedAt) return null;
    if (Date.parse(found.expiresAt) < nowMs) return null;
    return { ...found };
  }

  incrementUses(id: string): void {
    const found = this.repLinks.find((l) => l.id === id);
    if (!found) return;
    found.uses += 1;
    this.save();
  }

  addApplication(app: PendingAccessApplication): void {
    this.applications = this.applications.filter((a) => a.userId !== app.userId);
    this.applications.unshift(app);
    this.save();
  }

  listApplications(status?: 'pending' | 'confirmed' | 'rejected'): PendingAccessApplication[] {
    const list = status ? this.applications.filter((a) => a.status === status) : this.applications;
    return list.map((a) => ({ ...a }));
  }

  getApplication(userId: string): PendingAccessApplication | null {
    const found = this.applications.find((a) => a.userId === userId);
    return found ? { ...found } : null;
  }

  markConfirmed(userId: string, crmId?: string): PendingAccessApplication | null {
    const found = this.applications.find((a) => a.userId === userId);
    if (!found) return null;
    found.status = 'confirmed';
    found.decidedAt = new Date().toISOString();
    if (crmId) found.crmId = crmId;
    this.save();
    return { ...found };
  }

  markRejected(userId: string, reason: string): PendingAccessApplication | null {
    const found = this.applications.find((a) => a.userId === userId);
    if (!found) return null;
    found.status = 'rejected';
    found.decidedAt = new Date().toISOString();
    found.rejectedReason = reason;
    this.save();
    return { ...found };
  }
}
