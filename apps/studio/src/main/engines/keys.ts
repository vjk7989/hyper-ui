import type { KeySlot, KeySummary, SaveKeyRequest, SaveKeyResult } from '@studio/events';
import { keySlotFor } from '@studio/events';
import { defineDomain } from '../state/store.js';

export interface Cipher {
  available(): boolean;
  /** Returns base64. */
  encrypt(plain: string): string;
  decrypt(cipher: string): string;
}

type StoredKey = KeySummary & { cipher: string };
type KeysState = Partial<Record<KeySlot, StoredKey>>;

const domain = defineDomain<KeysState>({ name: 'engine-keys', version: 1, fallback: () => ({}) });

export function resetKeysCache(): void {
  domain.reset();
}

export interface KeyStore {
  list(): KeySummary[];
  save(request: SaveKeyRequest): SaveKeyResult;
  remove(slot: KeySlot): KeySummary[];
  /** Main process only: the secret never reaches the renderer, a log or telemetry. */
  secretFor(slot: KeySlot): string | undefined;
}

function summaryOf({ cipher: _cipher, ...summary }: StoredKey): KeySummary {
  return summary;
}

function validUrl(value: string | undefined): value is string {
  if (value === undefined) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export function createKeyStore(cipher: Cipher): KeyStore {
  const secretOf = (stored: StoredKey): string | undefined => {
    try {
      const secret = cipher.decrypt(stored.cipher);
      return secret === '' ? undefined : secret;
    } catch {
      return undefined;
    }
  };
  const stored = (): StoredKey[] =>
    Object.values(domain.read() ?? {}).filter((key): key is StoredKey => typeof key?.cipher === 'string' && secretOf(key) !== undefined);

  const list = (): KeySummary[] => stored().map(summaryOf);

  return {
    list,

    save(request) {
      const secret = request.secret.trim();
      const compatible = request.kind === 'anthropic-compatible' || request.kind === 'openai-compatible';
      if (secret === '' || (compatible && !validUrl(request.baseUrl))) return { ok: false, reason: 'invalid' };
      if (!cipher.available()) return { ok: false, reason: 'encryption-unavailable' };
      const slot = keySlotFor(request.kind, request.engine);
      const entry: StoredKey = {
        slot,
        kind: request.kind,
        hint: `…${secret.slice(-4)}`,
        addedAt: Date.now(),
        cipher: cipher.encrypt(secret),
        ...(compatible ? { baseUrl: request.baseUrl } : {}),
        ...(request.model ? { model: request.model } : {}),
      };
      domain.update((current) => ({ ...current, [slot]: entry }));
      return { ok: true, keys: list() };
    },

    remove(slot) {
      domain.update(({ [slot]: _removed, ...rest }) => rest);
      return list();
    },

    secretFor(slot) {
      const key = domain.read()?.[slot];
      return key === undefined ? undefined : secretOf(key);
    },
  };
}
